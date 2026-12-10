package ru.ivol.kidtube.server

import android.content.Context
import android.os.StatFs
import android.util.Log
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import ru.ivol.kidtube.data.FeedGroup
import ru.ivol.kidtube.data.FeedVideo
import java.io.File
import java.util.UUID

/**
 * Offline cartoons: mp4 files stored on the tablet, playable without internet.
 * The Mac worker (scripts/offline-worker.mjs) takes items from [queue], downloads them
 * with yt-dlp and uploads the result here.
 */
object OfflineLibrary {
    private const val TAG = "OfflineLibrary"
    /** Feed video IDs of local files start with this prefix; player.html relies on it. */
    const val ID_PREFIX = "off_"
    const val GROUP_ID = "offline"
    private val KEY = Regex("^[A-Za-z0-9_-]{1,64}$")

    @Serializable
    data class Video(
        val key: String,
        var title: String,
        var duration: Int = 0,
        var size: Long = 0,
        val addedAt: String = CollectionStore.now(),
        var hasThumb: Boolean = false,
    )

    @Serializable
    data class QueueItem(
        val id: String,
        val url: String,
        var title: String = "",
        /** queued | downloading | uploading | done | error */
        var status: String = "queued",
        var progress: Int = 0,
        var error: String? = null,
        val addedAt: String = CollectionStore.now(),
    )

    @Serializable
    private data class Index(
        val videos: MutableList<Video> = mutableListOf(),
        val queue: MutableList<QueueItem> = mutableListOf(),
    )

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val lock = Any()
    private lateinit var dir: File
    private var index = Index()
    @Volatile var workerSeenAt = 0L
        private set

    fun init(context: Context) = synchronized(lock) {
        if (::dir.isInitialized) return@synchronized
        dir = (context.getExternalFilesDir("offline") ?: File(context.filesDir, "offline")).apply { mkdirs() }
        index = runCatching { json.decodeFromString(Index.serializer(), File(dir, "index.json").readText()) }
            .getOrElse { Index() }
        // Drop entries whose file disappeared; interrupted transfers go back to the queue.
        index.videos.removeAll { !videoFile(it.key).isFile }
        index.queue.filter { it.status == "downloading" || it.status == "uploading" }.forEach { it.status = "queued"; it.progress = 0 }
        dir.listFiles()?.filter { it.name.endsWith(".part") }?.forEach { it.delete() }
        save()
    }

    private fun save() {
        val f = File(dir, "index.json")
        val tmp = File(dir, "index.json.tmp")
        runCatching {
            tmp.writeText(json.encodeToString(Index.serializer(), index))
            tmp.renameTo(f)
        }.onFailure { Log.e(TAG, "Index save failed", it) }
    }

    // Diagnostic ring buffer: player JS + server video requests. Read via GET /api/debug/log.
    private val debugLines = java.util.ArrayDeque<String>()
    fun debug(line: String) = synchronized(debugLines) {
        debugLines.addLast("${java.time.LocalTime.now().withNano(0)} $line")
        while (debugLines.size > 400) debugLines.removeFirst()
    }
    fun debugDump(): String = synchronized(debugLines) { debugLines.joinToString("\n") }

    fun validKey(key: String?) = key != null && KEY.matches(key)
    fun videoFile(key: String) = File(dir, "$key.mp4")
    fun thumbFile(key: String) = File(dir, "$key.jpg")

    fun videos(): List<Video> = synchronized(lock) { index.videos.sortedByDescending { it.addedAt } }
    fun queue(): List<QueueItem> = synchronized(lock) { index.queue.toList() }

    fun freeBytes(): Long = runCatching { StatFs(dir.path).availableBytes }.getOrDefault(0L)

    fun markWorkerSeen() { workerSeenAt = System.currentTimeMillis() }

    fun enqueue(url: String, title: String?): QueueItem = synchronized(lock) {
        index.queue.find { it.url == url && it.status != "done" && it.status != "error" }?.let { return@synchronized it }
        index.queue.removeAll { it.url == url }
        val item = QueueItem(UUID.randomUUID().toString().take(8), url, title.orEmpty())
        index.queue += item
        save()
        item
    }

    fun updateQueue(id: String, status: String?, progress: Int?, error: String?, title: String?): QueueItem? = synchronized(lock) {
        val item = index.queue.find { it.id == id } ?: return@synchronized null
        status?.let { item.status = it }
        progress?.let { item.progress = it.coerceIn(0, 100) }
        if (status != null) item.error = error
        title?.takeIf { it.isNotBlank() }?.let { item.title = it }
        // Progress ticks only change memory; status changes are persisted.
        if (status != null) save()
        item
    }

    fun removeQueue(id: String) = synchronized(lock) {
        index.queue.removeAll { it.id == id }.also { if (it) save() }
    }

    fun clearFinishedQueue() = synchronized(lock) {
        index.queue.removeAll { it.status == "done" }
        save()
    }

    /** Stream the uploaded body into a .part file, then publish it atomically. */
    fun accept(key: String, title: String, duration: Int, queueId: String?, write: (File) -> Unit): Video {
        val part = File(dir, "$key.mp4.part")
        try {
            write(part)
            if (part.length() < 1024) throw IllegalStateException("Uploaded file is empty")
            val target = videoFile(key)
            target.delete()
            if (!part.renameTo(target)) throw IllegalStateException("Could not store the file")
        } finally {
            part.delete()
        }
        return synchronized(lock) {
            index.videos.removeAll { it.key == key }
            val v = Video(key, title.ifBlank { key }, duration, videoFile(key).length(), hasThumb = thumbFile(key).isFile)
            index.videos += v
            queueId?.let { id -> index.queue.find { it.id == id }?.let { it.status = "done"; it.progress = 100; it.error = null } }
            save()
            v
        }
    }

    fun acceptThumb(key: String, write: (File) -> Unit) {
        val part = File(dir, "$key.jpg.part")
        write(part)
        thumbFile(key).delete()
        part.renameTo(thumbFile(key))
        synchronized(lock) {
            index.videos.find { it.key == key }?.hasThumb = true
            save()
        }
    }

    fun delete(key: String): Boolean = synchronized(lock) {
        val removed = index.videos.removeAll { it.key == key }
        videoFile(key).delete()
        thumbFile(key).delete()
        save()
        removed
    }

    /** Group shown first in the child feed. Local URLs work without internet. */
    fun feedGroup(port: Int): FeedGroup? {
        if (!::dir.isInitialized) return null
        val list = videos()
        if (list.isEmpty()) return null
        val videos = list.map {
            FeedVideo(
                videoId = ID_PREFIX + it.key,
                title = it.title,
                thumbnail = if (it.hasThumb) "http://127.0.0.1:$port/api/offline/${it.key}/thumb" else "",
                duration = it.duration,
                group = GROUP_ID,
            )
        }
        return FeedGroup(GROUP_ID, "📥 Offline cartoons", "Offline", videos.first().thumbnail, videos)
    }
}
