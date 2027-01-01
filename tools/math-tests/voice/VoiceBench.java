package com.busbattle.app;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.Locale;

/** Says every line of a text file with the app's own engine and reports how long it took.
 *  args: model folder, lines.txt (lang|voice|text), output folder or -, threads, steps */
final class VoiceBench {
    public static void main(String[] a) throws Exception {
        File dir = new File(a[0]);
        List<String> lines = Files.readAllLines(new File(a[1]).toPath(), StandardCharsets.UTF_8);
        int threads = Integer.parseInt(a[3]), steps = Integer.parseInt(a[4]);
        long t0 = System.nanoTime();
        try (Supertonic e = new Supertonic(dir, threads)) {
            double load = (System.nanoTime() - t0) / 1e9;
            e.say("Ready.", "en", 8, 2, 1.05f, 1, null);   // warm-up
            double made = 0, took = 0, worst = 0; int n = 0;
            for (String l : lines) {
                if (l.trim().isEmpty()) continue;
                String[] p = l.split("\\|", 3);
                long t = System.nanoTime();
                float[] w = e.say(p[2], p[0], Supertonic.voice(p[1]), steps, 1.05f, n, null);
                double s = (System.nanoTime() - t) / 1e9, len = w.length / (double) Supertonic.RATE;
                took += s; made += len; worst = Math.max(worst, s);
                if (!a[2].equals("-")) wav(new File(a[2], String.format(Locale.US, "java_%s_%02d.wav", p[1], n)), Supertonic.level(w, 0.14f));
                n++;
            }
            System.out.printf(Locale.US, "%s %s, %d threads, %d steps: load %.1f s, %d lines, %.2f s each for %.2f s of speech (RTF %.2f), slowest %.2f s%n",
                    System.getProperty("os.arch"), ai.onnxruntime.OrtEnvironment.getEnvironment().getVersion(), threads, steps, load, n, took / n, made / n, took / made, worst);
        }
    }

    static void wav(File f, float[] w) throws Exception {
        ByteBuffer b = ByteBuffer.allocate(44 + w.length * 2).order(ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes()).putInt(36 + w.length * 2).put("WAVEfmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1)
                .putInt(Supertonic.RATE).putInt(Supertonic.RATE * 2).putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(w.length * 2);
        for (float x : w) b.putShort((short) Math.round(Math.max(-1, Math.min(1, x)) * 32767));
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(b.array()); }
    }
}
