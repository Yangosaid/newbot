package com.yango.cita;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Diagnostic ring buffer (last {@link #MAX} entries) that is much richer than the visible log: every hunter step with
 * its cycle id, act, URL, title and a clipped snippet of the page text, every WebView load start/finish/error/timeout,
 * notification decisions and service lifecycle events. Personal identifiers are redacted before anything is stored,
 * and {@link #export(Context)} writes a text file (never containing the trigger token, certificate or profile data)
 * that the user can share for debugging.
 */
final class Diag {
    static final int MAX = 400;
    private static final String PREF = "diag", KEY = "entries";
    private static Diag inst;
    static synchronized Diag get(Context c) { if (inst == null) inst = new Diag(c.getApplicationContext()); return inst; }

    private final Context app;
    private final SharedPreferences p;
    private final JSONArray buf;
    private int dirty;

    private Diag(Context c) {
        app = c;
        p = c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        JSONArray a;
        try { a = new JSONArray(p.getString(KEY, "[]")); } catch (Exception e) { a = new JSONArray(); }
        buf = a;
    }

    /** Record an event. Pairs after `kind` are key/value (value may be null); strings are redacted and clipped. */
    synchronized void add(String kind, Object... kv) {
        try {
            JSONObject o = new JSONObject().put("t", System.currentTimeMillis()).put("k", kind);
            for (int i = 0; i + 1 < kv.length; i += 2) {
                Object v = kv[i + 1];
                if (v == null) continue;
                if (v instanceof String) { String s = (String) v; if (s.isEmpty()) continue; o.put(String.valueOf(kv[i]), redact(s, 300)); }
                else o.put(String.valueOf(kv[i]), v);
            }
            buf.put(o);
            while (buf.length() > MAX) buf.remove(0);
            if (++dirty >= 3 || "svc".equals(kind) || kind.startsWith("load_") || kind.startsWith("notif")) flush();
        } catch (Exception ignored) {}
    }

    synchronized void flush() { dirty = 0; p.edit().putString(KEY, buf.toString()).apply(); }
    synchronized void clear() { while (buf.length() > 0) buf.remove(0); flush(); }

    // ---------------------------------------------------------------------------------------------- redaction
    private static final Pattern P_EMAIL = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern P_NIE = Pattern.compile("(?i)\\b[XYZ]\\s?-?\\d{7}\\s?-?[A-Z]\\b");
    private static final Pattern P_DNI = Pattern.compile("(?i)\\b\\d{8}\\s?-?[A-Z]\\b");
    private static final Pattern P_PASS = Pattern.compile("\\b[A-Z]{1,3}\\d{6,9}\\b");
    private static final Pattern P_PHONE = Pattern.compile("(?<![\\d])(?:\\+?34[\\s-]?)?[6789](?:[\\s-]?\\d){8}(?![\\d])");
    private static final Pattern P_LONGNUM = Pattern.compile("\\b\\d{9,}\\b");

    static String redact(String s, int max) {
        if (s == null) return "";
        s = s.replaceAll("\\s+", " ").trim();
        if (s.length() > max) s = s.substring(0, max) + "…";
        s = P_EMAIL.matcher(s).replaceAll("[email]");
        s = P_NIE.matcher(s).replaceAll("[nie]");
        s = P_DNI.matcher(s).replaceAll("[dni]");
        s = P_PHONE.matcher(s).replaceAll("[phone]");
        s = P_PASS.matcher(s).replaceAll("[passport]");
        s = P_LONGNUM.matcher(s).replaceAll("[num]");
        return s;
    }

    private static final String[] SENSITIVE = {"idNumber", "nie", "fullName", "name", "nationality", "country", "birthDate", "year", "phone", "email",
            "password", "pass", "token", "trigger_token", "cert", "alias", "code", "docType"};

    /** Copy of the config with personal/secret fields replaced by "[redacted]" (presence is kept so I can see what is set). */
    static JSONObject redactCfg(JSONObject c) {
        JSONObject o = new JSONObject();
        if (c == null) return o;
        try {
            Iterator<String> it = c.keys();
            while (it.hasNext()) {
                String k = it.next();
                boolean sens = false;
                for (String s : SENSITIVE) if (s.equalsIgnoreCase(k)) sens = true;
                Object v = c.opt(k);
                if (sens) o.put(k, v == null || String.valueOf(v).isEmpty() ? "[empty]" : "[redacted]");
                else if (v instanceof String) o.put(k, redact((String) v, 200));
                else o.put(k, v);
            }
        } catch (Exception ignored) {}
        return o;
    }

    // ---------------------------------------------------------------------------------------------- export
    private static final SimpleDateFormat TS = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.US);

    /** Builds the report text (header + redacted config + state + visible log + diagnostic entries). */
    synchronized String report(Hunter hu) {
        StringBuilder sb = new StringBuilder();
        String ver = "?"; int code = 0;
        try { android.content.pm.PackageInfo pi = app.getPackageManager().getPackageInfo(app.getPackageName(), 0); ver = pi.versionName; code = (int) pi.getLongVersionCode(); } catch (Exception ignored) {}
        sb.append("=== موعد البصمات / Cita huellas — diagnostic export ===\n");
        sb.append("exported: ").append(TS.format(new Date())).append("  tz=").append(java.util.TimeZone.getDefault().getID()).append('\n');
        sb.append("app: ").append(app.getPackageName()).append(" v").append(ver).append(" (build ").append(code).append(")\n");
        sb.append("device: ").append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append(" (").append(Build.DEVICE).append(") Android ")
          .append(Build.VERSION.RELEASE).append(" API ").append(Build.VERSION.SDK_INT).append('\n');
        try {
            android.content.pm.PackageInfo wv = android.webkit.WebView.getCurrentWebViewPackage();
            if (wv != null) sb.append("webview: ").append(wv.packageName).append(' ').append(wv.versionName).append('\n');
        } catch (Throwable ignored) {}
        sb.append("network: ").append(network()).append('\n');
        sb.append("\n--- permissions ---\n");
        sb.append("notification listener: ").append(notifAccess()).append('\n');
        sb.append("battery optimisation ignored: ").append(batteryOk()).append('\n');
        sb.append("post notifications: ").append(Build.VERSION.SDK_INT < 33 || app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED).append('\n');
        sb.append("certificate chosen: ").append(!app.getSharedPreferences("browser", Context.MODE_PRIVATE).getString("alias", "").isEmpty()).append('\n');
        sb.append("\n--- state ---\n");
        if (hu != null) {
            sb.append("on: ").append(hu.on()).append("  status: ").append(hu.status).append("  next: ").append(hu.next > 0 ? TS.format(new Date(hu.next)) : "-").append('\n');
            sb.append("checks: ").append(hu.p.getInt("checks", 0)).append("  seen: ").append(hu.p.getString("seen", "[]")).append("  booked: ").append(!hu.p.getString("booked", "").isEmpty()).append('\n');
            sb.append("config: ").append(redactCfg(hu.cfg())).append('\n');
            JSONObject prof = new JSONObject();
            try { prof = new JSONObject(hu.loadProfile()); } catch (Exception ignored) {}
            StringBuilder ps = new StringBuilder();
            Iterator<String> it = prof.keys();
            while (it.hasNext()) { String k = it.next(); ps.append(k).append('=').append(String.valueOf(prof.opt(k)).trim().isEmpty() ? "empty" : "set").append(' '); }
            sb.append("profile fields: ").append(ps).append('\n');
            sb.append("\n--- visible log (newest last) ---\n");
            try {
                JSONArray a = new JSONArray(hu.p.getString("log", "[]"));
                for (int i = 0; i < a.length(); i++) { JSONObject e = a.getJSONObject(i); sb.append(TS.format(new Date(e.optLong("t")))).append(" [").append(e.optString("k")).append("] ").append(e.optString("m")).append('\n'); }
            } catch (Exception ignored) {}
        }
        sb.append("\n--- diagnostic entries (").append(buf.length()).append(", newest last) ---\n");
        for (int i = 0; i < buf.length(); i++) {
            JSONObject e = buf.optJSONObject(i);
            if (e == null) continue;
            sb.append(TS.format(new Date(e.optLong("t")))).append(' ').append(e.optString("k"));
            Iterator<String> it = e.keys();
            while (it.hasNext()) { String k = it.next(); if ("t".equals(k) || "k".equals(k)) continue; sb.append("  ").append(k).append('=').append(e.opt(k)); }
            sb.append('\n');
        }
        return sb.toString();
    }

    /** Writes the report into the app cache (for FileProvider sharing) and a copy into Downloads. Returns the cache file. */
    File export(Hunter hu) throws Exception {
        String name = "cita-log-" + new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date()) + ".txt";
        byte[] data = report(hu).getBytes(StandardCharsets.UTF_8);
        File dir = new File(app.getCacheDir(), "exports");
        dir.mkdirs();
        for (File old : dir.listFiles() == null ? new File[0] : dir.listFiles()) old.delete();
        File f = new File(dir, name);
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(data); }
        try {   // copy to Downloads (best effort)
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
                cv.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
                cv.put(MediaStore.Downloads.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS);
                Uri u = app.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                if (u != null) try (OutputStream out = app.getContentResolver().openOutputStream(u)) { if (out != null) out.write(data); }
            } else {
                File d = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS);
                d.mkdirs();
                try (FileOutputStream out = new FileOutputStream(new File(d, name))) { out.write(data); }
            }
        } catch (Exception ignored) {}
        add("export", "file", name, "bytes", data.length);
        return f;
    }

    // ---------------------------------------------------------------------------------------------- helpers
    boolean notifAccess() {
        try {
            String enabled = Settings.Secure.getString(app.getContentResolver(), "enabled_notification_listeners");
            return enabled != null && enabled.contains(app.getPackageName() + "/" + AlertListener.class.getName());
        } catch (Exception e) { return false; }
    }
    boolean batteryOk() {
        try { return ((android.os.PowerManager) app.getSystemService(Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(app.getPackageName()); } catch (Exception e) { return false; }
    }
    String network() {
        try {
            android.net.ConnectivityManager cm = (android.net.ConnectivityManager) app.getSystemService(Context.CONNECTIVITY_SERVICE);
            android.net.Network n = cm.getActiveNetwork();
            if (n == null) return "none";
            android.net.NetworkCapabilities c = cm.getNetworkCapabilities(n);
            if (c == null) return "unknown";
            StringBuilder s = new StringBuilder();
            if (c.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI)) s.append("wifi ");
            if (c.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR)) s.append("cellular ");
            if (c.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN)) s.append("vpn ");
            s.append(c.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED) ? "validated" : "NOT-validated");
            return s.toString();
        } catch (Exception e) { return "?"; }
    }
}
