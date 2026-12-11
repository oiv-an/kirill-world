package ru.ivol.kidtube.server

import android.content.Context
import android.util.Log
import kotlinx.serialization.json.Json
import java.io.File
import java.time.Instant
import java.util.UUID

/**
 * Collection on the tablet (port of server/src/collection.js).
 * File filesDir/collection.json, atomic writes via .tmp.
 * On first start assets/seed-collection.json (the Mac selection) is used.
 */
class CollectionStore(val context: Context) {

    private val file = File(context.filesDir, "collection.json")
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        prettyPrint = true
    }

    var data = CollectionData()
        private set

    private val lock = Any()

    private val bak = File(file.path + ".bak")
    /** The single overwritable autosave: used for recovery and downloaded to the Mac. */
    private val autosave = File(context.filesDir, AUTOSAVE_NAME)
    /** Autosave content fingerprint: sources, playlists with sizes, video count. */
    private val autosaveSig = File(context.filesDir, "$AUTOSAVE_NAME.sig")
    private val backupDir = File(context.filesDir, "collection-backups")

    private fun parse(f: File): CollectionData? = runCatching {
        if (!f.isFile || f.length() == 0L) return null
        json.decodeFromString(CollectionData.serializer(), f.readText())
    }.getOrNull()

    private fun isEmpty(d: CollectionData) = d.sources.isEmpty() && d.videos.isEmpty() && d.playlists.isEmpty()

    fun load() = synchronized(lock) {
        val main = parse(file)
        data = when {
            // Empty collection while a non-empty backup exists means a past failure: restore the backup.
            main != null && isEmpty(main) ->
                recoveryCandidates().firstNotNullOfOrNull { parse(it)?.takeIf { d -> !isEmpty(d) } }
                    ?.also { Log.w(TAG, "collection.json is empty, restored from backup") } ?: main
            main != null -> main
            !file.exists() && !bak.exists() && backupFiles().isEmpty() -> seed()
            else -> {
                // File is corrupted (e.g. power-off on empty battery): do not overwrite with empty data,
                // restore the last intact backup instead.
                Log.e(TAG, "collection.json is corrupted, restoring from backup")
                if (file.exists()) file.copyTo(File(file.path + ".broken-${System.currentTimeMillis()}"), true)
                recoveryCandidates().firstNotNullOfOrNull { parse(it)?.takeIf { d -> !isEmpty(d) } } ?: seed()
            }
        }
        // Batch 0 ("all at once") is no longer allowed; replace it with the default.
        data.sources.forEach { if (it.batchSize < MIN_BATCH) it.batchSize = DEFAULT_BATCH }
        // Old marks were set only when a video ended: migrate without resetting history.
        data.videos.forEach { v -> v.watchedAt?.let { data.completedVideos.putIfAbsent(v.videoId, it) } }
        // After update/restart the kiosk always gets a fresh filtered feed.
        data.version++
        save()
    }

    private fun seed(): CollectionData = runCatching {
        val text = context.assets.open("seed-collection.json").bufferedReader().readText()
        json.decodeFromString(CollectionData.serializer(), text).also {
            Log.i(TAG, "Seed collection loaded: ${it.videos.size} videos")
        }
    }.getOrElse { CollectionData() }

    /** First .bak, then daily copies from newest to oldest, then other collection files. */
    private fun recoveryCandidates(): List<File> =
        listOf(bak, autosave, File(file.path + ".tmp")) + backupFiles() +
            (context.filesDir.listFiles { f -> f.name.startsWith("collection.json.broken-") }.orEmpty()
                .sortedByDescending { it.lastModified() })

    private fun backupFiles(): List<File> =
        backupDir.listFiles { f -> f.name.endsWith(".json") }.orEmpty().sortedByDescending { it.name }

    fun save() = synchronized(lock) {
        val text = json.encodeToString(CollectionData.serializer(), data)
        val tmp = File(file.path + ".tmp")
        // fsync is required: without it a sudden power loss lets rename succeed
        // while the content stays zeroed; that is how the collection was lost on 2026-10-20.
        java.io.FileOutputStream(tmp).use { out ->
            out.write(text.toByteArray())
            out.flush()
            out.fd.sync()
        }
        // The previous intact version goes to .bak; an empty collection never replaces a non-empty backup.
        if (parse(file)?.let { !isEmpty(it) || isEmpty(data) } == true) {
            bak.delete()
            file.renameTo(bak)
        }
        if (!tmp.renameTo(file)) { tmp.copyTo(file, true); tmp.delete() }
        dailyBackup(text)
        writeAutosave(text)
    }

    // Only what the parent adds: sources and playlists (with video counts).
    // Auto-fetched channel videos do not rewrite the file.
    private fun signature(): List<String> =
        data.sources.map { "S:${it.id}" } +
            data.playlists.map { "P:${it.id}:${it.videoIds.size}" }

    /**
     * The autosave is rewritten ONLY when something is added (new source, playlist,
     * playlist videos, new videos) or the file is missing. Views, time and deletions do not touch it,
     * so an accidental deletion will not destroy the copy. Written via .tmp + fsync.
     */
    private fun writeAutosave(text: String) {
        if (isEmpty(data)) return
        val sig = signature()
        if (autosave.isFile && autosave.length() > 0 && autosaveSig.isFile) {
            val old = autosaveSig.readLines()
            val oldSources = old.filter { it.startsWith("S:") }.toSet()
            val oldPlaylists = old.filter { it.startsWith("P:") }
                .associate { it.substringBeforeLast(':') to (it.substringAfterLast(':').toIntOrNull() ?: 0) }
            val added = sig.any { s ->
                if (s.startsWith("S:")) s !in oldSources
                else (s.substringAfterLast(':').toIntOrNull() ?: 0) >
                    (oldPlaylists[s.substringBeforeLast(':')] ?: -1)
            }
            if (!added) return
        }
        runCatching {
            val tmp = File(autosave.path + ".tmp")
            java.io.FileOutputStream(tmp).use { it.write(text.toByteArray()); it.flush(); it.fd.sync() }
            if (!tmp.renameTo(autosave)) { tmp.copyTo(autosave, true); tmp.delete() }
            autosaveSig.writeText(sig.joinToString("\n"))
            Log.i(TAG, "Autosave updated: ${data.sources.size} sources, ${data.playlists.size} playlists")
        }.onFailure { Log.e(TAG, "Autosave not written", it) }
    }

    /** Current collection for the panel "Download collection" button: the YouTube key is stripped. */
    fun exportBytes(): ByteArray? = synchronized(lock) {
        if (isEmpty(data)) return null
        val copy = data.copy(settings = data.settings.copy(youtubeApiKey = ""))
        json.encodeToString(CollectionData.serializer(), copy).toByteArray()
    }

    /** Autosave bytes for download ("Download backup" button, Mac script). Created if missing. */
    fun autosaveBytes(): ByteArray? = synchronized(lock) {
        if (!autosave.isFile || autosave.length() == 0L) {
            writeAutosave(json.encodeToString(CollectionData.serializer(), data))
        }
        autosave.takeIf { it.isFile && it.length() > 0 }?.readBytes()
    }

    /** Daily copy, kept for 14 days. An empty collection is not saved. */
    private fun dailyBackup(text: String) {
        if (isEmpty(data)) return
        runCatching {
            backupDir.mkdirs()
            val f = File(backupDir, "collection-${java.time.LocalDate.now()}.json")
            if (f.exists() && System.currentTimeMillis() - f.lastModified() < 30 * 60_000) return
            java.io.FileOutputStream(f).use { it.write(text.toByteArray()); it.fd.sync() }
            backupFiles().drop(14).forEach { it.delete() }
        }
    }

    /** List of all backups for the panel: name, size, video/playlist counts. */
    fun listBackups(): List<Map<String, Any?>> = synchronized(lock) {
        (listOf(file) + recoveryCandidates()).distinct().filter { it.exists() }.map { f ->
            val d = parse(f)
            mapOf(
                "name" to (if (f.parentFile == backupDir) "collection-backups/${f.name}" else f.name),
                "size" to f.length(),
                "modified" to Instant.ofEpochMilli(f.lastModified()).toString(),
                "valid" to (d != null),
                "sources" to d?.sources?.size,
                "videos" to d?.videos?.size,
                "playlists" to d?.playlists?.size,
            )
        } + mapOf("name" to "seed", "videos" to seed().videos.size, "playlists" to seed().playlists.size, "valid" to true)
    }

    /** Backup file by name from listBackups(), for raw download (repair on the Mac). */
    fun backupFile(name: String): File? = synchronized(lock) {
        (listOf(file) + recoveryCandidates()).find {
            (if (it.parentFile == backupDir) "collection-backups/${it.name}" else it.name) == name
        }?.takeIf { it.isFile }
    }

    /** Upload of a repaired collection from the Mac. The current one goes to .bak via save(). */
    fun importJson(text: String): CollectionData = synchronized(lock) {
        val d = json.decodeFromString(CollectionData.serializer(), text)
        runCatching {
            backupDir.mkdirs()
            file.copyTo(File(backupDir, "before-import-${System.currentTimeMillis()}.json"), true)
        }
        // Files from other tablets / exports have no key: keep this tablet's key.
        if (d.settings.youtubeApiKey.isBlank()) d.settings.youtubeApiKey = data.settings.youtubeApiKey
        data = d
        data.version++
        save()
        data
    }

    /** Restore from a backup by name from listBackups() or "seed". */
    fun restoreBackup(name: String): CollectionData? = synchronized(lock) {
        val restored = if (name == "seed") seed() else {
            val f = (listOf(file) + recoveryCandidates()).find {
                (if (it.parentFile == backupDir) "collection-backups/${it.name}" else it.name) == name
            } ?: return null
            parse(f) ?: return null
        }
        if (restored.settings.youtubeApiKey.isBlank()) restored.settings.youtubeApiKey = data.settings.youtubeApiKey
        data = restored
        data.version++
        save()
        data
    }

    fun bumpVersion(): Int = synchronized(lock) { ++data.version }

    // --- Sources ---

    fun visibleSources(): List<StoredSource> {
        val excluded = shortVideoIds()
        return data.sources.filter { it.type != "video" || it.externalId !in excluded }
    }

    fun findSource(id: String) = data.sources.find { it.id == id }

    fun findSourceByExternal(type: String, externalId: String) =
        data.sources.find { it.type == type && it.externalId == externalId }

    fun addSource(
        type: String,
        externalId: String,
        title: String,
        thumbnail: String? = null,
        category: String = "Uncategorized",
        moderation: String = ModerationMode.AUTO,
        limit: Int = 0,
    ): StoredSource = synchronized(lock) {
        StoredSource(
            id = UUID.randomUUID().toString(),
            type = type,
            externalId = externalId,
            title = title,
            thumbnail = thumbnail,
            category = category,
            moderation = moderation,
            limit = limit,
            order = data.sources.size,
            addedAt = now(),
            // Every new source goes to the child in batches of 10 (0 = "all at once" is not allowed).
            batchSize = DEFAULT_BATCH,
        ).also { data.sources += it }
    }

    fun removeSource(id: String): Boolean = synchronized(lock) {
        val ok = data.sources.removeAll { it.id == id }
        if (ok) data.videos.removeAll { it.sourceId == id }
        ok
    }

    // --- Videos ---

    fun shortVideoIds(): Set<String> = data.videos
        .filter { it.isShort || it.duration in 1..60 }
        .map { it.videoId }.toSet()

    /** Music tracks are hidden from the child even when duplicated in a regular playlist. */
    fun musicVideoIds(): Set<String> = data.playlists
        .filter { it.kind == PlaylistKind.MUSIC }
        .flatMap { it.videoIds }.toSet()

    /** Parent queue: blocks and removed videos cannot be bypassed via a playlist. */
    fun playablePlaylistVideos(playlist: StoredPlaylist): List<StoredVideo> {
        val blockedSources = data.sources.filter { it.blocked }.map { it.id }.toSet()
        val excluded = shortVideoIds() + data.videos.filter {
            it.sourceId in blockedSources || it.status == VideoStatus.BLOCKED ||
                it.status == VideoStatus.UNAVAILABLE || !it.embeddable || it.missing
        }.map { it.videoId }
        val byId = data.videos.associateBy { it.videoId }
        return playlist.videoIds.distinct().filter { it !in excluded }.mapNotNull { byId[it] }
    }

    fun visibleVideos(): List<StoredVideo> {
        val excluded = shortVideoIds()
        return data.videos.filter { it.videoId !in excluded }
    }

    fun getVideos(status: String? = null, sourceId: String? = null): List<StoredVideo> =
        visibleVideos().filter {
            (status == null || it.status == status) && (sourceId == null || it.sourceId == sourceId)
        }

    fun findVideo(videoId: String) = visibleVideos().find { it.videoId == videoId }

    /** One video may be in several sources: update all copies. */
    fun setVideoStatus(videoId: String, status: String): StoredVideo? {
        val all = visibleVideos().filter { it.videoId == videoId }
        all.forEach { it.status = status }
        return all.firstOrNull()
    }

    fun markWatched(videoId: String): Boolean = synchronized(lock) {
        if (videoId in data.completedVideos || videoId in musicVideoIds()) return@synchronized false
        val copies = data.videos.filter { it.videoId == videoId }
        if (copies.isEmpty()) return@synchronized false
        val at = now()
        data.completedVideos[videoId] = at
        data.watchedSeconds.remove(videoId)
        copies.forEach { it.watchedAt = at; it.watchCount += 1 }
        true
    }

    fun resetWatched(videoId: String) = synchronized(lock) {
        data.completedVideos.remove(videoId)
        data.watchedSeconds.remove(videoId)
        data.videos.filter { it.videoId == videoId }.forEach { it.watchedAt = null }
    }

    /** Unique actually played seconds: replays and seeking do not reach 90%. */
    fun recordWatchedRange(videoId: String, from: Int, until: Int, duration: Int): Boolean = synchronized(lock) {
        if (duration <= 0 || videoId in data.completedVideos || videoId in musicVideoIds()) return@synchronized false
        val seconds = data.watchedSeconds.getOrPut(videoId) { mutableSetOf() }
        for (second in from.coerceAtLeast(0) until until.coerceAtMost(duration)) seconds.add(second)
        seconds.size >= kotlin.math.ceil(duration * 0.9).toInt()
    }

    /** A batch stays stable while it still has at least one allowed unwatched video. */
    fun childVideoIds(): Set<String> = synchronized(lock) {
        val blockedSources = data.sources.filter { it.blocked }.map { it.id }.toSet()
        val excluded = shortVideoIds() + musicVideoIds() + data.completedVideos.keys + data.videos.filter {
            it.sourceId in blockedSources || it.status == VideoStatus.BLOCKED ||
                it.status == VideoStatus.UNAVAILABLE || !it.embeddable || it.missing
        }.map { it.videoId }
        val playlistIds = data.playlists.filter { it.active && it.kind != PlaylistKind.MUSIC }.flatMap { it.videoIds }.toSet()
        val playlistOnly = data.settings.feedMode != "random" &&
            data.playlists.any { it.active && it.kind != PlaylistKind.MUSIC }
        var changed = false
        val allowed = mutableSetOf<String>()
        val outsideBatches = mutableSetOf<String>()
        for (source in data.sources.filter { !it.blocked }) {
            val eligible = data.videos.filter {
                it.sourceId == source.id && it.videoId !in excluded &&
                    (if (playlistOnly) it.videoId in playlistIds else it.status == VideoStatus.APPROVED)
            }.let { list ->
                if (data.settings.feedSortOrder == "oldest") list.sortedBy { it.publishedAt.orEmpty() }
                else list.sortedByDescending { it.publishedAt.orEmpty() }
            }.map { it.videoId }.distinct()
            if (source.batchSize <= 0) { allowed.addAll(eligible); continue }
            val remaining = source.batchVideoIds.filter { it in eligible }
            val batch = if (remaining.isEmpty()) eligible.take(source.batchSize) else remaining
            if (batch != source.batchVideoIds) {
                source.batchVideoIds = batch.toMutableList()
                changed = true
            }
            allowed.addAll(batch)
            outsideBatches.addAll(eligible.filter { it !in batch })
        }
        if (changed) save()
        // A duplicate in an unlimited source does not bypass the batch of a limited one.
        // But a video selected in at least one batch is available and counted globally.
        val selected = data.sources.filter { !it.blocked && it.batchSize > 0 }.flatMap { it.batchVideoIds }.toSet()
        allowed - (outsideBatches - selected)
    }

    fun stats(): Stats {
        val visible = visibleVideos()
        val by = visible.groupingBy { it.status }.eachCount()
        return Stats(
            version = data.version,
            sources = visibleSources().size,
            videos = visible.size,
            approved = buildFeed().allVideos.distinctBy { it.videoId }.size,
            pending = by[VideoStatus.PENDING] ?: 0,
            blocked = by[VideoStatus.BLOCKED] ?: 0,
            unavailable = by[VideoStatus.UNAVAILABLE] ?: 0,
        )
    }

    companion object {
        private const val TAG = "CollectionStore"
        const val DEFAULT_BATCH = 10
        const val MIN_BATCH = 1
        const val AUTOSAVE_NAME = "collection-autosave.json"
        fun now(): String = Instant.now().toString()
    }
}
