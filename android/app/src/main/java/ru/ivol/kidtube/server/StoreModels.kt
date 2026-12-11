package ru.ivol.kidtube.server

import kotlinx.serialization.Serializable

/**
 * Collection models on the tablet. Fields match server/data/collection.json
 * so the old collection from the Mac can be loaded as is.
 */
object VideoStatus {
    const val APPROVED = "approved"
    const val PENDING = "pending"
    const val BLOCKED = "blocked"
    const val UNAVAILABLE = "unavailable"
}

object ModerationMode {
    const val AUTO = "auto"
    const val REVIEW = "review"
}

@Serializable
data class StoredSource(
    val id: String,
    val type: String,
    val externalId: String,
    var title: String,
    var thumbnail: String? = null,
    var category: String = "Uncategorized",
    var moderation: String = ModerationMode.AUTO,
    var limit: Int = 0,
    var order: Int = 0,
    val addedAt: String? = null,
    var lastSyncAt: String? = null,
    var lastError: String? = null,
    /** Parent blocked the whole source: its videos do not get into the feed. */
    var blocked: Boolean = false,
    /** Batch size in the child feed; 0 = all unwatched. Not a YouTube import limit. */
    var batchSize: Int = 0,
    var batchVideoIds: MutableList<String> = mutableListOf(),
)

@Serializable
data class StoredVideo(
    val videoId: String,
    val sourceId: String,
    var title: String,
    var channelTitle: String? = null,
    var thumbnail: String? = null,
    var duration: Int = 0,
    var publishedAt: String? = null,
    var embeddable: Boolean = true,
    var isLive: Boolean = false,
    var isShort: Boolean = false,
    var status: String = VideoStatus.APPROVED,
    val addedAt: String? = null,
    var watchedAt: String? = null,
    var watchCount: Int = 0,
    var missing: Boolean = false,
)

@Serializable
data class StoredSettings(
    var dailyLimitMinutes: Int = 180,
    var feedSortOrder: String = "newest",
    /** Switch lock after picking a video, seconds (0 = no lock). */
    var switchLockSeconds: Int = 60,
    /** Default session length, minutes. */
    var sessionMinutes: Int = 30,
    /** YouTube Data API key; empty = built-in key is used. */
    var youtubeApiKey: String = "",
    /** random = whole allowed catalog, playlist = regular feed. */
    var feedMode: String = "playlist",
    /** Child screen language: "ru" or "en". */
    var childLanguage: String = "ru",
)

@Serializable
data class CollectionData(
    var version: Int = 1,
    val sources: MutableList<StoredSource> = mutableListOf(),
    var videos: MutableList<StoredVideo> = mutableListOf(),
    var settings: StoredSettings = StoredSettings(),
    /** Parent playlists. If at least one is active, the child sees only active ones. */
    var playlists: MutableList<StoredPlaylist> = mutableListOf(),
    /** Shared registry by YouTube ID: survives source removal/re-import. */
    val completedVideos: MutableMap<String, String> = mutableMapOf(),
    val watchedSeconds: MutableMap<String, MutableSet<Int>> = mutableMapOf(),
)

object PlaylistKind {
    const val VIDEO = "video"
    const val MUSIC = "music"
}

@Serializable
data class StoredPlaylist(
    val id: String,
    var title: String,
    /** Videos in the parent-defined order. */
    var videoIds: MutableList<String> = mutableListOf(),
    /** Show to the child now (video playlists only). */
    var active: Boolean = false,
    var order: Int = 0,
    /** Music is started only by the parent and does not use watch time. */
    var kind: String = PlaylistKind.VIDEO,
)

@Serializable
data class MergeResult(
    val added: Int = 0,
    val updated: Int = 0,
    val removed: Int = 0,
    val pending: Int = 0,
    val skipped: Boolean = false,
    val error: String? = null,
)

@Serializable
data class Stats(
    val version: Int,
    val sources: Int,
    val videos: Int,
    val approved: Int,
    val pending: Int,
    val blocked: Int,
    val unavailable: Int,
)
