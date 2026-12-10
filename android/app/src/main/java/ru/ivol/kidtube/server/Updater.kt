package ru.ivol.kidtube.server

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.io.File

/**
 * Auto-update (push): the Mac uploads the APK via POST /api/update,
 * the kiosk shows "Update available", and the button opens the system install dialog.
 */
object Updater {
    private const val TAG = "KidTubeUpdate"

    data class State(
        val currentVersion: String = "",
        val currentCode: Long = 0,
        val availableVersion: String? = null,
        val availableCode: Long = 0,
        val installing: Boolean = false,
        val message: String? = null,
        val installRequested: Boolean = false,
    ) {
        val hasUpdate get() = availableVersion != null && availableCode > currentCode
    }

    private val _state = MutableStateFlow(State())
    val state: StateFlow<State> = _state

    private val handler = android.os.Handler(android.os.Looper.getMainLooper())
    private var confirmation: Intent? = null
    private var sessionId: Int? = null

    private var initialized = false

    internal fun acceptsResult(id: Int): Boolean = sessionId == null || sessionId == id

    fun openConfirmation(ctx: Context) {
        val intent = confirmation ?: run {
            setMessage("Confirmation not received yet. If it takes too long, cancel the attempt.", installing = true)
            return
        }
        runCatching { ctx.startActivity(Intent(intent).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            .onFailure { setMessage("Failed to open confirmation: ${it.message}", installing = true) }
    }

    @Synchronized fun cancelInstall(ctx: Context) {
        val installer = ctx.packageManager.packageInstaller
        val ids = sessionId?.let { listOf(it) } ?: installer.mySessions
            .filter { it.appPackageName == ctx.packageName }.map { it.sessionId }
        try {
            ids.forEach { installer.abandonSession(it) }
            sessionId = null
            confirmation = null
            _state.value = _state.value.copy(installing = false, installRequested = false, message = "Install attempt cancelled. You can retry.")
        } catch (e: Exception) {
            setMessage("Failed to cancel installation: ${e.message}", installing = true)
        }
    }

    internal fun pending(ctx: Context, intent: Intent?) {
        if (intent == null) {
            cancelInstall(ctx)
            setMessage("Android did not provide the confirmation dialog. Retry the update.")
            return
        }
        confirmation = intent
        setMessage("Confirm the update in the Android system dialog", installing = true)
        openConfirmation(ctx)
    }

    internal fun completed(ctx: Context) {
        confirmation = null
        sessionId = null
        _state.value = State()
        init(ctx)
        setMessage("Updated")
    }

    private fun apkFile(ctx: Context) = File(ctx.filesDir, "update.apk")

    @Synchronized fun init(ctx: Context) {
        val info = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        val code = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
        _state.value = _state.value.copy(currentVersion = info.versionName.orEmpty(), currentCode = code)
        // APK from a previous upload: offer again if newer, otherwise delete
        val f = apkFile(ctx)
        if (f.exists()) {
            val (v, c) = readApk(ctx, f) ?: (null to 0L)
            if (v != null && c > code) _state.value = _state.value.copy(availableVersion = v, availableCode = c)
            else {
                f.delete()
                _state.value = _state.value.copy(availableVersion = null, availableCode = 0)
            }
        } else {
            _state.value = _state.value.copy(availableVersion = null, availableCode = 0)
        }
        if (!initialized) {
            initialized = true
            val pending = ctx.packageManager.packageInstaller.mySessions
                .firstOrNull { it.appPackageName == ctx.packageName }
            if (pending != null) {
                sessionId = pending.sessionId
                setMessage("An Android installation is pending. You can cancel the attempt and retry.", installing = true)
            }
        }
    }

    private fun readApk(ctx: Context, f: File): Pair<String, Long>? {
        val pi = ctx.packageManager.getPackageArchiveInfo(f.absolutePath, 0) ?: return null
        if (pi.packageName != ctx.packageName) return null
        val c = if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else @Suppress("DEPRECATION") pi.versionCode.toLong()
        return pi.versionName.orEmpty() to c
    }

    /** Accept an uploaded APK (already in a temp file). Returns a description for the API response. */
    @Synchronized fun accept(ctx: Context, tmp: File): Map<String, Any?> {
        if (_state.value.installing || _state.value.installRequested) {
            tmp.delete()
            throw PanelActions.ClientError(409, "Installation already requested")
        }
        val parsed = readApk(ctx, tmp)
        if (parsed == null) {
            tmp.delete()
            throw PanelActions.ClientError(400, "This is not a KidTube APK")
        }
        val (v, c) = parsed
        val cur = _state.value
        if (c <= cur.currentCode) {
            tmp.delete()
            throw PanelActions.ClientError(409, "Version $v ($c) is not newer than installed ${cur.currentVersion} (${cur.currentCode})")
        }
        val dst = apkFile(ctx)
        dst.delete()
        if (!tmp.renameTo(dst)) { tmp.copyTo(dst, overwrite = true); tmp.delete() }
        _state.value = cur.copy(availableVersion = v, availableCode = c, installing = false, message = null)
        Log.i(TAG, "Update received $v ($c)")
        return status()
    }

    fun status(): Map<String, Any?> {
        val s = _state.value
        return mapOf(
            "currentVersion" to s.currentVersion,
            "currentCode" to s.currentCode,
            "availableVersion" to s.availableVersion,
            "availableCode" to s.availableCode,
            "hasUpdate" to s.hasUpdate,
            "installing" to s.installing,
            "message" to s.message,
            "installRequested" to s.installRequested,
        )
    }

    /** Upload itself starts nothing. Only an explicit parent command does. */
    @Synchronized fun requestInstall(ctx: Context): Map<String, Any?> {
        if (!_state.value.hasUpdate) throw PanelActions.ClientError(409, "No new version uploaded")
        if (_state.value.installing || _state.value.installRequested) return status()
        _state.value = _state.value.copy(installRequested = true, message = "Installation requested. Confirm on the tablet")
        try {
            ctx.startActivity(Intent(ctx, ru.ivol.kidtube.KioskActivity::class.java).addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            ))
        } catch (e: Exception) {
            _state.value = _state.value.copy(installRequested = false, message = "Open KidTube and press Update: ${e.message}")
            throw PanelActions.ClientError(409, "Failed to open KidTube for installation")
        }
        return status()
    }

    @Synchronized fun consumeInstallRequest(): Boolean {
        if (!_state.value.installRequested) return false
        _state.value = _state.value.copy(installRequested = false)
        return true
    }

    /** Whether the "Install unknown apps" permission must be granted first. */
    fun canInstall(ctx: Context) = ctx.packageManager.canRequestPackageInstalls()

    fun unknownSourcesIntent(ctx: Context) =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    /** Start installation. The system shows the "Update?" dialog. */
    @Synchronized fun install(ctx: Context) {
        if (_state.value.installing) return
        if (!_state.value.hasUpdate) { setMessage("No new version"); return }
        val f = apkFile(ctx)
        if (!f.exists()) { setMessage("Update file not found"); return }
        _state.value = _state.value.copy(installing = true, message = null)
        try {
            val installer = ctx.packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
            params.setAppPackageName(ctx.packageName)
            if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED)
            val id = installer.createSession(params)
            sessionId = id
            installer.openSession(id).use { session ->
                session.openWrite("kidtube.apk", 0, f.length()).use { out ->
                    f.inputStream().use { it.copyTo(out) }
                    session.fsync(out)
                }
                val intent = Intent(ctx, UpdateReceiver::class.java)
                val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                val pi = PendingIntent.getBroadcast(ctx, id, intent, flags)
                session.commit(pi.intentSender)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Installation error", e)
            sessionId?.let { runCatching { ctx.packageManager.packageInstaller.abandonSession(it) } }
            sessionId = null
            setMessage("Error: ${e.message}")
        }
    }

    internal fun setMessage(msg: String?, installing: Boolean = false) {
        _state.value = _state.value.copy(installing = installing, message = msg)
        if (!installing) {
            confirmation = null
            val snapshot = _state.value
            handler.postDelayed({
                if (_state.value === snapshot) _state.value = snapshot.copy(message = null)
            }, 8000)
        }
    }
}

/** Installation result from PackageInstaller. */
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
        if (!Updater.acceptsResult(id)) return
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        Log.i("KidTubeUpdate", "Session $id result: $status")
        when (status) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                Updater.pending(context, confirm)
            }
            PackageInstaller.STATUS_SUCCESS -> Updater.completed(context)
            else -> {
                val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
                Log.w("KidTubeUpdate", "Installation failed: $status $msg")
                Updater.setMessage(if (status == PackageInstaller.STATUS_FAILURE_ABORTED) "Update cancelled" else "Failed: $msg")
            }
        }
    }
}

@Suppress("unused")
private fun PackageManager.dummy() = Unit
