package ru.ivol.kidtube.data

import android.content.Context
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

private val Context.dataStore by preferencesDataStore(
    name = "kidtube",
    corruptionHandler = ReplaceFileCorruptionHandler {
        // Only the feed/position cache lives here. The main collection and limits are stored separately.
        android.util.Log.e("FeedStore", "DataStore cache corrupted; restoring from the local server", it)
        emptyPreferences()
    },
)

/**
 * Local copy of the feed.
 *
 * Purpose: the tablet stays useful when the Mac is off.
 * The child sees the same feed and watches approved videos, just without new
 * additions and without remote control.
 */
class FeedStore(private val context: Context) {

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    // An old cache could contain Shorts without the isShort flag in FeedVideo.
    private val feedKey = stringPreferencesKey("feed_without_shorts_v1")
    private val serverKey = stringPreferencesKey("server_url")

    suspend fun loadFeed(): Feed {
        val raw = context.dataStore.data.first()[feedKey] ?: return Feed()
        return runCatching { json.decodeFromString<Feed>(raw) }.getOrElse { Feed() }
    }

    suspend fun saveFeed(feed: Feed) {
        val encoded = json.encodeToString(Feed.serializer(), feed)
        context.dataStore.edit { it[feedKey] = encoded }
    }

    private val positionsKey = stringPreferencesKey("positions")
    private val positionsSerializer = MapSerializer(String.serializer(), Int.serializer())

    /** Watch positions: videoId -> second where playback stopped. */
    suspend fun loadPositions(): MutableMap<String, Int> {
        val raw = context.dataStore.data.first()[positionsKey] ?: return mutableMapOf()
        return runCatching { json.decodeFromString(positionsSerializer, raw).toMutableMap() }
            .getOrElse { mutableMapOf() }
    }

    suspend fun savePositions(positions: Map<String, Int>) {
        val encoded = json.encodeToString(positionsSerializer, positions)
        context.dataStore.edit { it[positionsKey] = encoded }
    }

    /** The server address is remembered to avoid waiting for mDNS on every start. */
    suspend fun loadServerUrl(): String? =
        context.dataStore.data.first()[serverKey]

    suspend fun saveServerUrl(url: String) {
        context.dataStore.edit { it[serverKey] = url }
    }
}
