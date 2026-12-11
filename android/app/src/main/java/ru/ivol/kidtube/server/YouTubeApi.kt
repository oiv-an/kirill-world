package ru.ivol.kidtube.server

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

class YouTubeException(message: String) : Exception(message)

/** Video as returned by the API (before merging into the collection). */
data class FreshVideo(
    val videoId: String,
    val title: String,
    val channelTitle: String?,
    val publishedAt: String?,
    val thumbnail: String,
    val duration: Int,
    val embeddable: Boolean,
    val isLive: Boolean,
    val isShort: Boolean,
)

data class SourceInfo(val title: String?, val thumbnail: String?)

/**
 * YouTube Data API v3 client (port of server/src/youtube-api.js).
 * Channels are expanded via the uploads playlist: 1 quota unit per 50 videos
 * instead of 100 units for search.list.
 */
class YouTubeApi(private val apiKeyProvider: () -> String) {

    var quotaUsed = 0
        private set

    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    private val json = Json { ignoreUnknownKeys = true }

    private suspend fun request(endpoint: String, params: Map<String, String?>, cost: Int = 1): JsonObject =
        withContext(Dispatchers.IO) {
            val key = apiKeyProvider()
            if (key.isBlank()) throw YouTubeException("YouTube API key is not set (Settings)")

            val url = "https://www.googleapis.com/youtube/v3/$endpoint".toHttpUrl().newBuilder().apply {
                params.forEach { (k, v) -> if (!v.isNullOrEmpty()) addQueryParameter(k, v) }
                addQueryParameter("key", key)
            }.build()

            http.newCall(Request.Builder().url(url).build()).execute().use { res ->
                quotaUsed += cost
                val body = res.body?.string().orEmpty()
                if (!res.isSuccessful) {
                    val err = runCatching { json.parseToJsonElement(body).jsonObject["error"]?.jsonObject }.getOrNull()
                    val reason = err?.get("errors")?.jsonArray?.firstOrNull()?.jsonObject?.str("reason")
                    if (reason == "quotaExceeded") {
                        throw YouTubeException("Daily YouTube API quota exhausted. Refresh will continue tomorrow.")
                    }
                    throw YouTubeException("YouTube API: ${err?.str("message") ?: "HTTP ${res.code}"}")
                }
                json.parseToJsonElement(body).jsonObject
            }
        }

    /** Checks a key with a cheap videos.list call (1 unit). Returns null when OK, else an error text. */
    suspend fun verifyKey(key: String): String? = withContext(Dispatchers.IO) {
        if (key.isBlank()) return@withContext "The key is empty"
        val url = "https://www.googleapis.com/youtube/v3/videos".toHttpUrl().newBuilder()
            .addQueryParameter("part", "id")
            .addQueryParameter("id", "dQw4w9WgXcQ")
            .addQueryParameter("key", key)
            .build()
        runCatching {
            http.newCall(Request.Builder().url(url).build()).execute().use { res ->
                if (res.isSuccessful) return@use null
                val body = res.body?.string().orEmpty()
                val err = runCatching { json.parseToJsonElement(body).jsonObject["error"]?.jsonObject }.getOrNull()
                val reason = err?.get("errors")?.jsonArray?.firstOrNull()?.jsonObject?.str("reason")
                when (reason) {
                    "keyInvalid", "badRequest" -> "Google rejected this key. Check that you copied it completely."
                    "accessNotConfigured" -> "\"YouTube Data API v3\" is not enabled for this key's project (step 3 of the guide). If you just enabled it, wait a minute and try again."
                    "quotaExceeded" -> null // key is valid, just out of quota today
                    else -> "Google answered: ${err?.str("message") ?: "HTTP ${res.code}"}"
                }
            }
        }.getOrElse { "Cannot reach Google from the tablet: ${it.message}" }
    }

    private fun JsonObject.str(key: String): String? =
        (this[key] as? kotlinx.serialization.json.JsonPrimitive)?.content

    private fun JsonObject.obj(key: String): JsonObject? = this[key] as? JsonObject

    private fun JsonObject.items(): List<JsonObject> =
        (this["items"] as? JsonArray)?.mapNotNull { it as? JsonObject }.orEmpty()

    private fun JsonObject.thumb(): String? {
        val t = obj("snippet")?.obj("thumbnails") ?: return null
        return t.obj("medium")?.str("url") ?: t.obj("default")?.str("url")
    }

    suspend fun resolveChannelId(handle: String): String {
        request("channels", mapOf("part" to "id", "forHandle" to handle)).items().firstOrNull()
            ?.str("id")?.let { return it }
        request("channels", mapOf("part" to "id", "forUsername" to handle)).items().firstOrNull()
            ?.str("id")?.let { return it }
        // Expensive fallback: 100 units
        val found = request(
            "search",
            mapOf("part" to "snippet", "type" to "channel", "q" to handle, "maxResults" to "1"),
            cost = 100,
        ).items().firstOrNull()
        return found?.obj("snippet")?.str("channelId")
            ?: found?.obj("id")?.str("channelId")
            ?: throw YouTubeException("Channel \"$handle\" not found")
    }

    private suspend fun listPlaylistVideoIds(playlistId: String, limit: Int): List<String> {
        val ids = mutableListOf<String>()
        var pageToken: String? = null
        do {
            val data = request(
                "playlistItems",
                mapOf("part" to "contentDetails", "playlistId" to playlistId, "maxResults" to "50", "pageToken" to pageToken),
            )
            data.items().forEach { item -> item.obj("contentDetails")?.str("videoId")?.let(ids::add) }
            pageToken = data.str("nextPageToken")
            if (limit > 0 && ids.size >= limit) break
        } while (pageToken != null)
        return if (limit > 0) ids.take(limit) else ids
    }

    /** Video details in batches of 50 (1 unit per batch). */
    suspend fun getVideos(videoIds: List<String>): List<FreshVideo> {
        val result = mutableListOf<FreshVideo>()
        for (chunk in videoIds.chunked(50)) {
            val data = request(
                "videos",
                mapOf("part" to "snippet,contentDetails,status", "id" to chunk.joinToString(",")),
            )
            for (item in data.items()) {
                val id = item.str("id") ?: continue
                val snippet = item.obj("snippet") ?: continue
                val duration = YouTubeUrl.parseDuration(item.obj("contentDetails")?.str("duration"))
                val live = snippet.str("liveBroadcastContent")
                result += FreshVideo(
                    videoId = id,
                    title = snippet.str("title") ?: id,
                    channelTitle = snippet.str("channelTitle"),
                    publishedAt = snippet.str("publishedAt"),
                    thumbnail = item.thumb() ?: YouTubeUrl.thumbnailUrl(id),
                    duration = duration,
                    embeddable = item.obj("status")?.str("embeddable") != "false",
                    isLive = live == "live" || live == "upcoming",
                    isShort = duration in 1..60,
                )
            }
        }
        // videos.list does not guarantee order; keep the source playlist order.
        val byId = result.associateBy { it.videoId }
        return videoIds.distinct().mapNotNull { byId[it] }
    }

    /**
     * Cheap refresh: lists only IDs (1 unit per 50) and fetches details only for videos
     * missing from the local cache. Known videos are taken from [cached].
     */
    suspend fun expandSourceCached(
        type: String, id: String, limit: Int, cached: (String) -> FreshVideo?,
    ): List<FreshVideo> {
        val ids = when (type) {
            "playlist" -> listPlaylistVideoIds(id, limit)
            "channel" -> listPlaylistVideoIds(uploadsPlaylistId(id), limit)
            else -> return expandSource(type, id, limit).first
        }.distinct()
        val known = ids.mapNotNull(cached).associateBy { it.videoId }
        val fresh = getVideos(ids.filter { it !in known }).associateBy { it.videoId }
        return ids.mapNotNull { known[it] ?: fresh[it] }
    }

    /** Channel "UC..." -> uploads playlist "UU..." without an API call. */
    private suspend fun uploadsPlaylistId(channelId: String): String =
        if (channelId.startsWith("UC")) "UU" + channelId.drop(2)
        else request("channels", mapOf("part" to "contentDetails", "id" to channelId)).items().firstOrNull()
            ?.obj("contentDetails")?.obj("relatedPlaylists")?.str("uploads")
            ?: throw YouTubeException("Channel $channelId has no available video list")

    /** Expands a source into a list of videos. */
    suspend fun expandSource(type: String, id: String, limit: Int): Pair<List<FreshVideo>, SourceInfo?> {
        when (type) {
            "video" -> {
                val videos = getVideos(listOf(id))
                if (videos.isEmpty()) throw YouTubeException("Video $id not found")
                return videos to null
            }
            "playlist" -> {
                val item = request("playlists", mapOf("part" to "snippet,contentDetails", "id" to id))
                    .items().firstOrNull()
                    ?: throw YouTubeException("Playlist $id not found or private")
                val info = SourceInfo(item.obj("snippet")?.str("title"), item.thumb())
                return getVideos(listPlaylistVideoIds(id, limit)) to info
            }
            "channel" -> {
                val item = request("channels", mapOf("part" to "snippet,contentDetails,statistics", "id" to id))
                    .items().firstOrNull()
                    ?: throw YouTubeException("Channel $id not found")
                val uploads = item.obj("contentDetails")?.obj("relatedPlaylists")?.str("uploads")
                    ?: throw YouTubeException("Channel $id has no available video list")
                val info = SourceInfo(item.obj("snippet")?.str("title"), item.thumb())
                return getVideos(listPlaylistVideoIds(uploads, limit)) to info
            }
        }
        throw YouTubeException("Unknown source type: $type")
    }

    @Suppress("unused")
    private fun JsonElement.asObj() = this as? JsonObject
}
