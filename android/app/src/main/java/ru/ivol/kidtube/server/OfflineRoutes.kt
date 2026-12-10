package ru.ivol.kidtube.server

import io.ktor.http.ContentType
import io.ktor.http.Headers
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.server.application.ApplicationCall
import io.ktor.server.application.call
import io.ktor.server.request.receiveChannel
import io.ktor.server.request.receiveText
import io.ktor.server.response.respond
import io.ktor.server.response.respondBytes
import io.ktor.server.response.respondText
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.utils.io.ByteWriteChannel
import io.ktor.utils.io.jvm.javaio.toInputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.File
import java.io.RandomAccessFile

/** Offline cartoons: queue for the Mac worker, uploads, local playback with Range support. */
fun Route.offlineRoutes(actions: PanelActions) {

    fun key(call: ApplicationCall): String {
        val k = call.parameters["key"]
        if (!OfflineLibrary.validKey(k)) throw PanelActions.ClientError(400, "Invalid file key")
        return k!!
    }

    get("/api/offline") {
        call.ojson(mapOf(
            "videos" to OfflineLibrary.videos().map { v ->
                mapOf("key" to v.key, "title" to v.title, "duration" to v.duration, "size" to v.size,
                    "addedAt" to v.addedAt, "hasThumb" to v.hasThumb)
            },
            "queue" to OfflineLibrary.queue().map { it.toMap() },
            "freeBytes" to OfflineLibrary.freeBytes(),
            "workerSeenAgoSec" to OfflineLibrary.workerSeenAt.let { if (it == 0L) null else (System.currentTimeMillis() - it) / 1000 },
        ))
    }

    // Panel: add a YouTube video/playlist link to the download queue.
    post("/api/offline/queue") {
        val b = call.obody()
        val url = b.os("url")?.trim().orEmpty()
        val parsed = YouTubeUrl.parse(url) ?: throw PanelActions.ClientError(400, "Could not recognize the YouTube link")
        val normalized = when (parsed.type) {
            "video" -> "https://www.youtube.com/watch?v=${parsed.id}"
            "playlist" -> "https://www.youtube.com/playlist?list=${parsed.id}"
            else -> url
        }
        call.ojson(OfflineLibrary.enqueue(normalized, b.os("title")).toMap())
    }

    // Mac worker polls this; the call doubles as a heartbeat.
    get("/api/offline/queue") {
        if (call.request.queryParameters["worker"] == "1") OfflineLibrary.markWorkerSeen()
        call.ojson(OfflineLibrary.queue().map { it.toMap() })
    }

    post("/api/offline/queue/{id}") {
        val b = call.obody()
        val item = OfflineLibrary.updateQueue(
            call.parameters["id"].orEmpty(), b.os("status"), b.os("progress")?.toDoubleOrNull()?.toInt(),
            b.os("error"), b.os("title"),
        ) ?: throw PanelActions.ClientError(404, "Queue item not found")
        call.ojson(item.toMap())
    }

    delete("/api/offline/queue/{id}") {
        call.ojson(mapOf("ok" to OfflineLibrary.removeQueue(call.parameters["id"].orEmpty())))
    }

    post("/api/offline/queue-clear") {
        OfflineLibrary.clearFinishedQueue()
        call.ojson(mapOf("ok" to true))
    }

    // Mac worker: body = mp4 file.
    post("/api/offline/upload") {
        val q = call.request.queryParameters
        val k = q["key"]
        if (!OfflineLibrary.validKey(k)) throw PanelActions.ClientError(400, "Invalid file key")
        val channel = call.receiveChannel()
        val v = withContext(Dispatchers.IO) {
            OfflineLibrary.accept(k!!, q["title"].orEmpty(), q["duration"]?.toIntOrNull() ?: 0, q["queueId"]) { part ->
                channel.toInputStream().use { input -> part.outputStream().use { input.copyTo(it, 256 * 1024) } }
            }
        }
        actions.commit()
        call.ojson(mapOf("ok" to true, "key" to v.key, "size" to v.size))
    }

    post("/api/offline/{key}/thumb") {
        val k = key(call)
        val channel = call.receiveChannel()
        withContext(Dispatchers.IO) {
            OfflineLibrary.acceptThumb(k) { part ->
                channel.toInputStream().use { input -> part.outputStream().use { input.copyTo(it) } }
            }
        }
        actions.commit()
        call.ojson(mapOf("ok" to true))
    }

    get("/api/offline/{key}/thumb") {
        val f = OfflineLibrary.thumbFile(key(call))
        if (!f.isFile) return@get call.respondText("Not found", status = HttpStatusCode.NotFound)
        call.respondBytes(withContext(Dispatchers.IO) { f.readBytes() }, ContentType.Image.JPEG)
    }

    get("/api/debug/log") { call.respondText(OfflineLibrary.debugDump()) }

    get("/api/offline/{key}/video") {
        val f = OfflineLibrary.videoFile(key(call))
        OfflineLibrary.debug("HTTP video ${call.parameters["key"]} range=${call.request.headers[HttpHeaders.Range]} exists=${f.isFile}")
        if (!f.isFile) return@get call.respondText("Not found", status = HttpStatusCode.NotFound)
        val total = f.length()
        val range = call.request.headers[HttpHeaders.Range]
            ?.let { Regex("""bytes=(\d*)-(\d*)""").find(it) }
            ?.let { m ->
                val (a, b) = m.destructured
                when {
                    a.isEmpty() && b.isNotEmpty() -> (total - b.toLong()).coerceAtLeast(0) to total - 1
                    a.isNotEmpty() -> a.toLong() to (b.toLongOrNull() ?: (total - 1)).coerceAtMost(total - 1)
                    else -> null
                }
            }
        if (range != null && (range.first >= total || range.first > range.second)) {
            call.response.headers.append(HttpHeaders.ContentRange, "bytes */$total")
            return@get call.respondText("", status = HttpStatusCode.RequestedRangeNotSatisfiable)
        }
        call.respond(FileRangeContent(f, range?.first ?: 0, range?.second ?: (total - 1), total, range != null))
    }

    delete("/api/offline/{key}") {
        OfflineLibrary.delete(key(call))
        actions.commit()
        call.ojson(mapOf("ok" to true))
    }
}

private class FileRangeContent(
    private val file: File,
    private val start: Long,
    private val end: Long,
    private val total: Long,
    partial: Boolean,
) : OutgoingContent.WriteChannelContent() {
    override val status = if (partial) HttpStatusCode.PartialContent else HttpStatusCode.OK
    override val contentType = ContentType.parse("video/mp4")
    override val contentLength = end - start + 1
    override val headers = Headers.build {
        append(HttpHeaders.AcceptRanges, "bytes")
        if (partial) append(HttpHeaders.ContentRange, "bytes $start-$end/$total")
    }

    override suspend fun writeTo(channel: ByteWriteChannel) {
        withContext(Dispatchers.IO) {
            RandomAccessFile(file, "r").use { raf ->
                raf.seek(start)
                val buf = ByteArray(128 * 1024)
                var left = contentLength
                while (left > 0) {
                    val n = raf.read(buf, 0, minOf(buf.size.toLong(), left).toInt())
                    if (n <= 0) break
                    channel.writeFully(buf, 0, n)
                    left -= n
                }
            }
        }
    }
}

private fun OfflineLibrary.QueueItem.toMap() = mapOf(
    "id" to id, "url" to url, "title" to title, "status" to status,
    "progress" to progress, "error" to error, "addedAt" to addedAt,
)

private suspend fun ApplicationCall.obody(): JsonObject =
    runCatching { serverJson.parseToJsonElement(receiveText()) as JsonObject }.getOrNull() ?: JsonObject(emptyMap())

private fun JsonObject.os(key: String): String? = (this[key] as? JsonPrimitive)?.content

private suspend fun ApplicationCall.ojson(value: Any?, status: HttpStatusCode = HttpStatusCode.OK) =
    respondText(value.toJson().toString(), ContentType.Application.Json, status)
