package com.yango.cita;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.MutableContextWrapper;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;

/**
 * The appointment hunter. Lives in HuntService (not in the screen), so it keeps going with the app closed or the
 * screen off, and it never gives up on its own: only a confirmed booking (or the user) stops it.
 * Each check opens the ICP site in its own WebView and runs assets/hunt.js on every page; that script recognises
 * the page by its text and does the next step (province, procedure, Cl@ve, data, office, contact, slot, confirm).
 */
final class Hunter {
    interface Listener { void onChange(); }
    static volatile Listener listener;
    private static Hunter inst;
    static synchronized Hunter get(Context c) { if (inst == null) inst = new Hunter(c.getApplicationContext()); return inst; }

    static final String START = "https://icp.administracionelectronica.gob.es/icpplus/index.html";
    private static final String[] DOMAINS = {"gob.es", "administracionelectronica.gob.es", "clave.gob.es", "redsara.es", "fnmt.es", "fnmt.gob.es"};

    final Context app;
    final SharedPreferences p;
    final MutableContextWrapper ctx;
    Browser browser;                 // its WebView is shown inside the screen when the user wants to see it
    private final Handler h = new Handler(Looper.getMainLooper());
    private final String script;

    // state of the running check (main thread only)
    String status = "idle";          // idle | checking | waiting | captcha | code | found
    long next;
    private int steps, same, unknown, formWaits;
    private boolean formFilled;
    private String last = "", code = "";
    private boolean seenNow, sslNoted;
    private Runnable loadWaiter, userWaiter;
    private int cycleId;

    private Hunter(Context c) {
        app = c;
        p = c.getSharedPreferences("cita", Context.MODE_PRIVATE);
        ctx = new MutableContextWrapper(c);
        Diag.init(c);
        String s = "";
        try (InputStream in = c.getAssets().open("hunt.js")) { s = new String(in.readAllBytes(), StandardCharsets.UTF_8); } catch (Exception ignored) {}
        script = s;
    }

    // ------------------------------------------------------------------ setup
    @SuppressLint("SetJavaScriptEnabled")
    Browser browser() {
        if (browser == null) {
            browser = new Browser(ctx, this::onBrowserEvent);
            JSONArray d = new JSONArray(); for (String x : DOMAINS) d.put(x);
            browser.setAllow(d.toString(), true);
            sizeOffscreen();
        }
        return browser;
    }
    /** Give the WebView a real size while it is not on screen, so the pages lay out as on a phone. */
    void sizeOffscreen() {
        WebView v = browser.view;
        if (v.getParent() != null) return;
        int w = 1080, hh = 2200;
        v.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(hh, View.MeasureSpec.EXACTLY));
        v.layout(0, 0, w, hh);
    }

    private void onBrowserEvent(String json) {
        try {
            JSONObject e = new JSONObject(json);
            String ev = e.optString("ev");
            if ("loaded".equals(ev) && loadWaiter != null) { Runnable r = loadWaiter; loadWaiter = null; h.postDelayed(r, 700); }
            else if ("cert_ok".equals(ev)) log("🔐 استُخدمت الشهادة الرقمية", "");
            else if ("neterror".equals(ev)) log("📶 خطأ شبكة: " + e.optString("v"), "err");
            else if ("httperror".equals(ev)) log("🌐 رد الموقع " + e.optString("v") + " (" + clip(e.optString("url"), 60) + ")", "err");
            else if ("sslerror".equals(ev)) log("🔒 خطأ شهادة الموقع (SSL): " + clip(e.optString("v"), 160), "err");
            else if ("ssl_fixed".equals(ev)) { if (!sslNoted) { sslNoted = true; log("🔗 أُكملت سلسلة شهادة الموقع وتم التحقق منها", ""); } }
            else if ("jsalert".equals(ev)) log("💬 رسالة الموقع: " + clip(e.optString("v"), 160), "");
            else if ("blocked".equals(ev)) log("🚫 منع الانتقال لموقع خارج القائمة: " + clip(e.optString("v"), 80), "err");
            else if ("cert_none".equals(ev)) log("🔐 الموقع طلب الشهادة ولم تُختر بعد", "err");
            else if ("gone".equals(ev)) { log("💥 توقف محرك المتصفح: يعيد إنشاءه", "err"); recreate(); }
            else if ("cert_fail".equals(ev)) log("❌ تعذّر استخدام الشهادة: اخترها من جديد", "err");
            else if ("download".equals(ev)) log("📥 حُفظ في التنزيلات: " + e.optString("v"), "");
        } catch (Exception ignored) {}
    }

    /** the WebView's renderer died: throw it away and start the check again with a new one */
    private void recreate() {
        try { if (browser.view.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) browser.view.getParent()).removeView(browser.view); browser.view.destroy(); } catch (Exception ignored) {}
        browser = null;
        if (on()) { cycleId++; loadWaiter = null; userWaiter = null; status = "idle"; schedule(30000); }
    }

    JSONObject cfg() { try { return new JSONObject(p.getString("cfg", "{}")); } catch (Exception e) { return new JSONObject(); } }
    boolean on() { return p.getBoolean("on", false); }
    volatile boolean once;            // a single check started by the user (automatic mode off)
    boolean active() { return on() || once; }

    // ------------------------------------------------------------------ control
    void start() {
        once = false;
        p.edit().putBoolean("on", true).remove("booked").apply();
        log("▶ بدأ الصيد: لن يتوقف حتى يحجز موعدا", "");
        HuntService.start(app, "🎯 يبدأ الفحص…");
        h.removeCallbacksAndMessages(null);
        h.post(this::cycle);
    }
    /** After a restart of the service (reboot, the system killed it): carry on. */
    void resume() {
        if (!on() || !"idle".equals(status)) return;
        long wait = Math.max(5000, p.getLong("next", 0) - System.currentTimeMillis());
        schedule(Math.min(wait, 3 * 60000));
    }
    void stop(String why) {
        p.edit().putBoolean("on", false).apply();
        h.removeCallbacksAndMessages(null);
        loadWaiter = null; userWaiter = null; cycleId++; once = false;
        status = "idle"; next = 0;
        if (why != null) log(why, "");
        Diag.line("stopped: " + why);
        HuntService.stop(app);
        changed();
    }
    void checkNow() { if (on() && !"checking".equals(status)) { h.removeCallbacksAndMessages(null); h.post(this::cycle); } }
    /** one complete check now; with automatic mode off it stops afterwards (it still books if it finds a slot) */
    void runOnce() {
        if (on()) { checkNow(); return; }
        if (once) return;
        once = true;
        log("🔎 فحص لمرة واحدة", "");
        HuntService.start(app, "🔎 فحص لمرة واحدة…");
        h.removeCallbacksAndMessages(null);
        h.post(this::cycle);
    }
    void captchaDone() { if (userWaiter != null) { Runnable r = userWaiter; userWaiter = null; status = "checking"; changed(); h.post(r); } }
    void sendCode(String c) { code = c == null ? "" : c.trim(); captchaDone(); }

    // ------------------------------------------------------------------ one check
    private void cycle() {
        if (!active()) return;
        final int id = ++cycleId;
        status = "checking"; steps = 0; same = 0; unknown = 0; formWaits = 0; formFilled = false; last = ""; seenNow = false; code = "";
        p.edit().putInt("checks", p.getInt("checks", 0) + 1).apply();
        HuntService.update(app, "🔎 يفحص الآن…");
        changed();
        String start = cfg().optString("start", START);
        Diag.line("========== check #" + p.getInt("checks", 0) + " cycle " + id + " → " + start);
        browser().view.stopLoading();
        browser.go(start.isEmpty() ? START : start);
        waitLoad(id, 25000, () -> step(id));
    }

    private void waitLoad(int id, long ms, Runnable next) {
        Runnable r = () -> { if (id == cycleId) next.run(); };
        loadWaiter = r;
        h.postDelayed(() -> { if (loadWaiter == r) { loadWaiter = null; r.run(); } }, ms);
    }

    private void step(int id) {
        if (!active() || id != cycleId) return;
        if (++steps > 35) { end(id, delay()); return; }
        JSONObject c = cfg();
        try { c.put("code", code).put("filled", formFilled).put("tokwait", formWaits); } catch (Exception ignored) {}
        browser.view.evaluateJavascript(script.replace("__CFG__", c.toString()), raw -> {
            if (id != cycleId) return;
            JSONObject r = null;
            try { if (raw != null && !"null".equals(raw)) r = new JSONObject(raw); } catch (Exception ignored) {}
            if (r == null) { Diag.line("step " + steps + ": script returned " + raw + " url=" + browser.view.getUrl()); waitLoad(id, 8000, () -> step(id)); return; }
            Diag.line("step " + steps + ": " + r.optString("act") + " msg=" + clip(r.optString("msg"), 300) + " url=" + r.optString("url")
                    + " title=\"" + r.optString("title") + "\" rs=" + r.optString("rs") + " text=" + clip(r.optString("text"), 700));
            handle(id, r);
        });
    }

    private void handle(int id, JSONObject r) {
        String act = r.optString("act"), msg = r.optString("msg");
        try {
            String path = Uri.parse(r.optString("url")).getHost() + Uri.parse(r.optString("url")).getPath() + "#" + act;
            JSONArray pages = new JSONArray(p.getString("pages", "[]"));
            boolean known = false; for (int i = 0; i < pages.length(); i++) if (path.equals(pages.getString(i))) known = true;
            if (!known && !"unknown".equals(act)) { pages.put(path); p.edit().putString("pages", pages.toString()).apply(); Diag.snapshot(browser.view, "new_" + act); }
        } catch (Exception ignored) {}
        String sig = act + "|" + r.optString("url") + "|" + clip(r.optString("text"), 120);
        same = sig.equals(last) ? same + 1 : 0; last = sig;
        if (!"unknown".equals(act) && !"error".equals(act)) unknown = 0;   // a recognised page: forget earlier blank / unknown pages
        if (!"none".equals(act) && !"wait".equals(act) && !"form_wait".equals(act) && !"unknown".equals(act) && !"error".equals(act) && !"tramite_none".equals(act) && !("tramite_sel".equals(act) && same > 0)) log(label(act) + (msg.isEmpty() || "success".equals(act) ? "" : ": " + clip(msg, 140)), act);
        switch (act) {
            case "none": log("— لا توجد مواعيد الآن", "none"); end(id, delay()); return;
            case "success": {
                markSeen();
                JSONObject b = new JSONObject();
                try { b.put("t", System.currentTimeMillis()).put("text", clip(msg, 1500)).put("url", r.optString("url")); } catch (Exception ignored) {}
                p.edit().putString("booked", b.toString()).apply();
                HuntService.alert(app, "✅ تم حجز موعد البصمات!", clip(msg, 300));
                stop("✅ تم الحجز! ستصلك رسالة بريد من الشرطة. الإثبات محفوظ هنا في التطبيق.");
                return;
            }
            case "found":   // automatic booking is off: the user picks the slot
                markSeen();
                HuntService.alert(app, "📅 توجد مواعيد الآن!", "افتح التطبيق واختر موعدك بسرعة: " + clip(msg, 150));
                waitUser(id, "found", 10 * 60000);
                return;
            case "office": HuntService.alert(app, "🎯 توجد مواعيد! يحجز الآن…", clip(msg, 140)); markSeen(); break;
            case "slot": markSeen(); break;
            case "captcha":
                HuntService.alert(app, "🧩 حلّ الاختبار بسرعة", "الموقع يطلب «لست روبوتا». افتح التطبيق وحلّه، ثم يكمل وحده.");
                waitUser(id, "captcha", 10 * 60000);
                return;
            case "code":
                HuntService.alert(app, "🔢 أدخل رمز التحقق", "وصلك رمز (SMS أو بريد). افتح التطبيق واكتبه.");
                waitUser(id, "code", 10 * 60000);
                return;
            case "code_sent": code = ""; break;
            case "form_fill":   // fields filled: submit 3-5 s later, as a person would
                formFilled = true;
                h.postDelayed(() -> step(id), 3000 + (long) (Math.random() * 2000)); return;
            case "form_wait": formWaits++; h.postDelayed(() -> step(id), 1500); return;
            case "wait":   // "Redirigiendo..." pages: wait for the next page, they move on by themselves
                waitLoad(id, 15000, () -> h.postDelayed(() -> step(id), 500)); return;
            case "wrong":   // followed an information link: start this check again
                Diag.snapshot(browser.view, "wrong" + steps);
                if (same > 0 || steps > 25) { end(id, 60000); return; }
                browser.go(cfg().optString("start", START)); waitLoad(id, 20000, () -> step(id)); return;
            case "tramite_sel":   // the page reacts without loading a new one (shows the Aceptar button)
                if (same >= 4) break;
                h.postDelayed(() -> step(id), 1200); return;
            case "tramite_none": log("⚠️ الإجراء غير موجود في هذه المقاطعة. الموجود: " + clip(msg, 400), "unknown"); end(id, delay()); return;
            case "blocked": log("⛔ الموقع يحدّ الطلبات المتكررة: ينتظر 40 دقيقة ثم يكمل", "blocked"); end(id, 40 * 60000); return;
            case "expired":
                if (same > 0) { end(id, 60000); return; }
                browser.go(cfg().optString("start", START)); waitLoad(id, 20000, () -> step(id)); return;
            case "office_none": log("⚠️ المواعيد في مكاتب غير مكاتبك المفضلة: يكمل البحث", ""); end(id, delay()); return;
            case "unknown": case "error":
                if (unknown == 0 || same == 0) Diag.snapshot(browser.view, act + steps);
                // an empty page is usually still loading (or the site's anti-bot JavaScript check that reloads it): wait longer
                if (r.optString("text").trim().isEmpty() && ++unknown < 6) { waitLoad(id, 6000, () -> h.postDelayed(() -> step(id), 800)); return; }
                if (++unknown >= 3 || same >= 2) {
                    Diag.snapshot(browser.view, "giveup" + steps); log("❓ صفحة غير متوقعة" + ("error".equals(act) ? " (خطأ: " + clip(msg, 100) + ")" : "") + ": " + clip(r.optString("url"), 90) + " «" + r.optString("title") + "» " + (r.optString("text").trim().isEmpty() ? "(صفحة فارغة)" : clip(r.optString("text"), 160)) + " — صدّر السجل التفصيلي وأرسله", "unknown"); end(id, Math.min(delay(), 5 * 60000)); return; }
                h.postDelayed(() -> step(id), 1500); return;
        }
        if (same >= 2) { Diag.snapshot(browser.view, "stuck_" + act); log("❓ الصفحة لا تتغير: يعيد لاحقا", "unknown"); end(id, Math.min(delay(), 5 * 60000)); return; }
        waitLoad(id, 20000, () -> h.postDelayed(() -> step(id), 400));
    }

    /** captcha / sms code / choose a slot: wait for the user; if nobody answers, give up this check only and go on */
    private void waitUser(int id, String kind, long ms) {
        status = kind; changed();
        HuntService.update(app, "⏳ ينتظرك: " + label(kind));
        Runnable r = () -> step(id);
        userWaiter = r;
        h.postDelayed(() -> {
            if (userWaiter == r) { userWaiter = null; log("⌛ لم يُحلّ خلال 10 دقائق: يكمل البحث لاحقا", ""); end(id, 3 * 60000); }
        }, ms);
    }

    private void end(int id, long ms) {
        if (id != cycleId) return;
        loadWaiter = null; userWaiter = null;
        browser.go("about:blank");
        schedule(ms);
    }

    private void schedule(long ms) {
        if (once && !on()) {   // the single check is over
            once = false; cycleId++; status = "idle"; next = 0;
            log("⏹ انتهى الفحص لمرة واحدة", "");
            HuntService.stop(app);
            changed();
            return;
        }
        if (!on()) return;
        Diag.line("next check in " + ms / 1000 + "s");
        status = "waiting"; next = System.currentTimeMillis() + ms;
        p.edit().putLong("next", next).apply();
        Calendar c = Calendar.getInstance(); c.setTimeInMillis(next);
        HuntService.start(app, String.format(java.util.Locale.US, "🎯 يبحث عن موعد · الفحص التالي %02d:%02d · %d فحص",
                c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE), p.getInt("checks", 0)));
        h.removeCallbacksAndMessages(null);
        h.postDelayed(() -> { HuntService.touch(); cycle(); }, ms);
        changed();
    }

    /** often in the weekday morning release window and in hours where slots appeared before; rarely at night */
    long delay() {
        Calendar c = Calendar.getInstance();
        double hr = c.get(Calendar.HOUR_OF_DAY) + c.get(Calendar.MINUTE) / 60.0;
        int dow = c.get(Calendar.DAY_OF_WEEK);
        boolean wd = dow >= Calendar.MONDAY && dow <= Calendar.FRIDAY;
        boolean hot = false;
        try {
            JSONArray s = new JSONArray(p.getString("seen", "[]"));
            for (int i = 0; i < s.length(); i++) { Calendar x = Calendar.getInstance(); x.setTimeInMillis(s.getLong(i)); if (x.get(Calendar.HOUR_OF_DAY) == c.get(Calendar.HOUR_OF_DAY)) hot = true; }
        } catch (Exception ignored) {}
        double min;
        if (cfg().optBoolean("intense") && hr >= 7.5 && hr < 22) min = 2;
        else if (wd && hr >= 7.9 && hr < 10.25) min = 2;
        else if (hot) min = 3;
        else if (wd && ((hr >= 10.25 && hr < 15) || (hr >= 16 && hr < 21))) min = 10;
        else if (hr >= 7.5 && hr < 23) min = 20;
        else min = 45;
        return Math.round(min * 60000 * (0.8 + Math.random() * 0.4));
    }

    private void markSeen() {
        if (seenNow) return;
        seenNow = true;
        try {
            JSONArray s = new JSONArray(p.getString("seen", "[]"));
            s.put(System.currentTimeMillis());
            JSONArray t = new JSONArray(); for (int i = Math.max(0, s.length() - 50); i < s.length(); i++) t.put(s.get(i));
            p.edit().putString("seen", t.toString()).apply();
        } catch (Exception ignored) {}
    }

    // ------------------------------------------------------------------ log / state for the screen
    synchronized void log(String m, String k) {
        try {
            JSONArray a = new JSONArray(p.getString("log", "[]"));
            a.put(new JSONObject().put("t", System.currentTimeMillis()).put("m", m).put("k", k));
            JSONArray b = new JSONArray(); for (int i = Math.max(0, a.length() - 120); i < a.length(); i++) b.put(a.get(i));
            p.edit().putString("log", b.toString()).apply();
        } catch (Exception ignored) {}
        changed();
    }
    String state() {   // called from the page's bridge thread: no WebView work here
        try {
            return new JSONObject().put("on", on()).put("once", once).put("status", status).put("next", next).put("checks", p.getInt("checks", 0))
                .put("seen", new JSONArray(p.getString("seen", "[]"))).put("log", new JSONArray(p.getString("log", "[]")))
                .put("booked", p.getString("booked", "")).put("cfg", cfg()).put("cert", app.getSharedPreferences("browser", Context.MODE_PRIVATE).getString("alias", "")).toString();
        } catch (Exception e) { return "{}"; }
    }
    private void changed() { Listener l = listener; if (l != null) h.post(l::onChange); }

    private static String clip(String s, int n) { s = s == null ? "" : s.replaceAll("\\s+", " ").trim(); return s.length() > n ? s.substring(0, n) + "…" : s; }
    private static String label(String a) {
        switch (a) {
            case "province": return "🗺️ اختار المقاطعة";
            case "tramite": return "📋 اختار الإجراء";
            case "tramite_sel": return "📋 حدّد الإجراء";
            case "form_fill": return "🪪 عبّأ البيانات (ينتظر ثوان قبل Aceptar)";
            case "wrong": return "↩️ رابط معلومات بالخطأ: يعيد";
            case "enter": return "🚪 دخل";
            case "clave": return "🔐 Cl@ve بالشهادة";
            case "form": return "🪪 ملأ البيانات";
            case "request": return "🗓️ طلب موعدا";
            case "office": return "🏢 وجد مواعيد واختار المكتب";
            case "contact": return "📞 أدخل الهاتف والبريد";
            case "slot": return "✅ اختار الموعد";
            case "confirm": return "✍️ أكّد الحجز";
            case "success": return "🎉 تم الحجز";
            case "captcha": return "🧩 اختبار «لست روبوتا»";
            case "code": return "🔢 رمز تحقق";
            case "code_sent": return "🔢 أُدخل الرمز";
            case "found": return "📅 مواعيد متاحة: اختر بنفسك";
            case "expired": return "⌛ انتهت الجلسة";
            case "blocked": return "⛔ حظر مؤقت";
            case "office_none": return "🏢 لا يوجد مكتب مفضل";
            default: return "❓ " + a;
        }
    }
}
