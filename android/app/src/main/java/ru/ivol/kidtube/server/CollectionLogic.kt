package ru.ivol.kidtube.server

import ru.ivol.kidtube.data.Feed
import ru.ivol.kidtube.data.FeedGroup
import ru.ivol.kidtube.data.FeedSettings
import ru.ivol.kidtube.data.FeedVideo

/** First 14 videos from the "Which 14 videos to add first" list: group on top. */
private val START_HERE_VIDEO_IDS = listOf(
    "Z0VFyN7NO2Q", "q5hIOZRxETY", "NJydOittdSA", "y9SWPRlKFng", "MDhfKlbkzs4",
    "RY5rXMKrvX4", "GJAXxengF6o", "y1lqsCbawzs", "4BpvBFhAPSk", "k2zVcgQYmww",
    "TIWGMjBG_Bs", "V2xznUPDhmo", "xkYved-ucGg", "YMyVcc6UEzs",
)

/**
 * Merges fresh source data. Parent decisions survive resync:
 * blocked stays blocked, approved does not fall back to pending.
 */
fun CollectionStore.mergeSourceVideos(sourceId: String, fresh: List<FreshVideo>): MergeResult {
    val source = findSource(sourceId) ?: return MergeResult()
    val freshIds = fresh.map { it.videoId }.toSet()
    val existing = data.videos.filter { it.sourceId == sourceId }.associateBy { it.videoId }

    var added = 0
    var updated = 0
    var pending = 0

    for (f in fresh) {
        val prev = existing[f.videoId]
        val unavailable = !f.embeddable
        if (prev != null) {
            prev.title = f.title
            prev.thumbnail = f.thumbnail
            prev.duration = f.duration
            prev.publishedAt = f.publishedAt
            prev.embeddable = f.embeddable
            prev.isLive = f.isLive
            prev.isShort = f.isShort
            prev.missing = false
            if (unavailable) {
                prev.status = VideoStatus.UNAVAILABLE
            } else if (prev.status == VideoStatus.UNAVAILABLE) {
                prev.status = if (source.moderation == ModerationMode.REVIEW) VideoStatus.PENDING else VideoStatus.APPROVED
            }
            updated++
        } else {
            val status = when {
                unavailable -> VideoStatus.UNAVAILABLE
                source.moderation == ModerationMode.REVIEW -> VideoStatus.PENDING.also { pending++ }
                else -> VideoStatus.APPROVED
            }
            data.videos += StoredVideo(
                videoId = f.videoId,
                sourceId = sourceId,
                title = f.title,
                channelTitle = f.channelTitle,
                thumbnail = f.thumbnail,
                duration = f.duration,
                publishedAt = f.publishedAt,
                embeddable = f.embeddable,
                isLive = f.isLive,
                isShort = f.isShort,
                status = status,
                addedAt = CollectionStore.now(),
            )
            added++
        }
    }

    var removed = 0
    for ((id, v) in existing) {
        if (id !in freshIds) {
            v.status = VideoStatus.UNAVAILABLE
            v.missing = true
            removed++
        }
    }

    source.lastSyncAt = CollectionStore.now()
    source.lastError = null
    return MergeResult(added, updated, removed, pending)
}

/** Feed for the kiosk: offline cartoons (local files) always come first. */
fun CollectionStore.buildFeed(): Feed {
    val feed = buildOnlineFeed()
    val offline = OfflineLibrary.feedGroup(KidTubeServerService.PORT) ?: return feed
    return feed.copy(groups = listOf(offline) + feed.groups)
}

/**
 * YouTube part of the feed.
 * If there are active parent playlists, only they are used, in the parent's order.
 * Otherwise all approved videos by category, "Start here" first.
 */
private fun CollectionStore.buildOnlineFeed(): Feed {
    val allowedIds = childVideoIds()
    // Videos from a blocked source are shown nowhere (even if present in another)
    val blockedSourceIds = data.sources.filter { it.blocked }.map { it.id }.toSet()
    val blockedVideoIds = data.videos.filter { it.sourceId in blockedSourceIds }.map { it.videoId }.toSet() +
        shortVideoIds() + musicVideoIds() + data.videos.filter { it.videoId !in allowedIds }.map { it.videoId }
    if (data.settings.feedMode == "random") {
        val sourceIds = data.sources.map { it.id }.toSet()
        // Blocking a single video also applies to all its duplicates.
        val excludedIds = blockedVideoIds + data.videos
            .filter { it.status == VideoStatus.BLOCKED || it.status == VideoStatus.UNAVAILABLE }
            .map { it.videoId }
        val videos = data.videos.filter {
            it.sourceId in sourceIds && it.videoId !in excludedIds &&
                it.status == VideoStatus.APPROVED && it.embeddable && !it.missing
        }.distinctBy { it.videoId }.map {
            FeedVideo(it.videoId, it.title, it.thumbnail.orEmpty(), it.duration, it.watchedAt != null,
                group = it.channelTitle?.takeIf { t -> t.isNotBlank() } ?: it.sourceId)
        }
        // The kiosk shuffles order on open, not the server on every sync.
        return Feed(
            version = data.version,
            settings = FeedSettings(data.settings.dailyLimitMinutes, data.settings.feedSortOrder,
                data.settings.switchLockSeconds, feedMode = "random"),
            groups = if (videos.isEmpty()) emptyList() else listOf(
                FeedGroup("random", "Random — all videos", "Random", videos.first().thumbnail, videos)
            ),
        )
    }
    val active = data.playlists.filter { it.active && it.kind != PlaylistKind.MUSIC }.sortedBy { it.order }
    if (active.isNotEmpty()) {
        val byId = data.videos.associateBy { it.videoId }
        val groups = active.mapNotNull { p ->
            val videos = p.videoIds.mapNotNull { id ->
                if (id in blockedVideoIds) return@mapNotNull null
                val v = byId[id] ?: return@mapNotNull null
                // Added by the parent: show even unapproved, but not hidden/removed
                if (v.status == VideoStatus.BLOCKED || v.status == VideoStatus.UNAVAILABLE) return@mapNotNull null
                FeedVideo(v.videoId, v.title, v.thumbnail.orEmpty(), v.duration, v.watchedAt != null)
            }.distinctBy { it.videoId }
            if (videos.isEmpty()) null
            else FeedGroup("pl:${p.id}", p.title, p.title, videos.first().thumbnail, videos)
        }
        return Feed(
            version = data.version,
            settings = FeedSettings(data.settings.dailyLimitMinutes, data.settings.feedSortOrder, data.settings.switchLockSeconds),
            groups = groups,
        )
    }

    val sources = data.sources.associateBy { it.id }
    val categoryOrder = data.sources.sortedBy { it.order }.map { it.category.ifBlank { "Uncategorized" } }.distinct()

    data class Item(val video: FeedVideo, val order: Int, val published: String)

    val byCategory = linkedMapOf<String, MutableList<Item>>()
    for (v in data.videos) {
        if (v.status != VideoStatus.APPROVED) continue
        if (v.videoId in blockedVideoIds) continue
        val s = sources[v.sourceId] ?: continue
        val cat = s.category.ifBlank { "Uncategorized" }
        byCategory.getOrPut(cat) { mutableListOf() } += Item(
            FeedVideo(
                videoId = v.videoId,
                title = v.title,
                thumbnail = v.thumbnail.orEmpty(),
                duration = v.duration,
                watched = v.watchedAt != null,
            ),
            s.order,
            v.publishedAt.orEmpty(),
        )
    }

    val oldestFirst = data.settings.feedSortOrder == "oldest"
    val groups = categoryOrder.filter { it in byCategory }.map { cat ->
        val videos = byCategory.getValue(cat)
            .sortedWith(
                compareBy<Item> { it.order }.then(
                    if (oldestFirst) compareBy { it.published } else compareByDescending { it.published }
                )
            )
            .map { it.video }
        FeedGroup(sourceId = cat, title = cat, category = cat, thumbnail = videos.firstOrNull()?.thumbnail, videos = videos)
    }.toMutableList()

    val approved = groups.flatMap { it.videos }.associateBy { it.videoId }
    val startHere = START_HERE_VIDEO_IDS.mapNotNull { approved[it] }
    if (startHere.isNotEmpty()) {
        groups.add(
            0,
            FeedGroup("start-here", "Start here", "Start here", startHere.first().thumbnail, startHere),
        )
    }

    return Feed(
        version = data.version,
        settings = FeedSettings(data.settings.dailyLimitMinutes, data.settings.feedSortOrder, data.settings.switchLockSeconds),
        groups = groups,
    )
}
