package ru.ivol.kidtube.games

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.speech.tts.TextToSpeech
import android.view.PixelCopy
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import ru.ivol.kidtube.BuildConfig
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

/**
 * Embedded WebView controller for the "Мир Кирилла" hub and games.
 *
 * Uses a dedicated local HTTPS origin (`https://kw.kidtube.local/`) intercepted directly
 * through `KirillWorldServer.resolveStatic(...)`, so:
 *  - WebAudio and media unlock work cleanly without external port dependencies;
 *  - live-pushed files in `filesDir/www` override bundled APK assets immediately on reload;
 *  - there is zero port conflict even if an older APK is still installed on the tablet.
 */
class KirillWorldView(
    private val activity: Activity,
    private val onOpenVideos: () -> Unit,
    private val onActiveGameChanged: (Boolean) -> Unit,
) : KirillWorldServer.Ui {

    private val main = Handler(Looper.getMainLooper())
    val container: FrameLayout = FrameLayout(activity).apply {
        setBackgroundColor(BG_COLOR)
    }

    private var webView: WebView? = null
    private var tts: TextToSpeech? = null
    @Volatile private var ttsReady = false
    private var currentUrl = "${BASE}index.html"
    @Volatile var inSubGame = false
        private set

    init {
        KirillWorldServer.startOnce(activity.applicationContext)
        createWebView()
        tts = TextToSpeech(activity) { status ->
            if (status == TextToSpeech.SUCCESS) {
                tts?.language = Locale("ru", "RU")
                tts?.setSpeechRate(0.9f)
                ttsReady = true
            }
        }
        KirillWorldServer.ui = this
    }

    private fun updatePathState(url: String) {
        val path = runCatching { android.net.Uri.parse(url).path.orEmpty() }.getOrDefault("")
        val onHub = path.isEmpty() || path == "/" || path == "/index.html"
        val playing = !onHub
        if (inSubGame != playing) {
            inSubGame = playing
            onActiveGameChanged(playing)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView() {
        webView?.let { old ->
            container.removeView(old)
            old.destroy()
        }
        val view = WebView(activity).apply {
            setBackgroundColor(BG_COLOR)
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                cacheMode = WebSettings.LOAD_NO_CACHE
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                textZoom = 100
            }
            overScrollMode = View.OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            addJavascriptInterface(Bridge(), "Android")
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                    val src = m.sourceId().orEmpty().removePrefix(BASE)
                    KirillWorldServer.log("js ${m.messageLevel()}: ${m.message()} ($src:${m.lineNumber()})")
                    return true
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest,
                ): WebResourceResponse? {
                    val uri = request.url
                    if (uri.host != HOST) {
                        return WebResourceResponse(
                            "text/plain",
                            "utf-8",
                            403,
                            "Forbidden",
                            emptyMap(),
                            ByteArrayInputStream(ByteArray(0)),
                        )
                    }
                    val path = uri.path ?: "/index.html"
                    val res = KirillWorldServer.resolveStatic(path)
                        ?: return WebResourceResponse(
                            "text/plain",
                            "utf-8",
                            404,
                            "Not Found",
                            mapOf("Cache-Control" to "no-cache"),
                            ByteArrayInputStream("not found: $path".toByteArray()),
                        )
                    val mimeOnly = res.mime.substringBefore(';').trim()
                    val encoding = if (res.mime.contains("charset=", ignoreCase = true)) "utf-8" else null
                    return WebResourceResponse(
                        mimeOnly,
                        encoding,
                        200,
                        "OK",
                        mapOf(
                            "Cache-Control" to "no-cache",
                            "Access-Control-Allow-Origin" to "*",
                        ),
                        ByteArrayInputStream(res.bytes),
                    )
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest,
                ): Boolean {
                    val uri = request.url
                    if (uri.host != HOST) return true
                    if (uri.path == "/__videos__") {
                        main.post { onOpenVideos() }
                        return true
                    }
                    return false
                }

                override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                    if (url.startsWith(BASE)) {
                        currentUrl = url
                        updatePathState(url)
                    }
                }

                override fun onPageFinished(view: WebView, loaded: String) {
                    if (loaded.startsWith(BASE)) {
                        currentUrl = loaded
                        updatePathState(loaded)
                    }
                }

                override fun onRenderProcessGone(
                    view: WebView,
                    detail: RenderProcessGoneDetail,
                ): Boolean {
                    KirillWorldServer.log("webview renderer gone, recreating")
                    if (view === webView) {
                        webView = null
                        container.removeView(view)
                        view.destroy()
                        main.postDelayed({ createWebView() }, 300)
                    }
                    return true
                }
            }
        }
        webView = view
        container.addView(view, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        view.loadUrl(currentUrl)
    }

    /** Navigate back inside a game (`window.kwBack()`) or return to the hub. Never exits the app. */
    fun handleBack() {
        val w = webView ?: return
        w.evaluateJavascript("(window.kwBack && window.kwBack()) ? 1 : 0") { result ->
            if (result != "1" && inSubGame) {
                openHub()
            }
        }
    }

    fun openHub() {
        open("index.html")
    }

    fun onResume() {
        KirillWorldServer.ui = this
        webView?.onResume()
    }

    fun onPause() {
        runCatching { tts?.stop() }
        webView?.onPause()
    }

    fun destroy() {
        if (KirillWorldServer.ui === this) KirillWorldServer.ui = null
        runCatching { tts?.shutdown() }
        tts = null
        webView?.let { w ->
            (w.parent as? android.view.ViewGroup)?.removeView(w)
            w.destroy()
        }
        webView = null
    }

    private inner class Bridge {
        @JavascriptInterface
        fun openVideos() {
            main.post { onOpenVideos() }
        }

        @JavascriptInterface
        fun openCollection() {
            main.post { open("games/pictures/index.html") }
        }

        @JavascriptInterface
        fun say(text: String?) {
            if (ttsReady && !text.isNullOrBlank()) {
                tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "kw-say")
            }
        }

        @JavascriptInterface
        fun buzz(ms: Int) {
            val v = activity.getSystemService(Vibrator::class.java)
            if (v != null && v.hasVibrator()) {
                val duration = ms.coerceIn(10, 400).toLong()
                v.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE))
            }
        }

        @JavascriptInterface
        fun version(): String = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"

        /** Unified app: the hub itself is the root screen, so no standalone exit button is needed. */
        @JavascriptInterface
        fun launchedFrom(): String = ""

        @JavascriptInterface
        fun exitApp() {
            main.post { openHub() }
        }
    }

    // ---- KirillWorldServer.Ui (for tools/kw.mjs remote control) ----

    override fun reload() {
        main.post {
            val w = webView
            if (w != null) w.reload() else createWebView()
        }
    }

    override fun open(path: String) {
        if (path == "__videos__" || path == "/__videos__") {
            main.post { onOpenVideos() }
            return
        }
        val clean = path.trim().removePrefix("/")
        val target = if (path.startsWith("http")) path else "$BASE${clean.ifEmpty { "index.html" }}"
        main.post {
            currentUrl = target
            updatePathState(target)
            webView?.loadUrl(target)
        }
    }

    override fun eval(js: String): String? {
        val done = CountDownLatch(1)
        val ref = AtomicReference<String?>("null")
        main.post {
            val w = webView
            if (w == null) {
                done.countDown()
                return@post
            }
            w.evaluateJavascript(js) { value ->
                ref.set(value)
                done.countDown()
            }
        }
        check(done.await(10, TimeUnit.SECONDS)) { "eval timeout" }
        return ref.get()
    }

    override fun shot(scale: Float): ByteArray {
        val decor = activity.window.decorView
        val w = decor.width
        val h = decor.height
        check(w > 0 && h > 0) { "window not laid out" }
        val full = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val done = CountDownLatch(1)
        val code = AtomicInteger(-1)
        PixelCopy.request(activity.window, full, { r ->
            code.set(r)
            done.countDown()
        }, main)
        check(done.await(5, TimeUnit.SECONDS) && code.get() == PixelCopy.SUCCESS) {
            "pixel copy failed ${code.get()}"
        }
        val clamped = scale.coerceIn(0.1f, 1f)
        val small = Bitmap.createScaledBitmap(
            full,
            (w * clamped).toInt().coerceAtLeast(1),
            (h * clamped).toInt().coerceAtLeast(1),
            true,
        )
        val out = ByteArrayOutputStream()
        small.compress(Bitmap.CompressFormat.JPEG, 75, out)
        full.recycle()
        small.recycle()
        return out.toByteArray()
    }

    companion object {
        private const val HOST = "kw.kidtube.local"
        private const val BASE = "https://$HOST/"
        private const val BG_COLOR = 0xFFE8F4FD.toInt()
    }
}
