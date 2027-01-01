package com.busbattle.app;

import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.text.Normalizer;
import java.util.HashMap;
import java.util.Map;
import java.util.Random;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;

/**
 * Turns a sentence into sound on the phone itself: the Supertonic 3 model (Supertone Inc., OpenRAIL-M licence; the
 * 8-bit copy published for sherpa-onnx) run with ONNX Runtime. Nothing is sent anywhere. No Android classes in here, so
 * exactly this code also runs in the tests on a computer (tools/math-tests/voice).
 *
 * text → letters → how long the sentence lasts → a description of the sentence → some steps from noise to speech → sound
 */
final class Supertonic implements AutoCloseable {
    static final int RATE = 44100;
    /** The ten voices, in the order of voice.bin: five of a woman, five of a man. None is a copy of a real person's voice. */
    static final String[] VOICES = {"F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"};
    private static final int HOP = 3072, DIM = 144, TTL_A = 50, TTL_B = 256, DP_A = 8, DP_B = 16;

    /** Asked between two steps: true = this sentence is no longer wanted. */
    interface Stop { boolean now(); }

    private final OrtEnvironment env = OrtEnvironment.getEnvironment();
    private final OrtSession dp, te, ve, vo;
    private final int[] index = new int[65536];
    private final float[] ttl, dpv;

    Supertonic(File dir, int threads) throws Exception {
        try (DataInputStream in = new DataInputStream(new BufferedInputStream(new FileInputStream(new File(dir, "unicode_indexer.bin"))))) {
            byte[] b = new byte[index.length * 4];
            in.readFully(b);
            ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN).asIntBuffer().get(index);
        }
        try (DataInputStream in = new DataInputStream(new BufferedInputStream(new FileInputStream(new File(dir, "voice.bin"))))) {
            byte[] h = new byte[48];
            in.readFully(h);
            ByteBuffer hb = ByteBuffer.wrap(h).order(ByteOrder.LITTLE_ENDIAN);
            long[] want = {VOICES.length, TTL_A, TTL_B, VOICES.length, DP_A, DP_B};
            for (long w : want) if (hb.getLong() != w) throw new IOException("voice.bin: not the expected file");
            ttl = floats(in, VOICES.length * TTL_A * TTL_B);
            dpv = floats(in, VOICES.length * DP_A * DP_B);
        }
        OrtSession.SessionOptions o = new OrtSession.SessionOptions();
        o.setIntraOpNumThreads(Math.max(1, threads));
        o.setInterOpNumThreads(1);
        o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
        // measured on a computer: threads that sleep while they wait use a fifth less processor time at the same speed (a live
        // lasts for hours: less heat), and without ONNX Runtime's own memory pool it holds 40 MB less
        o.addConfigEntry("session.intra_op.allow_spinning", "0");
        o.setCPUArenaAllocator(false);
        o.setMemoryPatternOptimization(false);
        dp = env.createSession(new File(dir, "duration_predictor.int8.onnx").getAbsolutePath(), o);
        te = env.createSession(new File(dir, "text_encoder.int8.onnx").getAbsolutePath(), o);
        ve = env.createSession(new File(dir, "vector_estimator.int8.onnx").getAbsolutePath(), o);
        vo = env.createSession(new File(dir, "vocoder.int8.onnx").getAbsolutePath(), o);
    }

    private static float[] floats(DataInputStream in, int n) throws IOException {
        byte[] b = new byte[n * 4];
        in.readFully(b);
        float[] f = new float[n];
        ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer().get(f);
        return f;
    }

    static int voice(String name) {
        for (int i = 0; i < VOICES.length; i++) if (VOICES[i].equals(name)) return i;
        return 8;   // M4
    }

    /** The sentence as the model wants it: plain signs, one space between words, closed by a mark, in its language tag. */
    static String clean(String text, String lang) {
        String t = Normalizer.normalize(text, Normalizer.Form.NFKD)
                .replace('\u2013', '-').replace('\u2011', '-').replace('\u2014', '-').replace('_', ' ')
                .replace('\u201c', '"').replace('\u201d', '"').replace('\u2018', '\'').replace('\u2019', '\'').replace('\u00b4', '\'').replace('`', '\'')
                .replaceAll("[\\[\\]|/#\\\\<>{}~^*=]", " ").replace("@", " at ");
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < t.length(); i++) {   // emoji and other pictures are not letters
            char c = t.charAt(i);
            if (Character.isSurrogate(c) || (c >= '\u2190' && c <= '\u2bff') || (c >= '\ufe00' && c <= '\ufe0f') || c == '\u200d' || Character.isISOControl(c)) s.append(' ');
            else s.append(c);
        }
        t = s.toString().replaceAll("\\s+([,.!?;:])", "$1").replaceAll("\\s+", " ").trim();
        if (t.isEmpty()) return "";
        if (".!?;:,'\")}\u2026".indexOf(t.charAt(t.length() - 1)) < 0) t += ".";
        return "<" + lang + ">" + t + "</" + lang + ">";
    }

    private long[] ids(String t) {
        long[] a = new long[t.length()];
        int n = 0;
        for (int i = 0; i < t.length(); i++) { int k = index[t.charAt(i)]; if (k >= 0) a[n++] = k; }   // a sign the model does not know is skipped
        return n == a.length ? a : java.util.Arrays.copyOf(a, n);
    }

    /** One sentence (or two short ones) as sound, 44 100 samples a second, −1…1; null when it was stopped or has nothing to say. */
    float[] say(String text, String lang, int voice, int steps, float speed, long seed, Stop stop) throws Exception {
        String s = clean(text, lang);
        if (s.isEmpty()) return null;
        long[] id = ids(s);
        int n = id.length, v = Math.max(0, Math.min(VOICES.length - 1, voice));
        float[] one = new float[n];
        java.util.Arrays.fill(one, 1f);
        try (OnnxTensor ids = OnnxTensor.createTensor(env, LongBuffer.wrap(id), new long[]{1, n});
             OnnxTensor tm = OnnxTensor.createTensor(env, FloatBuffer.wrap(one), new long[]{1, 1, n});
             OnnxTensor st = OnnxTensor.createTensor(env, FloatBuffer.wrap(ttl, v * TTL_A * TTL_B, TTL_A * TTL_B).slice(), new long[]{1, TTL_A, TTL_B});
             OnnxTensor sd = OnnxTensor.createTensor(env, FloatBuffer.wrap(dpv, v * DP_A * DP_B, DP_A * DP_B).slice(), new long[]{1, DP_A, DP_B})) {
            float sec = run(dp, "text_ids", ids, "style_dp", sd, "text_mask", tm)[0] / speed;
            if (!(sec > 0.05f)) return null;
            sec = Math.min(sec, 20f);
            if (stop != null && stop.now()) return null;
            float[] emb = run(te, "text_ids", ids, "style_ttl", st, "text_mask", tm);
            int len = (int) Math.ceil(sec * RATE / HOP);
            float[] x = new float[DIM * len], lm = new float[len];
            java.util.Arrays.fill(lm, 1f);
            Random r = new Random(seed);
            for (int i = 0; i < x.length; i++) x[i] = (float) r.nextGaussian();
            try (OnnxTensor em = OnnxTensor.createTensor(env, FloatBuffer.wrap(emb), new long[]{1, emb.length / n, n});
                 OnnxTensor lt = OnnxTensor.createTensor(env, FloatBuffer.wrap(lm), new long[]{1, 1, len});
                 OnnxTensor total = OnnxTensor.createTensor(env, new float[]{steps})) {
                for (int k = 0; k < steps; k++) {
                    if (stop != null && stop.now()) return null;
                    try (OnnxTensor nx = OnnxTensor.createTensor(env, FloatBuffer.wrap(x), new long[]{1, DIM, len});
                         OnnxTensor cur = OnnxTensor.createTensor(env, new float[]{k})) {
                        x = run(ve, "noisy_latent", nx, "text_emb", em, "style_ttl", st, "latent_mask", lt, "text_mask", tm, "current_step", cur, "total_step", total);
                    }
                }
                if (stop != null && stop.now()) return null;
                try (OnnxTensor nx = OnnxTensor.createTensor(env, FloatBuffer.wrap(x), new long[]{1, DIM, len})) {
                    float[] w = run(vo, "latent", nx);
                    return java.util.Arrays.copyOf(w, Math.min(w.length, (int) (sec * RATE)));
                }
            }
        }
    }

    private static float[] run(OrtSession s, Object... kv) throws Exception {
        Map<String, OnnxTensor> in = new HashMap<>();
        for (int i = 0; i < kv.length; i += 2) in.put((String) kv[i], (OnnxTensor) kv[i + 1]);
        try (OrtSession.Result r = s.run(in)) {
            FloatBuffer b = ((OnnxTensor) r.get(0)).getFloatBuffer();
            float[] f = new float[b.remaining()];
            b.get(f);
            return f;
        }
    }

    /** Same loudness for every sentence: the speech itself is brought to one level, peaks are held under 0.97, and the edges are faded so nothing clicks. */
    static float[] level(float[] w, float rms) {
        int a = 0, b = w.length, win = RATE / 100;
        double loud = 0; int nl = 0; float peak = 0;
        for (float f : w) peak = Math.max(peak, Math.abs(f));
        if (peak < 1e-4f) return w;
        for (int i = 0; i + win <= w.length; i += win) {
            double e = 0;
            for (int j = i; j < i + win; j++) e += w[j] * w[j];
            e /= win;
            if (e > 0.0016 * peak * peak) { loud += e; nl++; }   // only where somebody is speaking
        }
        // cut the silence before and after the words, leave a breath of it
        while (a < w.length && Math.abs(w[a]) < 0.01f * peak) a++;
        while (b > a && Math.abs(w[b - 1]) < 0.01f * peak) b--;
        a = Math.max(0, a - RATE / 50); b = Math.min(w.length, b + RATE / 16);
        float g = (float) (rms / Math.sqrt(loud / Math.max(1, nl)));
        float[] o = new float[b - a];
        int fi = RATE / 200, fo = RATE / 50;
        for (int i = 0; i < o.length; i++) {
            float x = w[a + i] * g, y = Math.abs(x);
            if (y > 0.7f) x = Math.signum(x) * (0.7f + 0.27f * (float) Math.tanh((y - 0.7f) / 0.27f));
            if (i < fi) x *= (float) i / fi;
            if (o.length - 1 - i < fo) x *= (float) (o.length - 1 - i) / fo;
            o[i] = x;
        }
        return o;
    }

    @Override public void close() {
        for (OrtSession s : new OrtSession[]{dp, te, ve, vo}) try { s.close(); } catch (Exception ignored) {}
    }
}
