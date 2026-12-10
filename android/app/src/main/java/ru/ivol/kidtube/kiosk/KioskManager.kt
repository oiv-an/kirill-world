package ru.ivol.kidtube.kiosk

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.util.Log
import android.view.View
import android.view.WindowManager
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/**
 * Keeps the tablet in kiosk mode.
 *
 * Works on two levels:
 *  - device owner: Lock Task Mode locks the device completely, no exit;
 *  - without device owner: Screen Pinning plus the launcher role; the child
 *    will not figure out how to exit, but it can technically be bypassed.
 */
class KioskManager(private val activity: Activity) {

    private val dpm =
        activity.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager

    private val adminComponent =
        ComponentName(activity, KioskDeviceAdminReceiver::class.java)

    val isDeviceOwner: Boolean
        get() = dpm.isDeviceOwnerApp(activity.packageName)

    /** Enables the kiosk. Keep-screen-on is controlled separately by session state. */
    fun enable() {
        hideSystemBars()

        val owner = isDeviceOwner
        ru.ivol.kidtube.KidGames.deviceOwner = owner
        Log.i(TAG, "enable: deviceOwner=$owner")
        if (owner) {
            // Allow only ourselves and the games app; lock-task features stay at defaults
            // (no status bar, recents, home or notifications).
            runCatching {
                dpm.setLockTaskPackages(
                    adminComponent,
                    arrayOf(activity.packageName, ru.ivol.kidtube.KidGames.PACKAGE),
                )
            }.onFailure { Log.w(TAG, "setLockTaskPackages: ${it.message}") }
        }

        runCatching { activity.startLockTask() }
            .onFailure { Log.w(TAG, "startLockTask: ${it.message}") }
    }

    /** Disables the kiosk; called only after a correct PIN. */
    fun disable() {
        runCatching { activity.stopLockTask() }
            .onFailure { Log.w(TAG, "stopLockTask: ${it.message}") }
        keepScreenOn(false)
    }

    /**
     * Hides the system bars.
     * Call again on every focus return: Android periodically
     * shows them again, e.g. after a system dialog.
     */
    fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(activity.window, false)
        val controller = WindowInsetsControllerCompat(
            activity.window,
            activity.window.decorView,
        )
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            @Suppress("DEPRECATION")
            activity.window.decorView.systemUiVisibility =
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                    View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_FULLSCREEN or
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        }
    }

    fun keepScreenOn(on: Boolean) {
        if (on) {
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    companion object {
        private const val TAG = "KioskManager"
    }
}
