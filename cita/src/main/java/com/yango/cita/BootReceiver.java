package com.yango.cita;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** After a reboot or an app update: if the hunter was armed, arm it again (it only acts on alerts); and make sure the notification listener is bound. */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        AlertListener.requestRebind(c);
        if (c.getSharedPreferences("cita", Context.MODE_PRIVATE).getBoolean("on", false)) HuntService.start(c, Hunter.ARMED_TEXT);
    }
}
