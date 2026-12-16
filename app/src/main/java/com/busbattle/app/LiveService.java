package com.busbattle.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.projection.MediaProjection;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import com.pedro.common.ConnectChecker;
import com.pedro.library.rtmp.RtmpDisplay;
import com.pedro.library.util.BitrateAdapter;

import org.json.JSONObject;

/**
 * Goes live on YouTube from the phone itself: the screen (the game) and the sound are encoded on the phone and sent by
 * RTMP to YouTube's ingest server with the channel's stream key. Runs as a foreground service (Android requires one for
 * screen capture), shows a notification with a Stop button, adapts the bitrate to the connection and reconnects by
 * itself when the network drops. The page is told about every change through {@link #listener}.
 */
public final class LiveService extends Service implements ConnectChecker {
    static final String ACTION_STOP = "com.busbattle.app.LIVE_STOP";
    private static final String CHANNEL = "golive";
    private static final int NOTE_ID = 4711;
    static final String INGEST = "rtmp://a.rtmp.youtube.com/live2/";

    interface Listener { void onLive(String json); }
    static volatile Listener listener;
    static volatile String last = "{\"type\":\"golive\",\"state\":\"off\"}";

    private final Handler h = new Handler(Looper.getMainLooper());
    private RtmpDisplay display;
    private BitrateAdapter adapter;
    private long startedAt;
    private int kbps, retries;
    private boolean stopping;

    static void start(Context c, int resultCode, Intent data, String key, String quality, String audio) {
        Intent i = new Intent(c, LiveService.class).putExtra("code", resultCode).putExtra("data", data)
                .putExtra("key", key).putExtra("q", quality).putExtra("audio", audio);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    static void stop(Context c) {
        c.startService(new Intent(c, LiveService.class).setAction(ACTION_STOP));
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) { stopAll("Live ended"); return START_NOT_STICKY; }
        if (display != null && display.isStreaming()) return START_NOT_STICKY;
        String audio = String.valueOf(intent.getStringExtra("audio"));
        boolean mic = !"app".equals(audio) || Build.VERSION.SDK_INT < 29;
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                int type = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
                if (mic && !"none".equals(audio)) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
                startForeground(NOTE_ID, note("Connecting to YouTube…"), type);
            } else startForeground(NOTE_ID, note("Connecting to YouTube…"));
        } catch (Exception e) { emit("failed", "Android did not allow the live: " + e.getMessage()); stopSelf(); return START_NOT_STICKY; }

        Intent data = intent.getParcelableExtra("data");
        String key = String.valueOf(intent.getStringExtra("key")).trim();
        String q = String.valueOf(intent.getStringExtra("q"));
        int w = 720, hh = 1280; kbps = 2500;
        if ("1080".equals(q)) { w = 1080; hh = 1920; kbps = 4500; }
        else if ("540".equals(q)) { w = 540; hh = 960; kbps = 1500; }
        try {
            display = new RtmpDisplay(getApplicationContext(), false, this);
            display.setIntentResult(intent.getIntExtra("code", 0), data);
            display.setMediaProjectionCallback(new MediaProjection.Callback() {
                @Override public void onStop() { h.post(() -> stopAll("Screen sharing stopped")); }
            });
            int dpi = getResources().getDisplayMetrics().densityDpi;
            if (!display.prepareVideo(w, hh, 30, kbps * 1024, 0, dpi)) { emit("failed", "This phone could not start the video encoder"); stopAll(null); return START_NOT_STICKY; }
            boolean audioOk;
            if ("none".equals(audio)) audioOk = true;
            else if (!mic && Build.VERSION.SDK_INT >= 29) audioOk = display.prepareInternalAudio(128 * 1024, 44100, true);
            else audioOk = display.prepareAudio(128 * 1024, 44100, true, false, false);
            if (!audioOk) { emit("failed", "Could not open the sound (microphone permission?)"); stopAll(null); return START_NOT_STICKY; }
            display.getStreamClient().setReTries(1000);
            adapter = new BitrateAdapter(b -> { if (display != null) display.setVideoBitrateOnFly(b); });
            adapter.setMaxBitrate(kbps * 1024);
            emit("connecting", "Connecting to YouTube…");
            display.startStream(INGEST + key);
        } catch (Exception e) {
            emit("failed", "Could not start: " + e.getMessage());
            stopAll(null);
        }
        return START_NOT_STICKY;
    }

    private Notification note(String text) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null)
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Live on YouTube", NotificationManager.IMPORTANCE_LOW));
        int fl = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent open = PendingIntent.getActivity(this, 1, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), fl);
        PendingIntent stop = PendingIntent.getService(this, 2, new Intent(this, LiveService.class).setAction(ACTION_STOP), fl);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.presence_video_online).setContentTitle("🔴 Live on YouTube").setContentText(text)
                .setOngoing(true).setContentIntent(open).addAction(android.R.drawable.ic_media_pause, "Stop live", stop);
        return b.build();
    }

    private void update(String text) {
        try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(NOTE_ID, note(text)); } catch (Exception ignored) {}
    }

    private void emit(String state, String text) {
        try {
            JSONObject o = new JSONObject().put("type", "golive").put("state", state).put("text", text == null ? "" : text)
                    .put("since", startedAt).put("kbps", display != null && display.isStreaming() ? display.getBitrate() / 1024 : 0);
            last = o.toString();
            Listener l = listener;
            if (l != null) l.onLive(last);
        } catch (Exception ignored) {}
    }

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (display == null || !display.isStreaming()) return;
            emit("live", "");
            h.postDelayed(this, 5000);
        }
    };

    private void stopAll(String why) {
        if (stopping) return;
        stopping = true;
        h.removeCallbacks(tick);
        try { if (display != null) display.stopStream(); } catch (Exception ignored) {}
        display = null;
        startedAt = 0;
        emit("off", why);
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE); else stopForeground(true);
        stopSelf();
    }

    @Override public void onDestroy() { if (!stopping) stopAll(null); super.onDestroy(); }

    // ---------------------------------------------------------------- RTMP callbacks (called on the library's threads)

    @Override public void onConnectionStarted(String url) {}

    @Override public void onConnectionSuccess() {
        h.post(() -> {
            if (startedAt == 0) startedAt = System.currentTimeMillis();
            retries = 0;
            update("Live · tap Stop live to end");
            emit("live", "You are live on YouTube");
            h.removeCallbacks(tick);
            h.postDelayed(tick, 5000);
        });
    }

    @Override public void onConnectionFailed(final String reason) {
        h.post(() -> {
            if (display == null) return;
            if (display.getStreamClient().reTry(3000, reason, null)) {
                retries++;
                update("Connection lost · reconnecting (" + retries + ")…");
                emit("retry", "Connection lost, reconnecting… (" + retries + ")");
            } else {
                emit("failed", "YouTube refused the connection: " + reason);
                stopAll(null);
            }
        });
    }

    @Override public void onNewBitrate(long bitrate) {
        final RtmpDisplay d = display;
        if (adapter != null && d != null) adapter.adaptBitrate(bitrate, d.getStreamClient().hasCongestion());
    }

    @Override public void onDisconnect() {}

    @Override public void onAuthError() { h.post(() -> { emit("failed", "Wrong stream key"); stopAll(null); }); }

    @Override public void onAuthSuccess() {}
}
