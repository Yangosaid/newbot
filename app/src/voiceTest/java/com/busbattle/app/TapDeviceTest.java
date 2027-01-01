package com.busbattle.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.Intent;
import android.util.Log;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The live read from the host's own TikTok page alone (build 297), on a real Android system: the app as it is, its hidden
 * page, the script that copies the live's channel, the app in the background and back. TikTok is played by this test, a page
 * at TikTok's address with a channel to 127.0.0.1: nothing is sent to TikTok. Every step goes to the log under "VOICE".
 */
@RunWith(AndroidJUnit4.class)
public final class TapDeviceTest {
    private static final String OWN = "https://www.tiktok.com/@someone/live";
    private static final long ROOM = 7590000000000001111L, zero = System.currentTimeMillis();
    private static volatile boolean onAir, silent;      // does the page show a live? does its channel send nothing?

    private static Context app() { return InstrumentationRegistry.getInstrumentation().getTargetContext(); }
    private static float sec() { return (System.currentTimeMillis() - zero) / 1000f; }
    private static void log(String s) { Log.i("VOICE", String.format(Locale.US, "TAP %6.1f  %s", sec(), s)); }
    private static void sh(String cmd) throws Exception {
        try (InputStream in = new android.os.ParcelFileDescriptor.AutoCloseInputStream(InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(cmd))) { while (in.read() >= 0) { /* until it is done */ } }
    }

    @Test public void theHostsPageAlone() throws Exception {
        final Channel ch = new Channel();
        final List<String> asked = Collections.synchronizedList(new ArrayList<String>());
        WebTap.fake = u -> {
            asked.add(u);
            String s = !u.startsWith(OWN) ? "" : "<!doctype html><meta charset=utf-8><title>someone</title><main>" + (onAir ? "someone is LIVE" : "someone is not LIVE now") + "</main>"
                + (onAir ? "<script>var w=new WebSocket('ws://127.0.0.1:" + ch.port() + "/webcast/im/push/v2/?compress=gzip');w.onmessage=function(){};w.onerror=function(){document.title='no channel'}</script>" : "");
            return new WebResourceResponse("text/html", "utf-8", new ByteArrayInputStream(s.getBytes(StandardCharsets.UTF_8)));
        };
        app().getSharedPreferences("bus", Context.MODE_PRIVATE).edit().putString("user", "someone").putString("tts", "a login").remove("tapOff").remove("guest").commit();

        MainActivity a = (MainActivity) InstrumentationRegistry.getInstrumentation().startActivitySync(new Intent(app(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        java.lang.reflect.Field f = MainActivity.class.getDeclaredField("web");
        f.setAccessible(true);
        for (int k = 0; k < 60 && f.get(a) == null; k++) Thread.sleep(500);
        WebView web = (WebView) f.get(a);
        String there = "!!(window.__SES&&window.__t&&window.__R&&window.BusApp)";
        until(web, "the game page", 90, there);
        js(web, "(function(){var o=JSON.parse(localStorage.getItem('math1')||'{}');[6,7,8,9,10,11].forEach(function(n){o['v'+n]=1});o.hostLed=false;o.autoPause=false;o.time=30;o.wait=-1;o.voz='off';localStorage.setItem('math1',JSON.stringify(o));window.__SES=null;location.reload()})()");
        Thread.sleep(1500);
        until(web, "the game page with these settings", 90, there);
        assertEquals("with a login the maths app reads from the host's page only", "page", js(web, "BusApp.connMode()"));

        // 1. the app is open and the host is not live yet
        float t = sec();
        code(web, "nopage", 60);
        log("1. not live yet: said after " + Math.round(sec() - t) + " s: " + js(web, "document.getElementById('st').textContent"));

        // 2. the host goes to TikTok, goes live there and comes back to the game
        sh("input keyevent KEYCODE_HOME");
        Thread.sleep(12000);
        onAir = true;
        sh("am start -n " + app().getPackageName() + "/com.busbattle.app.MainActivity");
        t = sec();
        code(web, "own", 40);
        log(String.format(Locale.US, "2. back in the game: reading the live after %.1f s: %s", sec() - t, js(web, "document.getElementById('st').textContent")));
        assertTrue("green", js(web, "document.getElementById('st').className").contains("ok"));

        // 3. which live it is, from the messages
        Thread hb = new Thread(() -> { try { while (true) { if (!silent) ch.send(frame(new byte[0])); Thread.sleep(5000); } } catch (InterruptedException ignored) {} });
        hb.setDaemon(true);
        hb.start();
        for (int i = 0; i < 4; i++) assertTrue("sent", ch.send(chat("Ana", "hello " + i)));
        until(web, "the live's number in the record", 15, "__SES.room==='" + ROOM + "'");
        assertEquals("the record says that the normal connection was off", "0", js(web, "String((__SES.gd||[[0,'?']]).slice(-1)[0][1])"));

        // 4. a viewer's answer counts
        String q = "";
        for (int k = 0; k < 120 && q.isEmpty(); k++) { q = js(web, "__R.st==='ask'&&!__R.q.sp&&performance.now()-__R.t0>1000?String(__R.q.a):''"); if (q.isEmpty()) Thread.sleep(500); }
        t = sec();
        ch.send(chat("Ana", q));
        until(web, "Ana's answer «" + q + "» counts", 10, "__R.hits.some(function(h){return h.p.nick==='Ana'})");
        log(String.format(Locale.US, "4. Ana's answer «%s» is on the board after %.1f s", q, sec() - t));

        // 5. the channel is closed and the page opens no other: it is loaded again by itself, and the game does not stop
        Thread.sleep(12000);        // a page that was loaded less than 20 s ago is left alone
        int n = ch.opened.get();
        t = sec();
        ch.drop();
        while (ch.opened.get() == n && sec() - t < 40) Thread.sleep(100);
        float again = sec() - t;
        assertTrue("a new channel within 20 s: " + again, ch.opened.get() > n && again < 20);
        js(web, "document.getElementById('sheet').hidden=false");      // the settings show the last comments
        for (int k = 0; k < 40 && !ch.send(chat("Bea", "hello again")); k++) Thread.sleep(250);
        until(web, "a comment from the new channel", 15, "document.getElementById('cmLog').textContent.indexOf('Bea: hello again')>=0");
        js(web, "document.getElementById('sheet').hidden=true");
        assertEquals("the game never heard that the connection was lost", "0", js(web, "String(__SES.ev.filter(function(e){return e.k==='status'&&e.code==='quiet'}).length)"));
        log(String.format(Locale.US, "5. the channel was closed: reading again after %.1f s, the game did not stop", again));

        // 5b. the channel stays open and says nothing more: the game says so and stops, the page is loaded again
        n = ch.opened.get();
        t = sec();
        silent = true;
        code(web, "quiet", 40);
        float said = sec() - t;
        while (ch.opened.get() == n && sec() - t < 80) Thread.sleep(250);
        assertTrue("the page was loaded again", ch.opened.get() > n);
        silent = false;
        code(web, "own", 15);
        log(String.format(Locale.US, "5b. the channel went silent: said after %.0f s, reading again after %.0f s", said, sec() - t));

        // 6. no connection, and back
        js(web, "BusApp.setConnMode('none')");
        code(web, "off", 10);
        for (int k = 0; k < 20 && ch.now != null; k++) Thread.sleep(500);
        assertTrue("TikTok's page is closed", ch.now == null);
        js(web, "BusApp.setConnMode('page')");
        code(web, "own", 40);
        log("6. no connection, then the page again: both at once");

        // 7. nobody else was asked: no look-up of the room, no signed address, no guest
        String lines = js(web, "document.getElementById('apLog').textContent");
        log("7. the app's log: " + lines.replaceAll("\\s+", " "));
        assertTrue("the log says that the normal connection is off: " + lines, lines.contains("Conexión normal apagada"));
        assertTrue("no guest: " + lines, !lines.contains("pidiendo la conexión") && !lines.contains("Conectado a la sala") && !lines.contains("No se encontró la sala"));
        for (String u : asked) assertTrue("only the host's own page was opened: " + u, u.startsWith("https://www.tiktok.com/"));
        hb.interrupt();
        a.finish();
        WebTap.fake = null;
    }

    /* ---------- what the page says ---------- */

    private static void until(WebView web, String what, int sec, String is) throws Exception {
        String r = "";
        for (long end = System.currentTimeMillis() + sec * 1000L; System.currentTimeMillis() < end; Thread.sleep(250)) if ("true".equals(r = js(web, is))) return;
        throw new AssertionError(what + ": not within " + sec + " s (" + r + "). Status: " + js(web, "window.__SES?JSON.stringify(__SES.ev.slice(-5)):'no page'") + " Log: " + js(web, "(document.getElementById('apLog')||{}).textContent||''"));
    }
    /** Waits until the last thing the game heard about the connection is this. */
    private static void code(WebView web, String code, int sec) throws Exception {
        until(web, "connection «" + code + "»", sec, "(function(){var L=__SES.ev.filter(function(e){return e.k==='status'});return !!L.length&&L[L.length-1].code==='" + code + "'})()");
    }
    private static String js(final WebView w, final String code) throws Exception {
        final String[] r = {null};
        final Object k = new Object();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> w.evaluateJavascript(code, v -> { synchronized (k) { r[0] = String.valueOf(v); k.notifyAll(); } }));
        synchronized (k) { long end = System.currentTimeMillis() + 15000; while (r[0] == null && System.currentTimeMillis() < end) k.wait(500); }
        String s = String.valueOf(r[0]);
        return s.startsWith("\"") ? new org.json.JSONArray("[" + s + "]").getString(0) : s;
    }

    /* ---------- TikTok's side ---------- */

    private static long ids = 5000;
    private static byte[] frame(byte[] messages) { return new Proto.Writer().string(6, "pb").string(7, messages.length == 0 ? "hb" : "msg").bytes(8, messages).toBytes(); }
    /** One comment, as TikTok sends it: the common header with the live's number, the viewer, the words. */
    private static byte[] chat(String nick, String text) {
        byte[] common = new Proto.Writer().string(1, "WebcastChatMessage").varint(2, 77).varint(3, ROOM).varint(4, System.currentTimeMillis()).toBytes();
        byte[] who = new Proto.Writer().varint(1, 9).string(3, nick).string(38, nick.toLowerCase(Locale.ROOT)).toBytes();
        byte[] body = new Proto.Writer().bytes(1, common).bytes(2, who).string(3, text).toBytes();
        return frame(new Proto.Writer().bytes(1, new Proto.Writer().string(1, "WebcastChatMessage").bytes(2, body).varint(3, ++ids).toBytes()).toBytes());
    }

    /** The live's channel: a small WebSocket server that only sends. */
    private static final class Channel extends Thread {
        private final ServerSocket ss = new ServerSocket(0, 5, InetAddress.getByName("127.0.0.1"));
        final AtomicInteger opened = new AtomicInteger();
        volatile Socket now;
        Channel() throws IOException { setDaemon(true); start(); }
        int port() { return ss.getLocalPort(); }

        @Override public void run() {
            while (true) try { final Socket s = ss.accept(); Thread t = new Thread(() -> serve(s)); t.setDaemon(true); t.start(); } catch (IOException e) { return; }
        }
        private void serve(Socket s) {
            try {
                BufferedReader r = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.ISO_8859_1));
                String l, key = "";
                while ((l = r.readLine()) != null && !l.isEmpty()) if (l.toLowerCase(Locale.ROOT).startsWith("sec-websocket-key:")) key = l.substring(18).trim();
                String ok = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.ISO_8859_1)));
                s.getOutputStream().write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + ok + "\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
                now = s;
                opened.incrementAndGet();
                while (r.read() >= 0) { /* what the page sends does not matter here */ }
            } catch (Exception ignored) {
            } finally { if (now == s) now = null; try { s.close(); } catch (IOException ignored) {} }
        }
        synchronized boolean send(byte[] b) {
            Socket s = now;
            if (s == null) return false;
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            o.write(0x82);
            if (b.length < 126) o.write(b.length); else { o.write(126); o.write(b.length >> 8); o.write(b.length); }
            o.write(b, 0, b.length);
            try { s.getOutputStream().write(o.toByteArray()); s.getOutputStream().flush(); return true; } catch (IOException e) { return false; }
        }
        void drop() { Socket s = now; if (s != null) try { s.close(); } catch (IOException ignored) {} }
    }
}
