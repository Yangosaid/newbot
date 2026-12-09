package com.yango.cita;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * Foreground service while the hunter is armed: keeps the process alive and the CPU awake (partial wake lock), so an
 * alert-triggered attempt can run with the screen locked. Also posts the loud alerts (appointment booked, captcha, SMS code).
 */
public class HuntService extends Service {
    static final String CH_WORK = "work", CH_ALERT = "alert2";
    static final int ID_WORK = 1, ID_ALERT = 3;
    private static volatile HuntService running;
    private static volatile String lastText = "";
    private PowerManager.WakeLock wl;

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel w = new NotificationChannel(CH_WORK, c.getString(R.string.ch_work), NotificationManager.IMPORTANCE_LOW);
        w.setShowBadge(false);
        nm.createNotificationChannel(w);
        NotificationChannel a = new NotificationChannel(CH_ALERT, c.getString(R.string.ch_alert), NotificationManager.IMPORTANCE_HIGH);
        a.enableVibration(true);
        a.setVibrationPattern(new long[]{0, 700, 300, 700, 300, 1200});
        nm.createNotificationChannel(a);
    }

    private static PendingIntent openApp(Context c) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static Notification build(Context c, String text) {
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CH_WORK) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(c.getString(R.string.app_name)).setContentText(text)
         .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(openApp(c));
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    static void start(Context c, String text) {
        if (text != null) lastText = text;          // null = keep the current text (just make sure the service runs)
        if (running != null) { if (text != null) update(c, lastText); return; }
        Intent i = new Intent(c, HuntService.class);
        try { if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i); } catch (Exception ignored) {}
    }
    static void stop(Context c) {
        lastText = "";
        HuntService s = running;
        if (s != null) { try { s.stopForeground(STOP_FOREGROUND_REMOVE); } catch (Exception ignored) {} }
        try { c.stopService(new Intent(c, HuntService.class)); } catch (Exception ignored) {}
        try { c.getSystemService(NotificationManager.class).cancel(ID_WORK); } catch (Exception ignored) {}
    }
    static void update(Context c, String text) {
        lastText = text;
        if (running == null) return;
        try { c.getSystemService(NotificationManager.class).notify(ID_WORK, build(c, text)); } catch (Exception ignored) {}
    }
    static void touch() { HuntService s = running; if (s != null && s.wl != null) try { s.wl.acquire(6 * 60 * 60 * 1000L); } catch (Exception ignored) {} }

    static void alert(Context c, String title, String text) {
        channels(c);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CH_ALERT) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
         .setAutoCancel(true).setContentIntent(openApp(c)).setCategory(Notification.CATEGORY_ALARM).setFullScreenIntent(openApp(c), true);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_MAX).setDefaults(Notification.DEFAULT_ALL);
        try { c.getSystemService(NotificationManager.class).notify(ID_ALERT, b.build()); } catch (Exception ignored) {}
    }

    @Override public void onTaskRemoved(Intent root) { Diag.get(this).add("svc", "ev", "taskRemoved"); super.onTaskRemoved(root); }
    @Override public void onTrimMemory(int level) { Diag.get(this).add("svc", "ev", "trimMemory", "level", level); super.onTrimMemory(level); }

    @Override public void onCreate() {
        super.onCreate();
        channels(this);
        running = this;
        Diag.get(this).add("svc", "ev", "create");
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "cita:hunt");
        wl.setReferenceCounted(false);
        wl.acquire(6 * 60 * 60 * 1000L);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Notification n = build(this, lastText.isEmpty() ? getString(R.string.n_hunting) : lastText);
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID_WORK, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(ID_WORK, n);
        Hunter hu = Hunter.get(this);
        Diag.get(this).add("svc", "ev", "startCommand", "flags", flags, "intent", intent == null ? "null(restart)" : "ok", "on", hu.on());
        if (!hu.on()) {        // the user stopped it: never come back on our own
            try { stopForeground(STOP_FOREGROUND_REMOVE); } catch (Exception ignored) {}
            stopSelf();
            return START_NOT_STICKY;
        }
        hu.resume();           // restarted by the system (it killed the app) or after a reboot: show the armed state, no attempt
        return START_STICKY;
    }

    @Override public void onDestroy() {
        running = null;
        Diag.get(this).add("svc", "ev", "destroy");
        if (wl != null && wl.isHeld()) wl.release();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent i) { return null; }
}
