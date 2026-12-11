package ru.ivol.kidtube.games

import android.content.Context
import android.util.Log
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import ru.ivol.kidtube.BuildConfig
import ru.ivol.kidtube.server.Updater
import ru.ivol.kidtube.server.serverJson
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.ArrayDeque
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

/**
 * Embedded HTTP server for "Мир Кирилла" games inside the unified kiosk app.
 *
 * Compatible with `tools/kw.mjs` on port 8090 (`X-Token` header) and also serves
 * local content directly to the embedded WebView.
 *
 * Static lookup order:
 *  1) `filesDir/www` (live files pushed over Wi-Fi via `kw.mjs push`)
 *  2) `assets/kw/web` (bundled games from `game/web`)
 *  3) `assets/kw/public` (picture collection: `catalog.js` and `img/` from `game/public`)
 *  4) Built-in fallback hub (`index.html`, `common.css`, `kw.js`, `games.json`) before `game/` is imported
 *
 * For `/games.json`, the first card `videos` ("Мультики") is automatically prepended
 * if not already listed, so the unified hub always starts with Videos as the very first button.
 */
object KirillWorldServer {
    const val PORT = 8090
    private const val TAG = "KirillWorld"

    interface Ui {
        fun reload()
        fun open(path: String)
        fun eval(js: String): String?
        fun shot(scale: Float): ByteArray
    }

    @Volatile var ui: Ui? = null
    @Volatile var rev: Int = 0
    @Volatile var boundPort: Int = 0
        private set

    private var started = false
    private lateinit var appContext: Context
    private lateinit var wwwDir: File
    private val pool = Executors.newFixedThreadPool(6)
    private val logBuffer = ArrayDeque<String>()

    data class StaticContent(val mime: String, val bytes: ByteArray)

    @Synchronized
    fun startOnce(context: Context) {
        if (started) return
        started = true
        appContext = context.applicationContext
        wwwDir = File(appContext.filesDir, "www").apply { mkdirs() }
        Thread(::acceptLoop, "kirillworld-server").apply {
            isDaemon = true
            start()
        }
    }

    fun log(line: String) {
        val stamp = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
        synchronized(logBuffer) {
            logBuffer.addLast("$stamp $line")
            while (logBuffer.size > 400) logBuffer.removeFirst()
        }
        Log.i(TAG, line)
    }

    fun dumpLog(): String = synchronized(logBuffer) {
        buildString { logBuffer.forEach { append(it).append('\n') } }
    }

    fun filesJson(): String {
        if (!::wwwDir.isInitialized) return "{}"
        val map = LinkedHashMap<String, JsonPrimitive>()
        listFilesMd5(wwwDir, "", map)
        return JsonObject(map).toString()
    }

    fun writePushedFile(rawPath: String, input: InputStream): Long? {
        if (!::wwwDir.isInitialized) return null
        val rel = safePath(rawPath) ?: return null
        val target = File(wwwDir, rel)
        target.parentFile?.mkdirs()
        val tmp = File(target.parentFile, ".${target.name}.part")
        FileOutputStream(tmp).use { input.copyTo(it) }
        if (!tmp.renameTo(target)) {
            tmp.delete()
            throw java.io.IOException("rename failed")
        }
        rev++
        return target.length()
    }

    fun deletePushedFile(rawPath: String): Boolean {
        if (!::wwwDir.isInitialized) return false
        val rel = safePath(rawPath) ?: return false
        File(wwwDir, rel).deleteRecursively()
        rev++
        return true
    }

    fun resetPushedFiles() {
        if (!::wwwDir.isInitialized) return
        wwwDir.deleteRecursively()
        wwwDir.mkdirs()
        rev++
    }

    /**
     * Reads a static resource using the same priority order as HTTP GET, so the
     * embedded WebView can load via `WebViewAssetLoader` / `shouldInterceptRequest`
     * even if port 8090 is temporarily held by the old standalone APK on the tablet.
     */
    fun resolveStatic(rawPath: String): StaticContent? {
        if (!::appContext.isInitialized) return null
        val pathWithIndex = if (rawPath.isEmpty() || rawPath.endsWith("/")) "${rawPath}index.html" else rawPath
        val rel = safePath(pathWithIndex.removePrefix("/")) ?: return null
        val type = mime(rel)

        if (rel == "games.json") {
            val rawBytes = readRawStatic(rel) ?: FALLBACK_GAMES_JSON.toByteArray(StandardCharsets.UTF_8)
            val patched = ensureVideosCardFirst(String(rawBytes, StandardCharsets.UTF_8))
            return StaticContent(type, patched.toByteArray(StandardCharsets.UTF_8))
        }

        val bytes = readRawStatic(rel) ?: fallbackAsset(rel)?.toByteArray(StandardCharsets.UTF_8) ?: return null
        return StaticContent(type, bytes)
    }

    private fun readRawStatic(rel: String): ByteArray? {
        val pushed = File(wwwDir, rel)
        if (pushed.isFile) {
            return runCatching { pushed.readBytes() }.getOrNull()
        }
        for (assetPath in arrayOf("kw/web/$rel", "kw/public/$rel")) {
            val data = runCatching { appContext.assets.open(assetPath).use { it.readBytes() } }.getOrNull()
            if (data != null) return data
        }
        return null
    }

    /** Prepend the "Мультики" card as the very first item on the hub unless already present. */
    private fun ensureVideosCardFirst(rawJson: String): String {
        return runCatching {
            val parsed = serverJson.parseToJsonElement(rawJson) as? JsonArray ?: return rawJson
            val hasVideos = parsed.any { el ->
                val obj = el as? JsonObject ?: return@any false
                val id = (obj["id"] as? JsonPrimitive)?.content
                val native = (obj["native"] as? JsonPrimitive)?.content
                id == "videos" || native == "videos"
            }
            if (hasVideos) return rawJson
            val videoCard = buildJsonObject {
                put("id", "videos")
                put("title", "Мультики")
                put("say", "Мультики")
                put("emoji", "🎬")
                put("color", "#ffd8e4")
                put("native", "videos")
                put("url", "/__videos__")
            }
            val merged = buildJsonArray {
                add(videoCard)
                parsed.forEach { add(it) }
            }
            serverJson.encodeToString(JsonArray.serializer(), merged)
        }.getOrDefault(rawJson)
    }

    private fun acceptLoop() {
        // Log the bind failure once (and again only if the error text changes); retry with backoff
        // 5 s -> 60 s so a busy port does not flood the log every 5 seconds.
        var lastError: String? = null
        var delayMs = 5_000L
        while (true) {
            try {
                ServerSocket().use { server ->
                    server.reuseAddress = true
                    server.bind(InetSocketAddress(PORT))
                    boundPort = PORT
                    log("server listening on $PORT")
                    lastError = null
                    delayMs = 5_000L
                    while (true) {
                        val socket = server.accept()
                        pool.submit { handle(socket) }
                    }
                }
            } catch (e: Exception) {
                boundPort = 0
                val msg = e.message ?: e.javaClass.simpleName
                if (msg != lastError) {
                    log("port $PORT unavailable ($msg), retrying quietly in background")
                    lastError = msg
                }
                try {
                    Thread.sleep(delayMs)
                } catch (_: InterruptedException) {
                    return
                }
                delayMs = (delayMs * 2).coerceAtMost(60_000L)
            }
        }
    }

    private fun handle(socket: Socket) {
        try {
            socket.use { s ->
                s.soTimeout = 120_000
                val input = BufferedInputStream(s.getInputStream())
                val out = BufferedOutputStream(s.getOutputStream(), 64 * 1024)
                val head = readHead(input) ?: return
                val lines = head.split("\r\n")
                val first = lines.firstOrNull()?.split(" ") ?: return
                if (first.size < 2) return
                val method = first[0]
                val target = first[1]
                val headers = HashMap<String, String>()
                for (i in 1 until lines.size) {
                    val idx = lines[i].indexOf(':')
                    if (idx > 0) {
                        headers[lines[i].substring(0, idx).trim().lowercase(Locale.US)] =
                            lines[i].substring(idx + 1).trim()
                    }
                }
                val q = target.indexOf('?')
                val rawPath = if (q >= 0) target.substring(0, q) else target
                val query = if (q >= 0) target.substring(q + 1) else ""
                val path = URLDecoder.decode(rawPath.replace("+", "%2B"), "UTF-8")
                val length = headers["content-length"]?.toLongOrNull() ?: 0L

                when {
                    path.startsWith("/api/") -> {
                        try {
                            handleApi(method, path, query, headers, input, length, out)
                        } catch (e: Exception) {
                            log("api $path failed: $e")
                            val msg = serverJson.encodeToString(JsonPrimitive.serializer(), JsonPrimitive(e.message ?: "error"))
                            sendText(out, 500, "application/json", """{"error":$msg}""")
                        }
                    }
                    method == "GET" || method == "HEAD" -> serveStaticHttp(path, method == "HEAD", out)
                    else -> sendText(out, 405, "text/plain", "method not allowed")
                }
                out.flush()
            }
        } catch (e: Exception) {
            log("request failed: $e")
        }
    }

    private fun handleApi(
        method: String,
        path: String,
        query: String,
        headers: Map<String, String>,
        input: InputStream,
        length: Long,
        out: OutputStream,
    ) {
        if (path == "/api/ping") {
            val payload = buildJsonObject {
                put("app", "kirillworld-unified")
                put("version", BuildConfig.VERSION_NAME)
                put("build", BuildConfig.VERSION_CODE)
                put("rev", rev)
                put("ui", ui != null)
            }.toString()
            sendText(out, 200, "application/json", payload)
            return
        }
        val expectedToken = BuildConfig.KW_TOKEN
        if (expectedToken.isNotEmpty() && expectedToken != headers["x-token"]) {
            sendText(out, 401, "application/json", """{"error":"bad token"}""")
            return
        }
        val view = ui
        val key = "$method " + if (path.startsWith("/api/files/")) "/api/files/" else path
        when (key) {
            "GET /api/files" -> {
                val map = LinkedHashMap<String, JsonPrimitive>()
                listFilesMd5(wwwDir, "", map)
                sendText(out, 200, "application/json", JsonObject(map).toString())
            }
            "PUT /api/files/" -> {
                val rel = safePath(path.removePrefix("/api/files/"))
                if (rel == null) {
                    sendText(out, 400, "text/plain", "bad path")
                    return
                }
                val target = File(wwwDir, rel)
                target.parentFile?.mkdirs()
                val tmp = File(target.parentFile, ".${target.name}.part")
                FileOutputStream(tmp).use { copyExact(input, it, length) }
                if (!tmp.renameTo(target)) {
                    tmp.delete()
                    sendText(out, 500, "text/plain", "rename failed")
                    return
                }
                rev++
                sendText(out, 200, "application/json", """{"ok":true,"size":${target.length()}}""")
            }
            "DELETE /api/files/" -> {
                val rel = safePath(path.removePrefix("/api/files/"))
                if (rel == null) {
                    sendText(out, 400, "text/plain", "bad path")
                    return
                }
                File(wwwDir, rel).deleteRecursively()
                rev++
                sendText(out, 200, "application/json", """{"ok":true}""")
            }
            "POST /api/reset" -> {
                wwwDir.deleteRecursively()
                wwwDir.mkdirs()
                rev++
                sendText(out, 200, "application/json", """{"ok":true}""")
            }
            "POST /api/reload" -> {
                if (view == null) {
                    sendText(out, 409, "application/json", """{"error":"app is not open"}""")
                    return
                }
                view.reload()
                sendText(out, 200, "application/json", """{"ok":true}""")
            }
            "POST /api/open" -> {
                if (view == null) {
                    sendText(out, 409, "application/json", """{"error":"app is not open"}""")
                    return
                }
                val body = String(readBody(input, length), StandardCharsets.UTF_8).trim()
                view.open(body)
                sendText(out, 200, "application/json", """{"ok":true}""")
            }
            "POST /api/eval" -> {
                if (view == null) {
                    sendText(out, 409, "application/json", """{"error":"app is not open"}""")
                    return
                }
                val js = String(readBody(input, length), StandardCharsets.UTF_8)
                val result = view.eval(js)
                sendText(out, 200, "application/json", result ?: "null")
            }
            "GET /api/shot" -> {
                if (view == null) {
                    sendText(out, 409, "application/json", """{"error":"app is not open"}""")
                    return
                }
                var scale = 0.5f
                for (part in query.split("&")) {
                    if (part.startsWith("scale=")) {
                        scale = part.removePrefix("scale=").toFloatOrNull() ?: 0.5f
                    }
                }
                val jpeg = view.shot(scale)
                writeHead(out, 200, "image/jpeg", jpeg.size.toLong())
                out.write(jpeg)
            }
            "GET /api/log" -> {
                sendText(out, 200, "text/plain; charset=utf-8", dumpLog())
            }
            "PUT /api/apk" -> {
                val apk = File(appContext.cacheDir, "upload-${System.currentTimeMillis()}.apk")
                FileOutputStream(apk).use { copyExact(input, it, length) }
                log("apk received: ${apk.length()} bytes")
                Updater.accept(appContext, apk)
                Updater.requestInstall(appContext)
                sendText(out, 200, "application/json", """{"status":"confirm-on-tablet"}""")
            }
            else -> sendText(out, 404, "application/json", """{"error":"unknown api"}""")
        }
    }

    private fun serveStaticHttp(path: String, headOnly: Boolean, out: OutputStream) {
        val pathWithIndex = if (path.endsWith("/")) "${path}index.html" else path
        val rel = safePath(pathWithIndex.removePrefix("/"))
        if (rel == null) {
            sendText(out, 400, "text/plain", "bad path")
            return
        }
        // Stream large pushed files directly without buffering into RAM
        if (rel != "games.json") {
            val pushed = File(wwwDir, rel)
            if (pushed.isFile) {
                writeHead(out, 200, mime(rel), pushed.length())
                if (!headOnly) {
                    FileInputStream(pushed).use { copyExact(it, out, -1) }
                }
                return
            }
        }
        val content = resolveStatic(path)
        if (content == null) {
            sendText(out, 404, "text/plain", "not found: $rel")
            return
        }
        writeHead(out, 200, content.mime, content.bytes.size.toLong())
        if (!headOnly) out.write(content.bytes)
    }

    private fun readHead(input: InputStream): String? {
        val buf = ByteArrayOutputStream()
        var state = 0
        while (true) {
            val b = input.read()
            if (b == -1) return null
            buf.write(b)
            if (buf.size() > 32 * 1024) return null
            state = when {
                (state == 0 || state == 2) && b == '\r'.code -> state + 1
                (state == 1 || state == 3) && b == '\n'.code -> state + 1
                b == '\r'.code -> 1
                else -> 0
            }
            if (state == 4) return buf.toString("UTF-8")
        }
    }

    private fun safePath(raw: String): String? {
        val clean = raw.replace('\\', '/').trimStart('/')
        if (clean.isEmpty()) return null
        for (part in clean.split('/')) {
            if (part.isEmpty() || part == "..") return null
        }
        return clean
    }

    fun mime(name: String): String {
        val n = name.lowercase(Locale.US)
        return when {
            n.endsWith(".html") -> "text/html; charset=utf-8"
            n.endsWith(".js") || n.endsWith(".mjs") -> "text/javascript; charset=utf-8"
            n.endsWith(".css") -> "text/css; charset=utf-8"
            n.endsWith(".json") -> "application/json; charset=utf-8"
            n.endsWith(".svg") -> "image/svg+xml"
            n.endsWith(".png") -> "image/png"
            n.endsWith(".jpg") || n.endsWith(".jpeg") -> "image/jpeg"
            n.endsWith(".webp") -> "image/webp"
            n.endsWith(".mp3") -> "audio/mpeg"
            n.endsWith(".ogg") -> "audio/ogg"
            n.endsWith(".wav") -> "audio/wav"
            n.endsWith(".woff2") -> "font/woff2"
            else -> "application/octet-stream"
        }
    }

    private fun writeHead(out: OutputStream, code: Int, type: String, len: Long) {
        val sb = StringBuilder()
        sb.append("HTTP/1.1 ").append(code).append(if (code < 300) " OK" else " ERR").append("\r\n")
        sb.append("Content-Type: ").append(type).append("\r\n")
        if (len >= 0) sb.append("Content-Length: ").append(len).append("\r\n")
        sb.append("Cache-Control: no-cache\r\n")
        sb.append("Access-Control-Allow-Origin: *\r\n")
        sb.append("Connection: close\r\n\r\n")
        out.write(sb.toString().toByteArray(StandardCharsets.UTF_8))
    }

    private fun sendText(out: OutputStream, code: Int, type: String, body: String) {
        val bytes = body.toByteArray(StandardCharsets.UTF_8)
        writeHead(out, code, type, bytes.size.toLong())
        out.write(bytes)
    }

    private fun readBody(input: InputStream, length: Long): ByteArray {
        require(length <= 4 * 1024 * 1024) { "body too large" }
        val buf = ByteArrayOutputStream()
        copyExact(input, buf, length)
        return buf.toByteArray()
    }

    private fun copyExact(input: InputStream, out: OutputStream, length: Long) {
        val buf = ByteArray(64 * 1024)
        var left = length
        while (length < 0 || left > 0) {
            val max = if (length < 0) buf.size else minOf(buf.size.toLong(), left).toInt()
            val n = input.read(buf, 0, max)
            if (n < 0) break
            out.write(buf, 0, n)
            left -= n
        }
        if (length >= 0 && left > 0) throw java.io.IOException("body truncated")
    }

    private fun listFilesMd5(dir: File, prefix: String, into: MutableMap<String, JsonPrimitive>) {
        val children = dir.listFiles() ?: return
        for (f in children) {
            if (f.name.startsWith(".")) continue
            if (f.isDirectory) listFilesMd5(f, "$prefix${f.name}/", into)
            else into["$prefix${f.name}"] = JsonPrimitive(md5(f))
        }
    }

    private fun md5(f: File): String {
        val md = MessageDigest.getInstance("MD5")
        FileInputStream(f).use { input ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                md.update(buf, 0, n)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    private fun fallbackAsset(rel: String): String? = when (rel) {
        "index.html" -> FALLBACK_INDEX_HTML
        "common.css" -> FALLBACK_COMMON_CSS
        "kw.js" -> FALLBACK_KW_JS
        else -> null
    }

    private const val FALLBACK_GAMES_JSON = "[]"

    private val FALLBACK_COMMON_CSS = """
        * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
        html, body { margin: 0; height: 100%; overflow: hidden; touch-action: none; overscroll-behavior: none; }
        body { background: linear-gradient(180deg, #dff1ff 0%, #fef6e4 100%); font-family: "Nunito", "Comic Sans MS", system-ui, sans-serif; color: #23405c; }
        img { -webkit-user-drag: none; pointer-events: none; }
        .home-btn { position: fixed; left: 2vh; top: 2vh; width: 11vh; height: 11vh; border-radius: 50%; background: #fff; box-shadow: 0 0.8vh 0 rgba(35, 64, 92, 0.18); display: flex; align-items: center; justify-content: center; font-size: 6vh; z-index: 50; }
        .home-btn:active { transform: scale(0.9); }
    """.trimIndent()

    private val FALLBACK_KW_JS = """
        (function () {
          const native = window.Android || null;
          const kw = (window.kw = {});
          kw.native = !!native;
          kw.say = (text) => { try { native && native.say(text); } catch (e) {} };
          kw.buzz = (ms) => { try { native ? native.buzz(ms || 30) : navigator.vibrate && navigator.vibrate(ms || 30); } catch (e) {} };
          kw.openVideos = () => { try { native && native.openVideos && native.openVideos(); } catch (e) {} };
          kw.openCollection = () => { try { native && native.openCollection && native.openCollection(); } catch (e) {} };
          kw.from = () => "";
          kw.exit = () => {};
          kw.go = (url) => {
            if (url === "/__videos__") { kw.openVideos(); return; }
            location.href = url;
          };
          kw.onBack = null;
          window.kwBack = () => {
            if (kw.onBack) return !!kw.onBack();
            if (location.pathname !== "/" && location.pathname !== "/index.html") {
              location.href = "/";
              return true;
            }
            return false;
          };
          let ctx = null;
          function audio() {
            if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
            if (ctx.state === "suspended") ctx.resume();
            return ctx;
          }
          function tone(freq, start, dur, type, vol) {
            const a = audio(); if (!a) return;
            const t = a.currentTime + start;
            const o = a.createOscillator(), g = a.createGain();
            o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(vol || 0.25, t + 0.015);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
          }
          kw.sound = { tap: () => tone(520, 0, 0.1, "sine", 0.2) };
          window.addEventListener("pointerdown", () => audio(), { once: true, capture: true });
          document.addEventListener("contextmenu", (e) => e.preventDefault());
        })();
    """.trimIndent()

    private val FALLBACK_INDEX_HTML = """
        <!doctype html>
        <html lang="ru">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
          <title>Мир ребёнка</title>
          <link rel="stylesheet" href="/common.css" />
          <style>
            body { display: flex; flex-direction: column; }
            h1 { margin: 2.5vh 0 1vh; text-align: center; font-size: 6vh; color: #23405c; }
            .grid { flex: 1; display: flex; flex-wrap: wrap; gap: 3vh; justify-content: center; align-content: center; padding: 2vh 4vw 6vh; }
            .card { width: 38vh; height: 38vh; border-radius: 5vh; background: #fff; box-shadow: 0 1.2vh 0 rgba(35, 64, 92, 0.15); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.5vh; transition: transform 0.15s; }
            .card:active { transform: scale(0.94); }
            .card .icon { width: 24vh; height: 24vh; border-radius: 3vh; background-size: cover; background-position: center; display: flex; align-items: center; justify-content: center; font-size: 15vh; }
            .card .name { font-size: 4vh; font-weight: 800; color: #23405c; }
            .ver { position: fixed; right: 2vw; bottom: 1.2vh; font-size: 1.9vh; color: #9bb3c9; }
          </style>
        </head>
        <body>
          <h1>Во что поиграем?</h1>
          <div class="grid" id="grid"></div>
          <div class="ver" id="ver"></div>
          <script src="/kw.js"></script>
          <script>
            fetch("/games.json", { cache: "no-store" })
              .then((r) => r.json())
              .then((games) => {
                const grid = document.getElementById("grid");
                for (const g of games) {
                  if (g.native && !kw.native) continue;
                  const card = document.createElement("div");
                  card.className = "card";
                  card.style.background = g.color || "#fff";
                  const icon = document.createElement("div");
                  icon.className = "icon";
                  if (g.image) icon.style.backgroundImage = "url('" + g.image + "')";
                  else icon.textContent = g.emoji || "🎲";
                  const name = document.createElement("div");
                  name.className = "name";
                  name.textContent = g.title;
                  card.append(icon, name);
                  card.onclick = () => {
                    kw.sound.tap();
                    if (g.say) kw.say(g.say);
                    setTimeout(() => {
                      if (g.native === "videos" || g.url === "/__videos__") kw.openVideos();
                      else if (g.native === "collection") kw.openCollection();
                      else kw.go(g.url);
                    }, 150);
                  };
                  grid.appendChild(card);
                }
              });
            try { document.getElementById("ver").textContent = window.Android ? Android.version() : "web"; } catch (e) {}
          </script>
        </body>
        </html>
    """.trimIndent()
}
