package ru.ivol.kidtube

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ru.ivol.kidtube.server.Updater
import android.util.Log
import android.view.KeyEvent
import android.webkit.JavascriptInterface
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.ViewModelProvider
import kotlinx.coroutines.launch
import androidx.webkit.WebViewAssetLoader
import ru.ivol.kidtube.games.KirillWorldView
import ru.ivol.kidtube.kiosk.KioskManager
import ru.ivol.kidtube.ui.KioskScreen
import ru.ivol.kidtube.ui.PinDialog

class KioskActivity : ComponentActivity() {

    private lateinit var kiosk: KioskManager
    private lateinit var webView: WebView
    private lateinit var gamesWeb: KirillWorldView
    private lateinit var vm: KioskViewModel

    private var showPinDialog by mutableStateOf(false)
    private val touchHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private var musicBrightnessActive = false
    private var musicDimmed = false
    private var brightnessBeforeMusic = -1f
    private var swallowWakeGesture = false
    private val dimMusicScreen: Runnable = object : Runnable {
        override fun run() {
            if (musicBrightnessActive && !showPinDialog && !GlobalTouchOverlay.parentMenuOpen) setMusicDimmed(true)
            else if (musicBrightnessActive) touchHandler.postDelayed(this, 30_000)
        }
    }
    private val overlayTouch: () -> Unit = { wakeMusicScreen() }

    private fun setMusicDimmed(dimmed: Boolean) {
        musicDimmed = dimmed
        window.attributes = window.attributes.apply {
            screenBrightness = if (dimmed) 0.05f else brightnessBeforeMusic
        }
    }

    private fun updateMusicBrightness(active: Boolean) {
        if (musicBrightnessActive == active) return
        musicBrightnessActive = active
        touchHandler.removeCallbacks(dimMusicScreen)
        if (active) {
            brightnessBeforeMusic = window.attributes.screenBrightness
            setMusicDimmed(true)
        } else {
            setMusicDimmed(false)
        }
    }

    private fun wakeMusicScreen() {
        if (!musicBrightnessActive) return
        setMusicDimmed(false)
        touchHandler.removeCallbacks(dimMusicScreen)
        touchHandler.postDelayed(dimMusicScreen, 30_000)
    }

    private var cornerHeld = false
    private var swallowGesture = false
    private val unlockHold = Runnable {
        if (cornerHeld && TouchLock.locked.value) showPinDialog = true
        cornerHeld = false
    }

    private val parentSwipe by lazy {
        ParentSwipe(resources.displayMetrics.density) {
            GlobalTouchOverlay.showParentMenu()
        }
    }
    private val emergencyMinimize: () -> Unit = {
        cancelUnlockHold()
        showPinDialog = false
        swallowGesture = false
        kiosk.disable()
        moveTaskToBack(true)
    }

    override fun dispatchTouchEvent(event: android.view.MotionEvent): Boolean {
        if (event.actionMasked == android.view.MotionEvent.ACTION_DOWN) {
            swallowWakeGesture = musicDimmed
            wakeMusicScreen()
        }
        if (swallowWakeGesture) {
            if (event.actionMasked == android.view.MotionEvent.ACTION_UP ||
                event.actionMasked == android.view.MotionEvent.ACTION_CANCEL) swallowWakeGesture = false
            return true
        }
        if (parentSwipe.onTouch(event)) {
            cancelUnlockHold()
            if (event.actionMasked == android.view.MotionEvent.ACTION_POINTER_DOWN && event.pointerCount == 3) {
                val cancel = android.view.MotionEvent.obtain(event)
                cancel.action = android.view.MotionEvent.ACTION_CANCEL
                super.dispatchTouchEvent(cancel)
                cancel.recycle()
            }
            return true
        }
        if (!TouchLock.locked.value && !swallowGesture) return super.dispatchTouchEvent(event)
        val cornerSize = 96 * resources.displayMetrics.density
        val inCorner = event.x >= window.decorView.width - cornerSize &&
            event.y >= window.decorView.height - cornerSize
        when (event.actionMasked) {
            android.view.MotionEvent.ACTION_DOWN -> {
                swallowGesture = true
                cornerHeld = inCorner
                if (cornerHeld) touchHandler.postDelayed(unlockHold, 5000)
            }
            android.view.MotionEvent.ACTION_MOVE -> if (!inCorner) cancelUnlockHold()
            android.view.MotionEvent.ACTION_POINTER_DOWN -> cancelUnlockHold()
            android.view.MotionEvent.ACTION_UP, android.view.MotionEvent.ACTION_CANCEL -> {
                cancelUnlockHold()
                swallowGesture = false
            }
        }
        return true
    }

    private fun cancelUnlockHold() {
        cornerHeld = false
        touchHandler.removeCallbacks(unlockHold)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (AppShutdown.requested || (AppShutdown.isStopped(this) &&
                intent.hasCategory(android.content.Intent.CATEGORY_HOME))) {
            AppShutdown.openSystemHome(this)
            finishAndRemoveTask()
            return
        }
        AppShutdown.allowManualStart(this)
        ru.ivol.kidtube.server.KidTubeServerService.start(this)
        AppShutdown.attach(this)
        TouchLock.init(this)
        kiosk = KioskManager(this)
        vm = ViewModelProvider(this)[KioskViewModel::class.java]
        webView = createWebView()
        gamesWeb = KirillWorldView(
            activity = this,
            onOpenVideos = { vm.openVideosSection() },
            onActiveGameChanged = { active -> vm.onEmbeddedGameActiveChanged(active) },
        )

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                handleKioskBack()
            }
        })

        Updater.init(this)
        requestNotificationsPermission()

        setContent {
            val state by vm.state.collectAsStateWithLifecycle()
            val update by Updater.state.collectAsStateWithLifecycle()
            val touchLocked by TouchLock.locked.collectAsStateWithLifecycle()

            KioskScreen(
                state = state,
                webView = webView,
                gamesView = gamesWeb.container,
                onVideoClick = { vm.onVideoSelected(it) },
                onCornerHold = { showPinDialog = true },
                update = update,
                onInstallUpdate = { startUpdate() },
                onChildContinue = { vm.continueByChild() },
                onOpenFeed = { vm.shuffleFeedOnOpen() },
                onResetSwitchLock = { vm.resetSwitchLock() },
                onOpenGames = { openGamesHub() },
            )

            if (!touchLocked && (update.hasUpdate || update.message != null)) {
                UpdateBanner(update, onInstall = { startUpdate() })
            }

            if (showPinDialog) {
                PinDialog(
                    expectedPin = EXIT_PIN,
                    onSuccess = {
                        showPinDialog = false
                        if (TouchLock.locked.value) {
                            TouchLock.setLocked(false)
                        } else {
                            kiosk.disable()
                            finish()
                        }
                    },
                    onDismiss = { showPinDialog = false },
                )
            }
        }

        lifecycleScope.launch {
            TouchLock.locked.collect { locked ->
                cancelUnlockHold()
                if (locked) {
                    showPinDialog = false
                    // Cancel an already started WebView/Compose touch on remote lock.
                    val now = android.os.SystemClock.uptimeMillis()
                    val cancel = android.view.MotionEvent.obtain(now, now, android.view.MotionEvent.ACTION_CANCEL, 0f, 0f, 0)
                    window.decorView.dispatchTouchEvent(cancel)
                    cancel.recycle()
                }
            }
        }
        observeCommands()
        kiosk.enable()
        lifecycleScope.launch {
            repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED) {
                try {
                    vm.state.collect { state ->
                        updateMusicBrightness(state.musicActive)
                        // Keep the screen on only during allowed playback.
                        // When paused or finished, the system sleep timeout applies.
                        // The flag does not wake an already sleeping tablet.
                        val activeChildUse = (state.gamesMode && state.gamePlaying) || (!state.gamesMode && state.playing)
                        kiosk.keepScreenOn(
                            (state.musicActive && state.playing) ||
                                (activeChildUse && state.sessionActive && !state.dayExhausted &&
                                    (state.sessionUnlimited || state.sessionRemaining > 0))
                        )
                    }
                } finally {
                    kiosk.keepScreenOn(false)
                }
            }
        }

        // Parent pressed "Minimize" in the panel
        lifecycleScope.launch {
            vm.minimize.collect {
                kiosk.disable()
                moveTaskToBack(true)
            }
        }
        lifecycleScope.launch {
            repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.RESUMED) {
                Updater.state.collect { update ->
                    if (update.installRequested && Updater.consumeInstallRequest()) startUpdate()
                }
            }
        }
        requestOverlayPermissionOnce()
    }

    /**
     * "Open from panel" on Android 14 works from the background only with the
     * "Display over other apps" permission. Asked once.
     */
    private fun requestOverlayPermissionOnce() {
        if (android.provider.Settings.canDrawOverlays(this)) return
        val prefs = getSharedPreferences("kidtube_ui", MODE_PRIVATE)
        if (prefs.getBoolean("overlayAsked", false)) return
        prefs.edit().putBoolean("overlayAsked", true).apply()
        runCatching {
            startActivity(
                android.content.Intent(
                    android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    android.net.Uri.parse("package:$packageName"),
                )
            )
        }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        if (AppShutdown.requested) return
        // Opened from the panel or returned from the games: re-assert the kiosk.
        // This is not a parent unlock: no PIN, TouchLock and timer stay as they are.
        kiosk.enable()
    }

    /** Return from cartoons to the root "Мир Кирилла" hub inside the same locked window. */
    private fun openGamesHub() {
        if (TouchLock.locked.value || showPinDialog) return
        webView.evaluateJavascript("kidPause()", null)
        vm.openGamesHub()
        gamesWeb.openHub()
    }

    /** Back gesture / Back key: navigates within games or from cartoons back to the hub, never exits the app. */
    private fun handleKioskBack() {
        if (TouchLock.locked.value || showPinDialog || !::vm.isInitialized) return
        val s = vm.state.value
        if (s.musicActive || s.screenLocked || !s.sessionActive) return
        if (s.gamesMode) {
            gamesWeb.handleBack()
        } else {
            openGamesHub()
        }
    }

    override fun onStart() {
        super.onStart()
        if (!::vm.isInitialized) return
        KidGames.active = false
        ParentEscape.minimize = emergencyMinimize
        GlobalTouchOverlay.onShieldTouch = overlayTouch
        vm.onVisibilityChanged(true)
    }

    override fun onStop() {
        cancelUnlockHold()
        updateMusicBrightness(false)
        swallowWakeGesture = false
        if (GlobalTouchOverlay.onShieldTouch === overlayTouch) GlobalTouchOverlay.onShieldTouch = null
        parentSwipe.reset()
        if (ParentEscape.minimize === emergencyMinimize) ParentEscape.minimize = null
        if (::vm.isInitialized) vm.onVisibilityChanged(false)
        super.onStop()
    }

    private fun requestNotificationsPermission() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }
    }

    /** "Update" button: first time asks for install permission, then the system dialog. */
    private fun startUpdate() {
        if (!Updater.state.value.hasUpdate || Updater.state.value.installing) return
        webView.evaluateJavascript("kidPause()", null)
        if (!Updater.canInstall(this)) {
            kiosk.disable()
            startActivity(Updater.unknownSourcesIntent(this))
            Updater.setMessage("Allow installs for KidTube and press \"Update\" again")
            return
        }
        // Lock task may block the installer window
        kiosk.disable()
        Updater.install(this)
    }

    /** Executes ViewModel commands in the JavaScript player. */
    private fun observeCommands() {
        lifecycleScope.launch {
            vm.commands.collect { command ->
                val js = when (command) {
                    is PlayerCommand.Play ->
                        "kidPlay('${command.videoId}', ${command.startSeconds})"
                    is PlayerCommand.Cue ->
                        "kidCue('${command.videoId}', ${command.startSeconds})"
                    PlayerCommand.Pause -> "kidPause()"
                    PlayerCommand.Resume -> "kidResume()"
                    PlayerCommand.Stop -> "kidStop()"
                    is PlayerCommand.Seek -> "kidSeek(${command.seconds})"
                    is PlayerCommand.Volume -> "kidVolume(${command.value})"
                }
                Log.i("KidTubePlayer", "Player command: $js")
                webView.evaluateJavascript(js) { result ->
                    Log.i("KidTubePlayer", "JS result: $result")
                }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(): WebView = WebView(this).apply {
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            // Offline cartoons are streamed from the built-in server at http://127.0.0.1:8080
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            // Without this YouTube serves the mobile layout with foreign elements
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
        }

        setBackgroundColor(android.graphics.Color.BLACK)
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false

        // Bridge through which JS reports player events
        addJavascriptInterface(PlayerBridge(), "KidTube")
        webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                Log.i("KidTubePlayer", "JS ${message.messageLevel()}: ${message.message()} (${message.sourceId()}:${message.lineNumber()})")
                ru.ivol.kidtube.server.OfflineLibrary.debug("JS ${message.messageLevel()}: ${message.message()} (:${message.lineNumber()})")
                return true
            }
        }

        // YouTube now rejects embeds from the shared appassets.androidplatform.net host
        // (player error 152). Identify the app by its application ID, as YouTube requires.
 val assets = WebViewAssetLoader.Builder()
     .setDomain(PLAYER_HOST)
     .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this@KioskActivity))
     .build()
        ru.ivol.kidtube.server.OfflineLibrary.init(applicationContext)
        webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest,
            ): android.webkit.WebResourceResponse? {
                val url = request.url
                if (url.host == PLAYER_HOST && url.path?.startsWith("/offline/") == true) {
                    return offlineResponse(url.path!!, request.requestHeaders)
                }
                return assets.shouldInterceptRequest(url)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                // The IFrame Player API loads the nested iframe as a navigation;
                // external clicks into YouTube from the main window are blocked.
                if (!request.isForMainFrame) return false
                return request.url.host != PLAYER_HOST
                   }
               }
       
               // HTTPS origin instead of file://: the YouTube IFrame API requires a proper origin.
               loadUrl("https://$PLAYER_HOST/assets/player.html")
           }

    /**
     * Offline cartoons for the player page: /offline/{key}/video (with Range for seeking)
     * and /offline/{key}/thumb. Same origin as player.html, so no mixed-content issues.
     */
    private fun offlineResponse(path: String, headers: Map<String, String>): android.webkit.WebResourceResponse {
        ru.ivol.kidtube.server.OfflineLibrary.debug("INTERCEPT $path range=${headers.entries.firstOrNull { it.key.equals("Range", true) }?.value}")
        val parts = path.trim('/').split('/')
        val key = parts.getOrNull(1)
        val lib = ru.ivol.kidtube.server.OfflineLibrary
        val notFound = android.webkit.WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), java.io.ByteArrayInputStream(ByteArray(0)))
        if (parts.size != 3 || !lib.validKey(key)) return notFound
        if (parts[2] == "thumb") {
            val f = lib.thumbFile(key!!)
            return if (f.isFile) android.webkit.WebResourceResponse("image/jpeg", null, f.inputStream()) else notFound
        }
        if (parts[2] != "video") return notFound
        val f = lib.videoFile(key!!)
        if (!f.isFile) return notFound
        val total = f.length()
        val rangeHeader = headers.entries.firstOrNull { it.key.equals("Range", ignoreCase = true) }?.value
        val m = rangeHeader?.let { Regex("""bytes=(\d*)-(\d*)""").find(it) }
        var start = 0L
        var end = total - 1
        if (m != null) {
            val (a, b) = m.destructured
            if (a.isEmpty() && b.isNotEmpty()) start = (total - b.toLong()).coerceAtLeast(0)
            else if (a.isNotEmpty()) {
                start = a.toLong()
                b.toLongOrNull()?.let { end = it.coerceAtMost(total - 1) }
            }
        }
        if (start >= total) start = 0
        val length = end - start + 1
        val stream = java.io.FileInputStream(f).apply { channel.position(start) }
        val bounded = object : java.io.FilterInputStream(stream) {
            var left = length
            override fun read(): Int = if (left <= 0) -1 else super.read().also { if (it >= 0) left-- }
            override fun read(b: ByteArray, off: Int, len: Int): Int {
                if (left <= 0) return -1
                val n = super.read(b, off, minOf(len.toLong(), left).toInt())
                if (n > 0) left -= n
                return n
            }
        }
        val out = mutableMapOf(
            "Accept-Ranges" to "bytes",
            "Content-Length" to length.toString(),
            "Access-Control-Allow-Origin" to "*",
        )
        return if (m != null) {
            out["Content-Range"] = "bytes $start-$end/$total"
            android.webkit.WebResourceResponse("video/mp4", null, 206, "Partial Content", out, bounded)
        } else android.webkit.WebResourceResponse("video/mp4", null, 200, "OK", out, bounded)
    }

    /** Receiver of events from JavaScript. */
    private inner class PlayerBridge {
        @JavascriptInterface
        fun onPlayerEvent(json: String) {
            Log.i("KidTubePlayer", "Event: $json")
            runOnUiThread { vm.onPlayerEvent(json) }
        }
    }

    /**
     * Suppress buttons that could exit.
     * Volume stays: the child needs it.
     */
    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        return when (keyCode) {
            KeyEvent.KEYCODE_BACK -> {
                if (event?.repeatCount == 0) handleKioskBack()
                true
            }
            KeyEvent.KEYCODE_HOME,
            KeyEvent.KEYCODE_APP_SWITCH,
            KeyEvent.KEYCODE_MENU,
            KeyEvent.KEYCODE_SEARCH,
            -> true

            else -> super.onKeyDown(keyCode, event)
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        // System bars come back after dialogs and notifications,
        // so hide them again every time
        if (hasFocus && ::kiosk.isInitialized && !AppShutdown.requested) kiosk.hideSystemBars()
    }

    override fun onResume() {
        super.onResume()
        if (::gamesWeb.isInitialized) gamesWeb.onResume()
        if (::kiosk.isInitialized && !AppShutdown.requested) kiosk.hideSystemBars()
    }

    override fun onPause() {
        if (::gamesWeb.isInitialized) gamesWeb.onPause()
        super.onPause()
    }

    /** Save playback before removing the task; do not rely on ViewModel.onCleared coroutines. */
    suspend fun prepareFullShutdown() {
        kiosk.disable()
        touchHandler.removeCallbacksAndMessages(null)
        webView.stopLoading()
        webView.onPause()
        if (::gamesWeb.isInitialized) gamesWeb.onPause()
        vm.prepareFullShutdown()
    }

    override fun onDestroy() {
        AppShutdown.detach(this)
        cancelUnlockHold()
        touchHandler.removeCallbacks(dimMusicScreen)
        if (::gamesWeb.isInitialized) {
            gamesWeb.destroy()
        }
        if (::webView.isInitialized) {
            (webView.parent as? android.view.ViewGroup)?.removeView(webView)
            webView.destroy()
        }
        super.onDestroy()
    }

    @Composable
    private fun UpdateBanner(update: Updater.State, onInstall: () -> Unit) {
        Box(Modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.BottomCenter) {
            Row(
                Modifier
                    .background(Color(0xE6202A44), RoundedCornerShape(16.dp))
                    .padding(horizontal = 20.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                val text = when {
                    update.installing -> update.message ?: "Installing update…"
                    update.message != null && !update.hasUpdate -> update.message
                    update.message != null -> "${update.message}"
                    else -> "Update available ${update.availableVersion}"
                }
                Text(text, color = Color.White, fontSize = 18.sp)
                if (update.hasUpdate && !update.installing) {
                    Button(onClick = onInstall) { Text("Update", fontSize = 18.sp) }
                }
                if (update.installing) {
                    Button(onClick = { kiosk.disable(); Updater.openConfirmation(this@KioskActivity) }) {
                        Text("Confirm", fontSize = 16.sp)
                    }
                    Button(onClick = { Updater.cancelInstall(this@KioskActivity) }) {
                        Text("Cancel", fontSize = 16.sp)
                    }
                }
            }
        }
    }

    companion object {
        // Hardcoded on purpose: the app is installed manually on a single tablet
        private const val EXIT_PIN = "4321"
               // Player page host = application ID (YouTube embedder identity, see createWebView)
        private const val PLAYER_HOST = "ru.ivol.kidtube"
    }
}
