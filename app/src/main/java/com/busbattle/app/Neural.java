package com.busbattle.app;

import android.content.Context;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * The natural announcer voice ("Ryan", an open-source Piper voice, run on the phone with sherpa-onnx). The voice files
 * (~115 MB) are downloaded once from this project's own release and kept in the app's private storage; nothing is sent
 * anywhere. Only the maths editions carry the speech engine: elsewhere {@link #supported()} is false and the phone's
 * own voice is used.
 */
final class Neural {
    interface Engine {
        void init(Context c, File dir) throws Exception;
        /** Says the text (interrupting what it was saying); speed 1 = normal, vol 0–1. */
        void speak(String text, float speed, float vol);
        void stop();
    }

    interface Listener { void state(String st); }

    static final String URL_ZIP = "https://github.com/Yangosaid/newbot/releases/download/voice/ryan.zip";
    private static Engine engine;
    private static volatile String state;   // none · get:NN · unzip · loading · ready · error:… · unsupported
    private static volatile boolean busy;

    static boolean supported() {
        try { Class.forName("com.busbattle.app.PiperVoice"); return true; } catch (Throwable t) { return false; }
    }

    static File dir(Context c) { return new File(c.getFilesDir(), "voice/ryan"); }
    private static boolean installed(Context c) { return new File(dir(c), "ok").exists(); }

    static String state(Context c) {
        if (!supported()) return "unsupported";
        if (state != null) return state;
        return installed(c) ? "installed" : "none";
    }

    static boolean ready() { return engine != null && "ready".equals(state); }

    /** Downloads (if needed) and loads the voice in the background; reports each step. */
    static synchronized void prepare(final Context c, final Listener l) {
        if (!supported()) { l.state("unsupported"); return; }
        if (ready()) { l.state("ready"); return; }
        if (busy) return;
        busy = true;
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                if (!installed(app)) download(app, l);
                set(l, "loading");
                Engine e = (Engine) Class.forName("com.busbattle.app.PiperVoice").newInstance();
                e.init(app, dir(app));
                engine = e;
                set(l, "ready");
            } catch (Throwable t) {
                set(l, "error:" + String.valueOf(t.getMessage()).replace('"', '\''));
            } finally { busy = false; }
        }, "voice-prepare").start();
    }

    private static void set(Listener l, String st) { state = st; try { l.state(st); } catch (Exception ignored) {} }

    private static void download(Context c, Listener l) throws Exception {
        File root = dir(c), tmp = new File(c.getFilesDir(), "voice/ryan.zip.part");
        deleteAll(root);
        //noinspection ResultOfMethodCallIgnored
        tmp.getParentFile().mkdirs();
        HttpURLConnection h = null;
        for (String u = URL_ZIP, n = null; ; u = n) {   // follow GitHub's redirects to its file host
            h = (HttpURLConnection) new URL(u).openConnection();
            h.setInstanceFollowRedirects(false);
            h.setConnectTimeout(20000); h.setReadTimeout(30000);
            int code = h.getResponseCode();
            if (code / 100 == 3) { n = h.getHeaderField("Location"); h.disconnect(); if (n == null) throw new Exception("redirect"); continue; }
            if (code != 200) throw new Exception("HTTP " + code);
            break;
        }
        long total = h.getContentLengthLong(), got = 0;
        int last = -1;
        try (InputStream in = new BufferedInputStream(h.getInputStream()); OutputStream out = new FileOutputStream(tmp)) {
            byte[] b = new byte[1 << 16];
            for (int k; (k = in.read(b)) > 0; ) {
                out.write(b, 0, k); got += k;
                int p = total > 0 ? (int) (got * 100 / total) : 0;
                if (p != last) { last = p; set(l, "get:" + p); }
            }
        } finally { h.disconnect(); }
        if (total > 0 && got != total) throw new Exception("download cut");
        set(l, "unzip");
        //noinspection ResultOfMethodCallIgnored
        root.mkdirs();
        String base = root.getCanonicalPath() + File.separator;
        try (ZipInputStream z = new ZipInputStream(new BufferedInputStream(new java.io.FileInputStream(tmp)))) {
            byte[] b = new byte[1 << 16];
            for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
                File f = new File(root, e.getName());
                if (!f.getCanonicalPath().startsWith(base)) continue;   // never outside the voice folder
                if (e.isDirectory()) { //noinspection ResultOfMethodCallIgnored
                    f.mkdirs(); continue; }
                //noinspection ResultOfMethodCallIgnored
                f.getParentFile().mkdirs();
                try (OutputStream out = new FileOutputStream(f)) { for (int k; (k = z.read(b)) > 0; ) out.write(b, 0, k); }
            }
        }
        //noinspection ResultOfMethodCallIgnored
        tmp.delete();
        if (!new File(root, "model.onnx").exists()) throw new Exception("voice files incomplete");
        //noinspection ResultOfMethodCallIgnored
        new File(root, "ok").createNewFile();
    }

    static synchronized void remove(Context c) {
        if (engine != null) { try { engine.stop(); } catch (Exception ignored) {} engine = null; }
        state = null; deleteAll(dir(c));
    }

    private static void deleteAll(File f) {
        File[] k = f.listFiles();
        if (k != null) for (File x : k) deleteAll(x);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    static void speak(String text, float speed, float vol) { Engine e = engine; if (e != null) e.speak(text, speed, vol); }
    static void stop() { Engine e = engine; if (e != null) e.stop(); }
}
