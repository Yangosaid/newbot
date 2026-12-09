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
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The appointment hunter. Lives in HuntService (not in the screen), so it keeps working with the app closed or the
 * screen off. Notification-only, one-shot mode: it never polls; while armed, each accepted alert (notification
 * listener, simulate button or MacroDroid broadcast) runs exactly ONE booking attempt, then it waits for the next
 * alert. Stop disarms it completely until the user presses start again; a confirmed booking disarms it too.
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
                case "ssl_cert": diag.add("ssl_cert", "cycle", cycleId, "leaf", v); break;
                case "ssl_fnmt_verified": diag.add("ssl_fnmt_verified", "cycle", cycleId, "v", v); log("🔐 الموقع الحكومي موثّق بشهادة FNMT المضمّنة", ""); break;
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

    /** Text of the foreground notification while armed (waiting for an alert). */
    static final String ARMED_TEXT = "🟢 في الانتظار: سيعمل عند وصول إشعار";

    /** Arm: from now on every accepted alert runs ONE booking attempt. No periodic checks at all. */
    void start() {
        p.edit().putBoolean("on", true).remove("booked").remove("next").apply();
        h.removeCallbacksAndMessages(null);
        loadWaiter = null; userWaiter = null; cycleId++;
        status = "armed"; next = 0; blockedStreak = 0;
        diag.add("armed", "via", "start");
        diag.flush();
        log("🟢 جاهز: ينتظر إشعار موعد، وعند كل إشعار يحاول الحجز مرة واحدة فقط", "");
        HuntService.start(app, ARMED_TEXT);
        changed();
    }

    /** Service (re)created by the system while armed: just show the armed state, never start an attempt by itself. */
    void resume() {
        if (!on()) return;
        if ("idle".equals(status)) {
            status = "armed"; next = 0;
            diag.add("armed", "via", "resume");
            HuntService.update(app, ARMED_TEXT);
            changed();
        }
    }

    /** The Stop button. */
    void stopPressed() {
        diag.add("stop_pressed", "status", status, "on", on());
        stop("■ أوقفته: لن يستجيب لأي إشعار حتى تضغط «ابدأ» من جديد");
    }

    /** Disarm completely: cancels everything pending, invalidates the running attempt, stops the page and the service. */
    void stop(String why) {
        p.edit().putBoolean("on", false).remove("next").apply();   // persisted first: a service restart finds on=false
        h.removeCallbacksAndMessages(null);
        loadWaiter = null; userWaiter = null; cycleId++;
        status = "idle"; next = 0;
        if (browser != null) { try { browser.view.stopLoading(); browser.view.loadUrl("about:blank"); } catch (Exception ignored) {} }
        diag.add("disarmed", "why", why);
        diag.flush();
        if (why != null) log(why, "");
        HuntService.stop(app);
        changed();
    }

    void captchaDone() { if (userWaiter != null) { Runnable r = userWaiter; userWaiter = null; status = "checking"; changed(); h.post(r); } }
    void sendCode(String c) { code = c == null ? "" : c.trim(); captchaDone(); }

    /** Minimum gap between two alert-triggered attempts (the alert app often posts several notifications in a burst). */
    static final long ALERT_COOLDOWN_MS = 45_000L;
    private long lastAlertAt;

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
     * An external signal said slots are available (notification listener, simulate button, or the MacroDroid/Tasker
     * broadcast): run exactly one booking attempt if armed and free. Safe to call from any thread.
     */
    void trigger(String source) { h.post(() -> triggerNow(source)); }

    private void triggerNow(String source) {
        long now = System.currentTimeMillis();
        if (!on()) {
            boolean booked = !p.getString("booked", "").isEmpty();
            diag.add("trigger_ignored", "why", booked ? "booked" : "stopped", "src", source);
            if (booked) log("🔔 " + source + ": يوجد حجز مؤكد بالفعل، لن يبدأ من جديد", "notif_ignored");
            else log("🔔 " + source + ": التطبيق متوقف (⏸)، تم تجاهل الإشعار. اضغط «ابدأ» ليستجيب للإشعارات", "notif_ignored");
            return;
        }
        switch (status) {
            case "captcha": case "code": case "found":
                diag.add("trigger_ignored", "why", status, "src", source);
                log("🔔 " + source + ": ينتظر تدخلك الآن (" + label(status) + ")، لن يقاطع الجلسة", "notif_accepted");
                HuntService.alert(app, "🔔 وصل تنبيه موعد وينتظرك", "افتح التطبيق وأكمل الخطوة المطلوبة بسرعة.");
                return;
            case "checking":
                diag.add("trigger_ignored", "why", "attempt_running", "src", source);
                log("🔔 " + source + ": محاولة جارية بالفعل، تم تجاهل الإشعار المكرر", "notif_ignored");
                return;
        }
        if (now - lastAlertAt < ALERT_COOLDOWN_MS) {
            diag.add("trigger_ignored", "why", "cooldown", "src", source);
            log("🔔 " + source + ": تم تجاهله (وصل تنبيه آخر قبل ثوانٍ)", "notif_ignored");
            return;
        }
        lastAlertAt = now;
        log("🔔 " + source + ": يبدأ محاولة حجز واحدة الآن", "notif_accepted");
        HuntService.touch();
        attempt(source);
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

    /** One booking attempt: a single pass through the portal (with its internal steps, retries and user waits). */
    private void attempt(String source) {
        if (!on()) return;
        final int id = ++cycleId;
        status = "checking"; steps = 0; same = 0; unknown = 0; last = ""; seenNow = false; code = ""; loadError = ""; next = 0;
        p.edit().putInt("checks", p.getInt("checks", 0) + 1).apply();
        diag.add("attempt_start", "cycle", id, "src", source, "attempts", p.getInt("checks", 0), "net", diag.network());
        HuntService.update(app, "🔎 يحاول الحجز الآن (محاولة واحدة)…");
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
        if (++steps > 45) { log("⚠️ تجاوزت المحاولة 45 خطوة دون نتيجة", "unknown"); finish(id, "too_many_steps"); return; }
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
            case "none": blockedStreak = 0; log("— لا توجد مواعيد الآن", "none"); finish(id, "none"); return;
            case "success": {
                markSeen();
                JSONObject b = new JSONObject();
                try {
                    b.put("t", System.currentTimeMillis()).put("text", clip(msg, 1500)).put("url", r.optString("url"));
                    addBooked(msg);
                } catch (Exception ignored) {}
                p.edit().putString("booked", b.toString()).apply();
                diag.add("attempt_end", "cycle", id, "result", "success", "steps", steps);
                HuntService.alert(app, "✅ تم حجز موعد البصمات!", bookingSummary(msg));
                stop("✅ تم الحجز وإيقاف التطبيق تلقائيا لمنع الحجز المزدوج.");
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
                if (blockedStreak >= 3) {
                    diag.add("attempt_end", "cycle", id, "result", "blocked_autostop", "steps", steps);
                    HuntService.alert(app, "⛔ توقف تلقائي بسبب الحظر", "تم اكتشاف حظر متكرر من البوابة. أوقف التطبيق نفسه للحماية.");
                    stop("⛔ توقف تلقائي: حظر متكرر (403/429) في 3 محاولات متتالية. اضغط «ابدأ» لاحقا أو من شبكة أخرى.");
                    return;
                }
                log("⛔ حظر مؤقت من البوابة (403/429): انتهت هذه المحاولة، سينتظر الإشعار التالي", "blocked");
                finish(id, "blocked");
                return;
            case "expired":
                if (same > 0) { finish(id, "expired"); return; }
                browser.go(cfg().optString("start", START)); waitLoad(id, 20000, () -> step(id)); return;
            case "office_none": log("⚠️ المواعيد في مكاتب غير مكاتبك المفضلة", ""); finish(id, "office_none"); return;
            case "unknown": case "error":
                if (++unknown >= 3 || same >= 2) {
                    if (pageFailed && loadError.startsWith("SSL")) log("🔒 تعذّر فتح الموقع: الاتصال الآمن مرفوض (" + sslReason(loadError) + "). تحقق من تاريخ ووقت الهاتف ومن الشبكة (أوقف VPN/الواي فاي العام)، وجرّب فتح الموقع من زر «🌐 الموقع» · " + pageRef(r), "unknown");
                    else if (pageFailed) log("🌐 تعذّر تحميل الصفحة: " + (loadError.isEmpty() ? "الصفحة فارغة" : safeText(loadError)) + " · " + pageRef(r), "unknown");
                    else if ("error".equals(act)) log("⚠️ خطأ في السكربت داخل الصفحة: " + safeText(msg) + " · " + pageRef(r), "unknown");
                    else log("❓ صفحة غير معروفة: " + pageRef(r) + (msg.isEmpty() ? "" : " (" + safeText(msg) + ")"), "unknown");
                    finish(id, pageFailed ? "page_failed" : act); return;
                }
                h.postDelayed(() -> step(id), 1500); return;
        }
        if (same >= 2) { log("❓ الصفحة لا تتغير: انتهت المحاولة", "unknown"); finish(id, "stuck"); return; }
        waitLoad(id, 20000, () -> h.postDelayed(() -> step(id), 400));
    }

    /** Human-readable reason for a WebView SSL error ("SSL primary=N @ url"). */
    private static String sslReason(String loadError) {
        Matcher m = Pattern.compile("primary=(\\d)").matcher(loadError);
        int code = m.find() ? Integer.parseInt(m.group(1)) : -1;
        switch (code) {
            case 0: return "الشهادة لم تصبح سارية بعد: تاريخ الهاتف غير صحيح؟";
            case 1: return "شهادة الموقع منتهية: أو تاريخ الهاتف غير صحيح";
            case 2: return "اسم الموقع لا يطابق الشهادة: الشبكة تعترض الاتصال؟";
            case 3: return "شهادة غير موثوقة على هذا الهاتف: شبكة تعترض الاتصال أو جذر FNMT غير مثبّت";
            case 4: return "تاريخ الشهادة غير صالح";
            default: return "خطأ شهادة SSL";
        }
    }

    private void waitUser(int id, String kind, long ms) {
        status = kind; changed();
        HuntService.update(app, "⏳ ينتظرك: " + label(kind));
        Runnable r = () -> step(id); // resume from same flow/cycle id
        userWaiter = r;
        h.postDelayed(() -> {
            if (userWaiter == r) { userWaiter = null; log("⌛ لم يتم الإدخال خلال 10 دقائق: انتهت المحاولة", ""); finish(id, "user_timeout"); }
        }, ms);
    }

    /** The attempt is over (whatever the result): back to the armed state, waiting for the next alert. Nothing is scheduled. */
    private void finish(int id, String result) {
        if (id != cycleId) return;
        loadWaiter = null; userWaiter = null;
        h.removeCallbacksAndMessages(null);
        diag.add("attempt_end", "cycle", id, "result", result, "steps", steps);
        diag.flush();
        browser.go("about:blank");
        if (!on()) { status = "idle"; changed(); return; }
        status = "armed"; next = 0;
        log("⏳ انتهت المحاولة، يعود للانتظار حتى الإشعار التالي", "");
        HuntService.start(app, ARMED_TEXT);
        changed();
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
