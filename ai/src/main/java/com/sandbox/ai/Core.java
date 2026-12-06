package com.sandbox.ai;

import android.app.ActivityManager;
import android.app.DownloadManager;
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
            if (jobRunning) return;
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
                    result = Native.generate(roles, contents, f, i, new Native.Callback() {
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
            saveJob();
            emit(jobJson().toString());
            if (!uiVisible) LlmService.notifyDone(app, answerPart(preview));
            endWork();
        });
    }

    private static String answerPart(String t) {
        int k = t.lastIndexOf("</think>");
        String a = (k >= 0 ? t.substring(k + 8) : t).trim();
        return a.length() > 160 ? a.substring(0, 160) + "…" : a;
    }

    void stop() { stopFlag = true; Native.abort(); }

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

    // ---------------------------------------------------------------- downloads (system DownloadManager: resumes, survives app exit)
    void download(String url, String file, String title) {
        DownloadManager dm = (DownloadManager) app.getSystemService(Context.DOWNLOAD_SERVICE);
        long old = prefs.getLong("dl_" + file, -1);
        if (old >= 0) dm.remove(old);
        //noinspection ResultOfMethodCallIgnored
        new File(modelsDir(), file).delete();
        DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
        r.setDestinationInExternalFilesDir(app, "models", file);
        r.setTitle(title);
        r.setDescription(file);
        r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        r.setAllowedOverMetered(true);
        r.setAllowedOverRoaming(true);
        long id = dm.enqueue(r);
        prefs.edit().putLong("dl_" + file, id).apply();
    }

    void cancelDownload(String file) {
        DownloadManager dm = (DownloadManager) app.getSystemService(Context.DOWNLOAD_SERVICE);
        long id = prefs.getLong("dl_" + file, -1);
        if (id >= 0) dm.remove(id);
        prefs.edit().remove("dl_" + file).apply();
        //noinspection ResultOfMethodCallIgnored
        new File(modelsDir(), file).delete();
    }

    String downloads() {
        JSONArray a = new JSONArray();
        DownloadManager dm = (DownloadManager) app.getSystemService(Context.DOWNLOAD_SERVICE);
        for (Map.Entry<String, ?> e : prefs.getAll().entrySet()) {
            if (!e.getKey().startsWith("dl_")) continue;
            String file = e.getKey().substring(3);
            long id = (Long) e.getValue();
            try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(id))) {
                if (c == null || !c.moveToFirst()) { prefs.edit().remove(e.getKey()).apply(); continue; }
                int st = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                long done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                long total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                int reason = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
                String s = st == DownloadManager.STATUS_SUCCESSFUL ? "ok" : st == DownloadManager.STATUS_FAILED ? "failed"
                         : st == DownloadManager.STATUS_PAUSED ? "paused" : st == DownloadManager.STATUS_PENDING ? "pending" : "running";
                a.put(new JSONObject().put("file", file).put("status", s).put("done", done).put("total", total).put("reason", reason));
                if (st == DownloadManager.STATUS_SUCCESSFUL) prefs.edit().remove(e.getKey()).apply();
            } catch (Exception ignored) {}
        }
        return a.toString();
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
