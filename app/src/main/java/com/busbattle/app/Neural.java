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
        return installed(c) ? (crashedBefore(c) ? "crashed" : "installed") : "none";
    }

    static boolean ready() { return remote != null && "ready".equals(state); }

    private static android.os.Messenger remote, reply;
    private static Listener listener;
    private static android.content.ServiceConnection conn;

    /** Downloads (if needed), then loads the voice in its own process; reports each step. */
    static synchronized void prepare(final Context c, final Listener l) {
        if (!supported()) { l.state("unsupported"); return; }
        listener = l;
        if (ready()) { l.state("ready"); return; }
        if (busy) return;
        busy = true;
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                if (!installed(app)) download(app, l);
                set(l, "loading");
                bind(app);
            } catch (Throwable t) {
                busy = false;
                set(l, "error:" + String.valueOf(t.getMessage()).replace('"', '\''));
            }
        }, "voice-prepare").start();
    }

    /** Was the last load of the voice cut short by a crash? Then it isn't loaded again on its own. */
    static boolean crashedBefore(Context c) { return new File(dir(c).getParentFile(), "loading").exists(); }

    private static void bind(final Context app) {
        final File mark = new File(dir(app).getParentFile(), "loading");
        try { //noinspection ResultOfMethodCallIgnored
            mark.createNewFile(); } catch (Exception ignored) {}
        reply = new android.os.Messenger(new android.os.Handler(android.os.Looper.getMainLooper()) {
            @Override public void handleMessage(android.os.Message m) {
                if (m.what != VoiceService.STATE) return;
                String st = m.getData().getString("st", "");
                if (!st.startsWith("loading")) { //noinspection ResultOfMethodCallIgnored
                    mark.delete(); busy = false; }
                if (st.startsWith("error:")) st = "error:" + st.substring(6).replace('"', '\'');
                set(listener, st);
            }
        });
        conn = new android.content.ServiceConnection() {
            @Override public void onServiceConnected(android.content.ComponentName n, android.os.IBinder b) {
                remote = new android.os.Messenger(b);
                android.os.Message m = android.os.Message.obtain(null, VoiceService.LOAD);
                android.os.Bundle d = new android.os.Bundle(); d.putString("dir", dir(app).getAbsolutePath()); m.setData(d);
                m.replyTo = reply;
                try { remote.send(m); } catch (Exception e) { set(listener, "error:" + e.getMessage()); }
            }
            @Override public void onServiceDisconnected(android.content.ComponentName n) {
                // the voice process died (engine crash or the phone freed memory): back to the phone's voice
                remote = null; busy = false;
                String why = readCrash(app);
                set(listener, "error:Ryan stopped on this phone" + (why.isEmpty() ? "" : " · " + why));
                try { app.unbindService(this); } catch (Exception ignored) {}
            }
        };
        android.os.Handler h = new android.os.Handler(android.os.Looper.getMainLooper());
        h.post(() -> {
            if (!app.bindService(new android.content.Intent(app, VoiceService.class), conn, Context.BIND_AUTO_CREATE)) {
                busy = false; set(listener, "error:voice service unavailable");
            }
        });
    }

    private static String readCrash(Context c) {
        File f = new File(dir(c).getParentFile(), "crash.txt");
        if (!f.exists()) return "";
        try {
            byte[] b = new byte[400];
            int n; try (java.io.FileInputStream in = new java.io.FileInputStream(f)) { n = in.read(b); }
            //noinspection ResultOfMethodCallIgnored
            f.delete();
            return n > 0 ? new String(b, 0, n, "UTF-8").split("\n")[0] : "";
        } catch (Exception e) { return ""; }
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
        stop();
        if (conn != null) { try { c.getApplicationContext().unbindService(conn); } catch (Exception ignored) {} conn = null; }
        remote = null; state = null; deleteAll(dir(c));
        //noinspection ResultOfMethodCallIgnored
        new File(dir(c).getParentFile(), "loading").delete();
    }

    private static void deleteAll(File f) {
        File[] k = f.listFiles();
        if (k != null) for (File x : k) deleteAll(x);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    static void speak(String text, float speed, float vol) {
        android.os.Messenger r = remote;
        if (r == null) return;
        android.os.Message m = android.os.Message.obtain(null, VoiceService.SPEAK);
        android.os.Bundle d = new android.os.Bundle(); d.putString("text", text); d.putFloat("speed", speed); d.putFloat("vol", vol); m.setData(d);
        try { r.send(m); } catch (Exception ignored) {}
    }
    static void stop() {
        android.os.Messenger r = remote;
        if (r != null) try { r.send(android.os.Message.obtain(null, VoiceService.STOP)); } catch (Exception ignored) {}
    }
}
