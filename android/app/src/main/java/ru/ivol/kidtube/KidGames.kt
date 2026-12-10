package ru.ivol.kidtube

import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Games app "Мир Кирилла" (separate APK). It is allowed inside Lock Task Mode,
 * so the child can play but still cannot leave the kiosk.
 * The games return to KidTube by starting our launch intent and finishing.
 */
object KidGames {
    const val PACKAGE = "ru.ivol.kirillworld"
    private const val TAG = "KidGames"

    /** Last known device-owner state from KioskManager.enable(); null = kiosk not enabled yet. */
    @Volatile var deviceOwner: Boolean? = null

    /** True from launch until KidTube is visible again: fallback time accounting without usage access. */
    @Volatile var active = false

    fun installed(context: Context): Boolean =
        runCatching { context.packageManager.getLaunchIntentForPackage(PACKAGE) != null }.getOrDefault(false)

    /** Starts the games hub. "from=kidtube" makes the games show the 📺 return button. */
    fun launch(context: Context): Boolean {
        val intent = context.packageManager.getLaunchIntentForPackage(PACKAGE) ?: return false
        intent.putExtra("from", "kidtube").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return runCatching { context.startActivity(intent) }
            .onSuccess {
                active = true
                Log.i(TAG, "Games launched (deviceOwner=$deviceOwner)")
            }
            .onFailure { Log.w(TAG, "Failed to launch games: ${it.message}") }
            .isSuccess
    }
}
