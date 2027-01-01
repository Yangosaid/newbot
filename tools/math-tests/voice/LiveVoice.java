package com.busbattle.app;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * The natural voice without a phone: the app's own queue and engine (VoiceCore, SupertonicEngine) behind a loudspeaker with a
 * real clock, which keeps everything that was heard. live.js lets the game page speak through it.
 *   args: model folder, threads, out.wav     stdin: say⇥id⇥lang⇥voice⇥speed⇥vol⇥text · prep⇥lang⇥voice⇥speed⇥text · stop · quit
 */
final class LiveVoice {
    static final int R = VoiceCore.RATE, BUF = R / 5;
    static float[] tape = new float[R * 60];
    static long zero;
    static synchronized void put(int at, float v) { if (at < 0) return; if (at >= tape.length) tape = java.util.Arrays.copyOf(tape, Math.max(at + 1, tape.length * 2)); tape[at] = v; }
    static long now() { return (System.nanoTime() - zero) * R / 1000000000L; }

    static final class Speaker implements VoiceCore.Out {
        private long from; private int n; private float vol;
        @Override public void begin(float v) { vol = v; from = now() + R / 20; n = 0; }
        @Override public void write(float[] p, int a, int k) {
            while (from + n + k - now() > BUF) sleep(3);
            if (from + n < now()) from = now() - n;      // the words ran out: a hole
            for (int i = 0; i < k; i++) put((int) from + n + i, p[a + i] * vol);
            n += k;
        }
        @Override public boolean drained(VoiceCore.Stop s) { while (now() < from + n) { if (s.now()) return false; sleep(5); } return true; }
        @Override public void end(boolean cut) { if (!cut) return; int t = (int) now(), e = (int) from + n, f = R * 64 / 1000; for (int i = t; i < e; i++) put(i, i - t < f ? tape[i] * (1 - (float) (i - t) / f) : 0); sleep(64); }
    }
    static void sleep(int ms) { try { Thread.sleep(ms); } catch (InterruptedException ignored) {} }
    static synchronized void out(String s) { System.out.println(s); System.out.flush(); }

    public static void main(String[] a) throws Exception {
        VoiceCore.Engine e = new SupertonicEngine(new File(a[0]), Integer.parseInt(a[1]));
        final VoiceCore[] c = {null};
        c[0] = new VoiceCore(e, new Speaker(), new VoiceCore.Events() {
            @Override public void on(int id, int ms, int w) { out("{\"ev\":\"on\",\"id\":" + id + ",\"ms\":" + ms + ",\"wait\":" + w + "}"); }
            @Override public void end(int id, boolean whole) { out(String.format(Locale.US, "{\"ev\":\"end\",\"id\":%d,\"whole\":%b,\"rt\":%.2f,\"steps\":%d}", id, whole, c[0].rt(), c[0].steps())); }
            @Override public void err(int id, String why) { out("{\"ev\":\"err\",\"id\":" + id + ",\"msg\":\"" + why.replace('"', '\'') + "\"}"); }
        });
        float r = c[0].measure("en", "M4");
        zero = System.nanoTime();
        c[0].start();
        out(String.format(Locale.US, "{\"ev\":\"st\",\"st\":\"ready\",\"msg\":\"%.2f s of work for 1 s of speech, %d steps\"}", r, c[0].steps()));
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        for (String l; (l = in.readLine()) != null && !l.equals("quit"); ) {
            String[] p = l.split("\t", -1);
            if (p[0].equals("say")) c[0].say(Integer.parseInt(p[1]), p[6], p[2], p[3], Float.parseFloat(p[4]), Float.parseFloat(p[5]));
            else if (p[0].equals("prep")) c[0].prep(p[4], p[1], p[2], Float.parseFloat(p[3]));
            else if (p[0].equals("stop")) c[0].stop();
        }
        int n = (int) Math.min(tape.length, now());
        float[] w = new float[n];
        System.arraycopy(tape, 0, w, 0, n);
        VoiceBench.wav(new File(a[2]), w);
        out("{\"ev\":\"bye\"}");
        System.exit(0);
    }
}
