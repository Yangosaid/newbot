package com.yango.cita;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.MutableContextWrapper;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The appointment hunter. Lives in HuntService (not in the screen), so it keeps going with the app closed or the
 * screen off, and it never gives up on its own: only a confirmed booking (or the user) stops it.
 *
 * ⚠️ Important legal notice: intensive automated use of official appointment portals may violate terms of use and can
 * trigger temporary/permanent IP blocking. The user is fully responsible for how this automation is used.
 */
final class Hunter {
    interface Listener { void onChange(); }
    static volatile Listener listener;
    private static Hunter inst;
    static synchronized Hunter get(Context c) { if (inst == null) inst = new Hunter(c.getApplicationContext()); return inst; }

    static final String START = "https://icp.administracionelectronica.gob.es/icpplus/index.html";
    static final String DEFAULT_ALERT_PACKAGE = "es.extranjeriaalerts.app";
    private static final String[] DOMAINS = {"gob.es", "administracionelectronica.gob.es", "clave.gob.es", "redsara.es", "fnmt.es", "fnmt.gob.es"};

    final Context app;
    final SharedPreferences p;
    final Diag diag;
    final MutableContextWrapper ctx;
    private final SensitiveStore sensitive;
    Browser browser;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final String script;

    String status = "idle";
    long next;
    private int steps, same, unknown;
    private String last = "", code = "";
    private boolean seenNow;
    private Runnable loadWaiter, userWaiter;
    private int cycleId;

    private int blockedStreak;
    private long backoffMs;

    private Hunter(Context c) {
        app = c;
        p = c.getSharedPreferences("cita", Context.MODE_PRIVATE);
        sensitive = new SensitiveStore(c);
        diag = Diag.get(c);
        ctx = new MutableContextWrapper(c);
        String s = "";
        try (InputStream in = c.getAssets().open("hunt.js")) { s = new String(in.readAllBytes(), StandardCharsets.UTF_8); } catch (Exception ignored) {}
        script = s;
    }

    synchronized void saveProfile(String json) { sensitive.saveProfile(json); }
    synchronized String loadProfile() { return sensitive.loadProfile(); }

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

    void sizeOffscreen() {
        WebView v = browser.view;
        if (v.getParent() != null) return;
        int w = 1080, hh = 2200;
        v.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(hh, View.MeasureSpec.EXACTLY));
        v.layout(0, 0, w, hh);
    }

    /** Last main-frame load failure (WebView error / HTTP error / SSL / timeout) of the current cycle; cleared on a successful load. */
    private String loadError = "";

    private void onBrowserEvent(String json) {
        try {
            JSONObject e = new JSONObject(json);
            String ev = e.optString("ev"), v = e.optString("v");
            switch (ev) {
                case "started": loadError = ""; diag.add("load_start", "cycle", cycleId, "url", v); break;
                case "loaded": diag.add("load_done", "cycle", cycleId, "url", v); break;
                case "error": loadError = "WebView " + v; diag.add("load_error", "cycle", cycleId, "err", v); break;
                case "http_error": loadError = "HTTP " + v; diag.add("load_http_error", "cycle", cycleId, "err", v); break;
                case "ssl_error": loadError = "SSL " + v; diag.add("load_ssl_error", "cycle", cycleId, "err", v); break;
                case "blocked": diag.add("nav_blocked", "cycle", cycleId, "url", v); break;
                default: diag.add("bx_" + ev, "cycle", cycleId, "v", v);
            }
            if ("loaded".equals(ev) && loadWaiter != null) { Runnable r = loadWaiter; loadWaiter = null; h.postDelayed(r, 700); }
            else if ("cert_ok".equals(ev)) log("🔐 استُخدمت الشهادة الرقمية", "");
            else if ("cert_fail".equals(ev)) log("❌ تعذّر استخدام الشهادة: اخترها من جديد", "err");
            else if ("download".equals(ev)) log("📥 حُفظ في التنزيلات", "");
        } catch (Exception ignored) {}
    }

    JSONObject cfg() { try { return new JSONObject(p.getString("cfg", "{}")); } catch (Exception e) { return new JSONObject(); } }
    boolean on() { return p.getBoolean("on", false); }

    private JSONObject cfgWithSensitive() {
        JSONObject c = cfg();
        try {
            if (!c.has("autoBook") && c.has("auto")) c.put("autoBook", c.optBoolean("auto", true));
            JSONObject s = new JSONObject(loadProfile());
            String doc = s.optString("docType", "NIE");
            c.put("docType", doc);
            c.put("idNumber", s.optString("idNumber", "").trim().toUpperCase());
            c.put("fullName", s.optString("fullName", "").trim().toUpperCase());
            c.put("nationality", s.optString("nationality", "").trim().toUpperCase());
            c.put("birthDate", s.optString("birthDate", "").trim());
            c.put("phone", s.optString("phone", "").replaceAll("\\D", "").replaceFirst("^34(?=\\d{9}$)", ""));
            c.put("email", s.optString("email", "").trim());

            // backward compatibility with existing hunt.js keys
            c.put("nie", c.optString("idNumber", ""));
            c.put("name", c.optString("fullName", ""));
            c.put("country", c.optString("nationality", ""));
            String y = "";
            Matcher m = Pattern.compile("(19|20)\\d{2}").matcher(c.optString("birthDate", ""));
            if (m.find()) y = m.group();
            c.put("year", y);
        } catch (Exception ignored) {}
        return c;
    }

    void start() {
        p.edit().putBoolean("on", true).remove("booked").apply();
        diag.add("hunter_start");
        log("▶ بدأ الصيد: يراقب البوابة ويحجز تلقائيا إذا كان الحجز التلقائي مفعلا", "");
        HuntService.start(app, "🎯 يبدأ الفحص…");
        h.removeCallbacksAndMessages(null);
        h.post(this::cycle);
    }

    void resume() {
        if (!on() || !"idle".equals(status)) return;
        long wait = Math.max(5000, p.getLong("next", 0) - System.currentTimeMillis());
        schedule(Math.min(wait, 3 * 60000));
    }

    void stop(String why) {
        p.edit().putBoolean("on", false).apply();
        h.removeCallbacksAndMessages(null);
        loadWaiter = null; userWaiter = null; cycleId++;
        status = "idle"; next = 0; recheckAfterCycle = false;
        diag.add("hunter_stop", "why", why);
        if (why != null) log(why, "");
        HuntService.stop(app);
        changed();
    }

    void checkNow() { if (on() && !"checking".equals(status)) { h.removeCallbacksAndMessages(null); h.post(this::cycle); } }
    void captchaDone() { if (userWaiter != null) { Runnable r = userWaiter; userWaiter = null; status = "checking"; changed(); h.post(r); } }
    void sendCode(String c) { code = c == null ? "" : c.trim(); captchaDone(); }

    /** Minimum gap between two alert-triggered checks (the alert app often posts several notifications in a burst). */
    static final long ALERT_COOLDOWN_MS = 45_000L;
    private long lastAlertAt;
    private boolean recheckAfterCycle;

    /**
     * Called by AlertListener (notification-listener thread) when any notification arrives. Package and text are
     * filtered here; anything that is not an appointment alert from an allowed app is ignored. Accept/ignore is logged.
     */
    void onExternalAlert(String pkg, String title, String text) {
        String p = pkg == null ? "" : pkg.trim().toLowerCase();
        String body = (title == null ? "" : title) + " " + (text == null ? "" : text);
        String sample = clip(body, 400).toLowerCase();

        if (p.isEmpty() || p.equals(app.getPackageName().toLowerCase())) return;           // our own notifications
        if (!allowedAlertPackage(p)) return;                                                 // other apps: not even logged
        diag.add("notif", "pkg", p, "title", title, "text", clip(text, 200));
        if (!looksLikeAppointment(sample)) { log("🔕 تم تجاهل إشعار من تطبيق التنبيهات: ليس تنبيه موعد (" + clip(body, 60) + ")", "notif_ignored"); return; }
        String filter = cfg().optString("alertFilter", "").trim().toLowerCase();
        if (!filter.isEmpty() && !sample.contains(filter)) { log("🔕 تم تجاهل إشعار موعد: لا يحتوي «" + clip(filter, 30) + "»", "notif_ignored"); return; }
        trigger("إشعار «" + clip(title == null || title.isEmpty() ? p : title, 40) + "»");
    }

    /**
     * Start a booking attempt right now because an external signal said slots are available (notification listener,
     * or the broadcast trigger used from MacroDroid/Tasker). Safe to call from any thread.
     */
    void trigger(String source) { h.post(() -> triggerNow(source)); }

    private void triggerNow(String source) {
        long now = System.currentTimeMillis();
        if (now - lastAlertAt < ALERT_COOLDOWN_MS) { log("🔔 " + source + ": تم تجاهله (وصل تنبيه آخر قبل ثوانٍ)", "notif_ignored"); return; }
        lastAlertAt = now;
        if (!on()) {
            if (!p.getString("booked", "").isEmpty()) { log("🔔 " + source + ": يوجد حجز مؤكد بالفعل، لن يبدأ من جديد", "notif_ignored"); return; }
            if (!cfg().optBoolean("alertStart", true)) { log("🔔 " + source + ": الصياد متوقف (التشغيل التلقائي عند الإشعار معطّل)", "notif_accepted"); return; }
            log("🔔 " + source + ": الصياد كان متوقفاً، يبدأ الآن ويحجز فوراً", "notif_accepted");
            start();
            return;
        }
        switch (status) {
            case "captcha": case "code": case "found":
                log("🔔 " + source + ": ينتظر تدخلك الآن (" + label(status) + ")، لن يقاطع الجلسة", "notif_accepted");
                HuntService.alert(app, "🔔 وصل تنبيه موعد وينتظرك", "افتح التطبيق وأكمل الخطوة المطلوبة بسرعة.");
                return;
            case "checking":
                // A cycle is already running (it may have started before the slot appeared): run once more right after it.
                recheckAfterCycle = true;
                log("🔔 " + source + ": فحص جارٍ بالفعل، سيعيد الفحص فور انتهائه", "notif_accepted");
                return;
            default:
                log("🔔 " + source + ": بدأ الحجز فوراً", "notif_accepted");
                h.removeCallbacksAndMessages(null);
                HuntService.touch();
                h.post(this::cycle);
        }
    }

    private boolean allowedAlertPackage(String pkgLower) {
        if (DEFAULT_ALERT_PACKAGE.equals(pkgLower)) return true;
        JSONObject c = cfg();
        String extra = c.optString("alertPkgs", "");
        if (extra.trim().isEmpty()) return false;
        String[] parts = extra.split(",");
        for (String x : parts) {
            String y = x == null ? "" : x.trim().toLowerCase();
            if (!y.isEmpty() && y.equals(pkgLower)) return true;
        }
        return false;
    }

    private boolean looksLikeAppointment(String sampleLower) {
        if (sampleLower.isEmpty()) return false;
        String[] kws = {"cita", "disponible", "disponibles", "hueco", "huecos", "plaza", "libre", "alerta", "appointment", "slot", "موعد", "مواعيد", "متاح", "متاحة", "بصمة", "huella", "tie"};
        for (String k : kws) if (sampleLower.contains(k)) return true;
        JSONObject c = cfg();
        String prov = c.optString("provRaw", c.optString("prov", "")).toLowerCase();
        prov = prov.replace("\\", "").trim();
        return !prov.isEmpty() && sampleLower.contains(prov);
    }

    private void cycle() {
        if (!on()) return;
        final int id = ++cycleId;
        status = "checking"; steps = 0; same = 0; unknown = 0; last = ""; seenNow = false; code = ""; recheckAfterCycle = false; loadError = "";
        p.edit().putInt("checks", p.getInt("checks", 0) + 1).apply();
        diag.add("cycle_start", "cycle", id, "checks", p.getInt("checks", 0), "net", diag.network());
        HuntService.update(app, "🔎 يفحص الآن…");
        changed();
        String start = cfg().optString("start", START);
        browser().view.stopLoading();
        browser.go(start.isEmpty() ? START : start);
        waitLoad(id, 25000, () -> step(id));
    }

    private void waitLoad(int id, long ms, Runnable next) {
        Runnable r = () -> { if (id == cycleId) next.run(); };
        loadWaiter = r;
        h.postDelayed(() -> {
            if (loadWaiter == r) {
                loadWaiter = null;
                if (id == cycleId) {   // the page did not finish loading in time
                    diag.add("load_timeout", "cycle", id, "ms", ms, "url", String.valueOf(browser.view.getUrl()), "progress", browser.view.getProgress());
                    if (loadError.isEmpty()) loadError = "timeout " + (ms / 1000) + "s (progress " + browser.view.getProgress() + "%)";
                }
                r.run();
            }
        }, ms);
    }

    private void step(int id) {
        if (!on() || id != cycleId) return;
        if (++steps > 45) { end(id, delay()); return; }
        JSONObject c = cfgWithSensitive();
        try { c.put("code", code); } catch (Exception ignored) {}
        browser.view.evaluateJavascript(script.replace("__CFG__", c.toString()), raw -> {
            if (id != cycleId) return;
            JSONObject r = null;
            try { if (raw != null && !"null".equals(raw)) r = new JSONObject(raw); } catch (Exception ignored) {}
            if (r == null) { diag.add("js_null", "cycle", id, "step", steps, "raw", raw == null ? "null" : clip(raw, 80), "url", String.valueOf(browser.view.getUrl())); waitLoad(id, 8000, () -> step(id)); return; }
            handle(id, r);
        });
    }

    private void handle(int id, JSONObject r) {
        String act = r.optString("act"), msg = r.optString("msg");
        String sig = act + "|" + r.optString("url") + "|" + clip(r.optString("text"), 120);
        same = sig.equals(last) ? same + 1 : 0; last = sig;
        diag.add("step", "cycle", id, "step", steps, "act", act, "msg", msg, "url", r.optString("url"), "title", r.optString("title"),
                "text", r.optString("text"), "same", same, "loadErr", loadError);
        boolean pageFailed = ("unknown".equals(act) || "error".equals(act)) && (!loadError.isEmpty() || r.optString("text").trim().isEmpty());
        if ("unknown".equals(act) || "error".equals(act)) {
            // Only log once the retries are exhausted (below), with a useful description instead of a bare "unknown".
        } else if (!"none".equals(act)) log(label(act) + (msg.isEmpty() || "success".equals(act) ? "" : ": " + safeText(msg)), act);
        switch (act) {
            case "none": blockedStreak = 0; log("— لا توجد مواعيد الآن", "none"); end(id, delay()); return;
            case "success": {
                markSeen();
                JSONObject b = new JSONObject();
                try {
                    b.put("t", System.currentTimeMillis()).put("text", clip(msg, 1500)).put("url", r.optString("url"));
                    addBooked(msg);
                } catch (Exception ignored) {}
                p.edit().putString("booked", b.toString()).apply();
                HuntService.alert(app, "✅ تم حجز موعد البصمات!", bookingSummary(msg));
                stop("✅ تم الحجز وإيقاف الصياد تلقائيا لمنع الحجز المزدوج.");
                return;
            }
            case "found":
                markSeen();
                HuntService.alert(app, "📅 توجد مواعيد الآن!", "الحجز التلقائي متوقف. افتح التطبيق واختر موعدك بسرعة.");
                waitUser(id, "found", 10 * 60000);
                return;
            case "office": HuntService.alert(app, "🎯 توجد مواعيد! يحجز الآن…", clip(msg, 140)); markSeen(); break;
            case "slot": markSeen(); break;
            case "captcha":
                HuntService.alert(app, "🧩 يلزم تدخل بشري", "الموقع يطلب CAPTCHA. افتح التطبيق وحلّه ثم سيكمل من نفس النقطة.");
                waitUser(id, "captcha", 10 * 60000);
                return;
            case "code":
                HuntService.alert(app, "🔢 يلزم تدخل بشري", "أدخل رمز SMS/البريد ثم سيكمل من نفس النقطة.");
                waitUser(id, "code", 10 * 60000);
                return;
            case "code_sent": code = ""; break;
            case "blocked":
                blockedStreak++;
                long now = Math.min(2 * 60 * 60 * 1000L, (long) (40 * 60000L * Math.pow(1.8, Math.max(0, blockedStreak - 1))));
                backoffMs = now;
                if (blockedStreak >= 3) {
                    HuntService.alert(app, "⛔ توقف تلقائي بسبب الحظر", "تم اكتشاف حظر متكرر من البوابة. أوقف التطبيق نفسه للحماية.");
                    stop("⛔ توقف تلقائي: حظر متكرر (403/429). حاول لاحقا أو من شبكة أخرى.");
                    return;
                }
                log("⛔ حظر مؤقت: backoff تصاعدي " + Math.round(now / 60000.0) + " دقيقة", "blocked");
                end(id, now);
                return;
            case "expired":
                if (same > 0) { end(id, 60000); return; }
                browser.go(cfg().optString("start", START)); waitLoad(id, 20000, () -> step(id)); return;
            case "office_none": log("⚠️ المواعيد في مكاتب غير مكاتبك المفضلة", ""); end(id, delay()); return;
            case "unknown": case "error":
                if (++unknown >= 3 || same >= 2) {
                    if (pageFailed) log("🌐 تعذّر تحميل الصفحة: " + (loadError.isEmpty() ? "الصفحة فارغة" : safeText(loadError)) + " · " + pageRef(r), "unknown");
                    else if ("error".equals(act)) log("⚠️ خطأ في السكربت داخل الصفحة: " + safeText(msg) + " · " + pageRef(r), "unknown");
                    else log("❓ صفحة غير معروفة: " + pageRef(r) + (msg.isEmpty() ? "" : " (" + safeText(msg) + ")"), "unknown");
                    end(id, Math.min(delay(), 5 * 60000)); return;
                }
                h.postDelayed(() -> step(id), 1500); return;
        }
        if (same >= 2) { log("❓ الصفحة لا تتغير: يعيد لاحقا", "unknown"); end(id, Math.min(delay(), 5 * 60000)); return; }
        waitLoad(id, 20000, () -> h.postDelayed(() -> step(id), 400));
    }

    private void waitUser(int id, String kind, long ms) {
        status = kind; changed();
        HuntService.update(app, "⏳ ينتظرك: " + label(kind));
        Runnable r = () -> step(id); // resume from same flow/cycle id
        userWaiter = r;
        h.postDelayed(() -> {
            if (userWaiter == r) { userWaiter = null; log("⌛ لم يتم الإدخال خلال 10 دقائق: يستأنف لاحقا", ""); end(id, 3 * 60000); }
        }, ms);
    }

    private void end(int id, long ms) {
        if (id != cycleId) return;
        loadWaiter = null; userWaiter = null;
        browser.go("about:blank");
        if (recheckAfterCycle) {   // an alert arrived while this cycle was running: look again right away
            recheckAfterCycle = false;
            log("🔔 يعيد الفحص الآن بسبب التنبيه الذي وصل أثناء الفحص السابق", "notif_accepted");
            ms = 3000;
        }
        schedule(ms);
    }

    private void schedule(long ms) {
        if (!on()) return;
        status = "waiting"; next = System.currentTimeMillis() + ms;
        p.edit().putLong("next", next).apply();
        diag.add("schedule", "cycle", cycleId, "inMs", ms);
        diag.flush();
        Calendar c = Calendar.getInstance(); c.setTimeInMillis(next);
        HuntService.start(app, String.format(java.util.Locale.US, "🎯 يبحث عن موعد · الفحص التالي %02d:%02d · %d فحص",
                c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE), p.getInt("checks", 0)));
        h.removeCallbacksAndMessages(null);
        h.postDelayed(() -> { HuntService.touch(); cycle(); }, ms);
        changed();
    }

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
        JSONObject c0 = cfg();
        if (c0.optBoolean("alertOnly", false)) min = 240; // 4 hours: wakes mainly by accepted external alerts
        else if (c0.optBoolean("intense") && hr >= 7.5 && hr < 22) min = 2;
        else if (wd && hr >= 7.9 && hr < 10.25) min = 2;
        else if (hot) min = 3;
        else if (wd && ((hr >= 10.25 && hr < 15) || (hr >= 16 && hr < 21))) min = 10;
        else if (hr >= 7.5 && hr < 23) min = 20;
        else min = 45;
        if (backoffMs > 0) {
            min = Math.max(min, backoffMs / 60000.0);
            backoffMs = 0;
        }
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

    private void addBooked(String text) {
        try {
            JSONArray arr = new JSONArray(p.getString("bookings", "[]"));
            JSONObject o = new JSONObject();
            o.put("t", System.currentTimeMillis());
            o.put("summary", bookingSummary(text));
            arr.put(o);
            JSONArray trimmed = new JSONArray();
            for (int i = Math.max(0, arr.length() - 50); i < arr.length(); i++) trimmed.put(arr.get(i));
            p.edit().putString("bookings", trimmed.toString()).apply();
        } catch (Exception ignored) {}
    }

    private String bookingSummary(String t) {
        String text = clip(t, 500).replaceAll("\\s+", " ");
        String date = "";
        Matcher dm = Pattern.compile("(\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})").matcher(text);
        if (dm.find()) date = dm.group(1);
        Matcher tm = Pattern.compile("(\\d{1,2}:\\d{2})").matcher(text);
        String time = tm.find() ? tm.group(1) : "";
        return (date.isEmpty() ? "" : ("التاريخ: " + date + " ")) + (time.isEmpty() ? "" : ("الوقت: " + time + " ")) + clip(text, 180);
    }

    synchronized void log(String m, String k) {
        diag.add("log", "kind", k, "m", m);
        try {
            JSONArray a = new JSONArray(p.getString("log", "[]"));
            a.put(new JSONObject().put("t", System.currentTimeMillis()).put("m", safeText(m)).put("k", k));
            JSONArray b = new JSONArray(); for (int i = Math.max(0, a.length() - 200); i < a.length(); i++) b.put(a.get(i));
            p.edit().putString("log", b.toString()).apply();
        } catch (Exception ignored) {}
        changed();
    }

    String state() {
        try {
            return new JSONObject().put("on", on()).put("status", status).put("next", next).put("checks", p.getInt("checks", 0))
                .put("seen", new JSONArray(p.getString("seen", "[]"))).put("log", new JSONArray(p.getString("log", "[]")))
                .put("booked", p.getString("booked", "")).put("bookings", new JSONArray(p.getString("bookings", "[]")))
                .put("cfg", cfg()).put("profile", new JSONObject(loadProfile()))
                .put("cert", app.getSharedPreferences("browser", Context.MODE_PRIVATE).getString("alias", "")).toString();
        } catch (Exception e) { return "{}"; }
    }

    private void changed() { Listener l = listener; if (l != null) h.post(l::onChange); }

    private static String safeText(String s) {
        s = s == null ? "" : s.replaceAll("\\s+", " ").trim();
        s = s.replaceAll("(?i)(NIE|DNI|PASSPORT|PASAPORTE|SMS|CODE)\\s*[:=]?\\s*[A-Z0-9-]+", "$1:[hidden]");
        s = s.replaceAll("[A-Z]?[0-9]{6,}[A-Z]?", "[id]");
        return s.length() > 240 ? s.substring(0, 240) + "…" : s;
    }

    /** "title · host/path" for log lines: the title when there is one, otherwise the URL host (and path), never empty. */
    private static String pageRef(JSONObject r) {
        String title = r.optString("title").trim(), url = r.optString("url").trim(), host = "";
        try { android.net.Uri u = android.net.Uri.parse(url); host = (u.getHost() == null ? "" : u.getHost()) + (u.getPath() == null ? "" : u.getPath()); } catch (Exception ignored) {}
        if (host.isEmpty()) host = url;
        if (title.isEmpty()) return host.isEmpty() ? "بدون عنوان" : clip(host, 80);
        return clip(title, 60) + (host.isEmpty() ? "" : " · " + clip(host, 60));
    }

    private static String clip(String s, int n) { s = s == null ? "" : s.replaceAll("\\s+", " ").trim(); return s.length() > n ? s.substring(0, n) + "…" : s; }

    private static String label(String a) {
        switch (a) {
            case "province": return "🗺️ اختار المقاطعة";
            case "tramite": return "📋 اختار الإجراء";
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
            case "unknown": return "❓ صفحة غير معروفة";
            case "error": return "⚠️ خطأ في السكربت";
            case "none": return "— لا توجد مواعيد";
            case "blocked_nav": return "🚫 رابط خارج النطاق المسموح";
            default: return "❓ " + a;
        }
    }
}
