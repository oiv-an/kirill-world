package ru.ivol.kidtube

import android.app.Application
import android.os.Build
import android.util.Log
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import ru.ivol.kidtube.data.ErrorMessage
import ru.ivol.kidtube.data.Feed
import ru.ivol.kidtube.data.FeedSelectedMessage
import ru.ivol.kidtube.data.FeedStore
import ru.ivol.kidtube.data.FeedVideo
import ru.ivol.kidtube.data.PlayerStateMessage
import ru.ivol.kidtube.data.WatchProgressMessage
import ru.ivol.kidtube.net.KidTubeClient
import ru.ivol.kidtube.net.ServerDiscovery

/** Player commands. The Activity executes them in the WebView. */
sealed interface PlayerCommand {
    data class Play(val videoId: String, val startSeconds: Int = 0) : PlayerCommand
    /** Cue a video paused, without autoplay (last video on start). */
    data class Cue(val videoId: String, val startSeconds: Int = 0) : PlayerCommand
    data object Pause : PlayerCommand
    data object Resume : PlayerCommand
    data object Stop : PlayerCommand
    data class Seek(val seconds: Int) : PlayerCommand
    data class Volume(val value: Int) : PlayerCommand
}

data class KioskUiState(
    val feed: Feed = Feed(),
    val connected: Boolean = false,
    val currentVideoId: String? = null,
    val currentTitle: String? = null,
    val playing: Boolean = false,
    val screenLocked: Boolean = false,
    val showFeed: Boolean = true,
    val errorMessage: String? = null,
    /** Parent music: no child feed, video time is frozen. */
    val musicActive: Boolean = false,
    val musicTitle: String? = null,
    // Watch session: nothing can be watched without it
    val sessionActive: Boolean = false,
    val sessionUnlimited: Boolean = false,
    val sessionRemaining: Int = 0,
    /** Large "N minutes left" warning, shown for a few seconds. */
    val sessionWarning: String? = null,
    /** Daily limit exhausted: "That's all for today". */
    val dayExhausted: Boolean = false,
    val childExtensionSeconds: Int = 0,
    val childExtensionsLeft: Int = 0,
    val childExtensionPending: Boolean = false,
    /** Seconds until the video can be switched (0 = allowed). */
    val switchLockRemaining: Int = 0,
    /** Incremented to force-collapse the left feed (selection, playback start, tap on video). */
    val collapseFeedTick: Int = 0,
    /** Incremented on every tap on the video: briefly shows the menu button. */
    val tapTick: Int = 0,
    /** True when the unified "Мир Кирилла" hub or an embedded game is on screen instead of the video player. */
    val gamesMode: Boolean = true,
    /** True when the child is inside an embedded sub-game (not on the root hub). */
    val gamePlaying: Boolean = false,
)

class KioskViewModel(app: Application) : AndroidViewModel(app) {

    private val store = FeedStore(app)
    private val discovery = ServerDiscovery(app)
    private val json = Json { ignoreUnknownKeys = true }

    private val client = KidTubeClient(
        scope = viewModelScope,
        deviceName = "${Build.MANUFACTURER} ${Build.MODEL}",
    )

    private val _state = MutableStateFlow(KioskUiState())
    val state = _state.asStateFlow()

    private val _commands = MutableSharedFlow<PlayerCommand>(extraBufferCapacity = 16)
    val commands = _commands.asSharedFlow()

    private val _minimize = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    /** The Activity minimizes on this signal. */
    val minimize = _minimize.asSharedFlow()

    private var appVisible = false
    private val randomOrder = mutableListOf<String>()

    /** Last feed from the server, re-applied when the internet state changes. */
    private var lastIncoming: Feed? = null
    /** Without validated internet the child sees only offline cartoons (if any were downloaded). */
    @Volatile private var internetAvailable = true

    init {
        val cm = app.getSystemService(android.net.ConnectivityManager::class.java)
        internetAvailable = cm?.getNetworkCapabilities(cm.activeNetwork)
            ?.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        runCatching {
            cm?.registerDefaultNetworkCallback(object : android.net.ConnectivityManager.NetworkCallback() {
                override fun onCapabilitiesChanged(network: android.net.Network, caps: android.net.NetworkCapabilities) =
                    setInternet(caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED))
                override fun onLost(network: android.net.Network) = setInternet(false)
            })
        }.onFailure { Log.w(TAG, "Network callback failed", it) }
    }

    private fun setInternet(online: Boolean) {
        if (online == internetAvailable) return
        internetAvailable = online
        Log.i(TAG, "Internet available: $online")
        viewModelScope.launch(kotlinx.coroutines.Dispatchers.Main) { lastIncoming?.let { applyFeed(it) } }
    }

    /** Keep order on sync; new videos are added in random order. */
    private fun applyFeed(incoming: Feed) {
        lastIncoming = incoming
        // An old pre-update cache may still contain watched marks.
        val feed = incoming.copy(groups = incoming.groups.mapNotNull { group ->
            val videos = group.videos.filter { !it.watched }
            if (videos.isEmpty()) null else group.copy(videos = videos)
        })
        val prepared = if (feed.settings.feedMode == "random") {
            // Offline cartoons stay a separate group on top; only YouTube videos are shuffled.
            val offlineGroup = feed.groups.find { it.sourceId == ru.ivol.kidtube.server.OfflineLibrary.GROUP_ID }
            val videos = feed.groups.filter { it !== offlineGroup }.flatMap { it.videos }.distinctBy { it.videoId }
            val byId = videos.associateBy { it.videoId }
            randomOrder.retainAll(byId.keys)
            val groupOf = { id: String -> byId[id]?.group?.ifEmpty { id } ?: id }
            if (randomOrder.isEmpty()) {
                randomOrder.addAll(spreadShuffle(byId.keys.toList(), groupOf))
            } else {
                // New videos (fresh batch) go to random places next to other-channel neighbours.
                val known = randomOrder.toHashSet()
                for (id in byId.keys.filter { it !in known }.shuffled()) {
                    val g = groupOf(id)
                    val ok = (0..randomOrder.size).filter { i ->
                        (i == 0 || groupOf(randomOrder[i - 1]) != g) &&
                            (i == randomOrder.size || groupOf(randomOrder[i]) != g)
                    }
                    randomOrder.add(if (ok.isEmpty()) kotlin.random.Random.nextInt(randomOrder.size + 1) else ok.random(), id)
                }
            }
            feed.copy(groups = listOfNotNull(offlineGroup) + if (videos.isEmpty()) emptyList() else listOf(
                ru.ivol.kidtube.data.FeedGroup(
                    "random", "Random — all videos", "Random",
                    byId[randomOrder.first()]?.thumbnail,
                    randomOrder.mapNotNull { byId[it] },
                )
            ))
        } else {
            randomOrder.clear()
            feed
        }
        // No internet: YouTube videos cannot play, show only the downloaded ones.
        val offlineOnly = prepared.groups.filter { it.sourceId == ru.ivol.kidtube.server.OfflineLibrary.GROUP_ID }
        val shown = if (!internetAvailable && offlineOnly.isNotEmpty()) prepared.copy(groups = offlineOnly) else prepared
        _state.update { it.copy(feed = shown) }
        playlistIndex = shown.allVideos.indexOfFirst { it.videoId == _state.value.currentVideoId }
    }

    /**
     * Shuffle so that two videos of the same channel are never adjacent (when possible).
     * Each step: pick a random channel different from the previous one, weighted by remaining videos;
     * if one channel holds more than half of the rest, take it so we don't get "stuck" at the end.
     */
    private fun spreadShuffle(ids: List<String>, groupOf: (String) -> String): List<String> {
        val pools = ids.shuffled().groupBy(groupOf).mapValues { it.value.toMutableList() }.toMutableMap()
        val result = ArrayList<String>(ids.size)
        var last: String? = null
        while (pools.isNotEmpty()) {
            val left = pools.values.sumOf { it.size }
            val dominant = pools.maxByOrNull { it.value.size }!!
            val g = if (dominant.value.size * 2 > left + 1 && dominant.key != last) dominant.key else {
                val options = pools.filterKeys { it != last }.ifEmpty { pools }
                var r = kotlin.random.Random.nextInt(options.values.sumOf { it.size })
                options.entries.first { e -> (r < e.value.size).also { if (!it) r -= e.value.size } }.key
            }
            val pool = pools.getValue(g)
            result += pool.removeAt(pool.lastIndex)
            if (pool.isEmpty()) pools.remove(g)
            last = g
        }
        return result
    }

    /** New random feed from the menu button, without changing the playing video. */
    fun shuffleFeedOnOpen() {
        if (_state.value.feed.settings.feedMode != "random") return
        randomOrder.clear()
        applyFeed(_state.value.feed)
    }

    /** The Activity reports whether it is visible. */
    fun onVisibilityChanged(visible: Boolean) {
        TabletSession.reportKioskVisible(visible)
        if (visible) {
            TabletSession.reportEmbeddedGamePlaying(_state.value.gamesMode && _state.value.gamePlaying)
        }
        if (visible && !appVisible && _state.value.feed.settings.feedMode == "random") {
            randomOrder.clear()
            applyFeed(_state.value.feed)
        }
        appVisible = visible
        client.sendJson(ru.ivol.kidtube.data.AppVisibilityMessage(visible = visible))
        // Minimized: video must not play in the background
        if (!visible) emit(PlayerCommand.Pause)
    }

    /** Position in the flat list, needed for next/previous. */
    private var playlistIndex = -1
    private var lastPosition = 0
    private var lastDuration = 0
    private var volume = 100

    /** Where each video was stopped: videoId -> second. */
    private val positions = mutableMapOf<String, Int>()
    private var lastPositionsSave = 0L

    /** Until when switching videos is blocked (elapsedRealtime). */
    private var switchLockUntil = 0L
    private var switchLockJob: kotlinx.coroutines.Job? = null

    init {
        viewModelScope.launch {
            // Load the local copy first: the feed appears instantly,
            // even if the Mac is not on the network
            val cached = store.loadFeed()
            positions.putAll(store.loadPositions())
            applyFeed(cached)
            restoreLastVideo()

            observeClient()
            connectToServer(cached.version)
        }
    }

    private fun observeClient() {
        viewModelScope.launch {
            client.connected.collect { online ->
                _state.update { it.copy(connected = online) }
            }
        }

        viewModelScope.launch {
            client.messages.collect { msg -> handleServerMessage(msg) }
        }
    }

    private suspend fun connectToServer(feedVersion: Int) {
        // The server now lives in this same app (KidTubeServerService).
        // The client reconnects by itself while the service starts.
        client.connect("127.0.0.1:${ru.ivol.kidtube.server.KidTubeServerService.PORT}", feedVersion)
    }

    private fun handleServerMessage(msg: ru.ivol.kidtube.data.ServerMessage) {
        when (msg.type) {
            "collection.sync" -> {
                val feed = msg.feed ?: return
                applyFeed(feed)
                client.updateFeedVersion(feed.version)
                viewModelScope.launch { store.saveFeed(feed) }
                // Do not keep a stale cached Cue after the first sync.
                val cue = pendingCue
                if (cue != null && feed.findVideo(cue.videoId) == null && !_state.value.musicActive) {
                    pendingCue = null
                    saveLastVideo(null)
                    emit(PlayerCommand.Stop)
                    _state.update { it.copy(currentVideoId = null, currentTitle = null, showFeed = true) }
                }
            }

            "music.play", "music.cue" -> {
                val videoId = msg.videoId ?: return
                rememberPosition(force = true)
                applySessionMessage(msg)
                clearSwitchLock()
                lastPosition = (msg.position ?: 0).coerceAtLeast(0)
                lastDuration = 0
                pendingCue = null
                _state.update { it.copy(
                    musicActive = true, musicTitle = msg.musicTitle,
                    currentVideoId = videoId, currentTitle = msg.title,
                    playing = false, showFeed = false, sessionWarning = null, errorMessage = null,
                ) }
                if (msg.type == "music.cue") {
                    pendingCue = PlayerCommand.Cue(videoId, lastPosition)
                    emit(PlayerCommand.Cue(videoId, lastPosition))
                } else emit(PlayerCommand.Play(videoId, lastPosition))
            }

            "music.stop" -> {
                stopMusicLocally()
                applySessionMessage(msg)
            }

            "player.play" -> {
                val videoId = msg.videoId ?: return
                if (msg.musicActive != null) applySessionMessage(msg)
                _state.update { it.copy(gamesMode = false) }
                TabletSession.reportEmbeddedGamePlaying(false)
                playVideo(videoId, fromParent = true, title = msg.title)
            }

            "player.pause" -> emit(PlayerCommand.Pause)
            "player.resume" -> if (_state.value.musicActive || (!_state.value.gamesMode && _state.value.sessionActive)) {
                pendingCue = null
                emit(PlayerCommand.Resume)
            }
            "player.stop" -> {
                pendingCue = null
                saveLastVideo(null)
                emit(PlayerCommand.Stop)
                _state.update {
                    it.copy(currentVideoId = null, currentTitle = null, showFeed = true)
                }
            }

            "player.next" -> playAtOffset(1)
            "player.prev" -> playAtOffset(-1)

            "player.seek" -> {
                if (msg.videoId != null && msg.videoId != _state.value.currentVideoId) return
                msg.position?.takeIf { it >= 0 }?.let { emit(PlayerCommand.Seek(it)) }
            }

            "player.volume" -> msg.volume?.let {
                volume = it
                emit(PlayerCommand.Volume(it))
            }

            "screen.lock" -> _state.update { it.copy(screenLocked = true) }
            "screen.unlock" -> _state.update { it.copy(screenLocked = false) }

            "ui.showFeed" -> {
                _state.update { it.copy(gamesMode = false, showFeed = true) }
                TabletSession.reportEmbeddedGamePlaying(false)
            }

            "app.games" -> openGamesHub()

            // Parent minimized the kiosk from the panel: pause + event for the Activity
            "app.minimize" -> {
                emit(PlayerCommand.Pause)
                viewModelScope.launch { _minimize.emit(Unit) }
            }

            "session.state" -> {
                if (_state.value.musicActive && msg.musicActive != true) stopMusicLocally()
                applySessionMessage(msg)
                if (msg.resume == true && _state.value.sessionActive) {
                    _state.update { it.copy(screenLocked = false) }
                    if (!_state.value.gamesMode && _state.value.currentVideoId != null) emit(PlayerCommand.Resume)
                }
            }
        }
    }

    private fun stopMusicLocally() {
        pendingCue = null
        emit(PlayerCommand.Stop)
        _state.update { it.copy(
            musicActive = false, musicTitle = null, playing = false,
            currentVideoId = null, currentTitle = null, showFeed = true,
        ) }
        reportState("idle")
    }

    private fun applySessionMessage(msg: ru.ivol.kidtube.data.ServerMessage) {
        _state.update { it.copy(
            musicActive = msg.musicActive == true,
            musicTitle = msg.musicTitle,
            dayExhausted = msg.dayExhausted == true,
            childExtensionSeconds = msg.childExtensionSeconds ?: 0,
            childExtensionsLeft = msg.childExtensionsLeft ?: 0,
            childExtensionPending = false,
        ) }
        applySession(
            active = msg.active == true, unlimited = msg.unlimited == true,
            remaining = msg.remaining ?: 0,
            paused = msg.paused == true || (msg.musicActive == true && msg.globalTimer != true),
        )
    }

    // --- Watch session ---

    private var sessionJob: kotlinx.coroutines.Job? = null
    private var warningJob: kotlinx.coroutines.Job? = null
    /** Warning thresholds already shown in this session. */
    private val warnedAt = mutableSetOf<Int>()
    private val warnThresholds = listOf(15, 10, 5, 1)

    private fun applySession(active: Boolean, unlimited: Boolean, remaining: Int, paused: Boolean = false) {
        val wasActive = _state.value.sessionActive
        if (!wasActive && active) {
            warnedAt.clear()
            // New session: delay is back to base
            lastSwitchAt = 0L
            currentLockSeconds = 0
        }
        // Server sent remaining time above the threshold (extended): may warn again
        warnedAt.removeAll { it * 60 < remaining }

        _state.update {
            it.copy(
                sessionActive = active,
                sessionUnlimited = unlimited,
                sessionRemaining = remaining,
            )
        }

        sessionJob?.cancel()
        // Time does not run while paused; the server sends new state when the player starts
        if (active && !unlimited && !paused) {
            // Count locally so the timer runs smoothly even if the connection blinks
            sessionJob = viewModelScope.launch {
                while (_state.value.sessionRemaining > 0) {
                    kotlinx.coroutines.delay(1000)
                    _state.update { it.copy(sessionRemaining = (it.sessionRemaining - 1).coerceAtLeast(0)) }
                    checkWarnings(_state.value.sessionRemaining)
                }
                endSession()
            }
        }

        if (!active && wasActive) endSession()
    }

    private fun checkWarnings(remaining: Int) {
        val minutesLeft = warnThresholds.firstOrNull { t ->
            t !in warnedAt && remaining <= t * 60 && remaining > t * 60 - 5
        } ?: return
        warnedAt += minutesLeft
        showWarning(
            if (minutesLeft == 1) "1 minute left" else "$minutesLeft minutes left"
        )
    }

    private fun showWarning(text: String) {
        warningJob?.cancel()
        warningJob = viewModelScope.launch {
            _state.update { it.copy(sessionWarning = text) }
            kotlinx.coroutines.delay(6000)
            _state.update { it.copy(sessionWarning = null) }
        }
    }

    private fun endSession() {
        sessionJob?.cancel()
        if (!_state.value.musicActive) emit(PlayerCommand.Pause)
        _state.update {
            it.copy(sessionActive = false, sessionRemaining = 0, playing = it.musicActive && it.playing)
        }
    }

    fun continueByChild() {
        val s = _state.value
        if (!s.connected || s.sessionActive || s.childExtensionSeconds <= 0 || s.childExtensionPending) return
        _state.update { it.copy(childExtensionPending = true) }
        client.send("""{"type":"session.child-extend"}""")
        viewModelScope.launch {
            kotlinx.coroutines.delay(5000)
            _state.update { it.copy(childExtensionPending = false) }
        }
    }

    /** Returns whether the child's selection was accepted so the UI can close the feed. */
    fun onVideoSelected(video: FeedVideo): Boolean {
        val s = _state.value
        // Even a late feed tap will not start a video in the last 30 seconds.
        if (s.musicActive || !s.sessionActive || (!s.sessionUnlimited && s.sessionRemaining <= 30)) return false
        if (s.feed.findVideo(video.videoId) == null) return false
        // Tapped the same video: just close the feed
        if (video.videoId == s.currentVideoId) {
            _state.update { it.copy(showFeed = false, collapseFeedTick = it.collapseFeedTick + 1) }
            if (!s.playing) emit(PlayerCommand.Resume)
            return true
        }
        // Frequent switching block: set by the parent in settings
        val left = switchLockLeft()
        if (s.currentVideoId != null && left > 0) {
            showWarning("Wait $left more sec, then you can switch")
            return false
        }
        playVideo(video.videoId, fromParent = false)
        _state.update { it.copy(collapseFeedTick = it.collapseFeedTick + 1) }
        return true
    }

    private fun switchLockLeft(): Int {
        val ms = switchLockUntil - android.os.SystemClock.elapsedRealtime()
        return if (ms > 0) ((ms + 999) / 1000).toInt() else 0
    }

    /** When the child last started a video (elapsedRealtime) and what the delay was. */
    private var lastSwitchAt = 0L
    private var currentLockSeconds = 0

    /**
     * Base delay from settings (60 s). If the child switched right away
     * after the delay ended (within one more base delay),
     * the next delay doubles (2 min). Watched longer: back to base.
     */
    private fun nextLockSeconds(fromParent: Boolean): Int {
        val base = _state.value.feed.settings.switchLockSeconds
        if (base <= 0) return 0
        val now = android.os.SystemClock.elapsedRealtime()
        val quick = !fromParent && lastSwitchAt > 0 &&
            now - lastSwitchAt < (currentLockSeconds + base) * 1000L
        if (!fromParent) lastSwitchAt = now
        return if (quick) base * 2 else base
    }

    private fun startSwitchLock(seconds: Int) {
        currentLockSeconds = seconds
        switchLockJob?.cancel()
        if (seconds <= 0) {
            switchLockUntil = 0
            _state.update { it.copy(switchLockRemaining = 0) }
            return
        }
        switchLockUntil = android.os.SystemClock.elapsedRealtime() + seconds * 1000L
        switchLockJob = viewModelScope.launch {
            while (true) {
                val left = switchLockLeft()
                _state.update { it.copy(switchLockRemaining = left) }
                if (left <= 0) break
                kotlinx.coroutines.delay(1000)
            }
        }
    }

    private fun clearSwitchLock() {
        switchLockJob?.cancel()
        switchLockUntil = 0
        _state.update { it.copy(switchLockRemaining = 0) }
    }

    /** Parent reset from the top timer button: child may switch right away, doubling is cleared. */
    fun resetSwitchLock() {
        clearSwitchLock()
        lastSwitchAt = 0L
        currentLockSeconds = 0
        showWarning(ru.ivol.kidtube.ui.tr("Теперь можно переключить", "You can switch now"))
    }

    private val lastPrefs = app.getSharedPreferences("kidtube_last", android.content.Context.MODE_PRIVATE)

    private fun saveLastVideo(videoId: String?) {
        lastPrefs.edit().apply {
            if (videoId == null) remove("videoId") else putString("videoId", videoId)
        }.apply()
    }

    /** On app open, show the video where we stopped (paused). */
    private fun restoreLastVideo() {
        if (_state.value.currentVideoId != null) return
        val id = lastPrefs.getString("videoId", null) ?: return
        // Parent hid the video: do not cue it again
        val video = _state.value.feed.findVideo(id) ?: run {
            if (_state.value.feed.groups.isNotEmpty()) saveLastVideo(null)
            return
        }
        val start = resumePositionFor(id, video?.duration ?: 0)
        playlistIndex = _state.value.feed.allVideos.indexOfFirst { it.videoId == id }
        lastPosition = start
        _state.update {
            it.copy(currentVideoId = id, currentTitle = video?.title, showFeed = false)
        }
        // The player (WebView) may not be loaded yet; retry on the "ready" event
        pendingCue = PlayerCommand.Cue(id, start)
        viewModelScope.launch {
            while (_commands.subscriptionCount.value == 0) kotlinx.coroutines.delay(100)
            pendingCue?.let { _commands.emit(it) }
        }
    }

    private var pendingCue: PlayerCommand.Cue? = null

    /** Remember the current video position (to disk at most once per 10 s). */
    private fun rememberPosition(force: Boolean = false) {
        if (_state.value.musicActive) return
        val id = _state.value.currentVideoId ?: return
        if (lastPosition > 0) positions[id] = lastPosition
        val now = android.os.SystemClock.elapsedRealtime()
        if (force || now - lastPositionsSave > 10_000) {
            lastPositionsSave = now
            val copy = positions.toMap()
            viewModelScope.launch { store.savePositions(copy) }
        }
    }

    /** Start second: where we stopped, rewound slightly. */
    private fun resumePositionFor(videoId: String, duration: Int): Int {
        val pos = positions[videoId] ?: return 0
        if (pos < 10) return 0
        // Almost finished: start over
        if (duration > 0 && pos > duration - 15) return 0
        return (pos - 3).coerceAtLeast(0)
    }

    private fun playVideo(videoId: String, fromParent: Boolean, title: String? = null) {
        if (_state.value.musicActive) return
        if (!_state.value.sessionActive) {
            Log.w(TAG, "Session not started, not playing video $videoId")
            client.sendJson(ErrorMessage(message = "Session not started. Press \"Start session\" first", videoId = videoId))
            return
        }
        // Save where the previous video stopped
        rememberPosition(force = true)

        val all = _state.value.feed.allVideos
        playlistIndex = all.indexOfFirst { it.videoId == videoId }
        val video = _state.value.feed.findVideo(videoId)
        val start = resumePositionFor(videoId, video?.duration ?: 0)
        lastPosition = start

        _state.update {
            it.copy(
                currentVideoId = videoId,
                currentTitle = video?.title ?: title,
                showFeed = false,
                errorMessage = null,
            )
        }

        saveLastVideo(videoId)
        pendingCue = null
        emit(PlayerCommand.Play(videoId, start))
        val lock = nextLockSeconds(fromParent)
        startSwitchLock(lock)
        if (!fromParent && lock > _state.value.feed.settings.switchLockSeconds) {
            showWarning("Switched too fast. Next switch in ${lock / 60} min")
        }

        // The parent wants to know what the child started
        if (!fromParent && video != null) {
            client.sendJson(FeedSelectedMessage(videoId = videoId, title = video.title))
        }
    }

    private fun playAtOffset(offset: Int) {
        val all = _state.value.feed.allVideos
        if (all.isEmpty()) return
        val next = (playlistIndex + offset).coerceIn(0, all.lastIndex)
        playVideo(all[next].videoId, fromParent = true)
    }

    /** Handles events from the WebView player. */
    fun onPlayerEvent(rawJson: String) {
        val obj = runCatching { json.parseToJsonElement(rawJson) as JsonObject }
            .getOrElse { return }

        val event = obj["event"]?.jsonPrimitive?.content ?: return

        when (event) {
            "ready" -> {
                val hadPending = obj["hadPending"]?.jsonPrimitive?.content == "true"
                val cue = pendingCue
                pendingCue = null
                val currentId = _state.value.currentVideoId
                when {
                    // JS already plays its queued video
                    hadPending -> Unit
                    cue != null && currentId == cue.videoId -> emit(cue)
                    // Page was reloaded (network watchdog): the new player is empty,
                    // put the current video back where it stopped
                    currentId != null && !_state.value.musicActive ->
                        emit(PlayerCommand.Cue(currentId, if (lastPosition > 10) lastPosition - 3 else 0))
                }
            }

            "state" -> {
                val eventId = obj["videoId"]?.jsonPrimitive?.content
                if (eventId != null && eventId != _state.value.currentVideoId) return
                val status = obj["status"]?.jsonPrimitive?.content ?: "idle"
                lastPosition = obj["position"]?.jsonPrimitive?.content?.toIntOrNull() ?: 0
                lastDuration = obj["duration"]?.jsonPrimitive?.content?.toIntOrNull() ?: 0
                obj["volume"]?.jsonPrimitive?.content?.toIntOrNull()?.let { volume = it }

                val wasPlaying = _state.value.playing
                _state.update {
                    it.copy(
                        playing = status == "playing",
                        // Playback just started: the list must not hang over the video
                        collapseFeedTick = if (status == "playing" && !wasPlaying)
                            it.collapseFeedTick + 1 else it.collapseFeedTick,
                    )
                }
                rememberPosition(force = status == "paused")
                if (status == "playing" && !_state.value.musicActive &&
                    (!_state.value.sessionActive || _state.value.gamesMode)
                ) {
                    emit(PlayerCommand.Pause)
                }
                reportState(status)
            }

            // Any tap on the video area collapses the list
            "tap" -> if (_state.value.currentVideoId != null) {
                _state.update {
                    it.copy(showFeed = false, collapseFeedTick = it.collapseFeedTick + 1, tapTick = it.tapTick + 1)
                }
            }

            "progress" -> {
                val eventId = obj["videoId"]?.jsonPrimitive?.content
                if (eventId != null && eventId != _state.value.currentVideoId) return
                if (_state.value.gamesMode && !_state.value.musicActive) {
                    emit(PlayerCommand.Pause)
                    return
                }
                lastPosition = obj["position"]?.jsonPrimitive?.content?.toIntOrNull() ?: 0
                lastDuration = obj["duration"]?.jsonPrimitive?.content?.toIntOrNull() ?: 0
                rememberPosition()
                reportState("playing")
            }

            "ended" -> {
                // Take control before YouTube shows
                // the recommendations grid
                val videoId = _state.value.currentVideoId
                // Ignore a late end event of an already replaced video.
                if (obj["videoId"]?.jsonPrimitive?.content != videoId) return
                TabletSession.reportVideoPlaying(false)
                if (_state.value.musicActive) {
                    _state.update { it.copy(playing = false) }
                    if (videoId != null && appVisible) {
                        client.sendJson(WatchProgressMessage(type = "music.ended", videoId = videoId, position = lastDuration, completed = true))
                    }
                    return
                }
                if (videoId != null) {
                    // Finished: next time start from the beginning. Do not save the old
                    // position again when the next video starts.
                    positions.remove(videoId)
                    lastPosition = 0
                    rememberPosition(force = true)
                    client.sendJson(
                        WatchProgressMessage(
                            videoId = videoId,
                            position = lastDuration,
                            completed = true,
                        )
                    )
                }
                clearSwitchLock()
                _state.update { it.copy(playing = false) }
                val s = _state.value
                val all = s.feed.allVideos.distinctBy { it.videoId }
                val currentIndex = all.indexOfFirst { it.videoId == videoId }
                // Offline cartoons auto-advance only to other local files: YouTube may be unreachable.
                val next = all.getOrNull(currentIndex + 1)?.takeIf {
                    videoId?.startsWith(ru.ivol.kidtube.server.OfflineLibrary.ID_PREFIX) != true ||
                        it.videoId.startsWith(ru.ivol.kidtube.server.OfflineLibrary.ID_PREFIX)
                }
                if (next != null && s.sessionActive &&
                    (s.sessionUnlimited || s.sessionRemaining > 0) &&
                    appVisible && !s.screenLocked
                ) {
                    // Auto-advance is not frequent manual switching:
                    // do not increase the delay or wait for it.
                    playVideo(next.videoId, fromParent = true)
                } else {
                    // Queue ended or watching is not allowed: show
                    // our feed, not YouTube recommendations. The finished video
                    // is no longer kept in the player for another Resume.
                    pendingCue = null
                    saveLastVideo(null)
                    emit(PlayerCommand.Stop)
                    _state.update { it.copy(showFeed = true, currentVideoId = null, currentTitle = null) }
                }
            }

            "error" -> {
                TabletSession.reportVideoPlaying(false)
                val message = obj["message"]?.jsonPrimitive?.content ?: "Player error"
                val videoId = obj["videoId"]?.jsonPrimitive?.content
                Log.w(TAG, "Player: $message")
                clearSwitchLock()
                _state.update { it.copy(errorMessage = message, showFeed = true) }
                client.sendJson(ErrorMessage(message = message, videoId = videoId))
            }
        }
    }

    private fun reportState(status: String) {
        val s = _state.value
        TabletSession.reportVideoPlaying(appVisible && !s.musicActive && status == "playing")
        client.sendJson(
            PlayerStateMessage(
                status = status,
                musicActive = s.musicActive,
                videoId = s.currentVideoId,
                title = s.currentTitle,
                position = lastPosition,
                duration = lastDuration,
                volume = volume,
            )
        )
    }

    /** Switch from the "Мир Кирилла" hub into the cartoons player & feed screen. */
    fun openVideosSection() {
        TabletSession.reportEmbeddedGamePlaying(false)
        _state.update { it.copy(gamesMode = false, gamePlaying = false, showFeed = true) }
    }

    /** Switch from cartoons back to the root "Мир Кирилла" hub (video pauses immediately). */
    fun openGamesHub() {
        emit(PlayerCommand.Pause)
        TabletSession.reportEmbeddedGamePlaying(false)
        _state.update { it.copy(gamesMode = true, gamePlaying = false) }
    }

    /** Track whether an embedded game (vs the root hub) is active so session time ticks. */
    fun onEmbeddedGameActiveChanged(active: Boolean) {
        if (active || _state.value.gamesMode) {
            // Opening any game (Workshop, Pictures, Puzzle, Race) or being on the hub guarantees cartoons are paused
            if (!_state.value.musicActive) emit(PlayerCommand.Pause)
        }
        val effective = active && _state.value.gamesMode && appVisible
        _state.update { it.copy(gamePlaying = active) }
        TabletSession.reportEmbeddedGamePlaying(effective)
    }

    fun showFeed() {
        _state.update { it.copy(showFeed = true) }
    }

    fun dismissError() {
        _state.update { it.copy(errorMessage = null) }
    }

    private fun emit(command: PlayerCommand) {
        if (command is PlayerCommand.Pause || command is PlayerCommand.Stop ||
            command is PlayerCommand.Play || command is PlayerCommand.Cue) TabletSession.reportVideoPlaying(false)
        viewModelScope.launch { _commands.emit(command) }
    }

    suspend fun prepareFullShutdown() {
        client.disconnect()
        TabletSession.reportVideoPlaying(false)
        TabletSession.reportEmbeddedGamePlaying(false)
        TabletSession.reportMusicPlaying(false)
        val current = _state.value
        if (!current.musicActive) {
            current.currentVideoId?.let { if (lastPosition > 0) positions[it] = lastPosition }
            store.savePositions(positions.toMap())
        }
    }

    override fun onCleared() {
        rememberPosition(force = true)
        client.disconnect()
        super.onCleared()
    }

    companion object {
        private const val TAG = "KioskViewModel"
    }
}
