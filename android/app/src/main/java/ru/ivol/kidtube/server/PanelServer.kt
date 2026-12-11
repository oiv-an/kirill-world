package ru.ivol.kidtube.server

import android.content.Context
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.application.call
import io.ktor.server.application.install
import io.ktor.server.cio.CIO
import io.ktor.server.engine.ApplicationEngine
import io.ktor.server.engine.embeddedServer
import io.ktor.server.plugins.statuspages.StatusPages
import io.ktor.server.request.receiveChannel
import io.ktor.server.request.receiveText
import io.ktor.utils.io.jvm.javaio.toInputStream
import io.ktor.server.response.respondBytes
import io.ktor.server.response.respondText
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.patch
import io.ktor.server.routing.post
import io.ktor.server.routing.routing
import io.ktor.server.websocket.WebSockets
import io.ktor.server.websocket.pingPeriod
import io.ktor.server.websocket.webSocket
import io.ktor.websocket.Frame
import io.ktor.websocket.readText
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import ru.ivol.kidtube.games.kirillWorldRoutes
import java.time.Duration

private fun maskKey(k: String) = if (k.isBlank()) "" else "…" + k.takeLast(4)

/** Built-in web server: parent panel, REST API and WebSocket. */
class PanelServer(
    private val context: Context,
    private val store: CollectionStore,
    private val youtube: YouTubeApi,
    private val hub: Hub,
    private val actions: PanelActions,
) {
    private var engine: ApplicationEngine? = null

    /** Settings for the panel: the key itself never leaves the tablet. */
    private fun maskedSettings() = store.data.settings.copy(youtubeApiKey = maskKey(store.data.settings.youtubeApiKey))

    private fun youtubeKeyInfo(): Map<String, Any> {
        val own = store.data.settings.youtubeApiKey
        val builtIn = KidTubeServerService.DEFAULT_API_KEY.isNotBlank()
        return mapOf(
            "set" to (own.isNotBlank() || builtIn),
            "own" to own.isNotBlank(),
            "builtIn" to builtIn,
            "masked" to maskKey(own),
        )
    }

    fun start(port: Int) {
        engine = embeddedServer(CIO, port = port, host = "0.0.0.0") {
            install(WebSockets) { pingPeriod = Duration.ofSeconds(25) }
            install(StatusPages) {
                exception<Throwable> { call, e ->
                    val status = when (e) {
                        is PanelActions.ClientError -> HttpStatusCode.fromValue(e.status)
                        is YouTubeException -> HttpStatusCode.BadGateway
                        else -> HttpStatusCode.InternalServerError
                    }
                    call.json(mapOf("error" to (e.message ?: "Error")), status)
                }
            }

            routing {
                webSocket("/ws") {
                    hub.onConnect(this)
                    try {
                        for (frame in incoming) {
                            if (frame is Frame.Text) {
                                hub.onMessage(this, frame.readText()) { id ->
                                    if (store.markWatched(id)) actions.commit()
                                }
                            }
                        }
                    } finally {
                        hub.onDisconnect(this)
                    }
                }

                get("/api/watch-stats") {
                    val dates = runCatching {
                        val q = call.request.queryParameters
                        val to = java.time.LocalDate.parse(q["to"] ?: java.time.LocalDate.now().toString())
                        val from = java.time.LocalDate.parse(q["from"] ?: to.minusDays(29).toString())
                        require(!to.isBefore(from) && java.time.temporal.ChronoUnit.DAYS.between(from, to) <= 365)
                        from to to
                    }.getOrNull()
                    if (dates == null) {
                        call.json(mapOf("error" to "Invalid dates: period must be at most 366 days"), HttpStatusCode.BadRequest)
                    } else {
                        val report = hub.watchStats.report(dates.first, dates.second, store.shortVideoIds())
                        // Current video status, so it can be hidden right from the stats
                        val status = store.visibleVideos().groupBy { it.videoId }
                            .mapValues { (_, vs) -> if (vs.any { it.status == VideoStatus.BLOCKED }) VideoStatus.BLOCKED else vs.first().status }
                        call.json(report + ("statuses" to status))
                    }
                }

                get("/api/state") {
                    call.json(mapOf(
                        "stats" to store.stats(),
                        "sources" to store.visibleSources(),
                        "settings" to maskedSettings(),
                        "youtubeKey" to youtubeKeyInfo(),
                        "tablet" to hub.playerState,
                        "battery" to hub.batteryInfo(),
                        "session" to hub.sessionInfo(),
                        "quotaUsed" to youtube.quotaUsed,
                        // Lock task with the games app requires device owner; null = kiosk not opened yet
                        "deviceOwner" to ru.ivol.kidtube.KidGames.deviceOwner,
                        "gamesInstalled" to ru.ivol.kidtube.KidGames.installed(store.context),
                    ))
                }

                get("/api/sources") {
                    val available = store.childVideoIds()
                    call.json(store.visibleSources().map { s ->
                        val vids = store.getVideos(sourceId = s.id)
                        s.toJson().jsonObject + ("counts" to mapOf(
                            "total" to vids.size,
                            "approved" to vids.count { it.status == VideoStatus.APPROVED },
                            "pending" to vids.count { it.status == VideoStatus.PENDING },
                            "blocked" to vids.count { it.status == VideoStatus.BLOCKED },
                            "unavailable" to vids.count { it.status == VideoStatus.UNAVAILABLE },
                            "watched" to vids.count { it.videoId in store.data.completedVideos },
                            "showing" to vids.count { it.videoId in available && (s.batchSize == 0 || it.videoId in s.batchVideoIds) },
                        ).toJson())
                    })
                }

                post("/api/sources") {
                    val b = call.body()
                    call.json(actions.addSource(b.s("url"), b.s("category"), b.s("moderation"), b.s("limit")?.toIntOrNull() ?: 0))
                }

                post("/api/sources/batch") {
                    val items = (call.body()["items"] as? kotlinx.serialization.json.JsonArray).orEmpty().mapNotNull { el ->
                        when (el) {
                            is JsonPrimitive -> el.content to "Uncategorized"
                            is JsonObject -> (el.s("url") ?: return@mapNotNull null) to (el.s("category") ?: "Uncategorized")
                            else -> null
                        }
                    }
                    call.json(actions.addBatch(items))
                }

                patch("/api/sources/{id}") {
                    val s = store.findSource(call.parameters["id"].orEmpty())
                        ?: throw PanelActions.ClientError(404, "Source not found")
                    val b = call.body()
                    b.s("batchSize")?.let { raw ->
                        val size = raw.toIntOrNull()
                        if (size == null || size !in CollectionStore.MIN_BATCH..1000)
                            throw PanelActions.ClientError(400, "Batch: from ${CollectionStore.MIN_BATCH} to 1000")
                        if (size != s.batchSize) { s.batchSize = size; s.batchVideoIds.clear() }
                    }
                    b.s("category")?.let { s.category = it.trim() }
                    b.s("title")?.let { s.title = it.trim() }
                    b.s("order")?.toIntOrNull()?.let { s.order = it }
                    b.s("limit")?.let { s.limit = it.toIntOrNull() ?: 0 }
                    b.s("moderation")?.let { s.moderation = if (it == ModerationMode.REVIEW) ModerationMode.REVIEW else ModerationMode.AUTO }
                    b.s("blocked")?.let { s.blocked = it == "true" }
                    actions.commit()
                    call.json(s)
                }

                delete("/api/sources/{id}") {
                    if (!store.removeSource(call.parameters["id"].orEmpty())) throw PanelActions.ClientError(404, "Source not found")
                    actions.commit()
                    call.json(mapOf("ok" to true))
                }

                post("/api/sources/{id}/refresh") {
                    val s = store.findSource(call.parameters["id"].orEmpty())
                        ?: throw PanelActions.ClientError(404, "Source not found")
                    val r = actions.refreshSource(s)
                    actions.commit()
                    call.json(r)
                }

                post("/api/refresh") {
                    call.json(mapOf("results" to actions.refreshAll(), "quotaUsed" to youtube.quotaUsed))
                }

                get("/api/videos") {
                    val q = call.request.queryParameters
                    var list = store.getVideos(q["status"], q["sourceId"])
                    q["q"]?.lowercase()?.let { n -> list = list.filter { it.title.lowercase().contains(n) } }
                    if (q["watched"] == "true") {
                        list = list.filter { it.videoId in store.data.completedVideos }.distinctBy { it.videoId }
                        val offset = q["offset"]?.toIntOrNull()?.coerceAtLeast(0) ?: 0
                        call.json(list.sortedByDescending { store.data.completedVideos[it.videoId] }.drop(offset).take(100))
                    } else call.json(list.sortedByDescending { it.publishedAt.orEmpty() }.take(500))
                }

                // Video origin: sources and playlists containing it (for "Remove completely")
                get("/api/videos/{videoId}/origin") {
                    val id = call.parameters["videoId"].orEmpty()
                    val srcIds = store.data.videos.filter { it.videoId == id }.map { it.sourceId }.toSet()
                    call.json(mapOf(
                        "sources" to store.data.sources.filter { it.id in srcIds }.map { s ->
                            mapOf(
                                "id" to s.id, "title" to s.title, "type" to s.type,
                                "blocked" to s.blocked,
                                "videos" to store.data.videos.count { it.sourceId == s.id },
                            )
                        },
                        "playlists" to store.data.playlists.filter { id in it.videoIds }.map { p ->
                            mapOf("id" to p.id, "title" to p.title, "kind" to p.kind, "videos" to p.videoIds.size)
                        },
                    ))
                }

                post("/api/videos/{videoId}/reset-watched") {
                    val id = call.parameters["videoId"].orEmpty()
                    store.resetWatched(id)
                    actions.commit()
                    call.json(mapOf("ok" to true))
                }

                post("/api/videos/approve-all") {
                    val sourceId = call.body().s("sourceId")
                    val pending = store.getVideos(VideoStatus.PENDING).filter { sourceId == null || it.sourceId == sourceId }
                    pending.forEach { it.status = VideoStatus.APPROVED }
                    actions.commit()
                    call.json(mapOf("approved" to pending.size))
                }

                post("/api/videos/{videoId}/status") {
                    val status = call.body().s("status")
                    if (status !in listOf(VideoStatus.APPROVED, VideoStatus.BLOCKED, VideoStatus.PENDING)) {
                        throw PanelActions.ClientError(400, "Invalid status")
                    }
                    val v = store.setVideoStatus(call.parameters["videoId"].orEmpty(), status!!)
                        ?: throw PanelActions.ClientError(404, "Video not found")
                    actions.commit()
                    call.json(v)
                }

                patch("/api/settings") {
                    val b = call.body()
                    val st = store.data.settings
                    b.s("feedMode")?.let { mode ->
                        if (mode !in listOf("playlist", "random"))
                            throw PanelActions.ClientError(400, "Unknown feed mode")
                        st.feedMode = mode
                    }
                    b.s("dailyLimitMinutes")?.let { st.dailyLimitMinutes = (it.toIntOrNull() ?: 180).coerceIn(1, 1440) }
                    b.s("feedSortOrder")?.takeIf { it == "newest" || it == "oldest" }?.let { st.feedSortOrder = it }
                    b.s("sessionMinutes")?.toIntOrNull()?.takeIf { it in 1..600 }?.let { st.sessionMinutes = it }
                    b.s("switchLockSeconds")?.toIntOrNull()?.let { st.switchLockSeconds = it.coerceIn(0, 3600) }
                    b.s("childLanguage")?.takeIf { it == "ru" || it == "en" }?.let {
                        st.childLanguage = it
                        ru.ivol.kidtube.ui.Tr.lang = it
                    }
                    actions.commit()
                    // The daily limit may have changed: recalculate for the child and the panel right away
                    hub.onSettingsChanged()
                    call.json(maskedSettings())
                }

                // YouTube key: verified with a 1-unit API call before saving; "" removes it
                post("/api/youtube/key") {
                    val key = call.body().s("key")?.trim().orEmpty()
                    if (key.isNotEmpty()) {
                        if (!Regex("^[A-Za-z0-9_\\-]{20,80}$").matches(key)) {
                            throw PanelActions.ClientError(400, "This does not look like an API key: it is one line of letters and digits, usually starting with AIza")
                        }
                        youtube.verifyKey(key)?.let { throw PanelActions.ClientError(400, it) }
                    }
                    store.data.settings.youtubeApiKey = key
                    actions.commit()
                    call.json(mapOf("ok" to true, "youtubeKey" to youtubeKeyInfo()))
                }

                playlistRoutes(store, actions)
                offlineRoutes(actions)

                // Collection backups: list and restore {name}
                get("/api/backups") { call.json(store.listBackups()) }

                // Collection autosave file: panel button and scripts/pull-backup.sh
                get("/api/backup/download") {
                    val bytes = store.autosaveBytes() ?: throw PanelActions.ClientError(404, "Collection is empty")
                    call.response.headers.append(
                        io.ktor.http.HttpHeaders.ContentDisposition,
                        "attachment; filename=\"kidtube-${java.time.LocalDate.now()}.json\"",
                    )
                    call.respondBytes(bytes, ContentType.Application.Json)
                }

                // "Download collection" button: current data without the YouTube key
                get("/api/collection/export") {
                    val bytes = store.exportBytes() ?: throw PanelActions.ClientError(404, "Collection is empty")
                    call.response.headers.append(
                        io.ktor.http.HttpHeaders.ContentDisposition,
                        "attachment; filename=\"kidtube-collection-${java.time.LocalDate.now()}.json\"",
                    )
                    call.respondBytes(bytes, ContentType.Application.Json)
                }

                // Raw backup bytes (including corrupted ones) for repair on the Mac
                get("/api/backups/raw") {
                    val f = store.backupFile(call.request.queryParameters["name"].orEmpty())
                        ?: throw PanelActions.ClientError(404, "Backup not found")
                    call.respondBytes(f.readBytes(), ContentType.Application.OctetStream)
                }

                // Upload a repaired collection as a whole (body = collection JSON)
                post("/api/backups/import") {
                    val text = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                        call.receiveChannel().toInputStream().bufferedReader().readText()
                    }
                    val d = runCatching { store.importJson(text) }.getOrElse {
                        throw PanelActions.ClientError(400, "Invalid collection JSON: ${it.message}")
                    }
                    actions.commit()
                    hub.onSettingsChanged()
                    call.json(mapOf("ok" to true, "sources" to d.sources.size, "videos" to d.videos.size, "playlists" to d.playlists.size))
                }

                post("/api/backups/restore") {
                    val name = call.body().s("name").orEmpty()
                    val d = store.restoreBackup(name) ?: throw PanelActions.ClientError(404, "Backup not found or corrupted")
                    actions.commit()
                    hub.onSettingsChanged()
                    call.json(mapOf("ok" to true, "sources" to d.sources.size, "videos" to d.videos.size, "playlists" to d.playlists.size))
                }

                post("/api/app/shutdown") {
                    // A cross-origin form must not be able to close the tablet app.
                    if (call.request.headers["X-KidTube-Admin"] != "shutdown") {
                        throw PanelActions.ClientError(403, "Shutdown must be confirmed in the parent panel")
                    }
                    call.json(mapOf("ok" to true, "message" to "Closing KidTube. Reopen it on the tablet."))
                    scheduleShutdown()
                }

                // Auto-update: curl --data-binary @app-debug.apk http://<tablet>:8080/api/update
                get("/api/update") { call.json(Updater.status()) }

                post("/api/update/install") { call.json(requestUpdateInstall()) }

                post("/api/update") {
                    val tmp = java.io.File(uploadDir(), "upload-${System.currentTimeMillis()}.apk")
                    kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                        call.receiveChannel().toInputStream().use { input ->
                            tmp.outputStream().use { input.copyTo(it) }
                        }
                    }
                    call.json(acceptUpdate(tmp))
                }

                get("/api/feed") {
                    call.respondText(
                        serverJson.encodeToString(ru.ivol.kidtube.data.Feed.serializer(), store.buildFeed()),
                        ContentType.Application.Json,
                    )
                }

                kirillWorldRoutes(this@PanelServer.context)

                // Panel static files from assets/panel/
                get("/{path...}") {
                    val path = call.parameters.getAll("path")?.joinToString("/").orEmpty().ifEmpty { "index.html" }
                    if (path.contains("..")) return@get call.respondText("No", status = HttpStatusCode.BadRequest)
                    val bytes: ByteArray = readAsset("panel/$path")
                        ?: return@get call.respondText("Not found", status = HttpStatusCode.NotFound)
                    val type = when (path.substringAfterLast('.')) {
                        "html" -> ContentType.Text.Html
                        "js" -> ContentType.Application.JavaScript
                        "css" -> ContentType.Text.CSS
                        "png" -> ContentType.Image.PNG
                        "svg" -> ContentType.Image.SVG
                        else -> ContentType.Application.OctetStream
                    }
                    call.respondBytes(bytes, type)
                }
            }
        }.start(wait = false)
    }

    private fun scheduleShutdown() = ru.ivol.kidtube.AppShutdown.schedule(context)

    private fun uploadDir() = context.cacheDir

    private fun acceptUpdate(tmp: java.io.File) = Updater.accept(context, tmp)
    private fun requestUpdateInstall() = Updater.requestInstall(context)

    /** Panel file from assets; null if missing. Outside Ktor lambdas: `context` is shadowed there. */
    private fun readAsset(path: String): ByteArray? =
        runCatching { context.assets.open(path).use { input -> input.readBytes() } }.getOrNull()

    fun stop() {
        engine?.stop(500, 1500)
        engine = null
        hub.saveForShutdown()
    }

    private suspend fun ApplicationCall.body(): JsonObject =
        runCatching { serverJson.parseToJsonElement(receiveText()) as JsonObject }.getOrNull() ?: JsonObject(emptyMap())

    private fun JsonObject.s(key: String): String? = (this[key] as? JsonPrimitive)?.content

    private suspend fun ApplicationCall.json(value: Any?, status: HttpStatusCode = HttpStatusCode.OK) =
        respondText(value.toJson().toString(), ContentType.Application.Json, status)

    @Suppress("unused")
    private fun unused() = JsonObject(emptyMap()).jsonArray
}
