package ru.ivol.kidtube

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Process

/** Called under the TabletSession monitor. Does not count an unknown app as a game. */
object ForegroundUsage {
    private var cursor = 0L
    private var foreground: String? = null
    private var homes = emptySet<String>()
    private var homesCheckedAt = 0L

    fun permitted(context: Context): Boolean = runCatching {
        val ops = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName) == AppOpsManager.MODE_ALLOWED
    }.getOrDefault(false)

    fun reset() { cursor = 0; foreground = null; homesCheckedAt = 0 }

    fun current(context: Context): String? {
        if (!permitted(context)) { reset(); return null }
        val now = System.currentTimeMillis()
        return runCatching {
            if (now - homesCheckedAt > 60_000 || homesCheckedAt == 0L) {
                val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
                homes = context.packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
                    .map { it.activityInfo.packageName }.toSet() - context.packageName
                homesCheckedAt = now
            }
            if (cursor == 0L || now < cursor || now - cursor > 60_000) {
                foreground = null
                cursor = now - 24 * 60 * 60_000L
            }
            val events = (context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager)
                .queryEvents(cursor, now)
            val event = UsageEvents.Event()
            while (events.hasNextEvent()) {
                events.getNextEvent(event)
                when (event.eventType) {
                    UsageEvents.Event.ACTIVITY_RESUMED -> foreground = event.packageName
                    // STOP of the old Activity may arrive after RESUME of a new one in the same package.
                    UsageEvents.Event.ACTIVITY_PAUSED ->
                        if (foreground == event.packageName) foreground = null
                    UsageEvents.Event.DEVICE_SHUTDOWN -> foreground = null
                }
            }
            // The boundary is re-applied: identical events are idempotent.
            cursor = now
            foreground
        }.getOrElse { foreground = null; null }
    }

    fun isExternalApp(context: Context, packageName: String?): Boolean =
        packageName != null && packageName != context.packageName && packageName !in homes &&
            packageName !in setOf("com.android.systemui", "com.android.settings", "com.google.android.permissioncontroller", "com.android.permissioncontroller")
}
