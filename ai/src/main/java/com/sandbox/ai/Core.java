package com.sandbox.ai;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.Process;
import android.provider.OpenableColumns;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Process-wide state: the loaded model, the running job and downloads. Work runs on one "llm" thread; while
 * anything runs, LlmService keeps the process in the foreground with a wake lock so it continues with the
 * screen off or the app in the background.
 */
final class Core {
    interface Listener { void onEvent(String json); }

    private static Core inst;
    static synchronized Core get(Context c) { if (inst == null) inst = new Core(c.getApplicationContext()); return inst; }

    final Context app;
    private final SharedPreferences prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> new Thread(r, "llm"));
    private final ExecutorService io = Executors.newSingleThreadExecutor(r -> new Thread(r, "io"));
    volatile Listener listener;
    volatile boolean uiVisible;

    // model
    private volatile String loadedFile, loadingFile;
    private volatile String loadedInfo = "{}";
    private volatile int loadedCtx, loadedThreads;
    private volatile String lastLoadError = "";

    // job (guarded by this)
    private String jobChat = "", jobMsg = "", phase = "idle", jobResult;
    private final StringBuilder jobText = new StringBuilder();
    private boolean jobThink, jobRunning;
    private int progDone, progTotal, nGen;
    private long tGen0, lastSave, lastNotif;
    private volatile boolean stopFlag;
    private String pendingReq;       // guarded by this
    private boolean cacheSet;        // worker thread only
    private int busy;

    // import
    private volatile String importState = "{}";

    private Core(Context c) {
        app = c;
        prefs = c.getSharedPreferences("core", Context.MODE_PRIVATE);
    }

    File modelsDir() {
        File d = app.getExternalFilesDir("models");
        if (d == null) d = new File(app.getFilesDir(), "models");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    // ---------------------------------------------------------------- foreground service bookkeeping
    private synchronized void beginWork() {
        if (busy++ == 0) {
            try {
                Intent i = new Intent(app, LlmService.class);
                if (Build.VERSION.SDK_INT >= 26) app.startForegroundService(i); else app.startService(i);
            } catch (Exception ignored) { /* started from background without permission: work continues anyway */ }
        }
    }

    private synchronized void endWork() {
        if (busy > 0 && --busy == 0) {
            try { app.stopService(new Intent(app, LlmService.class)); } catch (Exception ignored) {}
        }
    }

    // ---------------------------------------------------------------- long background jobs (appointment hunter)
    private boolean held;   // guarded by this
    synchronized void hold(boolean on, String text) {
        if (on && !held) { held = true; beginWork(); }
        else if (!on && held) { held = false; endWork(); }
        if (on && text != null) LlmService.update(app, text);
    }
    /** Fires {t:'tick', id} after ms from Java (reliable with the screen off, unlike page timers). */
    void tick(String id, long ms) {
        main.postDelayed(() -> { LlmService.touch(); emit("{\"t\":\"tick\",\"id\":" + JSONObject.quote(id) + "}"); }, Math.max(0, ms));
    }

    // ---------------------------------------------------------------- events to the UI
    private void emit(String json) {
        main.post(() -> { Listener l = listener; if (l != null) l.onEvent(json); });
    }

    private boolean pushPending;
    private final Runnable push = () -> {
        synchronized (Core.this) { pushPending = false; }
        Listener l = listener;
        if (l != null) l.onEvent(jobJson().toString());
    };

    private synchronized void schedulePush() {
        if (!pushPending) { pushPending = true; main.postDelayed(push, 110); }
    }

    synchronized JSONObject jobJson() {
        JSONObject o = new JSONObject();
        try {
            o.put("t", "job").put("chat", jobChat).put("msg", jobMsg).put("phase", phase).put("text", jobText.toString())
             .put("think", jobThink).put("done", progDone).put("total", progTotal).put("n", nGen).put("running", jobRunning);
            double secs = (System.currentTimeMillis() - tGen0) / 1000.0;
            o.put("tps", nGen > 1 && secs > 0 ? nGen / secs : 0);
            if (jobResult != null) o.put("result", new JSONObject(jobResult));
        } catch (Exception ignored) {}
        return o;
    }

    // ---------------------------------------------------------------- model
    private String loadSync(String file, int ctx, int threads) {
        if (file.equals(loadedFile) && ctx == loadedCtx && threads == loadedThreads) return "";
        File f = new File(modelsDir(), file);
        if (!f.exists()) return "missing";
        loadingFile = file;
        emit(stateJson());
        updateNotif(app.getString(R.string.n_loading));
        Native.unload();
        loadedFile = null;
        String err = Native.load(f.getAbsolutePath(), ctx, threads);
        loadingFile = null;
        if (err.isEmpty()) {
            loadedFile = file; loadedCtx = ctx; loadedThreads = threads;
            loadedInfo = new String(Native.info(), StandardCharsets.UTF_8);
            prefs.edit().putString("lastModel", file).apply();
        }
        lastLoadError = err;
        return err;
    }

    void load(String file, int ctx, int threads) {
        beginWork();
        worker.execute(() -> {
            try {
                Process.setThreadPriority(-4);
                String err = loadSync(file, ctx, threads);
                JSONObject o = new JSONObject();
                o.put("t", "load").put("ok", err.isEmpty()).put("err", err).put("file", file);
                emit(o.toString());
                emit(stateJson());
            } catch (Exception ignored) {
            } finally { endWork(); }
        });
    }

    void unload() {
        worker.execute(() -> { Native.unload(); loadedFile = null; loadedInfo = "{}"; emit(stateJson()); });
    }

    // ---------------------------------------------------------------- generation
    /** req: {chat,msg,model,ctx,threads,messages:[{role,content}],thinking,temp,top_p,top_k,min_p,presence,repeat,max_tokens} */
    void generate(String reqJson) {
        final JSONObject req;
        try { req = new JSONObject(reqJson); } catch (Exception e) { return; }
        synchronized (this) {
            if (jobRunning) {
                // a real request while the background warm-up runs: start it right after (the warm-up's work is reused)
                if ("warm".equals(jobChat) && !"warm".equals(req.optString("chat"))) pendingReq = reqJson;
                return;
            }
            jobRunning = true;
            jobChat = req.optString("chat"); jobMsg = req.optString("msg");
            phase = "queued"; jobText.setLength(0); jobResult = null; jobThink = false;
            progDone = progTotal = nGen = 0; stopFlag = false;
        }
        schedulePush();
        beginWork();
        worker.execute(() -> {
            String result;
            try {
                Process.setThreadPriority(-4);
                if (!cacheSet) { File cd = new File(app.getCacheDir(), "llm"); //noinspection ResultOfMethodCallIgnored
                    cd.mkdirs(); Native.cacheDir(cd.getAbsolutePath()); cacheSet = true; }
                String err = loadSync(req.optString("model"), req.optInt("ctx", 4096), req.optInt("threads", 4));
                if (!err.isEmpty()) {
                    result = new JSONObject().put("status", 9).put("error", "load:" + err).put("stop", "error").toString();
                } else {
                    JSONArray ms = req.getJSONArray("messages");
                    String[] roles = new String[ms.length()];
                    byte[][] contents = new byte[ms.length()][];
                    for (int k = 0; k < ms.length(); k++) {
                        JSONObject m = ms.getJSONObject(k);
                        roles[k] = m.optString("role");
                        contents[k] = m.optString("content").getBytes(StandardCharsets.UTF_8);
                    }
                    float[] f = {(float) req.optDouble("temp", 0.7), (float) req.optDouble("top_p", 0.8), (float) req.optDouble("min_p", 0),
                                 (float) req.optDouble("presence", 1.5), (float) req.optDouble("repeat", 1.0)};
                    int[] i = {req.optInt("top_k", 20), req.optInt("max_tokens", 2048), req.optBoolean("thinking") ? 1 : 0, req.optInt("seed", -1)};
                    updateNotif(app.getString(R.string.n_reading));
                    result = Native.generate(roles, contents, f, i, req.optString("grammar", ""), new Native.Callback() {
                        @Override public void onStart(boolean open) {
                            synchronized (Core.this) { jobThink = open; phase = "prompt"; }
                            schedulePush();
                        }
                        @Override public void onProgress(int done, int total) {
                            synchronized (Core.this) { progDone = done; progTotal = total; if (done >= total) { phase = "gen"; tGen0 = System.currentTimeMillis(); } }
                            schedulePush();
                            long now = System.currentTimeMillis();
                            if (now - lastNotif > 1000) { lastNotif = now; updateNotif(app.getString(R.string.n_reading_p, done * 100 / Math.max(1, total))); }
                        }
                        @Override public boolean onToken(byte[] utf8) {
                            long now = System.currentTimeMillis();
                            synchronized (Core.this) {
                                if (!"gen".equals(phase)) { phase = "gen"; tGen0 = now; }
                                jobText.append(new String(utf8, StandardCharsets.UTF_8));
                                nGen++;
                            }
                            schedulePush();
                            if (now - lastNotif > 1000) {
                                lastNotif = now;
                                double secs = (now - tGen0) / 1000.0;
                                updateNotif(app.getString(R.string.n_writing, nGen, secs > 0 ? nGen / secs : 0));
                            }
                            if (now - lastSave > 3000) { lastSave = now; saveJob(); }
                            return !stopFlag;
                        }
                    });
                }
            } catch (Throwable t) {
                result = "{\"status\":8,\"error\":\"crash\",\"stop\":\"error\"}";
            }
            final String res = result;
            String preview;
            synchronized (this) {
                jobResult = res; jobRunning = false; phase = "done";
                preview = jobText.toString();
            }
            boolean warm = "warm".equals(jobChat);
            String next;
            synchronized (this) { next = pendingReq; pendingReq = null; }
            if (!warm) saveJob();
            emit(jobJson().toString());
            if (!uiVisible && !warm) LlmService.notifyDone(app, answerPart(preview));
            endWork();
            if (next != null) main.post(() -> generate(next));
        });
    }

    private static String answerPart(String t) {
        int k = t.lastIndexOf("</think>");
        String a = (k >= 0 ? t.substring(k + 8) : t).trim();
        return a.length() > 160 ? a.substring(0, 160) + "…" : a;
    }

    void stop() {
        String pr;
        synchronized (this) { pr = pendingReq; pendingReq = null; }
        if (pr != null) try {   // the user stopped a request still waiting behind the warm-up: report it as stopped
            JSONObject q = new JSONObject(pr);
            emit(new JSONObject().put("t", "job").put("chat", q.optString("chat")).put("msg", q.optString("msg")).put("phase", "done").put("text", "")
                .put("running", false).put("result", new JSONObject().put("status", 0).put("stop", "abort").put("n_prompt", 0).put("n_eval", 0).put("n_gen", 0)).toString());
        } catch (Exception ignored) {}
        stopFlag = true; Native.abort();
    }

    private void saveJob() { prefs.edit().putString("job", jobJson().toString()).apply(); }

    /** The UI stored the finished answer: forget it. */
    synchronized void ack(String msg) {
        if (!jobRunning && msg.equals(jobMsg)) { phase = "idle"; jobMsg = ""; jobText.setLength(0); jobResult = null; prefs.edit().remove("job").apply(); }
    }

    private void updateNotif(String text) { LlmService.update(app, text); }

    void bench() {
        beginWork();
        worker.execute(() -> {
            try {
                Process.setThreadPriority(-4);
                updateNotif(app.getString(R.string.n_bench));
                String r = loadedFile == null ? "{\"error\":\"no_model\"}" : Native.bench(256, 64);
                emit("{\"t\":\"bench\",\"r\":" + r + "}");
            } finally { endWork(); }
        });
    }

    // ---------------------------------------------------------------- state for the UI
    String stateJson() {
        try {
            JSONObject o = new JSONObject();
            o.put("t", "state").put("loaded", loadedFile == null ? JSONObject.NULL : loadedFile)
             .put("loading", loadingFile == null ? JSONObject.NULL : loadingFile)
             .put("ctx", loadedCtx).put("threads", loadedThreads).put("loadErr", lastLoadError)
             .put("info", new JSONObject(loadedInfo)).put("lastModel", prefs.getString("lastModel", ""));
            JSONObject job;
            synchronized (this) { job = (jobRunning || !"idle".equals(phase)) ? jobJson() : null; }
            if (job == null) { String s = prefs.getString("job", null); if (s != null) job = new JSONObject(s); }
            o.put("job", job == null ? JSONObject.NULL : job);
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    String device() {
        try {
            ActivityManager am = (ActivityManager) app.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            PowerManager pm = (PowerManager) app.getSystemService(Context.POWER_SERVICE);
            JSONObject o = new JSONObject();
            o.put("ram", mi.totalMem).put("avail", mi.availMem).put("cores", Runtime.getRuntime().availableProcessors())
             .put("maker", Build.MANUFACTURER).put("model", Build.MODEL).put("android", Build.VERSION.RELEASE)
             .put("soc", Build.VERSION.SDK_INT >= 31 ? Build.SOC_MODEL : Build.HARDWARE)
             .put("free", modelsDir().getUsableSpace())
             .put("battery", pm.isIgnoringBatteryOptimizations(app.getPackageName()));
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    String models() {
        JSONArray a = new JSONArray();
        File[] fs = modelsDir().listFiles();
        if (fs != null) for (File f : fs) {
            if (!f.getName().endsWith(".gguf")) continue;
            try { a.put(new JSONObject().put("file", f.getName()).put("size", f.length())); } catch (Exception ignored) {}
        }
        return a.toString();
    }

    void deleteModel(String file) {
        worker.execute(() -> {
            if (file.equals(loadedFile)) { Native.unload(); loadedFile = null; loadedInfo = "{}"; }
            //noinspection ResultOfMethodCallIgnored
            new File(modelsDir(), file).delete();
            emit(stateJson());
            emit("{\"t\":\"models\"}");
        });
    }

    // ---------------------------------------------------------------- downloads: own resumable downloader
    // (Android's DownloadManager gave no visible progress for custom links and is unreliable on some phones)
    static final class Dl {
        String id, url, file, kind, status = "queued", err = "", headers = "";
        long done, total = -1, t0;
        double speed;
        volatile boolean cancel, pause;
        JSONObject json() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id).put("url", url).put("file", file).put("kind", kind).put("status", status).put("err", err)
                 .put("done", done).put("total", total).put("speed", speed).put("headers", headers);
            } catch (Exception ignored) {}
            return o;
        }
    }
    private final java.util.LinkedHashMap<String, Dl> dls = new java.util.LinkedHashMap<>();
    private final ExecutorService dlPool = Executors.newFixedThreadPool(3, r -> new Thread(r, "dl"));
    private long lastDlNotif;

    File filesDir() {
        File d = app.getExternalFilesDir("Download");
        if (d == null) d = new File(app.getFilesDir(), "Download");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    File dlFile(Dl d) { return new File("model".equals(d.kind) ? modelsDir() : filesDir(), d.file); }

    private void saveDls() {
        JSONArray a = new JSONArray();
        synchronized (dls) { for (Dl d : dls.values()) a.put(d.json()); }
        prefs.edit().putString("dls", a.toString()).apply();
    }

    /** Load the download list once and continue unfinished downloads (after the app was closed or killed). */
    void resumeDownloads() {
        synchronized (dls) {
            if (!dls.isEmpty()) return;
            try {
                JSONArray a = new JSONArray(prefs.getString("dls", "[]"));
                for (int i = 0; i < a.length(); i++) {
                    JSONObject o = a.getJSONObject(i);
                    Dl d = new Dl();
                    d.id = o.getString("id"); d.url = o.getString("url"); d.file = o.getString("file"); d.kind = o.optString("kind", "file");
                    d.status = o.optString("status"); d.err = o.optString("err"); d.total = o.optLong("total", -1); d.headers = o.optString("headers");
                    d.done = dlFile(d).exists() && "ok".equals(d.status) ? dlFile(d).length() : new File(dlFile(d).getPath() + ".part").length();
                    dls.put(d.id, d);
                }
            } catch (Exception ignored) {}
        }
        for (Dl d : new java.util.ArrayList<>(dls.values()))
            if ("running".equals(d.status) || "queued".equals(d.status)) { d.status = "queued"; start(d); }
    }

    static String safeName(String n) {
        n = n.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (n.isEmpty() || n.equals(".") || n.equals("..")) n = "file";
        return n.length() > 120 ? n.substring(n.length() - 120) : n;
    }

    /** kind: "model" (models folder) or "file" (app Download folder). headers: "Name: value\n" lines (cookies for sites). */
    String download(String url, String file, String kind, String headers) {
        Dl d = new Dl();
        d.id = Long.toString(System.currentTimeMillis(), 36) + (int) (Math.random() * 1000);
        d.url = url; d.kind = kind == null || kind.isEmpty() ? (file.endsWith(".gguf") ? "model" : "file") : kind;
        d.headers = headers == null ? "" : headers;
        String name = safeName(file);
        synchronized (dls) {   // a new download of the same file replaces the old entry
            for (Dl o : new java.util.ArrayList<>(dls.values()))
                if (o.file.equals(name) && o.kind.equals(d.kind)) { o.cancel = true; dls.remove(o.id); }
        }
        d.file = name;
        //noinspection ResultOfMethodCallIgnored
        new File(dlFile(d).getPath() + ".part").delete();
        synchronized (dls) { dls.put(d.id, d); }
        saveDls();
        start(d);
        return d.id;
    }

    private void start(Dl d) {
        d.cancel = false; d.pause = false; d.status = "queued"; d.err = "";
        beginWork();
        dlPool.execute(() -> {
            try { run(d); } finally { saveDls(); endWork(); emit("{\"t\":\"dl\"}"); }
        });
    }

    private void run(Dl d) {
        File out = dlFile(d), part = new File(out.getPath() + ".part");
        int fails = 0;
        String url = d.url;
        while (!d.cancel && !d.pause) {
            java.net.HttpURLConnection c = null;
            try {
                d.status = "running";
                long have = part.length();
                d.done = have;
                c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                c.setConnectTimeout(20000);
                c.setReadTimeout(30000);
                c.setInstanceFollowRedirects(true);
                c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 15) AiSandbox/1.0");
                for (String h : d.headers.split("\n")) {
                    int k = h.indexOf(':');
                    if (k > 0) c.setRequestProperty(h.substring(0, k).trim(), h.substring(k + 1).trim());
                }
                if (have > 0) c.setRequestProperty("Range", "bytes=" + have + "-");
                int code = c.getResponseCode();
                if (code == 416 && have > 0 && d.total > 0 && have >= d.total) { finish(d, part, out); return; }
                if (code == 200 && have > 0) { have = 0; d.done = 0; }                 // server ignored Range: restart
                if (code != 200 && code != 206) {
                    if (code >= 400 && code < 500 && code != 408 && code != 429) { d.status = "failed"; d.err = "HTTP " + code; return; }
                    throw new java.io.IOException("HTTP " + code);
                }
                long len = c.getContentLengthLong();
                d.total = len > 0 ? have + len : -1;
                saveDls();
                try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(part, have > 0)) {
                    byte[] buf = new byte[256 * 1024];
                    int n;
                    long tick = System.currentTimeMillis(), tickBytes = d.done;
                    while ((n = in.read(buf)) > 0) {
                        if (d.cancel || d.pause) break;
                        os.write(buf, 0, n);
                        d.done += n;
                        fails = 0;
                        long now = System.currentTimeMillis();
                        if (now - tick >= 1000) {
                            d.speed = (d.done - tickBytes) * 1000.0 / (now - tick);
                            tick = now; tickBytes = d.done;
                            dlNotif(d);
                        }
                    }
                }
                if (d.cancel || d.pause) break;
                if (d.total < 0 || d.done >= d.total) { finish(d, part, out); return; }
                throw new java.io.IOException("connection closed early");
            } catch (Exception e) {
                d.speed = 0;
                if (d.cancel || d.pause) break;
                if (++fails > 30) { d.status = "failed"; d.err = String.valueOf(e.getMessage()); return; }
                d.status = "retry"; d.err = String.valueOf(e.getMessage());
                emit("{\"t\":\"dl\"}");
                try { Thread.sleep(Math.min(30000, 1500L * fails)); } catch (InterruptedException ie) { return; }
            } finally {
                if (c != null) c.disconnect();
            }
        }
        d.speed = 0;
        if (d.cancel) { //noinspection ResultOfMethodCallIgnored
            part.delete(); d.status = "canceled"; synchronized (dls) { if (dls.get(d.id) == d) dls.remove(d.id); } }
        else if (d.pause) d.status = "paused";
    }

    private void finish(Dl d, File part, File out) {
        //noinspection ResultOfMethodCallIgnored
        out.delete();
        //noinspection ResultOfMethodCallIgnored
        part.renameTo(out);
        d.status = "ok"; d.speed = 0; d.done = out.length(); d.total = d.done;
        emit("{\"t\":\"models\"}");
        if (!uiVisible) LlmService.notifyDone(app, "📥 " + d.file);
    }

    private void dlNotif(Dl d) {
        long now = System.currentTimeMillis();
        if (now - lastDlNotif < 1500) return;
        lastDlNotif = now;
        String pct = d.total > 0 ? (d.done * 100 / d.total) + "٪" : (d.done >> 20) + " MB";
        updateNotif("⬇️ " + d.file + " · " + pct + " · " + String.format(java.util.Locale.US, "%.1f MB/s", d.speed / 1048576));
    }

    void dlAction(String id, String what) {
        Dl d;
        synchronized (dls) { d = dls.get(id); }
        if (d == null) return;
        switch (what) {
            case "pause": d.pause = true; break;
            case "resume": if (!"running".equals(d.status) && !"ok".equals(d.status)) start(d); break;
            case "cancel": d.cancel = true; if (!"running".equals(d.status) && !"retry".equals(d.status) && !"queued".equals(d.status)) {
                //noinspection ResultOfMethodCallIgnored
                new File(dlFile(d).getPath() + ".part").delete(); synchronized (dls) { dls.remove(id); } } break;
            case "remove": d.cancel = true; synchronized (dls) { dls.remove(id); } break;                        // keep the file
            case "delete": d.cancel = true; //noinspection ResultOfMethodCallIgnored
                dlFile(d).delete(); //noinspection ResultOfMethodCallIgnored
                new File(dlFile(d).getPath() + ".part").delete(); synchronized (dls) { dls.remove(id); } break;
        }
        saveDls();
        emit("{\"t\":\"dl\"}");
    }

    String downloads() {
        JSONArray a = new JSONArray();
        synchronized (dls) { for (Dl d : dls.values()) { JSONObject o = d.json(); try { o.put("path", dlFile(d).getAbsolutePath()); } catch (Exception ignored) {} a.put(o); } }
        return a.toString();
    }

    /** Files in the app Download folder (tools, documents, APKs) */
    String files() {
        JSONArray a = new JSONArray();
        File[] fs = filesDir().listFiles();
        if (fs != null) {
            java.util.Arrays.sort(fs, (x, y) -> Long.compare(y.lastModified(), x.lastModified()));
            for (File f : fs) {
                if (f.getName().endsWith(".part")) continue;
                try { a.put(new JSONObject().put("file", f.getName()).put("size", f.length()).put("t", f.lastModified())); } catch (Exception ignored) {}
            }
        }
        return a.toString();
    }

    void deleteFile(String name) {
        //noinspection ResultOfMethodCallIgnored
        new File(filesDir(), safeName(name)).delete();
    }

    // ---------------------------------------------------------------- tools for the chat agent
    private final ExecutorService net = Executors.newFixedThreadPool(3, r -> new Thread(r, "net"));
    static final String UA = "Mozilla/5.0 (Linux; Android 15; HONOR 400) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

    /** Fetches a URL in the background (no CORS limits, unlike the WebView page). Emits {t:'http', id, status, url, type, body|err}. */
    void http(String id, String url, String method, String headers, String body) {
        net.execute(() -> {
            JSONObject o = new JSONObject();
            java.net.HttpURLConnection c = null;
            try {
                o.put("t", "http").put("id", id);
                c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                c.setConnectTimeout(15000); c.setReadTimeout(25000);
                c.setInstanceFollowRedirects(true);
                c.setRequestMethod(method == null || method.isEmpty() ? "GET" : method);
                c.setRequestProperty("User-Agent", UA);
                c.setRequestProperty("Accept-Language", "es-ES,es;q=0.9,ar;q=0.8,en;q=0.7");
                if (headers != null) for (String line : headers.split("\n")) {
                    int k = line.indexOf(':');
                    if (k > 0) c.setRequestProperty(line.substring(0, k).trim(), line.substring(k + 1).trim());
                }
                if (body != null && !body.isEmpty()) {
                    c.setDoOutput(true);
                    try (OutputStream os = c.getOutputStream()) { os.write(body.getBytes(StandardCharsets.UTF_8)); }
                }
                int st = c.getResponseCode();
                String type = c.getContentType() == null ? "" : c.getContentType();
                o.put("status", st).put("url", c.getURL().toString()).put("type", type);
                InputStream in = st >= 400 ? c.getErrorStream() : c.getInputStream();
                byte[] buf = new byte[16384];
                java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                if (in != null) try (InputStream is = in) { int n; while ((n = is.read(buf)) > 0 && bo.size() < 1500000) bo.write(buf, 0, n); }
                java.nio.charset.Charset cs = StandardCharsets.UTF_8;
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("charset=([\\w-]+)", java.util.regex.Pattern.CASE_INSENSITIVE).matcher(type);
                if (m.find()) try { cs = java.nio.charset.Charset.forName(m.group(1)); } catch (Exception ignored) {}
                boolean bin = !type.isEmpty() && !(type.contains("text") || type.contains("json") || type.contains("xml") || type.contains("javascript"));
                o.put("body", bin ? "" : new String(bo.toByteArray(), cs)).put("bin", bin).put("size", bo.size());
            } catch (Exception e) {
                try { o.put("err", e.getClass().getSimpleName() + ": " + e.getMessage()); } catch (Exception ignored) {}
            } finally { if (c != null) c.disconnect(); }
            emit(o.toString());
        });
    }

    /** Text of a file in the app Download folder (null if missing). */
    String readFile(String name, int max) {
        File f = new File(filesDir(), safeName(name));
        if (!f.isFile()) return null;
        try (InputStream in = new java.io.FileInputStream(f)) {
            byte[] b = new byte[(int) Math.min(f.length(), Math.max(1, max))];
            int off = 0, n;
            while (off < b.length && (n = in.read(b, off, b.length - off)) > 0) off += n;
            return new String(b, 0, off, StandardCharsets.UTF_8);
        } catch (Exception e) { return null; }
    }

    /** Writes a text file to the app Download folder; returns the saved name or "" on error. */
    String writeFile(String name, String text) {
        String n = safeName(name);
        try (OutputStream os = new FileOutputStream(new File(filesDir(), n))) {
            os.write(text.getBytes(StandardCharsets.UTF_8));
            return n;
        } catch (Exception e) { return ""; }
    }

    // ---------------------------------------------------------------- import a .gguf picked by the user
    void importUri(Uri uri) {
        beginWork();
        io.execute(() -> {
            String name = "model.gguf";
            try (Cursor c = app.getContentResolver().query(uri, null, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (ni >= 0) name = c.getString(ni);
                }
            } catch (Exception ignored) {}
            name = name.replaceAll("[^A-Za-z0-9._-]", "_");
            if (!name.endsWith(".gguf")) name += ".gguf";
            File out = new File(modelsDir(), name), tmp = new File(modelsDir(), name + ".part");
            long total = -1;
            try (Cursor c = app.getContentResolver().query(uri, new String[]{OpenableColumns.SIZE}, null, null, null)) {
                if (c != null && c.moveToFirst()) total = c.getLong(0);
            } catch (Exception ignored) {}
            try (InputStream in = app.getContentResolver().openInputStream(uri); OutputStream os = new FileOutputStream(tmp)) {
                byte[] buf = new byte[1 << 20];
                long done = 0, last = 0;
                int n;
                while ((n = in.read(buf)) > 0) {
                    os.write(buf, 0, n);
                    done += n;
                    if (done - last > (32 << 20)) { last = done; importState = "{\"file\":\"" + name + "\",\"done\":" + done + ",\"total\":" + total + "}"; }
                }
                os.close();
                //noinspection ResultOfMethodCallIgnored
                tmp.renameTo(out);
                importState = "{\"file\":\"" + name + "\",\"ok\":true}";
            } catch (Exception e) {
                //noinspection ResultOfMethodCallIgnored
                tmp.delete();
                importState = "{\"file\":\"" + name + "\",\"error\":true}";
            } finally {
                endWork();
                emit("{\"t\":\"models\"}");
            }
        });
    }

    String importState() { return importState; }
}
