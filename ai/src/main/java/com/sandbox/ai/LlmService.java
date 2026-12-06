package com.sandbox.ai;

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
 * Foreground service that exists only while the model loads, reads a prompt or writes an answer. It holds a
 * partial wake lock, so the CPU keeps working with the screen locked.
 */
public class LlmService extends Service {
    static final String CH_WORK = "work", CH_DONE = "done";
    static final int ID_WORK = 1, ID_DONE = 2;
    private static volatile LlmService running;
    private static volatile String lastText;
    private PowerManager.WakeLock wl;

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel w = new NotificationChannel(CH_WORK, c.getString(R.string.ch_work), NotificationManager.IMPORTANCE_LOW);
        w.setShowBadge(false);
        nm.createNotificationChannel(w);
        nm.createNotificationChannel(new NotificationChannel(CH_DONE, c.getString(R.string.ch_done), NotificationManager.IMPORTANCE_DEFAULT));
    }

    private static PendingIntent openApp(Context c) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static Notification build(Context c, String text) {
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CH_WORK) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(c.getString(R.string.app_name)).setContentText(text)
         .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(openApp(c));
        Intent stop = new Intent(c, LlmService.class).setAction("stop");
        b.addAction(new Notification.Action.Builder(null, c.getString(R.string.n_stop),
                PendingIntent.getService(c, 1, stop, PendingIntent.FLAG_IMMUTABLE)).build());
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    static void update(Context c, String text) {
        lastText = text;
        if (running == null) return;
        try { c.getSystemService(NotificationManager.class).notify(ID_WORK, build(c, text)); } catch (Exception ignored) {}
    }

    static void notifyDone(Context c, String preview) {
        channels(c);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CH_DONE) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(c.getString(R.string.n_done)).setContentText(preview)
         .setStyle(new Notification.BigTextStyle().bigText(preview)).setAutoCancel(true).setContentIntent(openApp(c));
        try { c.getSystemService(NotificationManager.class).notify(ID_DONE, b.build()); } catch (Exception ignored) {}
    }

    @Override public void onCreate() {
        super.onCreate();
        channels(this);
        running = this;
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sandbox:llm");
        wl.setReferenceCounted(false);
        wl.acquire(6 * 60 * 60 * 1000L);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Notification n = build(this, lastText != null ? lastText : getString(R.string.n_working));
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID_WORK, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(ID_WORK, n);
        if (intent != null && "stop".equals(intent.getAction())) Core.get(this).stop();
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() {
        running = null;
        lastText = null;
        if (wl != null && wl.isHeld()) wl.release();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
