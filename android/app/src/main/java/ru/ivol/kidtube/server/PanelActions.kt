package ru.ivol.kidtube.server

import android.util.Log

/**
 * Panel operations on the collection (port of handlers from server/src/index.js).
 * Kept separate from HTTP so routing stays thin.
 */
class PanelActions(
    private val store: CollectionStore,
    private val youtube: YouTubeApi,
    private val hub: Hub,
) {
    class ClientError(val status: Int, message: String) : Exception(message)

    /** Saves the collection and broadcasts changes. */
    fun commit() {
        store.bumpVersion()
        store.save()
        hub.broadcastCollection()
    }

    suspend fun addSource(url: String?, category: String?, moderation: String?, limit: Int): Map<String, Any?> {
        val parsed = YouTubeUrl.parse(url) ?: throw ClientError(400, "Could not recognize the YouTube link")

        var type = parsed.type
        var externalId = parsed.id.orEmpty()
        if (type == "handle") {
            externalId = youtube.resolveChannelId(parsed.handle.orEmpty())
            type = "channel"
        }

        store.findSourceByExternal(type, externalId)?.let {
            throw ClientError(409, "Already added: ${it.title}")
        }

        val (videos, info) = youtube.expandSource(type, externalId, limit)
        val source = store.addSource(
            type = type,
            externalId = externalId,
            title = info?.title ?: videos.firstOrNull()?.title ?: "$type $externalId",
            thumbnail = info?.thumbnail ?: videos.firstOrNull()?.thumbnail,
            category = category?.trim().takeUnless { it.isNullOrEmpty() } ?: "Uncategorized",
            moderation = if (moderation == ModerationMode.REVIEW) ModerationMode.REVIEW else ModerationMode.AUTO,
            limit = limit,
        )
        val result = store.mergeSourceVideos(source.id, videos)
        commit()

        val notEmbeddable = videos.count { !it.embeddable }
        return mapOf(
            "source" to source,
            "result" to result,
            "warnings" to if (notEmbeddable > 0) listOf("$notEmbeddable videos do not allow embedding and are unavailable") else emptyList(),
        )
    }

    /** One-time import of the whole list; the collection is not changed until requests finish. */
    suspend fun importToPlaylist(playlistId: String, url: String, atTop: Boolean): Map<String, Any?> {
        val parsed = YouTubeUrl.parse(url) ?: throw ClientError(400, "A YouTube video, channel or playlist link is required")
        val type = if (parsed.type == "handle") "channel" else parsed.type
        val id = if (parsed.type == "handle") youtube.resolveChannelId(parsed.handle.orEmpty()) else parsed.id.orEmpty()
        val (fresh, info) = youtube.expandSource(type, id, 0)
        // Re-check after the network call: the playlist may have been deleted during loading.
        val playlist = store.data.playlists.find { it.id == playlistId }
            ?: throw ClientError(404, "Playlist was deleted during loading")
        val excluded = store.shortVideoIds()
        // Music takes only long mixes (30+ minutes); short tracks are dropped.
        val minMusic = if (playlist.kind == PlaylistKind.MUSIC) MUSIC_MIN_SECONDS else 0
        val videos = fresh.distinctBy { it.videoId }.filter {
            !it.isShort && it.duration !in 1..60 && it.videoId !in excluded && it.duration >= minMusic
        }
        val existing = store.data.videos.map { it.videoId }.toHashSet()
        val newVideos = videos.filter { it.videoId !in existing }
        val known = playlist.videoIds.toHashSet()
        val addedIds = videos.map { it.videoId }.filter { it !in known }
        // Hide music IDs first, then publish new entries.
        if (atTop) playlist.videoIds.addAll(0, addedIds) else playlist.videoIds.addAll(addedIds)
        if (newVideos.isNotEmpty()) {
            // Legacy external key kept for compatibility with existing collections.
            val source = store.findSourceByExternal("video", "batch:\u041c\u043e\u0438 \u043f\u043b\u0435\u0439\u043b\u0438\u0441\u0442\u044b")
                ?: store.addSource("video", "batch:\u041c\u043e\u0438 \u043f\u043b\u0435\u0439\u043b\u0438\u0441\u0442\u044b", "My playlists", category = "My playlists")
            for (v in newVideos) {
                store.data.videos += StoredVideo(
                    videoId = v.videoId, sourceId = source.id, title = v.title,
                    channelTitle = v.channelTitle, thumbnail = v.thumbnail, duration = v.duration,
                    publishedAt = v.publishedAt, embeddable = v.embeddable, isLive = v.isLive,
                    isShort = v.isShort, status = if (v.embeddable) VideoStatus.APPROVED else VideoStatus.UNAVAILABLE,
                    addedAt = CollectionStore.now(),
                )
            }
            if (source.thumbnail == null) source.thumbnail = newVideos.first().thumbnail
        }
        commit()
        return mapOf(
            "sourceTitle" to (info?.title ?: fresh.firstOrNull()?.title ?: url),
            "added" to addedIds.size,
            "duplicates" to (videos.size - addedIds.size),
            "skippedShorts" to (fresh.distinctBy { it.videoId }.size - videos.size),
        )
    }

    companion object {
        const val MUSIC_MIN_SECONDS = 30 * 60
    }

    /** Link batch: videos are grouped by category into container sources batch:<category>. */
    suspend fun addBatch(items: List<Pair<String, String>>): Map<String, Any?> {
        if (items.isEmpty()) throw ClientError(400, "Empty list")
        val byCategory = linkedMapOf<String, MutableList<String>>()
        val failed = mutableListOf<Map<String, String>>()

        for ((url, category) in items) {
            val p = YouTubeUrl.parse(url)
            if (p == null || p.type != "video") {
                failed += mapOf("url" to url, "reason" to "not recognized as a single video")
                continue
            }
            byCategory.getOrPut(category) { mutableListOf() } += p.id!!
        }

        val results = mutableListOf<Map<String, Any>>()
        for ((category, ids) in byCategory) {
            val source = store.findSourceByExternal("video", "batch:$category")
                ?: store.addSource("video", "batch:$category", category, category = category)
            val fresh = ids.filter { store.findVideo(it) == null }
            if (fresh.isEmpty()) {
                results += mapOf("category" to category, "added" to 0, "skipped" to ids.size)
                continue
            }
            val videos = youtube.getVideos(fresh)
            val current = store.getVideos(sourceId = source.id).map {
                FreshVideo(it.videoId, it.title, it.channelTitle, it.publishedAt, it.thumbnail.orEmpty(),
                    it.duration, it.embeddable, it.isLive, it.isShort)
            }
            val merged = store.mergeSourceVideos(source.id, current + videos)
            if (source.thumbnail == null) source.thumbnail = videos.firstOrNull()?.thumbnail
            results += mapOf(
                "category" to category,
                "added" to merged.added,
                "skipped" to ids.size - fresh.size,
                "notEmbeddable" to videos.count { !it.embeddable },
                "notFound" to fresh.size - videos.size,
            )
        }
        commit()
        return mapOf("results" to results, "failed" to failed, "total" to items.size, "quotaUsed" to youtube.quotaUsed)
    }

    /** Refreshes a source; does not throw, so one broken source does not break the others. */
    suspend fun refreshSource(source: StoredSource): MergeResult {
        if (source.type == "video" && source.externalId.startsWith("batch:")) {
            source.lastError = null
            return MergeResult(skipped = true)
        }
        return try {
            // Known videos come from the local cache; only new IDs cost a details request.
            val cache = store.data.videos.filter { it.sourceId == source.id && !it.missing }.associateBy { it.videoId }
            val videos = youtube.expandSourceCached(source.type, source.externalId, source.limit) { id ->
                cache[id]?.let {
                    FreshVideo(it.videoId, it.title, it.channelTitle, it.publishedAt, it.thumbnail.orEmpty(),
                        it.duration, it.embeddable, it.isLive, it.isShort)
                }
            }
            store.mergeSourceVideos(source.id, videos)
        } catch (e: Exception) {
            source.lastError = e.message
            source.lastSyncAt = CollectionStore.now()
            Log.w("PanelActions", "Failed to refresh \"${source.title}\": ${e.message}")
            MergeResult(error = e.message)
        }
    }

    suspend fun refreshAll(): List<Map<String, Any?>> {
        val out = store.data.sources.toList().map { s ->
            val r = refreshSource(s)
            mapOf("source" to s.title, "added" to r.added, "removed" to r.removed, "skipped" to r.skipped, "error" to r.error)
        }
        commit()
        return out
    }

    /** Scheduled refresh: commit only if something changed. */
    suspend fun scheduledRefresh() {
        var changed = false
        for (s in store.data.sources.toList()) {
            val r = refreshSource(s)
            if (r.added > 0 || r.removed > 0) changed = true
        }
        if (changed) commit() else store.save()
    }
}
