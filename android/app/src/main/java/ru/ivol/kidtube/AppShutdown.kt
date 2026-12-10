package ru.ivol.kidtube

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import ru.ivol.kidtube.server.KidTubeServerService
import java.lang.ref.WeakReference

/** Explicit parent shutdown, independent of the player/WebSocket connection. */
object AppShutdown {
    private val handler = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var activity = WeakReference<KioskActivity>(null)
    @Volatile var requested = false
        private set

    fun isStopped(context: Context) = context.getSharedPreferences("kidtube_lifecycle", Context.MODE_PRIVATE)
        .getBoolean("stoppedByParent", false)

    fun allowManualStart(context: Context) {
        context.getSharedPreferences("kidtube_lifecycle", Context.MODE_PRIVATE)
            .edit().putBoolean("stoppedByParent", false).commit()
    }

    fun attach(value: KioskActivity) { activity = WeakReference(value) }
    fun detach(value: KioskActivity) { if (activity.get() === value) activity.clear() }

    @Synchronized fun schedule(context: Context) {
        if (requested) return
        requested = true
        val app = context.applicationContext
        // Let the HTTP response reach the parent before stopping its server.
        handler.postDelayed({
            scope.launch {
                app.getSharedPreferences("kidtube_lifecycle", Context.MODE_PRIVATE)
                    .edit().putBoolean("stoppedByParent", true).commit()
                runCatching { activity.get()?.prepareFullShutdown() }
                    .onFailure { Log.w("KidTubeShutdown", "Player cleanup failed", it) }
                GlobalTouchOverlay.stop()
                openSystemHome(app)
                val manager = app.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                manager.appTasks.forEach { task -> runCatching { task.finishAndRemoveTask() } }
                // Explicitly stop the sticky service BEFORE killing the process.
                // Its onDestroy persists server data and then calls finishProcess().
                if (!app.stopService(Intent(app, KidTubeServerService::class.java))) finishProcess()
            }
        }, 750)
    }

    fun openSystemHome(context: Context) {
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val target = context.packageManager.queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY)
            .firstOrNull { it.activityInfo.packageName != context.packageName } ?: return
        runCatching {
            context.startActivity(home.setClassName(target.activityInfo.packageName, target.activityInfo.name)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }.onFailure { Log.w("KidTubeShutdown", "Cannot open system launcher", it) }
    }

    fun finishProcess() {
        handler.postDelayed({ Process.killProcess(Process.myPid()) }, 500)
    }
}
