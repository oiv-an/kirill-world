package ru.ivol.kidtube.server

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Shared JSON for the server. */
val serverJson = Json {
    encodeDefaults = true
    ignoreUnknownKeys = true
    explicitNulls = true
}

/**
 * Quick conversion of "anything" to JsonElement: Map/List/primitives and our models.
 * Simpler than a @Serializable class for every panel response.
 */
fun Any?.toJson(): JsonElement = when (this) {
    null -> JsonNull
    is JsonElement -> this
    is String -> JsonPrimitive(this)
    is Number -> JsonPrimitive(this)
    is Boolean -> JsonPrimitive(this)
    is Map<*, *> -> JsonObject(entries.associate { (k, v) -> k.toString() to v.toJson() })
    is Iterable<*> -> JsonArray(map { it.toJson() })
    is StoredSource -> serverJson.encodeToJsonElement(StoredSource.serializer(), this)
    is StoredVideo -> serverJson.encodeToJsonElement(StoredVideo.serializer(), this)
    is StoredSettings -> serverJson.encodeToJsonElement(StoredSettings.serializer(), this)
    is MergeResult -> serverJson.encodeToJsonElement(MergeResult.serializer(), this)
    is Stats -> serverJson.encodeToJsonElement(Stats.serializer(), this)
    is StoredPlaylist -> serverJson.encodeToJsonElement(StoredPlaylist.serializer(), this)
    else -> JsonPrimitive(toString())
}
