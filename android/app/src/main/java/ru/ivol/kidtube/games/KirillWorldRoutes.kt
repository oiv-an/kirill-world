package ru.ivol.kidtube.games

import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.application.call
import io.ktor.server.request.header
import io.ktor.server.request.receiveChannel
import io.ktor.server.request.receiveText
import io.ktor.server.response.respondBytes
import io.ktor.server.response.respondText
import io.ktor.server.routing.Routing
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.put
import io.ktor.utils.io.jvm.javaio.toInputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import ru.ivol.kidtube.BuildConfig
import ru.ivol.kidtube.server.Updater
import java.io.File

/**
 * Exposes the "Мир Кирилла" live-push API on Ktor port 8080 under `/api/kw`
 * so `node game/tools/kw.mjs push|watch|eval|shot|log|apk` always reaches the unified
 * app even if the old standalone APK is still occupying port 8090 on the tablet.
 */
fun Routing.kirillWorldRoutes(context: android.content.Context) {
    fun checkToken(call: ApplicationCall): Boolean {
        val expected = BuildConfig.KW_TOKEN
        return expected.isEmpty() || call.request.header("X-Token") == expected
    }

    suspend fun ApplicationCall.unauthorized() =
        respondText("""{"error":"bad token"}""", ContentType.Application.Json, HttpStatusCode.Unauthorized)

    get("/api/kw/ping") {
        val payload = buildJsonObject {
            put("app", "kirillworld-unified")
            put("version", BuildConfig.VERSION_NAME)
            put("build", BuildConfig.VERSION_CODE)
            put("rev", KirillWorldServer.rev)
            put("ui", KirillWorldServer.ui != null)
        }.toString()
        call.respondText(payload, ContentType.Application.Json)
    }

    get("/api/kw/files") {
        if (!checkToken(call)) return@get call.unauthorized()
        call.respondText(KirillWorldServer.filesJson(), ContentType.Application.Json)
    }

    put("/api/kw/files/{path...}") {
        if (!checkToken(call)) return@put call.unauthorized()
        val rel = call.parameters.getAll("path")?.joinToString("/").orEmpty()
        val size = withContext(Dispatchers.IO) {
            call.receiveChannel().toInputStream().use { input ->
                KirillWorldServer.writePushedFile(rel, input)
            }
        } ?: return@put call.respondText("bad path", status = HttpStatusCode.BadRequest)
        call.respondText("""{"ok":true,"size":$size}""", ContentType.Application.Json)
    }

    delete("/api/kw/files/{path...}") {
        if (!checkToken(call)) return@delete call.unauthorized()
        val rel = call.parameters.getAll("path")?.joinToString("/").orEmpty()
        if (!KirillWorldServer.deletePushedFile(rel)) {
            return@delete call.respondText("bad path", status = HttpStatusCode.BadRequest)
        }
        call.respondText("""{"ok":true}""", ContentType.Application.Json)
    }

    post("/api/kw/reset") {
        if (!checkToken(call)) return@post call.unauthorized()
        KirillWorldServer.resetPushedFiles()
        call.respondText("""{"ok":true}""", ContentType.Application.Json)
    }

    post("/api/kw/reload") {
        if (!checkToken(call)) return@post call.unauthorized()
        val ui = KirillWorldServer.ui
            ?: return@post call.respondText("""{"error":"app is not open"}""", ContentType.Application.Json, HttpStatusCode.Conflict)
        ui.reload()
        call.respondText("""{"ok":true}""", ContentType.Application.Json)
    }

    post("/api/kw/open") {
        if (!checkToken(call)) return@post call.unauthorized()
        val ui = KirillWorldServer.ui
            ?: return@post call.respondText("""{"error":"app is not open"}""", ContentType.Application.Json, HttpStatusCode.Conflict)
        ui.open(call.receiveText().trim())
        call.respondText("""{"ok":true}""", ContentType.Application.Json)
    }

    post("/api/kw/eval") {
        if (!checkToken(call)) return@post call.unauthorized()
        val ui = KirillWorldServer.ui
            ?: return@post call.respondText("""{"error":"app is not open"}""", ContentType.Application.Json, HttpStatusCode.Conflict)
        val js = call.receiveText()
        val result = withContext(Dispatchers.IO) { ui.eval(js) } ?: "null"
        call.respondText(result, ContentType.Application.Json)
    }

    get("/api/kw/shot") {
        if (!checkToken(call)) return@get call.unauthorized()
        val ui = KirillWorldServer.ui
            ?: return@get call.respondText("""{"error":"app is not open"}""", ContentType.Application.Json, HttpStatusCode.Conflict)
        val scale = call.request.queryParameters["scale"]?.toFloatOrNull() ?: 0.5f
        val jpeg = withContext(Dispatchers.IO) { ui.shot(scale) }
        call.respondBytes(jpeg, ContentType.Image.JPEG)
    }

    get("/api/kw/log") {
        if (!checkToken(call)) return@get call.unauthorized()
        call.respondText(KirillWorldServer.dumpLog(), ContentType.Text.Plain)
    }

    put("/api/kw/apk") {
        if (!checkToken(call)) return@put call.unauthorized()
        val apk = File(context.cacheDir, "upload-${System.currentTimeMillis()}.apk")
        withContext(Dispatchers.IO) {
            call.receiveChannel().toInputStream().use { input ->
                apk.outputStream().use { input.copyTo(it) }
            }
        }
        KirillWorldServer.log("apk received: ${apk.length()} bytes")
        Updater.accept(context, apk)
        Updater.requestInstall(context)
        call.respondText("""{"status":"confirm-on-tablet"}""", ContentType.Application.Json)
    }
}
