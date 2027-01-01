package com.busbattle.app;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;

/**
 * The natural voice's queue (VoiceCore.java) without a phone: a made-up engine that takes its time and a loudspeaker with a
 * real clock. What is checked: sentences in order and without holes, a newer line replaces the old one only when its own sound
 * is ready, silence at once when it is asked for, lines made ahead, errors, a slow phone, and many lines in a rush.
 *
 *   javac -d cls app/src/main/java/com/busbattle/app/VoiceCore.java tools/math-tests/voice/VoiceCoreTest.java
 *   java -cp cls com.busbattle.app.VoiceCoreTest
 */
final class VoiceCoreTest {
    static int n, bad;
    static synchronized void ok(boolean c, String m) { n++; if (!c) bad++; System.out.println((c ? "✓ " : "✗ ") + m); }
    static void wait(int ms) { try { Thread.sleep(ms); } catch (InterruptedException ignored) {} }
    static long ms() { return System.nanoTime() / 1000000; }

    /** 60 ms of sound a letter; takes `rt` seconds of work for a second of sound, and looks at the stop sign every few ms. */
    static final class Fake implements VoiceCore.Engine {
        volatile double rt = 0.3; volatile String fail = "", none = ""; final List<String> made = Collections.synchronizedList(new ArrayList<>()); volatile int cutShort, steps;
        @Override public float[] make(String s, String lang, String voice, float speed, int st, VoiceCore.Stop stop) throws Exception {
            steps = st;
            if (!fail.isEmpty() && s.contains(fail)) throw new IllegalStateException("engine broke on purpose");
            if (!none.isEmpty() && s.contains(none)) return null;
            double sec = s.length() * 0.06, end = ms() + sec * rt * 1000;
            while (ms() < end) { if (stop != null && stop.now()) { cutShort++; return null; } VoiceCoreTest.wait(4); }
            made.add(s);
            float[] w = new float[(int) (sec * VoiceCore.RATE)];
            Arrays.fill(w, 0.1f + (s.length() % 50) / 1000f);   // every sentence has a level of its own, so it is recognised in the sound
            return w;
        }
        @Override public void close() {}
    }

    /** A loudspeaker with a buffer of 200 ms and a real clock. */
    static final class Speaker implements VoiceCore.Out {
        static final int BUF = VoiceCore.RATE / 5;
        final List<float[]> heard = new ArrayList<>();      // {level, from ms, to ms}: what came out, in pieces of one level
        private long t0; private double written; private boolean on; private final List<float[]> q = new ArrayList<>();
        int cuts, begins;
        @Override public synchronized void begin(float v) { begins++; on = true; written = 0; t0 = ms(); q.clear(); }
        private double played() { return Math.min(written, (ms() - t0) * VoiceCore.RATE / 1000.0); }
        @Override public void write(float[] p, int from, int k) {
            while (true) { synchronized (this) { if (written - played() + k <= BUF) break; } VoiceCoreTest.wait(2); }
            synchronized (this) { if (written <= (ms() - t0) * VoiceCore.RATE / 1000.0) t0 = ms() - (long) (written * 1000 / VoiceCore.RATE); q.add(new float[]{p[from], k}); note(p[from], t0 + (long) (written * 1000 / VoiceCore.RATE), k * 1000L / VoiceCore.RATE); written += k; }
        }
        private void note(float lv, long at, long len) { float[] l = heard.isEmpty() ? null : heard.get(heard.size() - 1); if (l != null && l[0] == lv && Math.abs(l[2] - rel(at)) < 30) l[2] = rel(at + len); else heard.add(new float[]{lv, rel(at), rel(at + len)}); }
        @Override public boolean drained(VoiceCore.Stop s) { while (true) { synchronized (this) { if ((ms() - t0) * VoiceCore.RATE / 1000.0 >= written) return true; } if (s.now()) return false; VoiceCoreTest.wait(5); } }
        @Override public synchronized void end(boolean cut) {
            if (cut) { cuts++; float now = rel(ms()); for (float[] h : heard) h[2] = Math.min(h[2], now); heard.removeIf(h -> h[1] >= h[2]); }
            on = false;
        }
    }
    static long zero = ms();
    static float rel(long t) { return t - zero; }
    static float level(String s) { return 0.1f + (s.length() % 50) / 1000f; }

    static final class Log implements VoiceCore.Events {
        final List<String> e = Collections.synchronizedList(new ArrayList<>()); volatile int lastMs, lastWait;
        @Override public void on(int id, int ms, int w) { lastMs = ms; lastWait = w; e.add("on" + id); }
        @Override public void end(int id, boolean whole) { e.add((whole ? "end" : "cut") + id); }
        @Override public void err(int id, String why) { e.add("err" + id); }
        boolean until(String what, int max) { long t = ms() + max; while (ms() < t) { if (e.contains(what)) return true; VoiceCoreTest.wait(3); } return false; }
    }
    static final class Set { final Fake f = new Fake(); final Speaker s = new Speaker(); final Log l = new Log(); final VoiceCore c = new VoiceCore(f, s, l); Set() { c.start(); } }

    static void split(String t, String... want) { List<String> g = VoiceCore.split(t); ok(g.equals(Arrays.asList(want)), "split: " + g); }

    public static void main(String[] a) throws Exception {
        split("Fifteen was right. Ivan loses the top spot to Yuki.", "Fifteen was right.", "Ivan loses the top spot to Yuki.");
        split("I'm the A.I. voice. Hello!", "I'm the A.I. voice.", "Hello!");
        split("Yes, I'm an A.I. No secrets.", "Yes, I'm an A.I. No secrets.");
        split("¡Trece! ¿Quién sigue? Nadie más. Y ahora otra.", "¡Trece!", "¿Quién sigue?", "Nadie más.", "Y ahora otra.");
        split("It's nineteen.|Ana takes the lead. Nobody near. Wow.", "It's nineteen.", "Ana takes the lead.", "Nobody near.", "Wow.");
        split("It's 3.5 of them. Right", "It's 3.5 of them.", "Right");
        split("   ");
        split("No. Nine.", "No. Nine.");

        List<Thread> ts = new ArrayList<>();
        run(ts, () -> {   // 1 · one line of three sentences
            Set s = new Set(); String A = "The answer was forty-two.", B = "Ana had it in three seconds flat, and that is the best time of this live."; String t = A + " " + B + " " + "Now who can catch her, with only four questions to go until the boss comes back again tonight.";
            long t0 = ms(); s.c.say(1, t, "en", "M4", 1, 1); ok(s.l.until("on1", 2000), "a line is heard"); long first = ms() - t0; ok(first < 700, "its first sentence after " + first + " ms: it does not wait for the rest");
            ok(s.l.until("end1", 20000), "and it ends whole"); float real = s.s.heard.get(s.s.heard.size() - 1)[2] - s.s.heard.get(0)[1]; ok(Math.abs(real - s.l.lastMs) < real * .2, "length said when it begins: " + s.l.lastMs + " ms, really " + Math.round(real));
            ok(s.f.made.size() == 3 && s.s.heard.size() == 5, "three sentences and the two pauses between them, in order (" + s.s.heard.size() + " pieces)"); float hole = 0; for (int i = 1; i < s.s.heard.size(); i++) hole = Math.max(hole, s.s.heard.get(i)[1] - s.s.heard.get(i - 1)[2]); ok(hole < 25, "no hole between them (" + hole + " ms)");
            s.f.made.clear(); s.c.say(2, "Ana had it in three seconds flat, and that is the best time of this live. So close. Omar was right behind. Nobody else.", "en", "M4", 1, 1); s.l.until("end2", 20000); ok(s.f.made.size() == 2 && s.f.made.get(1).equals("So close. Omar was right behind. Nobody else."), "short sentences are made together when there is time: " + s.f.made); s.c.close(); });
        run(ts, () -> {   // 2 · a newer line
            Set s = new Set(); String A = "This is a rather long first line that goes on and on for quite a while.", B = "The answer is seven, everybody."; s.c.say(1, A, "en", "M4", 1, 1); s.l.until("on1", 4000); wait(900); long t0 = ms(); s.c.say(2, B, "en", "M4", 1, 1);
            ok(s.l.until("on2", 3000), "a newer line is heard after " + (ms() - t0) + " ms"); ok(s.l.e.equals(Arrays.asList("on1", "cut1", "on2")), "the old one is cut only then: " + s.l.e); float[] h1 = s.s.heard.get(0), h2 = s.s.heard.get(1); ok(h2[1] - h1[2] < 60, "silence between the two: " + Math.round(h2[1] - h1[2]) + " ms"); ok(h1[2] - (t0 - zero) > 350, "the old one went on for " + Math.round(h1[2] - (t0 - zero)) + " ms while the new one was made"); ok(s.l.until("end2", 5000), "the new one ends whole"); s.c.close(); });
        run(ts, () -> {   // 3 · silence when the host talks
            Set s = new Set(); s.c.say(1, "This is a rather long first line that goes on and on for quite a while. And it has a second part, too.", "en", "M4", 1, 1); s.l.until("on1", 4000); wait(600); long t0 = ms(); s.c.stop(); ok(s.l.until("cut1", 400), "silence asked: it stops"); ok(s.s.heard.get(s.s.heard.size() - 1)[2] - (t0 - zero) < 120, "after " + Math.round(s.s.heard.get(s.s.heard.size() - 1)[2] - (t0 - zero)) + " ms"); wait(1500); ok(s.s.begins == 1, "and nothing more comes"); s.c.say(2, "Back again.", "en", "M4", 1, 1); ok(s.l.until("end2", 3000), "the next line is heard"); s.c.say(3, "Never heard at all, because it is stopped first.", "en", "M4", 1, 1); wait(60); s.c.stop(); wait(1500); ok(!s.l.e.contains("on3") && !s.l.e.contains("err3"), "a line stopped while it is being made is never heard"); s.c.close(); });
        run(ts, () -> {   // 4–6 · made ahead
            Set s = new Set(); s.c.prep("The answer was forty-two.", "en", "M4", 1); wait(1200); s.c.say(1, "The answer was forty-two.|Seven of you had it.", "en", "M4", 1, 1); s.l.until("on1", 2000); ok(s.l.lastWait < 30, "a sentence made ahead is heard after " + s.l.lastWait + " ms"); s.l.until("end1", 6000); ok(s.f.made.size() == 2, "and it is made only once"); 
            s.c.prep("It was nineteen, of course.", "en", "M4", 1); wait(150); s.c.say(2, "It was nineteen, of course.|Well done.", "en", "M4", 1, 1); ok(s.l.until("on2", 2000) && s.l.lastWait < 420 && s.f.cutShort == 0, "asked for while it is being made ahead: it goes on, heard after " + s.l.lastWait + " ms"); s.l.until("end2", 6000);
            s.c.prep("This long sentence is made ahead for nothing at all, really, I promise.", "en", "M4", 1); wait(120); s.c.say(3, "Something else.", "en", "M4", 1, 1); ok(s.l.until("on3", 2000) && s.l.lastWait < 420, "another line comes before a sentence made ahead: after " + s.l.lastWait + " ms"); s.l.until("end3", 4000);
            s.c.prep("The answer was forty-two.", "es", "M4", 1); wait(700); s.c.say(4, "The answer was forty-two.", "en", "M4", 1, 1); s.l.until("on4", 2000); ok(s.l.lastWait > 200, "made ahead in another language: not used"); s.c.close(); });
        run(ts, () -> {   // 7–8 · errors
            Set s = new Set(); s.f.fail = "broken"; s.f.none = "nothing"; s.c.say(1, "This one is broken.", "en", "M4", 1, 1); ok(s.l.until("err1", 2000), "an error of the engine is told"); s.c.say(2, "And there is nothing here.", "en", "M4", 1, 1); ok(s.l.until("err2", 2000), "a sentence without sound is told"); s.c.say(3, "", "en", "M4", 1, 1); ok(s.l.until("err3", 300), "an empty line is told"); s.c.say(4, "A good start. This one is broken.", "en", "M4", 1, 1); ok(s.l.until("on4", 2000) && s.l.until("err4", 3000) && s.l.until("cut4", 3000), "an error in the middle of a line: " + s.l.e); s.c.prep("This is broken too.", "en", "M4", 1); wait(200); s.c.say(5, "It goes on.", "en", "M4", 1, 1); ok(s.l.until("end5", 4000), "the next line is fine"); s.c.close(); });
        run(ts, () -> {   // 9 · a rush
            Set s = new Set(); Random r = new Random(5); int id = 0; for (int i = 0; i < 60; i++) { int k = r.nextInt(10); if (k == 0) s.c.stop(); else if (k == 1) s.c.prep("Ready number " + i + " for later.", "en", "M4", 1); else s.c.say(++id, "Line number " + id + ". " + "More words follow here for a while, as they do. ".substring(0, 20 + r.nextInt(28)) + ".", "en", "M4", 1, 1); wait(r.nextInt(3) == 0 ? 900 : r.nextInt(120)); }
            s.c.say(++id, "The very last one. It is heard to the end.", "en", "M4", 1, 1); ok(s.l.until("end" + id, 8000), "60 orders in a rush: the last line is heard to the end"); int on = 0, off = 0; boolean order = true; int open = 0; for (String e : s.l.e) { if (e.startsWith("on")) { on++; if (open != 0) order = false; open = 1; } else if (e.startsWith("end") || e.startsWith("cut")) { off++; open = 0; } } ok(on == off || on == off - 1 || on <= off, on + " lines heard, " + off + " endings"); ok(order, "never two at the same time"); ok(!s.l.e.toString().contains("err"), "no error"); s.c.close(); });
        run(ts, () -> {   // 10 · a phone that is too busy
            Set s = new Set(); s.f.rt = 1.3; for (int i = 1; i <= 3; i++) { s.c.say(i, "Slow goes it. But it gets there in the end.", "en", "M4", 1, 1); ok(s.l.until("end" + i, 12000), "slower than speech: line " + i + " still comes whole"); } ok(s.c.steps() == 4 && s.f.steps == 4, "and it makes fewer steps (" + s.c.steps() + ")"); s.f.rt = .1; for (int i = 4; i <= 11; i++) { s.c.say(i, "Faster now.", "en", "M4", 1, 1); s.l.until("end" + i, 4000); } ok(s.c.steps() > 5, "more again when it is fast (" + s.c.steps() + ")"); ok(Math.abs(s.c.rt() - .1) < .25, "speed measured: " + s.c.rt()); s.c.close(); });
        for (Thread t : ts) t.join();
        System.out.println(bad == 0 ? "all " + n + " checks passed" : bad + " of " + n + " failed");
        System.exit(bad == 0 ? 0 : 1);
    }
    interface Job { void go() throws Exception; }
    static void run(List<Thread> ts, Job j) { Thread t = new Thread(() -> { try { j.go(); } catch (Throwable e) { e.printStackTrace(); ok(false, "test broke: " + e); } }); ts.add(t); t.start(); }
}
