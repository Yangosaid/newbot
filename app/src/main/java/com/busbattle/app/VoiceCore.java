package com.busbattle.app;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The speaking part of the natural voice, without any Android in it (so it is tested on a computer with the real engine):
 * a line is cut into sentences, the first one is heard while the next is being made, a newer line replaces the one being
 * spoken only when its own sound is ready (no hole of silence), and a sentence can be made ready ahead of time.
 *
 * Two threads: one makes the sound (slow), one plays it. Nothing here blocks the caller.
 */
final class VoiceCore {
    /** Makes the sound of one sentence; null when it was stopped or there is nothing to say. */
    interface Engine {
        float[] make(String sentence, String lang, String voice, float speed, int steps, Stop stop) throws Exception;
        void close();
    }
    interface Stop { boolean now(); }
    /** The loudspeaker. write() blocks while its buffer is full; drained() waits until everything written was heard, or stop;
        end() lets go of it, with a short fade when words were cut. */
    interface Out {
        void begin(float volume);
        void write(float[] pcm, int from, int n);
        boolean drained(Stop stop);
        void end(boolean cut);
    }
    /** What the game hears back: a line began to sound (and about how long it lasts), ended, or failed. */
    interface Events { void on(int id, int ms, int waited); void end(int id, boolean whole); void err(int id, String why); }

    static final int RATE = 44100;
    private static final int CHUNK = RATE / 20;          // 50 ms: how quickly a line can be cut
    private static final float[] PAUSE = new float[RATE * 17 / 100];

    private static final class Line { int id; String lang, voice; float speed, vol; List<String> parts; long asked; }
    private static final class Sound { Line of; float[] pcm; boolean first, last; int restMs; }

    private final Engine engine;
    private final Out out;
    private final Events ev;
    private final Object lock = new Object();
    private Line next, making;                           // asked for, and being made
    private String prepText, prepLang, prepVoice;
    private float prepSpeed;
    private volatile int want;                           // the id of the line wanted now; 0 = silence
    private volatile boolean closed;
    private final List<Sound> ready = new ArrayList<>(); // made, waiting to be heard (one line only)
    private volatile int playing;
    /** sentences made ahead (the answer, a moment before the time is up): at most 6, the oldest goes first */
    private final Map<String, float[]> cache = new LinkedHashMap<String, float[]>() {
        @Override protected boolean removeEldestEntry(Map.Entry<String, float[]> e) { return size() > 6; }
    };
    private volatile int steps = 5;
    private volatile float rt = -1, secPerChar = 0.062f;  // how long a second of speech takes to make; seconds per letter

    VoiceCore(Engine e, Out o, Events v) {
        engine = e; out = o; ev = v;
        Thread a = new Thread(this::makeLoop, "voice-make"), b = new Thread(this::playLoop, "voice-play");
        a.setDaemon(true); b.setDaemon(true); b.setPriority(Thread.MAX_PRIORITY);
        maker = a; player = b;
    }
    final Thread maker, player;
    /** Run first on the thread that makes the sound (its place behind the game). */
    Runnable onMaker;
    void start() { maker.start(); player.start(); }

    int steps() { return steps; }
    float rt() { return rt; }

    /* ---------- asked by the game ---------- */

    void say(int id, String text, String lang, String voice, float speed, float vol) {
        Line l = new Line();
        l.id = id; l.lang = lang; l.voice = voice; l.speed = speed; l.vol = vol; l.parts = split(text); l.asked = System.nanoTime();
        if (l.parts.isEmpty()) { ev.err(id, "nothing to say"); return; }
        synchronized (lock) { next = l; want = id; lock.notifyAll(); }
    }

    /** Make these sentences now, so that a line that starts with them is heard at once. */
    void prep(String text, String lang, String voice, float speed) {
        synchronized (lock) { prepText = text; prepLang = lang; prepVoice = voice; prepSpeed = speed; lock.notifyAll(); }
    }

    void stop() { synchronized (lock) { next = null; want = 0; prepText = null; ready.clear(); lock.notifyAll(); } }

    void close() { closed = true; stop(); }
    /** Gives the engine's memory back: only for a core that was never started. */
    void discard() { closed = true; engine.close(); }

    /* ---------- making the sound ---------- */

    private void makeLoop() {
        if (onMaker != null) onMaker.run();
        while (!closed) {
            Line l; String pt = null, pl = null, pv = null; float ps = 1;
            synchronized (lock) {
                while (!closed && next == null && prepText == null) try { lock.wait(); } catch (InterruptedException e) { return; }
                if (closed) return;
                l = next; next = null; making = l;
                if (l == null) { pt = prepText; pl = prepLang; pv = prepVoice; ps = prepSpeed; prepText = null; }
            }
            if (l != null) make(l); else prepare(pt, pl, pv, ps);
            synchronized (lock) { making = null; }
        }
    }

    private static String key(String s, String lang, String voice) { return lang + "|" + voice + "|" + s; }

    private void prepare(String text, String lang, String voice, float speed) {
        for (final String s : split(text)) {
            final String k = key(s, lang, voice);
            synchronized (cache) { if (cache.containsKey(k)) continue; }
            // a line that is asked for meanwhile goes first, unless it is the very one this sentence is for
            Stop st = () -> { synchronized (lock) { return closed || next != null && !next.parts.contains(s); } };
            try {
                float[] w = timed(s, lang, voice, speed, st);
                if (w == null) return;
                synchronized (cache) { cache.put(k, w); }
            } catch (Throwable t) { return; }   // it will be made, or fail, when it is asked for
        }
    }

    private void make(Line l) {
        Stop st = () -> closed || want != l.id;
        int left = 0, n = l.parts.size();
        for (String s : l.parts) left += s.length();
        long from = 0; float made = 0;                       // when the first sentence was ready, and the sound made since (ms)
        for (int i = 0, k; i < n; i = k) {
            String s = l.parts.get(i);
            k = i + 1;
            // after the first sentence short ones are made together, as long as they are ready before the words run out: it flows better
            while (i > 0 && k < n && s.length() + l.parts.get(k).length() < 110
                    && (s.length() + l.parts.get(k).length()) * secPerChar * rt * 1250 < made - (System.nanoTime() - from) / 1e6f) s += " " + l.parts.get(k++);
            float[] w;
            synchronized (cache) { w = cache.remove(key(s, l.lang, l.voice)); }
            try { if (w == null) w = timed(s, l.lang, l.voice, l.speed, st); }
            catch (Throwable t) { if (!st.now()) ev.err(l.id, String.valueOf(t)); return; }   // what was made before is still heard
            if (w == null) { if (!st.now()) ev.err(l.id, "no sound"); return; }
            left -= s.length();
            if (i == 0) from = System.nanoTime();
            made += w.length * 1000f / RATE + 170;
            Sound x = new Sound();
            x.of = l; x.pcm = w; x.first = i == 0; x.last = k == n; x.restMs = x.last ? 0 : Math.round(left * secPerChar * 1000) + 170 * (n - k);
            synchronized (lock) { if (st.now()) return; if (x.first) ready.clear(); ready.add(x); lock.notifyAll(); }
        }
    }

    private float[] timed(String s, String lang, String voice, float speed, Stop st) throws Exception {
        long t = System.nanoTime();
        float[] w = engine.make(s, lang, voice, speed, steps, st);
        if (w == null || w.length == 0) return null;
        float made = (System.nanoTime() - t) / 1e9f, lasts = (float) w.length / RATE, r = made / lasts;
        rt = rt < 0 ? r : rt * 0.7f + r * 0.3f;
        if (s.length() > 12) secPerChar = secPerChar * 0.85f + 0.15f * lasts / s.length();
        // more steps sound a little better; fewer keep up when the phone is busy or hot
        if (rt > 0.75f && steps > 4) steps--; else if (rt < 0.28f && steps < 8) steps++;
        return w;
    }

    /** The speed of this phone, measured on one sentence before the voice is offered; seconds of work per second of speech. */
    float measure(String lang, String voice) throws Exception {
        String s = "es".equals(lang) ? "La respuesta es cuarenta y dos." : "The answer is forty-two, well done.";
        engine.make(s, lang, voice, 1.05f, 2, null);      // the first run also sets things up
        long t = System.nanoTime();
        float[] w = engine.make(s, lang, voice, 1.05f, steps, null);
        if (w == null || w.length == 0) throw new Exception("no sound");
        rt = (System.nanoTime() - t) / 1e9f / ((float) w.length / RATE);
        steps = rt < 0.25f ? 8 : rt < 0.4f ? 6 : rt < 0.8f ? 5 : 4;
        return rt;
    }

    /* ---------- playing it ---------- */

    private void playLoop() {
        while (!closed) {
            Sound x;
            synchronized (lock) {
                while (!closed && (ready.isEmpty() || !ready.get(0).first)) {
                    ready.removeIf(y -> !y.first && y.of.id != playing);
                    if (!ready.isEmpty() && ready.get(0).first) break;
                    try { lock.wait(); } catch (InterruptedException e) { return; }
                }
                if (closed) return;
                x = ready.remove(0);
            }
            line(x);
        }
    }

    /** Plays one line from its first sentence to its last, or until another line has its sound ready, or silence is asked. */
    private void line(Sound x) {
        final Line l = x.of;
        playing = l.id;
        final Stop cut = () -> { synchronized (lock) { return closed || want == 0 || want != l.id && !ready.isEmpty() && ready.get(0).first; } };
        boolean whole = false;
        try {
            if (cut.now()) { playing = 0; ev.end(l.id, false); return; }
            out.begin(l.vol);
            ev.on(l.id, Math.round(x.pcm.length * 1000f / RATE) + x.restMs, (int) ((System.nanoTime() - l.asked) / 1000000));
            while (true) {
                if (!play(x.pcm, cut)) break;
                if (x.last) { whole = out.drained(cut); break; }
                if (!play(PAUSE, cut)) break;
                x = nextOf(l, cut);
                if (x == null) { out.drained(cut); break; }
            }
            out.end(!whole);
        } catch (Throwable t) { ev.err(l.id, String.valueOf(t)); whole = false; }
        playing = 0;
        ev.end(l.id, whole);
    }

    private boolean play(float[] w, Stop cut) {
        for (int i = 0; i < w.length; i += CHUNK) { if (cut.now()) return false; out.write(w, i, Math.min(CHUNK, w.length - i)); }
        return true;
    }

    /** The next sentence of this line; null when the line was replaced before the rest of it was made. */
    private Sound nextOf(Line l, Stop cut) {
        synchronized (lock) {
            while (true) {
                if (cut.now()) return null;
                if (!ready.isEmpty() && ready.get(0).of == l) return ready.remove(0);
                if (making != l && next == null && want != l.id) return null;
                if (making != l && want == l.id && ready.isEmpty()) return null;
                try { lock.wait(200); } catch (InterruptedException e) { return null; }
            }
        }
    }

    /* ---------- sentences ---------- */

    /** "It's nineteen. Ana takes the lead." → two sentences. Abbreviations (A.I.) are not ends. A "|" always cuts: what stands
        before it was made ready ahead, word for word. */
    static List<String> split(String text) {
        List<String> all = new ArrayList<>();
        for (String section : String.valueOf(text).split("\\|")) {
            List<String> o = new ArrayList<>();
            String t = section.replaceAll("\\s+", " ").trim();
            int a = 0;
            for (int i = 0; i < t.length(); i++) {
                char c = t.charAt(i);
                if (".!?\u2026".indexOf(c) < 0) continue;
                if (i + 1 < t.length() && t.charAt(i + 1) != ' ') continue;
                if (c == '.' && i >= 2 && t.charAt(i - 2) == '.' && Character.isUpperCase(t.charAt(i - 1))) continue;
                String s = t.substring(a, i + 1).trim();
                if (s.length() < 4 && i + 1 < t.length()) continue;
                if (!s.isEmpty()) o.add(s);
                a = i + 1;
            }
            String r = t.substring(Math.min(a, t.length())).trim();
            if (!r.isEmpty()) o.add(r);
            all.addAll(o);
        }
        return all;
    }
}
