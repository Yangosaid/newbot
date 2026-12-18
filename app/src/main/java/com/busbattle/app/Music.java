package com.busbattle.app;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;

/**
 * Background music of a game (assets/music/NAME.ogg), looped. Like the sound effects it never asks for the audio
 * focus, so other music on the phone keeps playing. Switching tracks fades the old one out and the new one in.
 */
final class Music {
    private final Context ctx;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private MediaPlayer cur, old;
    private String name = "";
    private float vol, curVol, oldVol;
    private final Runnable fade = new Runnable() {
        @Override public void run() {
            boolean more = false;
            if (cur != null && curVol < vol) { curVol = Math.min(vol, curVol + 0.04f); set(cur, curVol); more = true; }
            if (cur != null && curVol > vol) { curVol = Math.max(vol, curVol - 0.04f); set(cur, curVol); more = true; }
            if (old != null) {
                oldVol -= 0.05f;
                if (oldVol <= 0) { release(old); old = null; } else { set(old, oldVol); more = true; }
            }
            if (more) ui.postDelayed(this, 50);
        }
    };

    Music(Context c) { ctx = c.getApplicationContext(); }

    static java.io.File customFile(Context c) { return new java.io.File(c.getFilesDir(), "custom_music"); }

    /** Forget the current track so the next play() opens the file again (after the host picked a new MP3). */
    void reload() { stopFade(); }

    /** Plays NAME at volume 0..1; an empty name or volume 0 fades the music out. Call on the UI thread. */
    void play(String n, float v) {
        n = n == null ? "" : n.trim();
        vol = Math.max(0f, Math.min(1f, v));
        if (n.isEmpty() || vol <= 0.001f) { stopFade(); return; }
        if (n.equals(name) && cur != null) { kick(); return; }
        if (!n.matches("[a-z0-9]+")) return;
        MediaPlayer m = new MediaPlayer();
        try {
            m.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
            if ("custom".equals(n)) {
                // the host's own MP3, copied into the app's files by MainActivity.pickMusic
                java.io.File f = customFile(ctx);
                if (!f.exists()) { m.release(); return; }
                m.setDataSource(f.getPath());
            } else {
                try (AssetFileDescriptor fd = ctx.getAssets().openFd("music/" + n + ".ogg")) {
                    m.setDataSource(fd.getFileDescriptor(), fd.getStartOffset(), fd.getLength());
                }
            }
            m.setLooping(true);
            m.prepare();
        } catch (Exception e) { m.release(); return; }
        if (old != null) release(old);
        old = cur; oldVol = curVol;
        cur = m; curVol = 0f; name = n;
        set(m, 0f);
        m.start();
        kick();
    }

    private void stopFade() {
        if (cur != null) {
            if (old != null) release(old);
            old = cur; oldVol = curVol; cur = null; name = "";
        }
        kick();
    }

    private void kick() { ui.removeCallbacks(fade); ui.post(fade); }

    private static void set(MediaPlayer m, float v) { try { m.setVolume(v, v); } catch (Exception ignored) {} }

    private static void release(MediaPlayer m) { try { m.stop(); } catch (Exception ignored) {} m.release(); }

    void release() {
        ui.removeCallbacks(fade);
        if (cur != null) release(cur);
        if (old != null) release(old);
        cur = old = null; name = "";
    }
}
