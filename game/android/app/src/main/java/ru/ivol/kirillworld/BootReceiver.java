package ru.ivol.kirillworld;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Starts the game server after reboot and after an app update. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        GameService.start(context);
    }
}
