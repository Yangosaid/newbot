package com.busbattle.app;

import static org.junit.Assert.assertTrue;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import android.webkit.WebView;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONObject;
import org.junit.FixMethodOrder;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.junit.runners.MethodSorters;

import java.util.ArrayList;
import java.util.List;

/**
 * The natural voice on a real Android system (an emulator in .github/workflows/voice.yml; it also runs on a phone by USB:
 * gradle :app:connectedMathDebugAndroidTest). It is the app itself: download from the release, checksums, the voice's own
 * process, speech through Android's sound output, a newer line, silence, its process killed, and the game page speaking.
 * Every event goes to the log under "VOICE", with the times.
 */
@RunWith(AndroidJUnit4.class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
public final class VoiceDeviceTest {
    private static final List<JSONObject> ev = new ArrayList<>();
    private static final long zero = System.currentTimeMillis();
    private static Context app() { return InstrumentationRegistry.getInstrumentation().getTargetContext(); }
    private static void log(String s) { Log.i("VOICE", String.format(java.util.Locale.US, "%7.2f  %s", (System.currentTimeMillis() - zero) / 1000f, s)); }
    private static void hear() {
        Neural.listen(json -> { log(json); try { synchronized (ev) { ev.add(new JSONObject(json)); ev.notifyAll(); } } catch (Exception ignored) {} });
    }
    private static void clear() { synchronized (ev) { ev.clear(); } }

    interface Is { boolean ok(JSONObject o); }
    private static JSONObject until(String what, int sec, Is is) throws Exception {
        long end = System.currentTimeMillis() + sec * 1000L;
        synchronized (ev) {
            for (int i = 0; ; ) {
                for (; i < ev.size(); i++) if (is.ok(ev.get(i))) return ev.get(i);
                long left = end - System.currentTimeMillis();
                assertTrue(what + ": not within " + sec + " s. Heard: " + ev.subList(Math.max(0, ev.size() - 6), ev.size()), left > 0);
                ev.wait(left);
            }
        }
    }
    private static JSONObject state(String st, int sec) throws Exception {
        return until("state " + st, sec, o -> { if ("st".equals(o.optString("ev")) && "err".equals(o.optString("st")) && !"err".equals(st)) throw new AssertionError("error: " + o); return "st".equals(o.optString("ev")) && st.equals(o.optString("st")); });
    }
    private static JSONObject event(String e, int id, int sec) throws Exception { return until(e + " " + id, sec, o -> e.equals(o.optString("ev")) && o.optInt("id") == id); }

    private static int voicePid() {
        ActivityManager am = (ActivityManager) app().getSystemService(Context.ACTIVITY_SERVICE);
        for (ActivityManager.RunningAppProcessInfo p : am.getRunningAppProcesses()) if (p.processName.endsWith(":voice")) return p.pid;
        return 0;
    }

    @Test public void a_downloadAndStart() throws Exception {
        assertTrue("the engine is in this app", Neural.supported());
        hear();
        log("before: " + Neural.state(app()));
        Neural.get(app(), "en", "M4");
        state("unzip", 900);
        JSONObject r = state("ready", 180);
        log("READY " + r.optString("msg"));
        assertTrue("in a process of its own", voicePid() > 0 && voicePid() != android.os.Process.myPid());
    }

    @Test public void b_speaks() throws Exception {
        clear();
        String[] lines = {"Fifteen was right. Ana takes the lead, by one single point.", "Ten seconds, and nobody has it.", "Seven times eight is fifty-six. Omar missed the last one. Not this one."};
        int wait = 0;
        for (int i = 0; i < lines.length; i++) {
            Neural.say(1 + i, lines[i], "en", "M4", 1.05f, 1f);
            JSONObject on = event("on", 1 + i, 30), end = event("end", 1 + i, 60);
            assertTrue("heard to its end", end.optBoolean("whole"));
            wait += on.optInt("wait");
            log("SPOKE in " + on.optInt("wait") + " ms, " + on.optInt("ms") + " ms long, " + end.optDouble("rt") + " s of work for 1 s of speech, " + end.optInt("steps") + " steps");
        }
        log("FIRST SOUND after " + wait / lines.length + " ms on average");
        Neural.say(5, "La respuesta es cuarenta y dos. ¡Bien hecho!", "es", "F3", 1.05f, 1f);
        assertTrue("Spanish, another voice", event("end", 5, 60).optBoolean("whole"));
    }

    @Test public void c_newerLineSilenceAndAhead() throws Exception {
        clear();
        Neural.say(11, "This is a rather long line that goes on and on, and nobody will ever hear the end of it, because something happens.", "en", "M4", 1.05f, 1f);
        event("on", 11, 30);
        Neural.say(12, "The answer is seven.", "en", "M4", 1.05f, 1f);
        assertTrue("the old line is cut", !event("end", 11, 30).optBoolean("whole"));
        assertTrue("the new one is heard whole", event("end", 12, 30).optBoolean("whole"));
        Neural.say(13, "And this one stops as soon as the host begins to talk, whatever it was about to say.", "en", "M4", 1.05f, 1f);
        event("on", 13, 30);
        Neural.stop();
        assertTrue("silence", !event("end", 13, 3).optBoolean("whole"));
        Neural.prep("It was nineteen, of course.", "en", "M4", 1.05f);
        Thread.sleep(5000);
        Neural.say(14, "It was nineteen, of course.|Well done.", "en", "M4", 1.05f, 1f);
        int w = event("on", 14, 30).optInt("wait");
        log("AHEAD: heard after " + w + " ms");
        assertTrue("a sentence made ahead is heard at once (" + w + " ms)", w < 300);
        event("end", 14, 30);
    }

    @Test public void d_itsProcessDies() throws Exception {
        clear();
        int pid = voicePid();
        android.os.Process.killProcess(pid);
        state("load", 20);
        state("ready", 120);
        assertTrue("a new process", voicePid() > 0 && voicePid() != pid);
        Neural.say(21, "Back again, and the game never noticed.", "en", "M4", 1.05f, 1f);
        assertTrue("it speaks again", event("end", 21, 60).optBoolean("whole"));
        clear();
        android.os.Process.killProcess(voicePid());
        state("err", 20);
        Thread.sleep(4000);
        log("after the second time: " + Neural.state(app()) + ", process " + voicePid());
        assertTrue("the second time it stays off", voicePid() == 0);
        clear();
        Neural.load(app(), "en", "M4");
        state("ready", 120);
    }

    /* the game page on this Android: it picks the voice in the settings, presses ▶ Test and hears back */
    @Test public void e_theGameSpeaks() throws Exception {
        Neural.unlink(app());
        Intent i = new Intent(app(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        MainActivity a = (MainActivity) InstrumentationRegistry.getInstrumentation().startActivitySync(i);
        java.lang.reflect.Field f = MainActivity.class.getDeclaredField("web");
        f.setAccessible(true);
        for (int k = 0; k < 120 && !"true".equals(js((WebView) f.get(a), "!!(window.__com&&window.__nat)")); k++) Thread.sleep(500);
        WebView web = (WebView) f.get(a);
        js(web, "(function(){var o=JSON.parse(localStorage.getItem('math1')||'{}');o.vozReg='nat-en';o.nvo='M4';o.voz='mucho';o.vozVol=100;localStorage.setItem('math1',JSON.stringify(o));location.reload()})()");
        Thread.sleep(3000);
        String st = "";
        for (int k = 0; k < 240 && !st.contains("ready"); k++) { Thread.sleep(500); st = js(web, "window.__com?window.__com.nat.st+' '+window.__com.nat.msg:''"); }
        log("PAGE: " + st);
        assertTrue("the page sees the voice: " + st, st.contains("ready"));
        js(web, "window.__got=[];(function(){var o=window.__nat;window.__nat=function(x){window.__got.push(x);o(x)}})();document.getElementById('bVoz').click()");
        String got = "";
        for (int k = 0; k < 120 && !got.contains("\\\"end\\\""); k++) { Thread.sleep(500); got = js(web, "JSON.stringify(window.__got)"); }
        log("PAGE heard back: " + got);
        assertTrue("▶ Test speaks: " + got, got.contains("\\\"on\\\"") && got.contains("\\\"end\\\"") && !got.contains("\\\"err\\\""));
        String cz = js(web, "(function(){var t0=performance.now(),x=window.__com.get();return JSON.stringify({lat:window.__com.nat.lat,fail:window.__com.nat.fail,err:window.__com.err})})()");
        log("PAGE: " + cz);
        a.finish();
    }

    private static String js(final WebView w, final String code) throws Exception {
        final String[] r = {null};
        final Object k = new Object();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> w.evaluateJavascript(code, v -> { synchronized (k) { r[0] = String.valueOf(v); k.notifyAll(); } }));
        synchronized (k) { long end = System.currentTimeMillis() + 15000; while (r[0] == null && System.currentTimeMillis() < end) k.wait(500); }
        return String.valueOf(r[0]);
    }
}
