package com.yango.cita;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Notification bridge: the user grants "notification access" manually in Android settings.
 * Only notifications from the allowed packages (default: Extranjería Alerts) are inspected; everything else is
 * ignored without being stored. When a matching "cita disponible" alert arrives, the hunter starts a check right away.
 */
public class AlertListener extends NotificationListenerService {

    @Override public void onListenerConnected() {
        Hunter.get(getApplicationContext()).log("🔔 تم ربط مستمع الإشعارات", "notif");
    }

    @Override public void onListenerDisconnected() {
        // Android can unbind the listener (app update, memory pressure). Ask to be bound again.
        requestRebind(getApplicationContext());
    }

    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        String pkg = sbn.getPackageName() == null ? "" : sbn.getPackageName();
        Bundle ex = sbn.getNotification().extras;
        String title = str(ex, Notification.EXTRA_TITLE);
        StringBuilder text = new StringBuilder(str(ex, Notification.EXTRA_TEXT));
        // "Extranjería Alerts" puts the procedure / province in the expanded text: read every text field it may use.
        String big = str(ex, Notification.EXTRA_BIG_TEXT);
        if (!big.isEmpty()) text.append(' ').append(big);
        String sub = str(ex, Notification.EXTRA_SUB_TEXT);
        if (!sub.isEmpty()) text.append(' ').append(sub);
        if (ex != null) {
            CharSequence[] lines = ex.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
            if (lines != null) for (CharSequence l : lines) if (l != null) text.append(' ').append(l);
        }
        Hunter.get(getApplicationContext()).onExternalAlert(pkg, title, text.toString());
    }

    private static String str(Bundle b, String key) {
        if (b == null) return "";
        CharSequence c = b.getCharSequence(key);
        return c == null ? "" : c.toString();
    }

    /** Re-binds the listener (no-op when the user has not granted notification access). */
    static void requestRebind(Context c) {
        if (Build.VERSION.SDK_INT < 24) return;
        try { requestRebind(new ComponentName(c, AlertListener.class)); } catch (Exception ignored) {}
    }
}
