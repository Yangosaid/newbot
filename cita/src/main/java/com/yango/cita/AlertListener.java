package com.yango.cita;

import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Notification bridge: user grants access manually in Android settings.
 * We only inspect locally delivered notifications and only react to matching packages.
 */
public class AlertListener extends NotificationListenerService {

    @Override public void onListenerConnected() {
        Hunter.get(getApplicationContext()).log("🔔 تم ربط مستمع الإشعارات", "notif");
    }

    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        String pkg = sbn.getPackageName() == null ? "" : sbn.getPackageName();
        CharSequence t1 = sbn.getNotification().extras == null ? null : sbn.getNotification().extras.getCharSequence("android.title");
        CharSequence t2 = sbn.getNotification().extras == null ? null : sbn.getNotification().extras.getCharSequence("android.text");
        String title = t1 == null ? "" : t1.toString();
        String text = t2 == null ? "" : t2.toString();
        Hunter.get(getApplicationContext()).onExternalAlert(pkg, title, text);
    }
}
