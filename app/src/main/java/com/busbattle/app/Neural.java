package com.busbattle.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Message;
import android.os.Messenger;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * The game's side of the natural voice (build 294): its files and the link to {@link VoiceService}, where it speaks.
 *
 * The files (Supertonic 3 by Supertone Inc., 125 MB) come from this project's own release, once, and only when the host
 * presses the download button; every file is checked against its known SHA-256. Nothing is sent anywhere. Only the maths
 * editions carry the speech engine; elsewhere {@link #supported()} is false and the page shows no natural voice.
 *
 * States told to the page: none (no files) · get (downloading, n = %) · unzip · off (files there, not started) · load ·
 * ready · err (msg says why). Whenever it is not "ready" the phone's own voice speaks.
 */
final class Neural {
    interface Listener { void nat(String json); }

    static final String URL_ZIP = "https://github.com/Yangosaid/newbot/releases/download/voice/supertonic3.zip";
    private static final String[][] FILES = {
            {"duration_predictor.int8.onnx", "c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db"},
            {"text_encoder.int8.onnx", "c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff"},
            {"vector_estimator.int8.onnx", "20cd86fa5c6effedfda0e7cffe5b0569ca401c440a0c3a1d72bf39286c0db3fd"},
            {"vocoder.int8.onnx", "e923d60f53f95eb1ce235f1dc33ec56d9c057823c96fa6f8acf98f32b0da6152"},
            {"unicode_indexer.bin", "8402ca48e5189a8950138580b0fff64db6f072f24ac07cd54ba8b2fbb9883b30"},
            {"voice.bin", "67d5209b0ee8ce6c74105ffbe12fe6a7628aea3b4ba2fcb308a4a67938a93ce8"}};

    private static Listener listener;
    private static volatile String st, msg = "";
    private static volatile int n;
    private static volatile boolean working;
    private static Messenger remote;
    private static ServiceConnection conn;
    private static int deaths;
    private static long lastDeath;
    private static String lang = "en", voice = "M4";

    static boolean supported() {
        try { Class.forName("com.busbattle.app.SupertonicEngine"); return true; } catch (Throwable t) { return false; }
    }

    private static File root(Context c) { return new File(c.getFilesDir(), "voice"); }
    private static File dir(Context c) { return new File(root(c), "supertonic3"); }
    /** One byte for each start of the voice that never finished; emptied by one that does. Two in a row: it is not started on its own. */
    private static File mark(Context c) { return new File(root(c), "starting"); }
    private static boolean installed(Context c) { return new File(dir(c), "ok").exists(); }

    static void listen(Listener l) { listener = l; }

    static synchronized String state(Context c) {
        if (!supported()) return "{\"st\":\"no\"}";
        if (st == null) {
            if (!installed(c)) st = "none";
            else if (mark(c).length() >= 2) { st = "err"; msg = "it stopped twice while starting" + crash(c); }
            else st = "off";
        }
        return json();
    }

    private static String json() {
        try { return new JSONObject().put("st", st).put("n", n).put("msg", msg).toString(); } catch (Exception e) { return "{\"st\":\"err\"}"; }
    }
    private static void set(String s, String m) { st = s; msg = m == null ? "" : m; tell("st", null); }
    private static void tell(String ev, Bundle b) {
        Listener l = listener;
        if (l == null) return;
        try {
            JSONObject o = "st".equals(ev) ? new JSONObject(json()) : new JSONObject();
            o.put("ev", ev);
            if (b != null) for (String k : b.keySet()) { Object v = b.get(k); o.put(k, v instanceof Float ? Math.round((Float) v * 100) / 100.0 : v); }
            l.nat(o.toString());
        } catch (Exception ignored) {}
    }

    /* ---------- the files ---------- */

    static synchronized void get(Context c, String lg, String vo) {
        lang = lg; voice = vo;
        if (!supported() || working) return;
        if (installed(c)) { load(c, lang, voice); return; }
        working = true; n = 0;
        set("get", "");
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                File zip = new File(root(app), "supertonic3.zip.part");
                //noinspection ResultOfMethodCallIgnored
                root(app).mkdirs();
                if (root(app).getUsableSpace() < 330L * 1048576 - zip.length()) throw new IOException("not enough free space on the phone (330 MB needed)");
                download(zip);
                set("unzip", "");
                unpack(zip, dir(app));
                //noinspection ResultOfMethodCallIgnored
                zip.delete();
                working = false;
                set("off", "");
                load(app, lang, voice);
            } catch (Throwable t) { working = false; set("err", said(t)); }   // the button tries again; a cut download carries on where it stopped
        }, "voice-get").start();
    }

    private static String said(Throwable t) { String m = t.getMessage(); return m == null || m.isEmpty() ? t.getClass().getSimpleName() : m; }

    /** Carries on where a cut download stopped; five tries, each after a longer wait. */
    private static void download(File to) throws Exception {
        for (int tries = 0; ; tries++) {
            try { part(to); return; }
            catch (IOException e) {
                if (tries >= 4 || String.valueOf(e.getMessage()).startsWith("HTTP 4")) throw e;
                Thread.sleep(2000L << tries);
            }
        }
    }

    private static void part(File to) throws Exception {
        long have = to.length();
        HttpURLConnection h;
        String u = URL_ZIP;
        for (int hops = 0; ; hops++) {   // GitHub sends on to its file host
            h = (HttpURLConnection) new URL(u).openConnection();
            h.setInstanceFollowRedirects(false);
            h.setConnectTimeout(20000);
            h.setReadTimeout(30000);
            h.setRequestProperty("Accept-Encoding", "identity");
            if (have > 0) h.setRequestProperty("Range", "bytes=" + have + "-");
            int code = h.getResponseCode();
            if (code / 100 == 3 && hops < 6) {
                String next = h.getHeaderField("Location");
                h.disconnect();
                if (next == null || !next.startsWith("https://")) throw new IOException("redirect");
                u = next;
                continue;
            }
            if (code == 416) { h.disconnect(); return; }          // already whole
            if (code == 200) have = 0;                            // the host starts over
            else if (code != 206) { h.disconnect(); throw new IOException("HTTP " + code); }
            break;
        }
        long rest = h.getContentLength() > 0 ? Long.parseLong(h.getHeaderField("Content-Length")) : -1, total = rest < 0 ? -1 : have + rest, got = have;
        try (InputStream in = new BufferedInputStream(h.getInputStream()); OutputStream out = new FileOutputStream(to, have > 0)) {
            byte[] b = new byte[1 << 16];
            for (int k; (k = in.read(b)) > 0; ) {
                out.write(b, 0, k);
                got += k;
                int p = total > 0 ? (int) (got * 100 / total) : 0;
                if (p != n) { n = p; set("get", ""); }
            }
        } finally { h.disconnect(); }
        if (total > 0 && got != total) throw new IOException("the download was cut");
    }

    private static void unpack(File zip, File to) throws Exception {
        delete(to);
        //noinspection ResultOfMethodCallIgnored
        to.mkdirs();
        Map<String, String> want = new HashMap<>();
        for (String[] f : FILES) want.put(f[0], f[1]);
        try (ZipInputStream z = new ZipInputStream(new BufferedInputStream(new FileInputStream(zip), 1 << 16))) {
            byte[] b = new byte[1 << 16];
            for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
                String name = e.getName();
                if (e.isDirectory() || !name.matches("[A-Za-z0-9._-]{1,60}")) continue;      // plain file names only: nothing outside this folder
                MessageDigest d = MessageDigest.getInstance("SHA-256");
                try (OutputStream out = new FileOutputStream(new File(to, name))) { for (int k; (k = z.read(b)) > 0; ) { out.write(b, 0, k); d.update(b, 0, k); } }
                String must = want.remove(name);
                if (must != null) {
                    StringBuilder h = new StringBuilder();
                    for (byte x : d.digest()) h.append(Character.forDigit(x >> 4 & 15, 16)).append(Character.forDigit(x & 15, 16));
                    if (!must.contentEquals(h)) bad(zip, to, "a file arrived damaged (" + name + ")");
                }
            }
        } catch (java.util.zip.ZipException e) { bad(zip, to, "the download arrived damaged"); }
        if (!want.isEmpty()) bad(zip, to, "files are missing: " + want.keySet());
        //noinspection ResultOfMethodCallIgnored
        new File(to, "ok").createNewFile();
    }
    private static void bad(File zip, File to, String why) throws IOException {
        //noinspection ResultOfMethodCallIgnored
        zip.delete();
        delete(to);
        throw new IOException(why);
    }

    private static void delete(File f) {
        File[] k = f.listFiles();
        if (k != null) for (File x : k) delete(x);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    static synchronized void remove(Context c) {
        if (working) return;
        unlink(c);
        delete(dir(c));
        delete(mark(c));
        delete(new File(root(c), "supertonic3.zip.part"));
        set("none", "");
    }

    /* ---------- the link to the voice's own process ---------- */

    static synchronized void load(Context c, String lg, String vo) {
        lang = lg; voice = vo;
        if (!supported() || working || !installed(c)) return;
        if ("ready".equals(st) && remote != null || "load".equals(st)) { tell("st", null); return; }
        deaths = 0;
        set("load", "");
        final Context app = c.getApplicationContext();
        try (FileOutputStream o = new FileOutputStream(mark(app), true)) { o.write('x'); } catch (IOException ignored) {}
        new Handler(Looper.getMainLooper()).post(() -> bind(app));
    }

    private static void bind(final Context app) {
        if (conn != null) { ask(app); return; }
        final Messenger reply = new Messenger(new Handler(Looper.getMainLooper()) {
            @Override public void handleMessage(Message m) {
                Bundle b = m.getData();
                if (m.what == VoiceService.ON) tell("on", b);
                else if (m.what == VoiceService.END) tell("end", b);
                else if (m.what == VoiceService.ERR) tell("err", b);
                else if (m.what == VoiceService.STATE) {
                    String s = b.getString("st", "");
                    if (!"load".equals(s)) delete(mark(app));
                    set(s, b.getString("msg", ""));
                }
            }
        });
        conn = new ServiceConnection() {
            @Override public void onServiceConnected(ComponentName n, IBinder b) { replyTo = reply; synchronized (Neural.class) { remote = new Messenger(b); } ask(app); }
            /* the voice's process is gone: an error in the engine, or the phone took its memory. Android starts it once more by
               itself (the link is still held) and it is loaded again; gone again within a quarter of an hour, or while it was
               loading, it stays off until the host starts it */
            @Override public void onServiceDisconnected(ComponentName n) {
                synchronized (Neural.class) { remote = null; }
                String why = crash(app);
                long t = android.os.SystemClock.elapsedRealtime();
                if (t - lastDeath > 900000) deaths = 0;
                lastDeath = t;
                if (++deaths >= 2 || "load".equals(st)) { unlink(app); set("err", "its process stopped" + why); }
                else set("load", "its process stopped, starting it again" + why);
            }
        };
        if (!app.bindService(new Intent(app, VoiceService.class), conn, Context.BIND_AUTO_CREATE | Context.BIND_IMPORTANT)) { conn = null; delete(mark(app)); set("err", "the phone did not start its process"); }
    }
    private static Messenger replyTo;

    private static void ask(Context app) {
        Bundle b = new Bundle();
        b.putString("dir", dir(app).getAbsolutePath()); b.putString("lang", lang); b.putString("voice", voice);
        send(VoiceService.LOAD, b);
    }

    static synchronized void unlink(Context c) {
        if (conn != null) { try { c.getApplicationContext().unbindService(conn); } catch (Exception ignored) {} conn = null; }
        remote = null;
        if ("ready".equals(st) || "load".equals(st)) { st = "off"; msg = ""; }
    }

    /** What the voice's process wrote down when it crashed (once), for the app's log. */
    private static String crash(Context c) {
        File f = new File(root(c), "crash.txt");
        if (!f.exists()) return "";
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] b = new byte[300];
            int k = in.read(b);
            //noinspection ResultOfMethodCallIgnored
            f.delete();
            return k > 0 ? ": " + new String(b, 0, k, "UTF-8").split("\n")[0] : "";
        } catch (Exception e) { return ""; }
    }

    private static void send(int what, Bundle b) {
        Messenger r;
        synchronized (Neural.class) { r = remote; }
        if (r == null) { if (what == VoiceService.SAY) { b.putString("msg", "not connected"); tell("err", b); } return; }
        Message m = Message.obtain(null, what);
        m.setData(b);
        m.replyTo = replyTo;
        try { r.send(m); } catch (Exception e) { if (what == VoiceService.SAY) { b.putString("msg", said(e)); tell("err", b); } }
    }

    static void say(int id, String text, String lg, String vo, float speed, float vol) {
        lang = lg; voice = vo;
        Bundle b = new Bundle();
        b.putInt("id", id); b.putString("text", text); b.putString("lang", lg); b.putString("voice", vo); b.putFloat("speed", speed); b.putFloat("vol", vol);
        send(VoiceService.SAY, b);
    }
    static void prep(String text, String lg, String vo, float speed) {
        Bundle b = new Bundle();
        b.putString("text", text); b.putString("lang", lg); b.putString("voice", vo); b.putFloat("speed", speed);
        send(VoiceService.PREP, b);
    }
    static void stop() { send(VoiceService.STOP, new Bundle()); }
}
