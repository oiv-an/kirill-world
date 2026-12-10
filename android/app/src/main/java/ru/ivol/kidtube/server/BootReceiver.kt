package ru.ivol.kidtube.server

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Starts the server after tablet reboot so the panel works without opening the kiosk. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED ||
            intent.action == Intent.ACTION_LOCKED_BOOT_COMPLETED ||
            intent.action == "android.intent.action.QUICKBOOT_POWERON" ||
            // After an update (including auto-update); otherwise the panel is unavailable until the kiosk is opened manually
            intent.action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            KidTubeServerService.start(context)
        }
    }
}
