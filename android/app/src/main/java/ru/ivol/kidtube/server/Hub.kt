package ru.ivol.kidtube.server

import android.util.Log
import io.ktor.websocket.DefaultWebSocketSession
import io.ktor.websocket.Frame
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import ru.ivol.kidtube.data.Feed
import ru.ivol.kidtube.TabletSession
import java.util.concurrent.ConcurrentHashMap

/**
 * WebSocket hub (port of server/src/hub.js): connects the parent panel
 * and the kiosk on the same tablet. Plus watch sessions with a timer.
 */
class Hub(
    private val store: CollectionStore,
    private val scope: CoroutineScope,
) {
    private val json = Json { encodeDefaults = true; ignoreUnknownKeys = true }
    val watchStats = WatchStats(store.context)

    private data class Client(
        var role: String? = null,
        var deviceName: String? = null,
        val outgoing: Channel<String> = Channel(Channel.UNLIMITED),
    )

    private val clients = ConcurrentHashMap<DefaultWebSocketSession, Client>()

    private var progressVideo: String? = null
    private var progressPosition = 0
    private var progressAt = 0L
    private var progressPlaying = false
    private var progressSavedAt = 0L

    /** Count only a short continuous playback interval, not a seek jump. */
    private fun recordProgress(msg: JsonObject, onWatched: (String) -> Unit) {
        val id = msg.s("videoId")
        val position = msg.s("position")?.toIntOrNull() ?: 0
        val duration = msg.s("duration")?.toIntOrNull() ?: 0
        val now = android.os.SystemClock.elapsedRealtime()
        val elapsed = now - progressAt
        val delta = position - progressPosition
        if (!musicActive() && id != null && id == progressVideo && progressPlaying &&
            elapsed in 1..6000 && delta in 1..6 && delta * 1000 <= elapsed + 1500 &&
            store.findVideo(id) != null
        ) {
            if (store.recordWatchedRange(id, progressPosition, position, duration)) onWatched(id)
            else if (now - progressSavedAt >= 10_000) { store.save(); progressSavedAt = now }
        }
        if (progressPlaying && (id != progressVideo || msg.s("status") != "playing" || musicActive())) store.save()
        progressVideo = id
        progressPosition = position
        progressAt = now
        progressPlaying = !musicActive() && msg.s("status") == "playing"
    }

    /** Last known player state. */
    @Volatile var playerState: JsonObject = buildJsonObject {
        put("online", false); put("status", "idle"); put("volume", 100); put("screenLocked", false)
    }
        private set

    /** Read in the service, so it is available even when the kiosk screen is closed. */
    fun batteryInfo(): JsonObject {
        val intent = runCatching {
            store.context.registerReceiver(null, android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED))
        }.getOrNull()
        val level = intent?.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = intent?.getIntExtra(android.os.BatteryManager.EXTRA_SCALE, -1) ?: -1
        val status = intent?.getIntExtra(android.os.BatteryManager.EXTRA_STATUS, -1) ?: -1
        val percent = if (scale > 0 && level in 0..scale) (level * 100L / scale).toInt() else null
        return buildJsonObject {
            put("percent", percent)
            put("charging", status == android.os.BatteryManager.BATTERY_STATUS_CHARGING)
            put("full", status == android.os.BatteryManager.BATTERY_STATUS_FULL)
            put("plugged", (intent?.getIntExtra(android.os.BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0)
        }
    }

    private fun batteryPayload() = buildJsonObject {
        put("type", "battery.state")
        put("battery", batteryInfo())
    }.toString()

    init {
        scope.launch {
            while (true) {
                delay(15_000)
                // Also a heartbeat: the panel does not show a stale percentage as current when the connection drops.
                broadcastToParents(batteryPayload())
            }
        }
    }

    // Music mode is started only by the parent. It does not resume by itself after a service restart.
    @Volatile private var musicPlaylistId: String? = null
    private var musicVideoId: String? = null
    private var musicTitle: String? = null
    private fun musicActive() = musicPlaylistId != null
    private var musicPosition = 0
    private val musicPrefs = store.context.getSharedPreferences("kidtube_music", android.content.Context.MODE_PRIVATE)

    private fun saveMusicPosition() {
        val playlist = musicPlaylistId ?: return
        val video = musicVideoId ?: return
        musicPrefs.edit().putString("$playlist.video", video)
            .putInt("$playlist.position", musicPosition).apply()
    }

    @Synchronized fun saveForShutdown() {
        saveMusicPosition()
        // commit also waits for pending asynchronous preference writes.
        musicPrefs.edit().commit()
        progressPlaying = false
        store.save()
        watchStats.disconnect()
    }

    // Time is stored only in TabletSession, independent of the kiosk connection.
    init {
        TabletSession.start(store.context)
        if (store.data.settings.dailyLimitMinutes <= 0) {
            store.data.settings.dailyLimitMinutes = 180
            store.save()
        }
        TabletSession.configureDay(store.data.settings.dailyLimitMinutes)
        scope.launch {
            while (true) {
                delay(1000)
                synchronized(this@Hub) {
                    TabletSession.tick()
                    broadcastSession()
                }
            }
        }
    }

    private fun dayLimitMs() = TabletSession.state.value.dayLimitMs
    fun dayExhausted() = TabletSession.state.value.dayExhausted

    fun sessionPayload(resume: Boolean = false): String = buildJsonObject {
        val s = TabletSession.state.value
        put("type", "session.state")
        put("resume", resume)
        put("globalTimer", true)
        put("active", s.active)
        put("unlimited", false)
        put("paused", s.paused)
        put("remaining", s.seconds)
        put("musicActive", musicActive())
        put("musicTitle", musicTitle)
        put("dayLimit", s.dayLimitMs / 1000)
        put("dayWatched", s.dayWatchedMs / 1000)
        put("dayExhausted", s.dayExhausted)
        val extLeft = TabletSession.childExtensionsLeft()
        put("childExtensionSeconds", if (extLeft > 0) TabletSession.CHILD_EXT_MINUTES * 60 else 0)
        put("childExtensionsLeft", extLeft)
        put("nextAvailableAt", 0)
        put("endedAt", 0)
        put("serverNow", System.currentTimeMillis())
    }.toString()

    fun sessionInfo(): Map<String, Any?> {
        val s = TabletSession.state.value
        return mapOf(
            "globalTimer" to true, "active" to s.active, "unlimited" to false,
            "paused" to s.paused, "remaining" to s.seconds,
            "musicActive" to musicActive(), "musicTitle" to musicTitle,
            "dayLimit" to s.dayLimitMs / 1000, "dayWatched" to s.dayWatchedMs / 1000,
            "dayExhausted" to s.dayExhausted,
            "childExtensionSeconds" to (if (TabletSession.childExtensionsLeft() > 0) TabletSession.CHILD_EXT_MINUTES * 60 else 0),
            "childExtensionsLeft" to TabletSession.childExtensionsLeft(),
            "nextAvailableAt" to 0, "endedAt" to 0, "serverNow" to System.currentTimeMillis(),
        )
    }

    fun extendDay(minutes: Int) {
        TabletSession.extendDay(minutes)
        if (minutes > 0) { sendToTablet(sessionPayload(resume = true)); broadcastToParents(sessionPayload()) }
        else broadcastSession()
    }
    fun resetDay() { TabletSession.resetDay(); broadcastSession() }
    fun onSettingsChanged() {
        TabletSession.configureDay(store.data.settings.dailyLimitMinutes)
        ru.ivol.kidtube.ui.Tr.lang = store.data.settings.childLanguage
        broadcastSession()
    }
    @Synchronized fun startSession(minutes: Int) {
        if (minutes in 1..600) TabletSession.setMinutes(minutes)
        broadcastSession()
    }
    private fun grantTime(minutes: Int) {
        TabletSession.extend(minutes.coerceIn(1, 600))
        sendToTablet(sessionPayload(resume = true))
        broadcastToParents(sessionPayload())
    }
    fun extendSession(minutes: Int) { grantTime(minutes) }
    fun stopSession() { TabletSession.finish(); broadcastSession() }
    private fun broadcastSession() {
        val p = sessionPayload()
        sendToTablet(p); broadcastToParents(p)
    }

    // --- Music queue: controlled by the server, its list is not sent to the child ---

    private fun playbackPayload(type: String, videoId: String? = null, title: String? = null): String =
        JsonObject((json.parseToJsonElement(sessionPayload()) as JsonObject) + buildJsonObject {
            put("type", type)
            put("videoId", videoId)
            put("title", title)
            put("playlistId", musicPlaylistId)
            put("position", musicPosition)
        }).toString()

    private fun commandError(session: DefaultWebSocketSession, message: String) =
        send(session, buildJsonObject { put("type", "error"); put("message", message) }.toString())

    @Synchronized private fun startMusic(session: DefaultWebSocketSession, playlistId: String?, videoId: String?) {
        val playlist = store.data.playlists.find { it.id == playlistId && it.kind == PlaylistKind.MUSIC }
        if (playlist == null) { commandError(session, "Music playlist not found"); return }
        val queue = store.playablePlaylistVideos(playlist)
        val savedId = musicPrefs.getString("${playlist.id}.video", null)
        val video = if (videoId == null) queue.find { it.videoId == savedId } ?: queue.firstOrNull()
            else queue.find { it.videoId == videoId }
        if (video == null) { commandError(session, "The playlist has no available track"); return }
        if (clients.values.none { it.role == ROLE_TABLET }) {
            commandError(session, "Open KidTube on the tablet first"); return
        }
        TabletSession.reportMusicPlaying(false)
        saveMusicPosition()
        musicPrefs.edit().putString("lastPlaylist", playlist.id).apply()
        musicPlaylistId = playlist.id
        musicVideoId = video.videoId
        musicTitle = playlist.title
        musicPosition = if (videoId == null && video.videoId == savedId)
            musicPrefs.getInt("${playlist.id}.position", 0).coerceAtLeast(0) else 0
        saveMusicPosition()
        watchStats.disconnect()
        sendToTablet(playbackPayload("music.play", video.videoId, video.title))
        broadcastToParents(sessionPayload())
    }

    private var lastVideoSaved: String? = null

    /** Single panel button: music -> last video, video/idle -> last music playlist. */
    @Synchronized private fun toggleMode(session: DefaultWebSocketSession) {
        if (musicActive()) {
            // Remembered video first, otherwise the last one from the watch log (works for old history too).
            val id = musicPrefs.getString("lastVideo", null)?.takeIf { store.findVideo(it) != null }
                ?: runCatching { watchStats.lastVideo(store.musicVideoIds()) }.getOrNull()
                    ?.takeIf { store.findVideo(it) != null }
            stopMusic()
            if (id == null) { commandError(session, "No last video. Pick one in the feed"); return }
            if (TabletSession.state.value.expired) {
                commandError(session, "No time for video. Add minutes first"); return
            }
            if (!sendToTablet(playbackPayload("player.play", id, store.findVideo(id)?.title)))
                commandError(session, "Kiosk is not running on the tablet")
        } else {
            val music = store.data.playlists.filter { it.kind == PlaylistKind.MUSIC }
            val last = musicPrefs.getString("lastPlaylist", null)
            val playlist = music.find { it.id == last } ?: music.minByOrNull { it.order }
            if (playlist == null) { commandError(session, "No music playlist"); return }
            startMusic(session, playlist.id, null)
        }
    }

    @Synchronized private fun stopMusic() {
        if (!musicActive()) return
        saveMusicPosition()
        TabletSession.reportMusicPlaying(false)
        musicPlaylistId = null
        musicVideoId = null
        musicTitle = null
        playerState = JsonObject(playerState + mapOf("status" to JsonPrimitive("idle")))
        watchStats.disconnect()
        sendToTablet(playbackPayload("music.stop"))
        broadcastToParents(sessionPayload())
        broadcastToParents(statusPayload())
    }

    @Synchronized private fun nextMusic(offset: Int, endedId: String? = null) {
        if (!musicActive() || (endedId != null && endedId != musicVideoId)) return
        val playlist = store.data.playlists.find { it.id == musicPlaylistId && it.kind == PlaylistKind.MUSIC }
        val queue = playlist?.let { store.playablePlaylistVideos(it) }.orEmpty()
        val index = queue.indexOfFirst { it.videoId == musicVideoId }
        val next = if (index < 0) null else queue.getOrNull((index + offset).coerceAtLeast(0))
        if (next == null) {
            // Queue finished: the next manual start begins a new round.
            queue.firstOrNull()?.let { musicVideoId = it.videoId; musicPosition = 0 }
            stopMusic()
            return
        }
        TabletSession.reportMusicPlaying(false)
        musicVideoId = next.videoId
        musicPosition = 0
        saveMusicPosition()
        sendToTablet(playbackPayload("music.play", next.videoId, next.title))
    }

    // --- Connections ---

    suspend fun onConnect(session: DefaultWebSocketSession) {
        val client = Client()
        clients[session] = client
        // State, stop and new track must arrive strictly in command order.
        scope.launch {
            try {
                for (text in client.outgoing) session.send(Frame.Text(text))
            } catch (_: Exception) {
                client.outgoing.close()
            }
        }
    }

    @Synchronized fun onDisconnect(session: DefaultWebSocketSession) {
        val c = clients.remove(session)
        c?.outgoing?.close()
        if (c?.role == ROLE_TABLET && clients.values.none { it.role == ROLE_TABLET }) {
            progressPlaying = false
            store.save()
            watchStats.disconnect()
            playerState = JsonObject(playerState + mapOf("online" to JsonPrimitive(false), "status" to JsonPrimitive("offline")))
            broadcastToParents(statusPayload())
            TabletSession.reportMusicPlaying(false)
        }
    }

    init {
        ru.ivol.kidtube.TouchLock.init(store.context)
        scope.launch {
            ru.ivol.kidtube.TouchLock.locked.collect {
                broadcastToParents(statusPayload())
            }
        }
        scope.launch {
            ru.ivol.kidtube.GlobalTouchOverlay.state.collect {
                broadcastToParents(statusPayload())
            }
        }
    }

    private fun statusPayload() = buildJsonObject {
        put("type", "tablet.status")
        val overlay = ru.ivol.kidtube.GlobalTouchOverlay.state.value
        put("state", JsonObject(playerState + mapOf(
            "touchLocked" to JsonPrimitive(ru.ivol.kidtube.TouchLock.locked.value),
            "globalTouchLocked" to JsonPrimitive(overlay.locked),
            "overlayPermitted" to JsonPrimitive(overlay.permitted),
            "overlayError" to JsonPrimitive(overlay.error.orEmpty()),
        )))
    }.toString()

    suspend fun onMessage(session: DefaultWebSocketSession, text: String, onWatched: (String) -> Unit) {
        val c = clients[session] ?: return
        val msg = runCatching { json.parseToJsonElement(text) as JsonObject }.getOrNull() ?: return
        val type = msg.s("type") ?: return
        // The Android overlay switches threads: it must not be called under the timer monitor.
        if (type in listOf("global.lock", "global.unlock", "global.keepalive")) {
            if (c.role == ROLE_PARENT) {
                when (type) {
                    "global.lock" -> ru.ivol.kidtube.GlobalTouchOverlay.lock()
                    "global.unlock" -> ru.ivol.kidtube.GlobalTouchOverlay.release()
                    else -> ru.ivol.kidtube.GlobalTouchOverlay.heartbeat()
                }
                send(session, statusPayload())
            }
            return
        }
        handleMessage(session, c, msg, type, text, onWatched)
    }

    @Synchronized private fun handleMessage(
        session: DefaultWebSocketSession, c: Client, msg: JsonObject,
        type: String, text: String, onWatched: (String) -> Unit,
    ) {
        when (type) {
            "hello" -> {
                c.role = if (msg.s("role") == ROLE_TABLET) ROLE_TABLET else ROLE_PARENT
                c.deviceName = msg.s("deviceName")
                if (c.role == ROLE_TABLET) {
                    playerState = JsonObject(playerState + mapOf("online" to JsonPrimitive(true), "status" to JsonPrimitive("idle")))
                    val v = msg["version"]?.jsonPrimitive?.intOrNull
                    if (v != store.data.version) send(session, feedPayload(store.buildFeed()))
                    broadcastToParents(statusPayload())
                } else {
                    send(session, statusPayload())
                    send(session, batteryPayload())
                }
                if (c.role == ROLE_TABLET && musicActive()) {
                    send(session, playbackPayload("music.cue", musicVideoId, store.findVideo(musicVideoId.orEmpty())?.title))
                } else send(session, sessionPayload())
            }

            "player.state" -> if (c.role == ROLE_TABLET) {
                // Late heartbeats of the previous mode do not unfreeze the timer.
                if ((msg.s("musicActive") == "true") != musicActive()) return
                if (musicActive() && msg.s("videoId") != musicVideoId) return
                if (musicActive() && msg.s("status") in listOf("playing", "paused")) {
                    msg["position"]?.jsonPrimitive?.intOrNull?.let {
                        musicPosition = it.coerceAtLeast(0)
                        saveMusicPosition()
                    }
                }
                // Last regular video, for quick "music <-> video" switching from the panel.
                if (!musicActive()) msg.s("videoId")?.takeIf { it.isNotBlank() && it != lastVideoSaved }?.let {
                    lastVideoSaved = it
                    musicPrefs.edit().putString("lastVideo", it).apply()
                }
                recordProgress(msg, onWatched)
                val keep = playerState
                if (musicActive()) watchStats.disconnect()
                else watchStats.record(msg.s("videoId"), msg.s("title"), msg.s("status") ?: "idle", dayLimitMs() / 1000)
                playerState = buildJsonObject {
                    put("online", true)
                    put("status", msg.s("status") ?: keep.s("status") ?: "idle")
                    msg["videoId"]?.let { put("videoId", it) }
                    msg["title"]?.let { put("title", it) }
                    put("position", msg["position"]?.jsonPrimitive?.intOrNull ?: 0)
                    put("duration", msg["duration"]?.jsonPrimitive?.intOrNull ?: 0)
                    put("volume", msg["volume"]?.jsonPrimitive?.intOrNull ?: 100)
                    put("screenLocked", keep["screenLocked"] ?: JsonPrimitive(false))
                    put("updatedAt", CollectionStore.now())
                }
                TabletSession.reportMusicPlaying(musicActive() && msg.s("status") == "playing")
                broadcastToParents(statusPayload())
            }

            "feed.selected" -> if (c.role == ROLE_TABLET) broadcastToParents(text)

            // An end after seeking does not by itself mean 90% watched.
            "watch.progress" -> if (c.role == ROLE_TABLET && !musicActive()) {
                store.save()
            }

            "error" -> if (c.role == ROLE_TABLET) {
                broadcastToParents(buildJsonObject {
                    put("type", "tablet.error")
                    put("message", msg.s("message") ?: "Error")
                    msg["videoId"]?.let { put("videoId", it) }
                }.toString())
            }

            "music.play" -> if (c.role == ROLE_PARENT) startMusic(session, msg.s("playlistId"), msg.s("videoId"))
            "music.stop" -> if (c.role == ROLE_PARENT) stopMusic()
            "mode.toggle" -> if (c.role == ROLE_PARENT) toggleMode(session)
            "music.ended" -> if (c.role == ROLE_TABLET) msg.s("videoId")?.let { nextMusic(1, it) }

            "session.child-extend" -> if (c.role == ROLE_TABLET) {
                if (TabletSession.childExtend()) {
                    sendToTablet(sessionPayload(resume = true)); broadcastToParents(sessionPayload())
                } else send(session, sessionPayload())
            }

            "session.start" -> if (c.role == ROLE_PARENT) {
                startSession(msg["minutes"]?.jsonPrimitive?.intOrNull ?: store.data.settings.sessionMinutes)
            }
            "session.set-remaining" -> if (c.role == ROLE_PARENT) {
                val minutes = msg["minutes"]?.jsonPrimitive?.intOrNull
                if (minutes != null && minutes in 1..600) {
                    startSession(minutes)
                }
            }
            "session.grant" -> if (c.role == ROLE_PARENT) grantTime(msg["minutes"]?.jsonPrimitive?.intOrNull ?: 15)
            "session.extend" -> if (c.role == ROLE_PARENT) extendSession(msg["minutes"]?.jsonPrimitive?.intOrNull ?: 15)
            "session.stop" -> if (c.role == ROLE_PARENT) stopSession()
            "day.extend" -> if (c.role == ROLE_PARENT) extendDay(msg["minutes"]?.jsonPrimitive?.intOrNull ?: 15)
            "day.reset" -> if (c.role == ROLE_PARENT) resetDay()

            "app.visibility" -> if (c.role == ROLE_TABLET) {
                val visible = msg["visible"]?.jsonPrimitive?.content == "true"
                playerState = JsonObject(playerState + mapOf("visible" to JsonPrimitive(visible)))
                broadcastToParents(statusPayload())
            }

            "touch.lock", "touch.unlock" -> if (c.role == ROLE_PARENT) {
                ru.ivol.kidtube.TouchLock.setLocked(type == "touch.lock")
                send(session, statusPayload())
            }

            // Open the kiosk on screen ourselves (the kiosk may be fully closed)
            "app.open" -> if (c.role == ROLE_PARENT) openKiosk()

            // Switch the unified kiosk to the "Мир Кирилла" games hub (opening the kiosk first if minimized)
            "app.games" -> if (c.role == ROLE_PARENT) {
                openKiosk()
                sendToTablet("""{"type":"app.games"}""")
            }

            // Minimize: done by the kiosk itself
            "app.minimize" -> if (c.role == ROLE_PARENT) {
                if (!sendToTablet(text)) send(session, """{"type":"error","message":"Kiosk is already closed"}""")
            }

            "player.play", "player.pause", "player.resume", "player.stop", "player.next", "player.prev",
            "player.volume", "player.seek", "screen.lock", "screen.unlock", "ui.showFeed",
            -> if (c.role == ROLE_PARENT) {
                if (type == "player.seek") {
                    val currentId = if (musicActive()) musicVideoId else playerState.s("videoId")
                    val requestedId = msg.s("videoId") ?: currentId
                    val position = msg["position"]?.jsonPrimitive?.intOrNull
                    if (currentId.isNullOrBlank() || requestedId != currentId || position == null || position < 0) {
                        commandError(session, "Track changed or seek position is invalid"); return
                    }
                    val duration = playerState.s("duration")?.toIntOrNull() ?: 0
                    val target = if (duration > 0) position.coerceAtMost(duration) else position
                    progressPlaying = false
                    val seek = buildJsonObject {
                        put("type", "player.seek"); put("videoId", currentId); put("position", target)
                    }.toString()
                    if (!sendToTablet(seek)) commandError(session, "Kiosk is not running on the tablet")
                    return
                }
                if (type == "player.play" && store.findVideo(msg.s("videoId").orEmpty()) == null) {
                    send(session, """{"type":"error","message":"Video is not in the available collection or excluded as Shorts"}""")
                    return
                }
                if (type == "player.play") {
                    val id = msg.s("videoId").orEmpty()
                    val music = store.data.playlists.find { it.kind == PlaylistKind.MUSIC && id in it.videoIds }
                    if (music != null) { startMusic(session, music.id, id); return }
                    val global = TabletSession.state.value
                    if (global.expired) {
                        commandError(session, "No time for video. Add minutes first"); return
                    }
                    if (musicActive()) stopMusic()
                }
                if (musicActive()) {
                    when (type) {
                        "player.stop" -> { stopMusic(); return }
                        "player.next" -> { nextMusic(1); return }
                        "player.prev" -> { nextMusic(-1); return }
                    }
                }
                val command = if (type == "player.play")
                    playbackPayload(type, msg.s("videoId"), store.findVideo(msg.s("videoId").orEmpty())?.title)
                else text
                if (!sendToTablet(command)) {
                    send(session, """{"type":"error","message":"Kiosk is not running on the tablet"}""")
                }
            }
        }
    }

    private fun JsonObject.s(key: String) = (this[key] as? JsonPrimitive)?.content

    private fun feedPayload(feed: Feed) =
        """{"type":"collection.sync","feed":${json.encodeToString(Feed.serializer(), feed)}}"""

    @Synchronized fun broadcastCollection() {
        if (musicActive()) {
            val playlist = store.data.playlists.find { it.id == musicPlaylistId && it.kind == PlaylistKind.MUSIC }
            if (playlist == null || store.playablePlaylistVideos(playlist).none { it.videoId == musicVideoId }) stopMusic()
        }
        sendToTablet(feedPayload(store.buildFeed()))
        broadcastToParents(
            """{"type":"collection.changed","stats":${json.encodeToString(Stats.serializer(), store.stats())}}"""
        )
    }

    private fun send(session: DefaultWebSocketSession, text: String) {
        clients[session]?.outgoing?.trySend(text)
    }

    private fun openKiosk() {
        val ctx = store.context
        val intent = android.content.Intent(ctx, ru.ivol.kidtube.KioskActivity::class.java).addFlags(
            android.content.Intent.FLAG_ACTIVITY_NEW_TASK or
                android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or
                android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP,
        )
        runCatching { ctx.startActivity(intent) }
            .onFailure { Log.w(TAG, "Failed to open kiosk: ${it.message}") }
        Log.i(TAG, "Opening kiosk on parent command")
    }

    private fun sendToTablet(text: String): Boolean {
        var delivered = false
        clients.forEach { (s, c) -> if (c.role == ROLE_TABLET) { send(s, text); delivered = true } }
        return delivered
    }

    private fun broadcastToParents(text: String) {
        clients.forEach { (s, c) -> if (c.role == ROLE_PARENT) send(s, text) }
    }

    companion object {
        private const val TAG = "KidTubeHub"
        const val ROLE_TABLET = "tablet"
        const val ROLE_PARENT = "parent"
    }
}
