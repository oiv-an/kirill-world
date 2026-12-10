package ru.ivol.kirillworld;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;

/**
 * Keeps the game server alive in the background (foreground service with a
 * quiet notification).
 */
public class GameService extends Service {
    private static final String CHANNEL = "server";
    private PowerManager.WakeLock cpu;
    private WifiManager.WifiLock wifi;

    static void start(Context ctx) {
        Intent i = new Intent(ctx, GameService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26)
                ctx.startForegroundService(i);
            else
                ctx.startService(i);
        } catch (Exception e) {
            // Background start may be refused; the activity starts the server directly
            // anyway.
            GameServer.log("service start refused: " + e);
            GameServer.startOnce(ctx);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(
                new NotificationChannel(CHANNEL, "Game server", NotificationManager.IMPORTANCE_MIN));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle("Мир Кирилла")
                .setContentText("http://" + ip() + ":" + GameServer.PORT)
                .setContentIntent(open)
                .setOngoing(true)
                .build();
        if (Build.VERSION.SDK_INT >= 34)
            startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else
            startForeground(1, n);
        cpu = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kirillworld:server");
        cpu.acquire();
        wifi = ((WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE))
                .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "kirillworld:wifi");
        wifi.acquire();
        GameServer.startOnce(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (cpu != null && cpu.isHeld())
            cpu.release();
        if (wifi != null && wifi.isHeld())
            wifi.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    static String ip() {
        try {
            for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!nif.isUp() || nif.isLoopback())
                    continue;
                for (InetAddress a : Collections.list(nif.getInetAddresses()))
                    if (a instanceof Inet4Address)
                        return a.getHostAddress();
            }
        } catch (Exception ignored) {
        }
        return "?";
    }
}
