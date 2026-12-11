package ru.ivol.kidtube.server

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import ru.ivol.kidtube.KioskActivity
import java.net.Inet4Address
import java.net.NetworkInterface

/**
 * Background service with the web server. Always alive: started by the app
 * and after tablet reboot (BootReceiver). The icon stays in the notification shade:
 * without it Android would kill the server within minutes.
 */
class KidTubeServerService : Service() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var server: PanelServer? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        startForegroundCompat(buildNotification("Starting..."))
        ru.ivol.kidtube.GlobalTouchOverlay.start(applicationContext)

        // Without these locks the sleeping tablet turns off Wi-Fi and the panel is unreachable from the Mac
        wakeLock = (getSystemService(POWER_SERVICE) as PowerManager)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "KidTube:server").apply { acquire() }
        @Suppress("DEPRECATION")
        wifiLock = (applicationContext.getSystemService(WIFI_SERVICE) as WifiManager)
            .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "KidTube:wifi").apply { acquire() }

        scope.launch {
            runCatching {
                OfflineLibrary.init(applicationContext)
                ru.ivol.kidtube.games.KirillWorldServer.startOnce(applicationContext)
                val store = CollectionStore(applicationContext).apply { load() }
                ru.ivol.kidtube.ui.Tr.lang = store.data.settings.childLanguage
                val youtube = YouTubeApi { store.data.settings.youtubeApiKey.ifBlank { DEFAULT_API_KEY } }
                val hub = Hub(store, scope)
                val actions = PanelActions(store, youtube, hub)
                server = PanelServer(applicationContext, store, youtube, hub, actions).also { it.start(PORT) }

                val address = "http://${localIp() ?: "tablet"}:$PORT"
                Log.i(TAG, "Panel: $address")
                notify(buildNotification("Panel: $address"))

                // No periodic YouTube API polling: the collection is a local cache.
                // The API is used only when the parent adds a source or presses "refresh" in the panel.
                // Old quota errors are cleared so sources do not show a stale red message.
                store.data.sources.forEach { if (it.lastError?.let { e -> e.contains("quota") || e.contains("\u043a\u0432\u043e\u0442\u0430") } == true) it.lastError = null }
            }.onFailure {
                Log.e(TAG, "Server failed to start", it)
                notify(buildNotification("Server error: ${it.message}"))
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "release_global_touch") {
            ru.ivol.kidtube.GlobalTouchOverlay.showParentMenu()
        }
        return if (ru.ivol.kidtube.AppShutdown.requested || ru.ivol.kidtube.AppShutdown.isStopped(this)) {
            stopSelf()
            START_NOT_STICKY
        } else START_STICKY
    }

    override fun onDestroy() {
        ru.ivol.kidtube.GlobalTouchOverlay.stop()
        runCatching { server?.stop() }.onFailure { Log.e(TAG, "Server cleanup failed", it) }
        scope.cancel()
        runCatching { wakeLock?.release() }
        runCatching { wifiLock?.release() }
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
        if (ru.ivol.kidtube.AppShutdown.requested) ru.ivol.kidtube.AppShutdown.finishProcess()
    }

    private fun startForegroundCompat(n: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, n)
        }
    }

    private fun notify(n: Notification) {
        (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIF_ID, n)
    }

    private fun buildNotification(text: String): Notification {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "KidTube server", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, KioskActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
        )
        val release = PendingIntent.getService(
            this, 1, Intent(this, KidTubeServerService::class.java).setAction("release_global_touch"),
            PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle("KidTube is running")
            .setContentText(text)
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(android.R.drawable.ic_lock_lock, "Parent menu", release)
            .build()
    }

    private fun localIp(): String? =
        NetworkInterface.getNetworkInterfaces().toList()
            .filter { it.isUp && !it.isLoopback }
            .flatMap { it.inetAddresses.toList() }
            .firstOrNull { it is Inet4Address && !it.isLoopbackAddress }
            ?.hostAddress

    companion object {
        private const val TAG = "KidTubeServer"
        private const val CHANNEL = "kidtube-server"
        private const val NOTIF_ID = 42
        const val PORT = 8080
        private const val REFRESH_MINUTES = 60
        /** Optional build-time key from git-ignored `.youtube-api-key`; can also be set in the panel settings. */
        val DEFAULT_API_KEY: String get() = ru.ivol.kidtube.BuildConfig.YOUTUBE_API_KEY

        fun start(context: Context) {
            if (ru.ivol.kidtube.AppShutdown.requested || ru.ivol.kidtube.AppShutdown.isStopped(context)) return
            ContextCompat.startForegroundService(context, Intent(context, KidTubeServerService::class.java))
        }
    }
}
