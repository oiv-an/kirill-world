package ru.ivol.kidtube.server

import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.application.call
import io.ktor.server.request.receiveText
import io.ktor.server.response.respondText
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.patch
import io.ktor.server.routing.post
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/**
 * Parent playlists: custom video order (drag-and-drop in the panel),
 * "show now" flag. Active playlists = child feed.
 */
fun Route.playlistRoutes(store: CollectionStore, actions: PanelActions) {

    fun find(id: String?) = store.data.playlists.find { it.id == id }
        ?: throw PanelActions.ClientError(404, "Playlist not found")

    fun expand(p: StoredPlaylist): Map<String, Any?> {
        val excluded = store.shortVideoIds()
        val byId = store.visibleVideos().associateBy { it.videoId }
        return mapOf(
            "id" to p.id,
            "title" to p.title,
            "active" to (p.active && p.kind != PlaylistKind.MUSIC),
            "kind" to p.kind,
            "order" to p.order,
            "videos" to p.videoIds.filter { it !in excluded }.map { id ->
                val v = byId[id]
                mapOf(
                    "videoId" to id,
                    "title" to (v?.title ?: "(video removed from collection)"),
                    "thumbnail" to v?.thumbnail,
                    "duration" to (v?.duration ?: 0),
                    "status" to (v?.status ?: VideoStatus.UNAVAILABLE),
                    "channelTitle" to v?.channelTitle,
                )
            },
        )
    }

    fun list() = store.data.playlists.sortedBy { it.order }.map { expand(it) }

    get("/api/playlists") { call.pjson(list()) }

    post("/api/playlists") {
        val body = call.pbody()
        val title = body.ps("title")?.trim().orEmpty().ifEmpty { "New playlist" }
        val kind = body.ps("kind") ?: PlaylistKind.VIDEO
        if (kind !in listOf(PlaylistKind.VIDEO, PlaylistKind.MUSIC))
            throw PanelActions.ClientError(400, "Unknown playlist type")
        val p = StoredPlaylist(
            id = "pl" + System.currentTimeMillis().toString(36),
            title = title,
            order = (store.data.playlists.maxOfOrNull { it.order } ?: 0) + 1,
            kind = kind,
        )
        store.data.playlists += p
        actions.commit()
        call.pjson(expand(p))
    }

    // Order of the playlists themselves: {ids: [...]}
    post("/api/playlists/order") {
        val ids = (call.pbody()["ids"] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.content }
        ids.forEachIndexed { i, id -> store.data.playlists.find { it.id == id }?.order = i }
        actions.commit()
        call.pjson(list())
    }

    patch("/api/playlists/{id}") {
        val p = find(call.parameters["id"])
        val b = call.pbody()
        val kind = b.ps("kind") ?: p.kind
        if (kind !in listOf(PlaylistKind.VIDEO, PlaylistKind.MUSIC))
            throw PanelActions.ClientError(400, "Unknown playlist type")
        b.ps("title")?.trim()?.takeIf { it.isNotEmpty() }?.let { p.title = it }
        p.kind = kind
        (b["active"] as? JsonPrimitive)?.booleanOrNull?.let { p.active = it }
        if (p.kind == PlaylistKind.MUSIC) p.active = false
        // Full new video order after dragging
        (b["videoIds"] as? JsonArray)?.let { arr ->
            p.videoIds = arr.mapNotNull { (it as? JsonPrimitive)?.content }.distinct().toMutableList()
        }
        actions.commit()
        call.pjson(expand(p))
    }

    delete("/api/playlists/{id}") {
        val p = find(call.parameters["id"])
        store.data.playlists.remove(p)
        actions.commit()
        call.pjson(mapOf("ok" to true))
    }

    // {videoId} from the collection or {url}: a video, a whole channel or a YouTube playlist.
    post("/api/playlists/{id}/videos") {
        val p = find(call.parameters["id"])
        val b = call.pbody()
        val videoId = b.ps("videoId")
        val url = b.ps("url")
        if (videoId == null && url != null) {
            val result = actions.importToPlaylist(p.id, url, b.ps("position") == "top")
            call.pjson(expand(find(p.id)) + ("importResult" to result))
            return@post
        }
        if (videoId == null) throw PanelActions.ClientError(400, "No video specified")
        if (videoId in store.shortVideoIds()) throw PanelActions.ClientError(400, "Shorts are excluded from the collection")
        if (store.findVideo(videoId) == null) throw PanelActions.ClientError(404, "Video is not in the available collection")
        if (videoId !in p.videoIds) {
            if (b.ps("position") == "top") p.videoIds.add(0, videoId) else p.videoIds += videoId
        }
        actions.commit()
        call.pjson(expand(p))
    }

    delete("/api/playlists/{id}/videos/{videoId}") {
        val p = find(call.parameters["id"])
        p.videoIds.remove(call.parameters["videoId"])
        actions.commit()
        call.pjson(expand(p))
    }
}

private suspend fun ApplicationCall.pbody(): JsonObject =
    runCatching { serverJson.parseToJsonElement(receiveText()) as JsonObject }.getOrNull() ?: JsonObject(emptyMap())

private fun JsonObject.ps(key: String): String? = (this[key] as? JsonPrimitive)?.content

private suspend fun ApplicationCall.pjson(value: Any?, status: HttpStatusCode = HttpStatusCode.OK) =
    respondText(value.toJson().toString(), ContentType.Application.Json, status)
