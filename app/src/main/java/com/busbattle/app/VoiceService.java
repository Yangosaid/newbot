package com.busbattle.app;

import android.app.Service;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Message;
import android.os.Messenger;
import android.os.Process;
import android.os.RemoteException;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.PrintWriter;
import java.util.Locale;

/**
 * Process ":voice": the natural voice (build 294). It loads the speech model, makes the sound and plays it. Kept apart from
 * the game, so that an error in the speech engine, or the phone taking its memory back, only stops this voice: the game sees
 * the link drop and the phone's own voice speaks the same lines (on 25 December an engine inside the game closed the game).
 */
public final class VoiceService extends Service {
    static final int LOAD = 1, SAY = 2, PREP = 3, STOP = 4, STATE = 10, ON = 11, END = 12, ERR = 13;
    private volatile Messenger client;
    private Messenger me;
    private volatile VoiceCore core;
    private volatile boolean loading;

    @Override public void onCreate() {
        super.onCreate();
        final File crash = new File(getFilesDir(), "voice/crash.txt");
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {   // read by Neural when the link drops, and written to the app's log
            try (PrintWriter w = new PrintWriter(new FileWriter(crash))) { w.println(e + " (" + t.getName() + ")"); e.printStackTrace(w); } catch (Exception ignored) {}
            if (prev != null) prev.uncaughtException(t, e);
        });
        HandlerThread ht = new HandlerThread("voice");
        ht.start();
        me = new Messenger(new Handler(ht.getLooper()) {
            @Override public void handleMessage(Message m) {
                if (m.replyTo != null) client = m.replyTo;
                Bundle b = m.getData();
                VoiceCore c = core;
                try {
                    if (m.what == LOAD) load(new File(String.valueOf(b.getString("dir"))), b.getString("lang", "en"), b.getString("voice", "M4"));
                    else if (c == null) { if (m.what == SAY) err(b.getInt("id"), "not ready"); }
                    else if (m.what == SAY) c.say(b.getInt("id"), b.getString("text", ""), b.getString("lang", "en"), b.getString("voice", "M4"), b.getFloat("speed", 1.05f), b.getFloat("vol", 1f));
                    else if (m.what == PREP) c.prep(b.getString("text", ""), b.getString("lang", "en"), b.getString("voice", "M4"), b.getFloat("speed", 1.05f));
                    else if (m.what == STOP) c.stop();
                } catch (Throwable e) { state("err", String.valueOf(e)); }
            }
        });
    }

    private void load(final File dir, final String lang, final String voice) {
        if (core != null) { state("ready", about(core, 0)); return; }
        if (loading) return;
        loading = true;
        state("load", "");
        Thread t = new Thread(() -> {
            behind();   // the engine's own threads are made here and inherit it
            long t0 = System.nanoTime();
            try {
                int cores = Runtime.getRuntime().availableProcessors();
                VoiceCore c = open(dir, 2);
                float r = c.measure(lang, voice);
                if (r > 0.8f && cores >= 6) { c.discard(); c = open(dir, 4); r = c.measure(lang, voice); }
                if (r > 1.6f) { c.discard(); throw new Exception(String.format(Locale.US, "this phone is too slow for it (%.1f s of work for 1 s of speech)", r)); }
                c.onMaker = VoiceService::behind;
                c.start();
                core = c;
                state("ready", about(c, (System.nanoTime() - t0) / 1000000));
            } catch (Throwable e) { state("err", String.valueOf(e.getMessage() == null ? e : e.getMessage())); }
            loading = false;
        }, "voice-load");
        t.setDaemon(true);
        t.start();
    }

    /** The place of an app's ordinary work: behind the game's drawing (Android gives that a better place by itself) and behind sound.
        Until build 296 it stood four places lower; in the lives of 1 January 2027 the phone then needed 2.1 s of work for a second
        of speech (0.8 s when it was idle) and the phone's own voice had to take over. Fewer steps are no way out: 3 steps instead
        of 4 save a third of the work, but the predicted opinion of listeners falls from 3.8 to 2.8 of 5. */
    private static void behind() { Process.setThreadPriority(Process.THREAD_PRIORITY_DEFAULT); }

    private VoiceCore open(File dir, int threads) throws Exception {
        // the engine itself is only in the editions that have it (src/voice)
        VoiceCore.Engine e = (VoiceCore.Engine) Class.forName("com.busbattle.app.SupertonicEngine").getConstructor(File.class, int.class).newInstance(dir, threads);
        return new VoiceCore(e, new Speaker(), new VoiceCore.Events() {
            @Override public void on(int id, int ms, int waited) { Bundle b = new Bundle(); b.putInt("id", id); b.putInt("ms", ms); b.putInt("wait", waited); send(ON, b); }
            @Override public void end(int id, boolean whole) { VoiceCore c = core; Bundle b = new Bundle(); b.putInt("id", id); b.putBoolean("whole", whole); if (c != null) { b.putFloat("rt", c.rt()); b.putInt("steps", c.steps()); } send(END, b); }
            @Override public void err(int id, String why) { VoiceService.this.err(id, why); }
        });
    }

    private static String about(VoiceCore c, long ms) {
        return String.format(Locale.US, "%.2f s of work for 1 s of speech, %d steps%s, %d MB", c.rt(), c.steps(), ms > 0 ? String.format(Locale.US, ", ready in %.1f s", ms / 1000f) : "", memory());
    }

    /** What this process holds in memory, MB. */
    private static int memory() {
        try (BufferedReader r = new BufferedReader(new FileReader("/proc/self/status"))) {
            for (String l; (l = r.readLine()) != null; ) if (l.startsWith("VmRSS:")) return Integer.parseInt(l.replaceAll("[^0-9]", "")) / 1024;
        } catch (Exception ignored) {}
        return 0;
    }

    private void err(int id, String why) { Bundle b = new Bundle(); b.putInt("id", id); b.putString("msg", why); send(ERR, b); }
    private void state(String st, String msg) { Bundle b = new Bundle(); b.putString("st", st); b.putString("msg", msg); send(STATE, b); }
    private void send(int what, Bundle b) {
        Messenger c = client;
        if (c == null) return;
        Message m = Message.obtain(null, what);
        m.setData(b);
        try { c.send(m); } catch (RemoteException ignored) {}
    }

    @Override public IBinder onBind(Intent i) { return me.getBinder(); }
    @Override public void onDestroy() { VoiceCore c = core; core = null; if (c != null) c.close(); super.onDestroy(); }

    /** The phone's loudspeaker. Like the game's other sounds it never asks for the audio focus (Spotify goes on underneath)
        and it is marked as game sound, which a live that shares the screen may pick up. */
    private static final class Speaker implements VoiceCore.Out {
        private AudioTrack t;
        private int buf;
        private long written;
        private float vol = 1;
        private short[] s = new short[0];

        @Override public void begin(float v) {
            vol = Math.max(0f, Math.min(1f, v));
            if (t == null) {
                Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO);
                int min = AudioTrack.getMinBufferSize(VoiceCore.RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
                buf = Math.max(min, VoiceCore.RATE * 2 / 5);   // 200 ms
                t = new AudioTrack(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build(),
                        new AudioFormat.Builder().setSampleRate(VoiceCore.RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build(),
                        buf, AudioTrack.MODE_STREAM, AudioManager.AUDIO_SESSION_ID_GENERATE);
                if (t.getState() != AudioTrack.STATE_INITIALIZED) { t.release(); t = null; throw new IllegalStateException("the phone gave no sound output"); }
            } else { t.pause(); t.flush(); }
            written = 0;
            t.setVolume(vol);
            t.play();
        }
        @Override public void write(float[] pcm, int from, int n) {
            if (s.length < n) s = new short[n];
            for (int i = 0; i < n; i++) s[i] = (short) Math.round(Math.max(-1f, Math.min(1f, pcm[from + i])) * 32767f);
            put(n);
        }
        private void put(int n) {
            for (int a = 0; a < n; ) {
                int k = t.write(s, a, n - a);
                if (k < 0) { t.release(); t = null; throw new IllegalStateException("AudioTrack " + k); }   // a new one is made for the next line
                if (k == 0) return;
                a += k; written += k;
            }
        }
        @Override public boolean drained(VoiceCore.Stop stop) {
            long end = written;
            // a buffer of silence behind the words: some phones only play a buffer once it is full
            int pad = buf / 2;
            if (s.length < pad) s = new short[pad];
            java.util.Arrays.fill(s, 0, pad, (short) 0);
            put(pad);
            long last = -1, since = System.nanoTime();
            while (true) {
                long h = t.getPlaybackHeadPosition() & 0xffffffffL;
                if (h >= end) return true;
                if (stop.now()) return false;
                if (h != last) { last = h; since = System.nanoTime(); } else if (System.nanoTime() - since > 2000000000L) return true;   // the sound is stuck: do not wait for it
                try { Thread.sleep(15); } catch (InterruptedException e) { return false; }
            }
        }
        @Override public void end(boolean cut) {
            if (t == null) return;
            if (cut) for (int i = 7; i >= 0; i--) { t.setVolume(vol * i / 8f); try { Thread.sleep(8); } catch (InterruptedException e) { break; } }
            t.pause(); t.flush(); written = 0;   // paused between lines, so that the app does not count as playing music
        }
    }
}
