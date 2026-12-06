package com.yango.cita;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;
import android.provider.OpenableColumns;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.FileWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Detailed diagnostics: a trace of everything the hidden browser does (navigations, HTTP/network/SSL errors, console
 * messages, every step's result) plus HTML + screenshot of every page the hunter did not recognise. "Export" zips it
 * with the device/WebView info, replaces the user's personal data with placeholders, and shares it.
 */
public final class Diag extends ContentProvider {
    static final String AUTH = "com.yango.cita.files";
    private static File dir;
    private static final SimpleDateFormat TS = new SimpleDateFormat("MM-dd HH:mm:ss.SSS", Locale.US);
    private static final int MAX_TRACE = 1_500_000, MAX_SNAPS = 16;

    static synchronized void init(Context c) {
        if (dir != null) return;
        dir = new File(c.getFilesDir(), "diag");
        new File(dir, "snaps").mkdirs();
    }

    static synchronized void line(String s) {
        if (dir == null) return;
        try {
            File f = new File(dir, "trace.txt");
            if (f.length() > MAX_TRACE) { File o = new File(dir, "trace.old.txt"); o.delete(); f.renameTo(o); f = new File(dir, "trace.txt"); }
            try (FileWriter w = new FileWriter(f, true)) { w.write(TS.format(new Date()) + "  " + s + "\n"); }
        } catch (Exception ignored) {}
    }

    /** HTML + screenshot of the page in the hunter's browser */
    static void snapshot(WebView v, String tag) {
        if (dir == null || v == null) return;
        String name = new SimpleDateFormat("MMdd-HHmmss", Locale.US).format(new Date()) + "-" + tag.replaceAll("[^a-zA-Z0-9_]", "");
        line("📸 snapshot " + name + " url=" + v.getUrl() + " progress=" + v.getProgress() + " size=" + v.getWidth() + "x" + v.getHeight() + " attached=" + v.isAttachedToWindow());
        v.evaluateJavascript("(function(){try{return 'readyState='+document.readyState+' visibility='+document.visibilityState+' frames='+window.frames.length+'\\n'+document.documentElement.outerHTML;}catch(e){return 'ERR '+e}})()", raw -> {
            String html = raw;
            try { html = new JSONArray("[" + raw + "]").getString(0); } catch (Exception ignored) {}
            write(new File(dir, "snaps/" + name + ".html"), "<!-- " + v.getUrl() + " -->\n" + (html == null ? "null" : html));
        });
        try {
            int w = Math.max(1, v.getWidth()), h = Math.max(1, v.getHeight());
            Bitmap b = Bitmap.createBitmap(w / 2, h / 2, Bitmap.Config.RGB_565);
            Canvas c = new Canvas(b); c.drawColor(Color.WHITE); c.scale(0.5f, 0.5f); v.draw(c);
            try (FileOutputStream o = new FileOutputStream(new File(dir, "snaps/" + name + ".jpg"))) { b.compress(Bitmap.CompressFormat.JPEG, 70, o); }
            b.recycle();
        } catch (Throwable t) { line("snapshot png failed: " + t); }
        prune();
    }

    private static synchronized void prune() {
        File[] f = new File(dir, "snaps").listFiles();
        if (f == null || f.length <= MAX_SNAPS * 2) return;
        Arrays.sort(f, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
        for (int i = 0; i < f.length - MAX_SNAPS * 2; i++) f[i].delete();
    }

    static void clear() { synchronized (Diag.class) { if (dir == null) return; File[] f = new File(dir, "snaps").listFiles(); if (f != null) for (File x : f) x.delete(); new File(dir, "trace.txt").delete(); new File(dir, "trace.old.txt").delete(); } }

    private static void write(File f, String s) { try (FileOutputStream o = new FileOutputStream(f)) { o.write(s.getBytes(StandardCharsets.UTF_8)); } catch (Exception ignored) {} }

    // ------------------------------------------------------------------ export
    static String info(Context c, WebView v) {
        StringBuilder s = new StringBuilder();
        try {
            PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            s.append("app ").append(pi.versionName).append(" (").append(pi.getLongVersionCode()).append(")\n");
        } catch (Exception ignored) {}
        s.append("device ").append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append(" Android ").append(Build.VERSION.RELEASE).append(" (SDK ").append(Build.VERSION.SDK_INT).append(")\n");
        try { PackageInfo w = WebView.getCurrentWebViewPackage(); if (w != null) s.append("webview ").append(w.packageName).append(' ').append(w.versionName).append('\n'); } catch (Exception ignored) {}
        if (v != null) s.append("ua ").append(v.getSettings().getUserAgentString()).append('\n');
        s.append("battery_unrestricted ").append(((PowerManager) c.getSystemService(Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(c.getPackageName())).append('\n');
        s.append("time ").append(new Date()).append('\n');
        return s.toString();
    }

    /** zip + share; returns an error text or "" */
    static String export(Context c, WebView v) {
        try {
            SharedPreferences p = c.getSharedPreferences("cita", Context.MODE_PRIVATE);
            JSONObject cfg = new JSONObject(p.getString("cfg", "{}"));
            String[][] secrets = secrets(cfg, c);
            File out = new File(c.getCacheDir(), "export");
            out.mkdirs();
            File[] old = out.listFiles(); if (old != null) for (File x : old) x.delete();
            File zip = new File(out, "cita-logs-" + new SimpleDateFormat("yyyyMMdd-HHmm", Locale.US).format(new Date()) + ".zip");
            try (ZipOutputStream z = new ZipOutputStream(new FileOutputStream(zip))) {
                JSONObject safe = new JSONObject(cfg.toString());
                for (String k : new String[]{"nie", "name", "phone", "email", "year"}) if (safe.has(k)) safe.put(k, safe.optString(k).isEmpty() ? "" : "<" + k + ">");
                safe.remove("nameRaw");
                String head = info(c, v) + "\ncfg " + safe.toString(1) + "\n\nprefs on=" + p.getBoolean("on", false) + " checks=" + p.getInt("checks", 0)
                        + " next=" + new Date(p.getLong("next", 0)) + "\nseen " + p.getString("seen", "[]") + "\nbooked " + p.getString("booked", "") + "\n\nlog (screen):\n" + screenLog(p);
                put(z, "info.txt", redact(head, secrets));
                synchronized (Diag.class) {
                    for (String n : new String[]{"trace.old.txt", "trace.txt"}) { File f = new File(dir, n); if (f.exists()) put(z, n, redact(read(f), secrets)); }
                    File[] snaps = new File(dir, "snaps").listFiles();
                    if (snaps != null) for (File f : snaps) {
                        if (f.getName().endsWith(".html")) put(z, "snaps/" + f.getName(), redact(read(f), secrets));
                        else { z.putNextEntry(new ZipEntry("snaps/" + f.getName())); z.write(Files.readAllBytes(f.toPath())); z.closeEntry(); }
                    }
                }
            }
            Uri u = Uri.parse("content://" + AUTH + "/" + Uri.encode(zip.getName()));
            Intent i = new Intent(Intent.ACTION_SEND).setType("application/zip").putExtra(Intent.EXTRA_STREAM, u)
                    .putExtra(Intent.EXTRA_SUBJECT, zip.getName()).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent ch = Intent.createChooser(i, "تصدير السجل").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            c.startActivity(ch);
            return "";
        } catch (Exception e) { return String.valueOf(e); }
    }

    private static String screenLog(SharedPreferences p) {
        StringBuilder s = new StringBuilder();
        try {
            JSONArray a = new JSONArray(p.getString("log", "[]"));
            for (int i = 0; i < a.length(); i++) { JSONObject o = a.getJSONObject(i); s.append(TS.format(new Date(o.optLong("t")))).append("  [").append(o.optString("k")).append("] ").append(o.optString("m")).append('\n'); }
        } catch (Exception ignored) {}
        return s.toString();
    }

    /** the user's personal data → placeholders, so the file can be shared */
    private static String[][] secrets(JSONObject cfg, Context c) {
        java.util.List<String[]> l = new java.util.ArrayList<>();
        for (String k : new String[]{"nie", "name", "phone", "email"}) {
            String v = cfg.optString(k).trim();
            if (v.length() >= 4) { l.add(new String[]{v, "<" + k + ">"}); for (String part : v.split("\\s+")) if (part.length() >= 4) l.add(new String[]{part, "<" + k + ">"}); }
        }
        String alias = c.getSharedPreferences("browser", Context.MODE_PRIVATE).getString("alias", "");
        if (alias.length() >= 4) l.add(new String[]{alias, "<cert>"});
        l.sort((a, b) -> b[0].length() - a[0].length());
        return l.toArray(new String[0][]);
    }
    private static String redact(String s, String[][] sec) {
        for (String[] x : sec) s = s.replaceAll("(?i)" + java.util.regex.Pattern.quote(x[0]), x[1]);
        return s;
    }
    private static String read(File f) throws Exception { return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8); }
    private static void put(ZipOutputStream z, String n, String s) throws Exception { z.putNextEntry(new ZipEntry(n)); z.write(s.getBytes(StandardCharsets.UTF_8)); z.closeEntry(); }

    // ------------------------------------------------------------------ provider for the shared zip
    private File file(Uri u) throws FileNotFoundException {
        File f = new File(new File(getContext().getCacheDir(), "export"), new File(u.getLastPathSegment()).getName());
        if (!f.exists()) throw new FileNotFoundException();
        return f;
    }
    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri u) { return "application/zip"; }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException { return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY); }
    @Override public Cursor query(Uri u, String[] proj, String sel, String[] args, String sort) {
        try { File f = file(u); MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}); c.addRow(new Object[]{f.getName(), f.length()}); return c; }
        catch (FileNotFoundException e) { return null; }
    }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
