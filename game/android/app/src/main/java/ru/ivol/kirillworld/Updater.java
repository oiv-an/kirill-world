package ru.ivol.kirillworld;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Self-update: installs an APK pushed from the Mac. Android asks the parent to
 * confirm once per update.
 */
public final class Updater {
    private Updater() {
    }

    static String install(Context ctx, File apk) {
        try {
            if (Build.VERSION.SDK_INT >= 26 && !ctx.getPackageManager().canRequestPackageInstalls()) {
                // First time only: open the "Install unknown apps" switch for this app.
                Intent settings = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        android.net.Uri.parse("package:" + ctx.getPackageName()));
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(settings);
                return "allow-unknown-apps-then-retry";
            }
            PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                    PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(ctx.getPackageName());
            int id = installer.createSession(params);
            try (PackageInstaller.Session session = installer.openSession(id)) {
                try (InputStream in = new FileInputStream(apk);
                        OutputStream out = session.openWrite("app.apk", 0, apk.length())) {
                    byte[] buf = new byte[256 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0)
                        out.write(buf, 0, n);
                    session.fsync(out);
                }
                Intent intent = new Intent(ctx, UpdateReceiver.class);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT
                        | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                PendingIntent pi = PendingIntent.getBroadcast(ctx, id, intent, flags);
                session.commit(pi.getIntentSender());
            }
            GameServer.log("update session " + id + " committed");
            return "confirm-on-tablet";
        } catch (Exception e) {
            GameServer.log("update failed: " + e);
            return "error: " + e.getMessage();
        }
    }
}
