package ru.ivol.kidtube.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Video in the child feed. Only parent-approved. */
@Serializable
data class FeedVideo(
    val videoId: String,
    val title: String,
    val thumbnail: String = "",
    val duration: Int = 0,
    val watched: Boolean = false,
    /** Channel (or source), so random mode never puts two videos of one channel in a row. */
    val group: String = "",
)

/** Video group: usually one channel or playlist. */
@Serializable
data class FeedGroup(
    val sourceId: String,
    val title: String,
    val category: String = "",
    val thumbnail: String? = null,
    val videos: List<FeedVideo> = emptyList(),
)

@Serializable
data class FeedSettings(
    val dailyLimitMinutes: Int = 0,
    val feedSortOrder: String = "newest",
    /** After picking a video the child cannot switch for N seconds. 0 = no lock. */
    val switchLockSeconds: Int = 60,
    val feedMode: String = "playlist",
)

/** The whole feed as sent by the server. */
@Serializable
data class Feed(
    val version: Int = 0,
    val settings: FeedSettings = FeedSettings(),
    val groups: List<FeedGroup> = emptyList(),
) {
    /** Flat list of all videos, needed for next/previous. */
    val allVideos: List<FeedVideo>
        get() = groups.flatMap { it.videos }

    fun findVideo(videoId: String): FeedVideo? =
        groups.firstNotNullOfOrNull { group ->
            group.videos.find { it.videoId == videoId }
        }
}

/** Player state the tablet sends to the Mac. */
enum class PlayerStatus(val wire: String) {
    IDLE("idle"),
    PLAYING("playing"),
    PAUSED("paused"),
    BUFFERING("buffering"),
    ENDED("ended"),
    ERROR("error"),
}

// --- Messages from the server ---

@Serializable
data class ServerMessage(
    val type: String,
    val feed: Feed? = null,
    val videoId: String? = null,
    val title: String? = null,
    val volume: Int? = null,
    val position: Int? = null,
    val message: String? = null,
    // session.state
    val globalTimer: Boolean? = null,
    val active: Boolean? = null,
    val unlimited: Boolean? = null,
    val remaining: Int? = null,
    val paused: Boolean? = null,
    val dayExhausted: Boolean? = null,
    val childExtensionSeconds: Int? = null,
    val childExtensionsLeft: Int? = null,
    val resume: Boolean? = null,
    val musicActive: Boolean? = null,
    val playlistId: String? = null,
    val musicTitle: String? = null,
)

// --- Messages to the server ---

@Serializable
data class HelloMessage(
    val type: String = "hello",
    val role: String = "tablet",
    val deviceName: String,
    val version: Int,
)

@Serializable
data class PlayerStateMessage(
    val type: String = "player.state",
    val status: String,
    val musicActive: Boolean = false,
    val videoId: String? = null,
    val title: String? = null,
    val position: Int = 0,
    val duration: Int = 0,
    val volume: Int = 100,
)

/** Kiosk on screen or minimized, for the panel "Open/Minimize" button. */
@Serializable
data class AppVisibilityMessage(
    val type: String = "app.visibility",
    val visible: Boolean,
)

@Serializable
data class FeedSelectedMessage(
    val type: String = "feed.selected",
    val videoId: String,
    val title: String,
)

@Serializable
data class WatchProgressMessage(
    val type: String = "watch.progress",
    val videoId: String,
    val position: Int,
    val completed: Boolean,
)

@Serializable
data class ErrorMessage(
    val type: String = "error",
    val message: String,
    @SerialName("videoId") val videoId: String? = null,
)
