package com.busbattle.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.Date;
import java.util.Locale;

/** Full-screen game page with the TikTok LIVE connection built in: no Termux, no browser, no bridge. */
public class MainActivity extends Activity {

    private static final int PICK_FILE = 7;

    private WebView web;
    private static long lastGone = 0;   // when the page renderer last died (survives recreate())
    private SharedPreferences prefs;
    private LiveSource live;
    /* the phone's internet: when it comes back after a cut, the connection and the web reader start again at once */
    private volatile boolean netLost, wasLive, netBlocked;
    /* when the app left the screen (0: on screen). Written in the log, with Android blocking the app's own internet: in 5 of
       the 11 lives with TikTok's notice the connection broke 6 to 91 s after it ("Software caused connection abort") while
       Android never said the phone lost its internet. Maybe the app was in the background then: these lines will tell */
    private long bgAt;
    private android.net.ConnectivityManager.NetworkCallback netCb;
    private volatile WebTap tap;
    static final boolean YOUTUBE = "youtube".equals(BuildConfig.FLAVOR) || "mathyt".equals(BuildConfig.FLAVOR);
    /** The stand-alone maths quiz app: opens straight on the quiz and shows no other games. */
    static final boolean MATH = "math".equals(BuildConfig.FLAVOR) || "mathyt".equals(BuildConfig.FLAVOR);
    static final boolean PRINTER = "printer".equals(BuildConfig.FLAVOR);
    static final boolean CUBE = "cube".equals(BuildConfig.FLAVOR);
    private final Handler ui = new Handler(Looper.getMainLooper());
    private volatile boolean pageReady;
    private volatile String lastHost;
    private String lastStatus = YOUTUBE ? "{\"type\":\"status\",\"ok\":false,\"text\":\"Escribe tu canal de YouTube o el enlace del directo en Conexión\"}"
            : "{\"type\":\"status\",\"ok\":false,\"text\":\"Escribe tu usuario de TikTok en Conexión\"}";
    private final ArrayDeque<String> logLines = new ArrayDeque<>();
    private ValueCallback<Uri[]> fileCallback;
    /* Messages to the page are batched: one evaluateJavascript every 60 ms instead of one per gift / tap / log line. */
    private final java.util.concurrent.ConcurrentLinkedQueue<String> outQ = new java.util.concurrent.ConcurrentLinkedQueue<>();
    private volatile String audioMsg;
    private final java.util.concurrent.atomic.AtomicInteger queued = new java.util.concurrent.atomic.AtomicInteger();
    private final Runnable flusher = new Runnable() {
        @Override public void run() { flush(); ui.postDelayed(this, 60); }
    };
    private MusicSync music;
    private String musicSource = "output";
    private static final int REQ_AUDIO = 11;
    private static final int REQ_CAM = 12;
    private static final int REQ_LIVE = 21;
    private static final int REQ_LIVE_AUDIO = 22;
    private static final int REQ_MUSIC = 23;
    private String liveKey, liveQ, liveAudio;
    private android.webkit.PermissionRequest camRequest;
    private boolean pickingVideo;
    /* the sound of the host's "busy" video, played natively WITHOUT asking for audio focus, so Spotify keeps playing alongside */
    private android.media.MediaPlayer busyPlayer;
    private Sfx sfx;
    private android.media.MediaPlayer clipMp;
    /** no audio focus is asked, so Spotify keeps playing (the page lowers its own music meanwhile) */
    private final java.util.ArrayDeque<String> clipQ = new java.util.ArrayDeque<>();
    private void playClip(String path, float vol) { clipQ.clear(); playClip(path, vol, true); }
    private void playClip(String path, final float vol, boolean queued) {
        if (clipMp != null) { try { clipMp.stop(); clipMp.release(); } catch (Exception ignored) {} clipMp = null; }
        if (!path.matches("voice/[a-z0-9_]+/[a-z0-9_]+\\.mp3")) return;
        try (android.content.res.AssetFileDescriptor fd = getAssets().openFd(path)) {
            final android.media.MediaPlayer mp = new android.media.MediaPlayer();
            mp.setAudioAttributes(new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_GAME)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build());
            mp.setDataSource(fd.getFileDescriptor(), fd.getStartOffset(), fd.getLength());
            float v = Math.max(0f, Math.min(1f, vol));
            mp.setVolume(v, v);
            mp.setOnCompletionListener(m -> {
                m.release(); if (clipMp == m) clipMp = null;
                String next = clipQ.poll();
                if (next != null) playClip(next, vol, true);
            });
            mp.prepare();
            mp.start();
            clipMp = mp;
        } catch (Exception e) { log("voice clip: " + e.getMessage()); }
    }
    private Sfx sfx() { if (sfx == null) sfx = new Sfx(this); return sfx; }
    private Music bgm;
    private String bgmName = "";
    private float bgmVol;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28)
            getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        prefs = getSharedPreferences("bus", MODE_PRIVATE);
        // a crash of the game is written down, and shown in the app log at the next start (to find its cause)
        final Thread.UncaughtExceptionHandler prevCrash = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            try (java.io.PrintWriter w = new java.io.PrintWriter(new java.io.FileWriter(new java.io.File(getFilesDir(), "last_crash.txt")))) {
                w.println(new java.util.Date() + " · " + t.getName()); e.printStackTrace(w);
            } catch (Exception ignored) {}
            if (prevCrash != null) prevCrash.uncaughtException(t, e);
        });
        LiveService.listener = json -> js("window.__bus&&window.__bus(" + safe(json) + ")");
        highRefreshRate();
        // Keep the GPU at a steady clock during a long live (only on phones that support it).
        if (Build.VERSION.SDK_INT >= 24) {
            android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null && pm.isSustainedPerformanceModeSupported()) getWindow().setSustainedPerformanceMode(true);
        }

        web = new WebView(this);
        web.setBackgroundColor(0xff070b18);
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        setContentView(web);
        immersive();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        web.addJavascriptInterface(new Bridge(), "BusApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("file".equals(u.getScheme())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException ignored) {}
                return true;
            }
            /* big game files (3D models, street panoramas) are read with fetch(), which file:// pages can't do:
               they're served from https://assets.busbattle/<path inside assets> straight out of the APK */
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!"assets.busbattle".equals(u.getHost())) return null;
                String path = u.getPath() == null ? "" : u.getPath().replaceFirst("^/+", "");
                if (path.isEmpty() || path.contains("..")) return null;
                String mime = path.endsWith(".glb") ? "model/gltf-binary" : path.endsWith(".jpg") ? "image/jpeg" : path.endsWith(".png") ? "image/png"
                        : path.endsWith(".wav") ? "audio/wav" : path.endsWith(".js") ? "text/javascript" : "application/octet-stream";
                java.util.Map<String, String> h = new java.util.HashMap<>();
                h.put("Access-Control-Allow-Origin", "*");
                h.put("Cache-Control", "max-age=86400");
                try { return new android.webkit.WebResourceResponse(mime, null, 200, "OK", h, getAssets().open(path)); }
                catch (java.io.IOException e) { return new android.webkit.WebResourceResponse(mime, null, 404, "Not found", h, new java.io.ByteArrayInputStream(new byte[0])); }
            }
            /* the page's renderer died (Android took its memory during a long live, or the GPU driver crashed): build the screen
               again instead of letting Android close the app. The games keep their queues in the page's storage. Twice within
               15 s means something is really wrong: then Android's own handling (closing the app) is left to happen. */
            @Override
            public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                long t = android.os.SystemClock.elapsedRealtime();
                if (t - lastGone < 15000) return false;
                lastGone = t;
                pageReady = false;
                ui.removeCallbacks(flusher);
                if (v.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) v.getParent()).removeView(v);
                v.destroy();
                if (web == v) web = null;
                ui.post(MainActivity.this::recreate);
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            /* the host's own camera bubble in the hall: the page asks for the front camera (video only) */
            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest req) {
                ui.post(() -> {
                    boolean video = false;
                    for (String r : req.getResources()) if (android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) video = true;
                    if (!video) { req.deny(); return; }
                    if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(android.Manifest.permission.CAMERA) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        if (camRequest != null) camRequest.deny();
                        camRequest = req;
                        requestPermissions(new String[]{android.Manifest.permission.CAMERA}, REQ_CAM);
                        return;
                    }
                    req.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                });
            }
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                String type = "image/*";
                for (String t : p.getAcceptTypes()) if (t != null && t.startsWith("video")) type = "video/*";
                pickingVideo = type.startsWith("video");
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type);
                try { startActivityForResult(Intent.createChooser(i, type.startsWith("video") ? "Vídeo" : "Imagen"), PICK_FILE); }
                catch (ActivityNotFoundException e) { fileCallback = null; return false; }
                return true;
            }
        });
        web.loadUrl("file:///android_asset/" + (MATH ? "math.html" : PRINTER ? "print.html" : CUBE ? "cube.html" : "index.html"));

        watchNetwork();
        if (!prefs.getString("user", "").isEmpty()) startLive();
        ui.postDelayed(flusher, 60);
    }

    // ------------------------------------------------------------ TikTok connection

    private void watchNetwork() {
        try {
            android.net.ConnectivityManager cm = (android.net.ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            if (cm == null || Build.VERSION.SDK_INT < 24) return;
            netCb = new android.net.ConnectivityManager.NetworkCallback() {
                @Override public void onLost(android.net.Network n) {
                    android.net.Network a = cm.getActiveNetwork();
                    if (a == null || a.equals(n)) { netLost = true; log("Internet del teléfono perdido: esperando a que vuelva"); }
                }
                // Android 10 and later: the phone is online but this app may not use it (for example in the background)
                @Override public void onBlockedStatusChanged(android.net.Network n, boolean blocked) {
                    if (blocked == netBlocked) return;
                    netBlocked = blocked;
                    log(blocked ? "Android bloqueó la red de esta app (el teléfono sigue con internet)" : "Android devolvió la red a esta app");
                }
                @Override public void onAvailable(android.net.Network n) {
                    if (!netLost) return;
                    netLost = false;
                    log("Internet de vuelta: reconectando el directo y el lector web");
                    ui.postDelayed(MainActivity.this::reconnectNow, 1500);
                }
            };
            cm.registerDefaultNetworkCallback(netCb);
        } catch (Exception e) { log("Sin aviso de red: " + e.getMessage()); }
    }

    /** Connect again right away (network back): the main connection and the hidden web reader. */
    private void reconnectNow() {
        LiveSource l = live;
        if (l instanceof TikTokLive) ((TikTokLive) l).kick(true);
        if (tap != null) tap.reload("internet de vuelta");
    }

    private synchronized void startLive() {
        wasLive = false;
        if (live != null) live.stop();
        String user = prefs.getString("user", ""), key = prefs.getString("key", "");
        if (user.trim().isEmpty()) { live = null; return; }
        TikTokLive.Listener l = new TikTokLive.Listener() {
            @Override public void onEvent(String json) {
                if (json.contains("\"type\":\"status\"")) {
                    lastStatus = json;
                    // the main connection came back after a drop: make sure the web reader (all the comments) comes back too
                    // (when that page is the only reader, "own", it is what came back)
                    boolean ok = json.contains("\"ok\":true");
                    if (ok && wasLive && !json.contains("\"code\":\"own\"")) ui.post(() -> { if (tap != null) tap.reload("la conexión volvió"); });
                    if (ok) wasLive = true;
                }
                if (json.contains("\"type\":\"host\"")) { lastHost = json; js("window.__bus&&window.__bus(" + safe(json) + ")"); return; }
                // a flood of taps must never delay gifts: drop taps when the page is behind
                if (queued.get() > 300 && json.contains("\"type\":\"join\"")) return;
                if (queued.get() > 600 && json.contains("\"type\":\"like\"")) return;
                js("window.__bus&&window.__bus(" + safe(json) + ")");
                if (!json.contains("\"type\":\"status\"")) FloatOverlay.get(MainActivity.this).event(safe(json));
            }
            @Override public void onLog(String line) { log(line); }
        };
        if (YOUTUBE) {
            log("Directo de YouTube: " + user.trim() + (key.isEmpty() ? " (lector web)" : " (API oficial con tu clave)"));
            live = new YouTubeChat(user, key, l);
        } else {
            log("Usuario @" + TikTokLive.normalize(user) + (key.isEmpty() ? ", sin clave Euler" : ", con clave Euler"));
            final TikTokLive tt = new TikTokLive(user, key, l);
            live = tt;
            tt.onPageOver = () -> { WebTap t = tap; if (t != null) t.ended(); };
            final String who = TikTokLive.normalize(user), mode = connMode();
            final boolean page = reads(mode, "page");
            tt.setGuest(reads(mode, "guest"));
            tt.setPage(page);
            tellMode(mode);
            ui.post(() -> {
                if (!page || live != tt) { if (tap != null) { tap.stop(); tap = null; } return; }
                openTap(tt, who);
            });
        }
        if (YOUTUBE) ui.post(() -> { if (tap != null) { tap.stop(); tap = null; } });
        live.start();
    }

    /** «Save and connect» again with the same name and key: a connection that works (or is just being made) goes on, one that
        waits after a failure tries now, and the hidden web reader loads its page again only if it brings nothing. False: start
        over, as with another name or key. */
    private synchronized boolean connectAgain() {
        if (!(live instanceof TikTokLive)) return false;
        final TikTokLive t = (TikTokLive) live;
        TikTokLive.Again a = t.again(System.currentTimeMillis());
        if (a == TikTokLive.Again.RESTART) return false;
        log(a == TikTokLive.Again.KICK ? "Conectar: probando otra vez" : "Conectar: la conexión ya está en marcha, sigue como está");
        js("window.__bus&&window.__bus(" + safe(lastStatus) + ")");
        if (a == TikTokLive.Again.KICK) t.tryNow();
        ui.post(() -> { if (tap != null) tap.reload("se pidió conectar de nuevo"); });
        return true;
    }

    /** The hidden web reader (the host's login) for this connection: what TikTok's page gets goes into the connection. */
    private void openTap(final TikTokLive tt, String who) {
        if (tap != null) tap.stop();
        tap = new WebTap(MainActivity.this, new WebTap.Sink() {
            @Override public void frame(byte[] data) { tt.feedFrame(data); }
            @Override public void chat(String nick, String text) { tt.webChat(nick, text); }
            @Override public void page(String how) { tt.page(how); }
            @Override public void log(String line) { MainActivity.this.log(line); }
        });
        tap.alone(!tt.guest());
        tap.start(who);
    }

    /* ---- how this app reads the TikTok live (the choice in the math page's Settings) ----
       "page"   only the host's own TikTok page, hidden behind the game with the host's login (WebTap)
       "both"   that page and the normal (guest) connection, as it was until build 296
       "guest"  only the guest connection: no login needed
       "none"   nothing: a quiz without TikTok
       The host's choice is kept in two settings: "tapOff" (the page off) and "guest" (1 on, 2 off, 0 not chosen). Not chosen:
       in the maths app the guest connection rests while the page reads (build 297: TikTok's notice came 6 to 10 min after it
       entered the room in 24 of 26 restricted lives, and no live had been tried without it); in the other apps it stays on. */
    private String connMode() {
        boolean login = !prefs.getString("tts", "").isEmpty(), off = prefs.getBoolean("tapOff", false), page = login && !off;
        int g = prefs.getInt("guest", 0);
        boolean guest = g == 0 ? !(MATH && page) : g == 1 || !login && !off;   // "only my page" without a login: there is no page to read
        return page ? guest ? "both" : "page" : guest ? "guest" : "none";
    }
    private static boolean reads(String mode, String what) { return mode.equals("both") || mode.equals(what); }
    private void tellMode(String mode) {
        boolean saved = !prefs.getString("tts", "").isEmpty();
        if (reads(mode, "page")) log("Sesión de TikTok guardada: abriendo el lector web para leer todos los comentarios");
        else if (saved) log("Lectura con tu sesión apagada (interruptor en Ajustes); tu sesión sigue guardada en el teléfono");
        log(reads(mode, "guest") ? "Conexión normal encendida" : "Conexión normal apagada" + (mode.equals("page") ? ": solo lee la página de tu cuenta" : ": el juego no lee el directo"));
    }

    /* a change of the choice above, or a login or logout: only what changed opens or closes, the other reader goes on as it
       is. Builds 284 and 285 restarted both: on 30 Dec at 10:12 that looked the room up again 4 s after the first time,
       TikTok gave no answer ("captcha?"), and the live was lost for 19 s at its start. The log lines are the same as at a
       start. reopen: the login is new, so the page is loaded again with it */
    private synchronized void applyMode(boolean reopen) {
        if (YOUTUBE || !(live instanceof TikTokLive)) { startLive(); return; }
        TikTokLive tt = (TikTokLive) live;
        String mode = connMode();
        tellMode(mode);
        if (!reads(mode, "page")) { tt.setPage(false); if (tap != null) { tap.stop(); tap = null; } }
        tt.setGuest(reads(mode, "guest"));
        if (reads(mode, "page")) {
            if (reopen || tap == null) { tt.setPage(true); openTap(tt, TikTokLive.normalize(prefs.getString("user", ""))); }
            else tap.alone(!tt.guest());
        }
    }

    /* TikTok login in a full-screen web page: once TikTok sets its session cookie, it is saved on the phone and the web
       reader opens with it (the normal connection never uses the login, so it goes on as it is). The cookie never goes
       anywhere but TikTok. */
    private void tiktokLogin() {
        final android.app.Dialog d = new android.app.Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        final WebView w = new WebView(this);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUserAgentString(TikTokLive.UA);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        final android.webkit.CookieManager cm = android.webkit.CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(w, true);
        w.setWebViewClient(new WebViewClient());
        android.widget.FrameLayout f = new android.widget.FrameLayout(this);
        f.addView(w, new android.widget.FrameLayout.LayoutParams(-1, -1));
        android.widget.Button close = new android.widget.Button(this);
        close.setText("✕");
        f.addView(close, new android.widget.FrameLayout.LayoutParams(-2, -2, android.view.Gravity.TOP | android.view.Gravity.END));
        d.setContentView(f);
        final Runnable[] poll = new Runnable[1];
        poll[0] = () -> {
            if (!d.isShowing()) return;
            String c = cm.getCookie("https://www.tiktok.com");
            String sid = cookieVal(c, "sessionid");
            if (!sid.isEmpty()) {
                // a new login means the host wants the reader: it comes back on even if it had been turned off
                android.content.SharedPreferences.Editor e = prefs.edit().putString("tts", sid).putString("ttidc", cookieVal(c, "tt-target-idc")).remove("tapOff");
                if (prefs.getBoolean("tapOff", false)) e.remove("guest");   // back to what is usual for this app
                e.apply();
                cm.flush();
                d.dismiss();
                log("Sesión de TikTok iniciada");
                js("window.__busLogin&&window.__busLogin(1)");
                applyMode(true);
            } else ui.postDelayed(poll[0], 1000);
        };
        close.setOnClickListener(v -> d.dismiss());
        d.setOnDismissListener(x -> { ui.removeCallbacks(poll[0]); w.stopLoading(); w.destroy(); });
        d.show();
        w.loadUrl("https://www.tiktok.com/login");
        ui.postDelayed(poll[0], 1500);
    }

    static String cookieVal(String cookies, String name) {
        if (cookies == null) return "";
        for (String part : cookies.split(";")) {
            String p = part.trim();
            if (p.startsWith(name + "=")) return p.substring(name.length() + 1);
        }
        return "";
    }

    private void log(String line) {
        String l = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date()) + "  " + line;
        synchronized (logLines) {
            logLines.addLast(l);
            while (logLines.size() > 200) logLines.removeFirst();
        }
        js("window.__busLog&&window.__busLog(" + safe(JSONObject.quote(l)) + ")");
    }

    /** JSON is JavaScript except for these two line separators. */
    /* Every character outside plain ASCII is written as \\uXXXX, so a name with an unusual emoji or a broken
       character can never break the batch of messages it travels in (one bad script would lose them all). */
    private static String safe(String json) {
        StringBuilder b = null;
        for (int i = 0; i < json.length(); i++) {
            char c = json.charAt(i);
            if (c < 0x7f && c != 0) { if (b != null) b.append(c); continue; }
            if (b == null) { b = new StringBuilder(json.length() + 32); b.append(json, 0, i); }
            b.append(String.format("\\u%04x", (int) c));
        }
        return b == null ? json : b.toString();
    }

    private void js(final String code) {
        if (!pageReady) return;
        outQ.add(code);
        queued.incrementAndGet();
    }

    private void flush() {
        if (!pageReady || web == null) { outQ.clear(); queued.set(0); return; }
        StringBuilder b = new StringBuilder();
        String c;
        int n = 0;
        while (n < 400 && (c = outQ.poll()) != null) { b.append(c).append(';'); n++; queued.decrementAndGet(); }
        String a = audioMsg;
        audioMsg = null;
        if (a != null) b.append(a);
        if (b.length() > 0) web.evaluateJavascript(b.toString(), null);
    }

    // ------------------------------------------------------------ music the user plays (Spotify…) → lights

    private void startMusic(String source) {
        musicSource = source;
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
            return;
        }
        if (music == null) music = new MusicSync(new MusicSync.Out() {
            @Override public void level(float b, float m, float h, boolean beat) {
                audioMsg = "window.__busAudio&&window.__busAudio(" + fmt(b) + "," + fmt(m) + "," + fmt(h) + "," + (beat ? 1 : 0) + ")";
                if (beat) js("window.__busBeat&&window.__busBeat()");
            }
            @Override public void state(String st) { js("window.__busAudioState&&window.__busAudioState(" + JSONObject.quote(st) + ")"); }
        });
        music.start(source);
    }

    private static String fmt(float v) { return String.valueOf(Math.round(v * 1000) / 1000f); }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        if (req == REQ_CAM) {
            if (camRequest != null) {
                if (res.length > 0 && res[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) camRequest.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                else camRequest.deny();
                camRequest = null;
            }
            return;
        }
        if (req == REQ_LIVE_AUDIO) { askScreen(); return; }
        if (req != REQ_AUDIO) return;
        if (res.length > 0 && res[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) startMusic(musicSource);
        else js("window.__busAudioState&&window.__busAudioState(\"denied\")");
    }

    // ------------------------------------------------------------ going live on YouTube from the app (LiveService)

    /** The microphone (or the app's sound) first, then Android's screen sharing prompt; the live starts when both are allowed. */
    private void startGoLive() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
                && !"none".equals(liveAudio) && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, REQ_LIVE_AUDIO);
            return;
        }
        if (Build.VERSION.SDK_INT >= 23 && !"none".equals(liveAudio) && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            String[] p = Build.VERSION.SDK_INT >= 33 ? new String[]{android.Manifest.permission.RECORD_AUDIO, android.Manifest.permission.POST_NOTIFICATIONS}
                    : new String[]{android.Manifest.permission.RECORD_AUDIO};
            requestPermissions(p, REQ_LIVE_AUDIO);
            return;
        }
        askScreen();
    }

    private void askScreen() {
        if (!"none".equals(liveAudio) && Build.VERSION.SDK_INT >= 23 && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            js("window.__bus&&window.__bus(" + safe("{\"type\":\"golive\",\"state\":\"off\",\"text\":\"Microphone not allowed: choose 'No sound' or allow it in Android settings\"}") + ")");
            return;
        }
        try {
            android.media.projection.MediaProjectionManager m = (android.media.projection.MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
            startActivityForResult(m.createScreenCaptureIntent(), REQ_LIVE);
        } catch (Exception e) { log("Screen sharing: " + e.getMessage()); }
    }

    final class Bridge {
        /** Go live: stream key ("" = the saved one), quality "540" / "720" / "1080", sound "mic" / "app" / "none". */
        @JavascriptInterface public void goLive(String key, String quality, String audio) {
            String k = key == null ? "" : key.trim().replaceFirst("(?i)^rtmps?://[^ ]*/live2/", "");
            if (!k.isEmpty()) prefs.edit().putString("ytStreamKey", k).apply();
            final String use = prefs.getString("ytStreamKey", "");
            if (use.isEmpty()) { js("window.__bus&&window.__bus(" + safe("{\"type\":\"golive\",\"state\":\"off\",\"text\":\"Paste your stream key first\"}") + ")"); return; }
            ui.post(() -> { liveKey = use; liveQ = quality; liveAudio = audio; startGoLive(); });
        }
        @JavascriptInterface public void stopLive() { LiveService.stop(MainActivity.this); }
        @JavascriptInterface public boolean hasStreamKey() { return !prefs.getString("ytStreamKey", "").isEmpty(); }
        @JavascriptInterface public void forgetStreamKey() { prefs.edit().remove("ytStreamKey").apply(); }
        @JavascriptInterface public String liveState() { return LiveService.last; }
        /** YouTube Studio's live page (stream key, latency) in the browser or the Studio app, where the user is already signed in. */
        @JavascriptInterface public void openStudio() {
            ui.post(() -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://studio.youtube.com/channel/UC/livestreaming/stream"))); }
                catch (Exception e) { log("No browser: " + e.getMessage()); }
            });
        }

        @JavascriptInterface public String getUser() { return prefs.getString("user", ""); }
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
        /** The phone's heat, power and memory right now (JSON), for the game's quality governor and its device test.
            thermal: 0 none, 1 light, 2 moderate, 3 severe, 4 critical, 5 emergency, 6 shutdown (Android 10+);
            headroom: 1.0 = the phone expects to throttle within 10 s (Android 11+, absent when unknown). */
        @JavascriptInterface public String device() {
            JSONObject o = new JSONObject();
            try {
                o.put("sdk", Build.VERSION.SDK_INT).put("model", Build.MANUFACTURER + " " + Build.MODEL);
                if (Build.VERSION.SDK_INT >= 31) o.put("soc", Build.SOC_MANUFACTURER + " " + Build.SOC_MODEL);
                android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
                if (pm != null) {
                    if (Build.VERSION.SDK_INT >= 29) o.put("thermal", pm.getCurrentThermalStatus());
                    if (Build.VERSION.SDK_INT >= 30) { float h = pm.getThermalHeadroom(10); if (!Float.isNaN(h) && !Float.isInfinite(h)) o.put("headroom", (double) h); }
                    o.put("powerSave", pm.isPowerSaveMode());
                    if (Build.VERSION.SDK_INT >= 24) o.put("sustained", pm.isSustainedPerformanceModeSupported());
                }
                Intent bat = registerReceiver(null, new android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if (bat != null) {
                    int lv = bat.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL, -1), sc = bat.getIntExtra(android.os.BatteryManager.EXTRA_SCALE, 100);
                    o.put("batteryTemp", bat.getIntExtra(android.os.BatteryManager.EXTRA_TEMPERATURE, -10) / 10.0).put("battery", sc > 0 ? lv * 100 / sc : -1)
                     .put("charging", bat.getIntExtra(android.os.BatteryManager.EXTRA_PLUGGED, 0) != 0);
                }
                android.app.ActivityManager am = (android.app.ActivityManager) getSystemService(ACTIVITY_SERVICE);
                if (am != null) {
                    android.app.ActivityManager.MemoryInfo mi = new android.app.ActivityManager.MemoryInfo(); am.getMemoryInfo(mi);
                    o.put("memAvailMB", mi.availMem / 1048576).put("memTotalMB", mi.totalMem / 1048576).put("lowMemory", mi.lowMemory).put("memClassMB", am.getMemoryClass());
                }
                if (Build.VERSION.SDK_INT >= 31) { android.app.GameManager gm = (android.app.GameManager) getSystemService(android.content.Context.GAME_SERVICE); if (gm != null) o.put("gameMode", gm.getGameMode()); }
            } catch (Exception e) { try { o.put("error", String.valueOf(e)); } catch (Exception ignored) {} }
            return o.toString();
        }
        /** 🎙️ plays one of the announcer's recorded lines (assets/voice/…mp3), cutting the one before */
        @JavascriptInterface public void clip(final String path, final double vol) { ui.post(() -> playClip(String.valueOf(path), (float) vol)); }
        /** several recorded pieces one after the other ("The answer is" + "twelve!"), separated by "|" */
        @JavascriptInterface public void clips(final String paths, final double vol) {
            ui.post(() -> { clipQ.clear(); for (String x : String.valueOf(paths).split("\\|")) if (!x.isEmpty()) clipQ.add(x);
                String first = clipQ.poll(); if (first != null) playClip(first, (float) vol, true); });
        }
        /** the last crash of the game (if any), once */
        @JavascriptInterface public String lastCrash() {
            java.io.File f = new java.io.File(getFilesDir(), "last_crash.txt");
            if (!f.exists()) return "";
            try {
                byte[] b = new byte[(int) Math.min(f.length(), 3000)];
                int n; try (java.io.FileInputStream in = new java.io.FileInputStream(f)) { n = in.read(b); }
                //noinspection ResultOfMethodCallIgnored
                f.delete();
                return n > 0 ? new String(b, 0, n, "UTF-8") : "";
            } catch (Exception e) { return ""; }
        }
        /** True while another app (Spotify, YouTube Music…) is playing music, so the hall never starts sounds that would pause it. */
        @JavascriptInterface public boolean otherMusic() {
            try { android.media.AudioManager am = (android.media.AudioManager) getSystemService(AUDIO_SERVICE); return am != null && am.isMusicActive(); } catch (Exception e) { return false; }
        }
        @JavascriptInterface public String getKey() { return prefs.getString("key", ""); }

        /** Lights follow the music the phone plays: source "output" (any app) or "mic"; on=false stops listening. */
        @JavascriptInterface public void musicSync(final boolean on, final String source) {
            ui.post(() -> { if (on) startMusic(source == null ? "output" : source); else if (music != null) music.stop(); });
        }

        /** Saves the thank-you poster (data:image/png) to Pictures/BusBattle and optionally opens the share sheet. */
        @JavascriptInterface public void savePoster(final String dataUrl, final boolean share) {
            new Thread(() -> {
                try {
                    String b64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
                    byte[] png = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
                    String name = "top10_" + new SimpleDateFormat("yyyyMMdd_HHmm", Locale.US).format(new Date()) + ".png";
                    // MediaStore on every version: a content:// link that other apps can read (file:// shares crash on Android 7+)
                    android.content.ContentValues v = new android.content.ContentValues();
                    v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name);
                    v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "image/png");
                    if (Build.VERSION.SDK_INT >= 29) v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_PICTURES + "/BusBattle");
                    Uri uri = getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) throw new IllegalStateException("no uri");
                    try (java.io.OutputStream o = getContentResolver().openOutputStream(uri)) { if (o == null) throw new IllegalStateException("no stream"); o.write(png); }
                    final Uri u = uri;
                    ui.post(() -> {
                        android.widget.Toast.makeText(MainActivity.this, "Guardado en Fotos › BusBattle", android.widget.Toast.LENGTH_SHORT).show();
                        if (share && u != null) {
                            Intent i = new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            try { startActivity(Intent.createChooser(i, "Compartir")); } catch (Exception ignored) {}
                        }
                    });
                } catch (Exception e) {
                    ui.post(() -> android.widget.Toast.makeText(MainActivity.this, "No se pudo guardar: " + e.getMessage(), android.widget.Toast.LENGTH_LONG).show());
                }
            }, "poster").start();
        }

        /** Saves a text file (the live's statistics) to Downloads/BusBattle and optionally opens the share sheet. Before
         *  Android 10 the text itself is shared instead (no file). */
        @JavascriptInterface public void saveText(final String name, final String mime, final String text, final boolean share) {
            new Thread(() -> {
                try {
                    Uri uri = null;
                    if (Build.VERSION.SDK_INT >= 29) {
                        android.content.ContentValues v = new android.content.ContentValues();
                        v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name);
                        v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime);
                        v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/BusBattle");
                        uri = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                        if (uri == null) throw new IllegalStateException("no uri");
                        try (java.io.OutputStream o = getContentResolver().openOutputStream(uri)) { if (o == null) throw new IllegalStateException("no stream"); o.write(text.getBytes(java.nio.charset.StandardCharsets.UTF_8)); }
                    }
                    final Uri u = uri;
                    ui.post(() -> {
                        if (u != null) android.widget.Toast.makeText(MainActivity.this, "Saved: Downloads › BusBattle › " + name, android.widget.Toast.LENGTH_LONG).show();
                        if (!share && u != null) return;
                        Intent i = new Intent(Intent.ACTION_SEND);
                        if (u != null) i.setType(mime).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        else i.setType("text/plain").putExtra(Intent.EXTRA_TEXT, text.length() > 300000 ? text.substring(0, 300000) : text);
                        i.putExtra(Intent.EXTRA_SUBJECT, name);
                        try { startActivity(Intent.createChooser(i, name)); } catch (Exception ignored) {}
                    });
                } catch (Exception e) {
                    ui.post(() -> android.widget.Toast.makeText(MainActivity.this, "Could not save: " + e.getMessage(), android.widget.Toast.LENGTH_LONG).show());
                }
            }, "savetext").start();
        }

        /** "tiktok" or "youtube": the page adapts its labels and scoring. */
        /** Floating stars over any app: on=true shows them (asks Android for the "display over other apps" permission the first time). */
        @JavascriptInterface public String floatShow(final boolean on, final String opts) {
            if (on && !FloatOverlay.allowed(MainActivity.this)) {
                prefs.edit().putString("float_opts", opts == null ? "{}" : opts).putBoolean("float_want", true).apply();
                ui.post(() -> {
                    try { startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))); }
                    catch (Exception e) { try { startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION)); } catch (Exception ignored) {} }
                });
                return "noperm";
            }
            prefs.edit().putString("float_opts", opts == null ? "{}" : opts).putBoolean("float_want", on).apply();
            ui.post(() -> { if (on) FloatOverlay.get(MainActivity.this).show(opts); else FloatOverlay.get(MainActivity.this).hide(); });
            return on ? "on" : "off";
        }
        @JavascriptInterface public boolean hasBusyAudio() { return busyFile().exists(); }
        @JavascriptInterface public void busyAudio(final boolean on, final double vol, final double atSec) { ui.post(() -> MainActivity.this.busyAudio(on, (float) vol, (float) atSec)); }   // the outer method: a bare call would pick this bridge method itself
        @JavascriptInterface public void busyDelete() { ui.post(() -> { stopBusyAudio(); //noinspection ResultOfMethodCallIgnored
            busyFile().delete(); }); }
        /** Painter game: a short sound effect from assets/sfx (never pauses Spotify), and the painter's spoken line. */
        @JavascriptInterface public void sfx(final String name, final double vol, final double rate) { MainActivity.this.sfx().play(String.valueOf(name), (float) vol, (float) rate); }
        @JavascriptInterface public void sfxLoad(final String names) { MainActivity.this.sfx().preload(String.valueOf(names)); }
        @JavascriptInterface public void say(final String text, final String lang) { ui.post(() -> MainActivity.this.sfx().say(text, lang)); }
        /** The maths announcer (Spanish voice): pitch, speed and volume of its own. */
        @JavascriptInterface public void announce(final String text, final String lang, final double pitch, final double rate, final double vol) {
            ui.post(() -> MainActivity.this.sfx().announce(text, lang, (float) pitch, (float) rate, (float) vol));
        }
        /** The host's own music: pick an MP3 (or any audio file) from the phone; the page hears back through __busMusic. */
        @JavascriptInterface public void pickMusic() {
            ui.post(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*");
                try { startActivityForResult(i, REQ_MUSIC); } catch (Exception e) { log("No file picker: " + e.getMessage()); }
            });
        }
        @JavascriptInterface public String myMusic() { return Music.customFile(MainActivity.this).exists() ? prefs.getString("myMusicName", "MP3") : ""; }
        @JavascriptInterface public void forgetMusic() {
            prefs.edit().remove("myMusicName").apply();
            ui.post(() -> { if (bgm != null) bgm.reload(); });
            //noinspection ResultOfMethodCallIgnored
            Music.customFile(MainActivity.this).delete();
        }
        @JavascriptInterface public void hush() { Neural.stop(); ui.post(() -> MainActivity.this.sfx().stopTalking()); }
        /* ✨ the natural voice (Neural.java, VoiceService.java): it makes the sound of any sentence on the phone itself. The page
           hears back through __nat: its state, when a line starts to sound and how long it lasts, when it ends, errors */
        @JavascriptInterface public String natState() {
            Neural.listen(json -> js("window.__nat&&window.__nat(" + safe(json) + ")"));
            return Neural.state(MainActivity.this);
        }
        /** download its files (once, 125 MB, only when the host asks), then start it */
        @JavascriptInterface public void natGet(String lang, String voice) { Neural.get(MainActivity.this, lang, voice); }
        @JavascriptInterface public void natLoad(String lang, String voice) { Neural.load(MainActivity.this, lang, voice); }
        @JavascriptInterface public void natDel() { Neural.remove(MainActivity.this); }
        @JavascriptInterface public void natSay(int id, String text, String lang, String voice, double speed, double vol) { Neural.say(id, text, lang, voice, (float) speed, (float) vol); }
        @JavascriptInterface public void natPrep(String text, String lang, String voice, double speed) { Neural.prep(text, lang, voice, (float) speed); }
        @JavascriptInterface public void floatTest() { ui.post(() -> FloatOverlay.get(MainActivity.this).test()); }
        @JavascriptInterface public String floatState() {
            if (FloatOverlay.get(MainActivity.this).isShown()) return "on";
            return FloatOverlay.allowed(MainActivity.this) ? "off" : "noperm";
        }

        @JavascriptInterface public String getSource() { return YOUTUBE ? "youtube" : "tiktok"; }
        @JavascriptInterface public String edition() { return BuildConfig.FLAVOR; }
        /** Background music of the page (assets/music/NAME.ogg) at volume 0..1; "" stops it. */
        @JavascriptInterface public void bgm(final String name, final double vol) {
            ui.post(() -> {
                bgmName = name == null ? "" : name; bgmVol = (float) vol;
                if (bgm == null) bgm = new Music(MainActivity.this);
                if (!stopped) bgm.play(bgmName, bgmVol);
            });
        }

        /** Default teams and rules for this edition (assets/preset.json), or "". */
        @JavascriptInterface public String getPreset() {
            try (java.io.InputStream in = getAssets().open("preset.json")) {
                java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
                byte[] b = new byte[8192];
                int n;
                while ((n = in.read(b)) > 0) o.write(b, 0, n);
                return o.toString("UTF-8");
            } catch (Exception e) { return ""; }
        }

        /**
         * Fetches a profile picture natively and hands it to the page as a data: URL. WebGL can only use pictures
         * that are not cross-origin, and TikTok / YouTube avatar servers do not all allow that.
         */
        @JavascriptInterface public void image(final String url0, final String id) {
            if (url0 == null || !(url0.startsWith("https://") || url0.startsWith("http://") || url0.matches("tiktok-profile:[A-Za-z0-9._]{1,40}"))) return;
            new Thread(() -> {
                String url = url0;
                /* the 1080 px photo from the person's public profile page (only for people who get a cube) */
                if (url.startsWith("tiktok-profile:")) url = profilePhoto(url.substring(15));
                /* several links may come (space separated, biggest first): keep the first picture of 400 px or more, else the biggest */
                String data = "";
                int bestSide = 0;
                for (String one : url.trim().split("\\s+")) {
                    if (!(one.startsWith("https://") || one.startsWith("http://"))) continue;
                    try {
                        java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(one).openConnection();
                        c.setConnectTimeout(8000);
                        c.setReadTimeout(8000);
                        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) AppleWebKit/537.36 Chrome/129 Mobile Safari/537.36");
                        if (c.getResponseCode() == 200) {
                            String type = c.getContentType();
                            type = type != null && type.startsWith("image/") ? type.split(";")[0] : "image/jpeg";
                            try (java.io.InputStream in = c.getInputStream()) {
                                java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
                                byte[] b = new byte[16384];
                                int n;
                                while ((n = in.read(b)) > 0 && o.size() < 6_000_000) o.write(b, 0, n);
                                byte[] bytes = o.toByteArray();
                                android.graphics.BitmapFactory.Options op = new android.graphics.BitmapFactory.Options();
                                op.inJustDecodeBounds = true;
                                android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.length, op);
                                int side = Math.min(op.outWidth, op.outHeight);
                                if (side <= 0) side = 1;
                                if (side > bestSide) {
                                    bestSide = side;
                                    data = "data:" + type + ";base64," + android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP);
                                }
                            }
                        }
                        c.disconnect();
                    } catch (Exception ignored) {}
                    if (bestSide >= 400) break;
                }
                final String code = "window.__busImg&&window.__busImg(" + JSONObject.quote(id) + "," + JSONObject.quote(data) + ")";
                ui.post(() -> { if (web != null) web.evaluateJavascript(code, null); });
            }, "avatar").start();
        }

        private final java.util.Map<String, String> photoCache = new java.util.concurrent.ConcurrentHashMap<>();
        private String profilePhoto(String name) {
            String hit = photoCache.get(name);
            if (hit != null) return hit;
            String out = "";
            try {
                java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL("https://www.tiktok.com/@" + name).openConnection();
                c.setConnectTimeout(6000);
                c.setReadTimeout(6000);
                c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/129 Mobile Safari/537.36");
                c.setRequestProperty("Accept", "text/html");
                if (c.getResponseCode() == 200) {
                    StringBuilder sb = new StringBuilder();
                    try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.InputStreamReader(c.getInputStream(), "UTF-8"))) {
                        char[] b = new char[16384]; int n;
                        while ((n = r.read(b)) > 0 && sb.length() < 3_000_000) sb.append(b, 0, n);
                    }
                    StringBuilder l = new StringBuilder();
                    for (String k : new String[]{"avatarLarger", "avatarMedium"}) {
                        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"" + k + "\":\"([^\"]+)\"").matcher(sb);
                        if (m.find()) { String u = m.group(1).replace("\\u002F", "/").replace("\\/", "/").replace("\\u0026", "&"); if (u.startsWith("https://")) { if (l.length() > 0) l.append(' '); l.append(u); } }
                    }
                    out = l.toString();
                }
                c.disconnect();
            } catch (Exception ignored) {}
            if (!out.isEmpty()) photoCache.put(name, out);
            return out;
        }

        @JavascriptInterface public boolean tiktokSession() { return !prefs.getString("tts", "").isEmpty(); }
        /** How the app reads the live: page, both, guest or none (see connMode). Changing it keeps the login. */
        @JavascriptInterface public String connMode() { return MainActivity.this.connMode(); }
        @JavascriptInterface public void setConnMode(String mode) {
            if (YOUTUBE || mode == null || !mode.matches("page|both|guest|none") || mode.equals(MainActivity.this.connMode())) return;
            prefs.edit().putBoolean("tapOff", !reads(mode, "page")).putInt("guest", reads(mode, "guest") ? 1 : 2).apply();
            ui.post(() -> applyMode(false));
        }
        @JavascriptInterface public void tiktokLogin() { ui.post(MainActivity.this::tiktokLogin); }
        @JavascriptInterface public void tiktokLogout() {
            prefs.edit().remove("tts").remove("ttidc").apply();
            // only the web reader used the login: it closes, and the normal connection reads the live
            ui.post(() -> { applyMode(true); android.webkit.CookieManager.getInstance().removeAllCookies(null); log("Sesión de TikTok cerrada"); });
        }

        @JavascriptInterface public void connect(String user, String key) {
            String u = YOUTUBE ? user.trim() : TikTokLive.normalize(user), k = key == null ? "" : key.trim();
            boolean same = u.equals(prefs.getString("user", "")) && k.equals(prefs.getString("key", ""));
            prefs.edit().putString("user", u).putString("key", k).apply();
            if (same && connectAgain()) return;
            synchronized (logLines) { logLines.clear(); }
            startLive();
        }

        /** The page is listening: replay the current status and the log. */
        @JavascriptInterface public void ready() {
            pageReady = true;
            StringBuilder b = new StringBuilder("window.__bus&&window.__bus(" + safe(lastStatus) + ");");
            if (lastHost != null) b.append("window.__bus&&window.__bus(").append(safe(lastHost)).append(");");
            synchronized (logLines) {
                for (String l : logLines) b.append("window.__busLog&&window.__busLog(").append(safe(JSONObject.quote(l))).append(");");
            }
            final String code = b.toString();
            ui.post(() -> { if (web != null) web.evaluateJavascript(code, null); });
        }
    }

    // ------------------------------------------------------------ activity plumbing

    /** Ask for the display's fastest mode at the current resolution (120 Hz on phones like the Honor 400). */
    private void highRefreshRate() {
        if (Build.VERSION.SDK_INT < 23) return;
        try {
            android.view.Display d = Build.VERSION.SDK_INT >= 30 ? getDisplay() : getWindowManager().getDefaultDisplay();
            if (d == null) return;
            android.view.Display.Mode cur = d.getMode(), best = cur;
            for (android.view.Display.Mode m : d.getSupportedModes())
                if (m.getPhysicalWidth() == cur.getPhysicalWidth() && m.getPhysicalHeight() == cur.getPhysicalHeight()
                        && m.getRefreshRate() > best.getRefreshRate()) best = m;
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.preferredDisplayModeId = best.getModeId();
            if (Build.VERSION.SDK_INT >= 30) lp.preferredRefreshRate = best.getRefreshRate();
            getWindow().setAttributes(lp);
        } catch (Exception ignored) {}
    }

    private void immersive() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_MUSIC) {
            Uri mu = res == RESULT_OK && data != null ? data.getData() : null;
            if (mu != null) copyMusic(mu); else js("window.__busMusic&&window.__busMusic(\"cancel\",\"\")");
            return;
        }
        if (req == REQ_LIVE) {
            if (res == RESULT_OK && data != null) LiveService.start(this, res, data, liveKey, liveQ, liveAudio);
            else js("window.__bus&&window.__bus(" + safe("{\"type\":\"golive\",\"state\":\"off\",\"text\":\"Screen sharing was not allowed\"}") + ")");
            return;
        }
        if (req != PICK_FILE || fileCallback == null) return;
        Uri u = res == RESULT_OK && data != null ? data.getData() : null;
        if (u != null && pickingVideo) copyBusyVideo(u);
        fileCallback.onReceiveValue(u == null ? null : new Uri[]{u});
        fileCallback = null;
    }

    /** The host's MP3 for the game music: copied once into the app's files, so it plays even offline and after a restart. */
    private void copyMusic(final Uri u) {
        String nm = "MP3";
        try (android.database.Cursor c = getContentResolver().query(u, new String[]{android.provider.OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) nm = c.getString(0);
        } catch (Exception ignored) {}
        final String name = nm;
        new Thread(() -> {
            java.io.File dst = Music.customFile(this), tmp = new java.io.File(getFilesDir(), "custom_music.part");
            try (java.io.InputStream in = getContentResolver().openInputStream(u); java.io.OutputStream out = new java.io.FileOutputStream(tmp)) {
                byte[] buf = new byte[65536]; int n;
                while (in != null && (n = in.read(buf)) > 0) out.write(buf, 0, n);
            } catch (Exception e) { tmp.delete(); js("window.__busMusic&&window.__busMusic(\"error\"," + JSONObject.quote(String.valueOf(e.getMessage())) + ")"); return; }
            //noinspection ResultOfMethodCallIgnored
            dst.delete();
            boolean ok = tmp.renameTo(dst);
            prefs.edit().putString("myMusicName", ok ? name : "").apply();
            ui.post(() -> { if (bgm != null) bgm.reload(); });
            js("window.__busMusic&&window.__busMusic(" + (ok ? "\"ready\"" : "\"error\"") + "," + JSONObject.quote(name) + ")");
        }, "copy-music").start();
    }

    private java.io.File busyFile() { return new java.io.File(getFilesDir(), "busy_video"); }
    private void copyBusyVideo(final Uri u) {
        stopBusyAudio();
        new Thread(() -> {
            java.io.File tmp = new java.io.File(getFilesDir(), "busy_video.part");
            try (java.io.InputStream in = getContentResolver().openInputStream(u); java.io.OutputStream out = new java.io.FileOutputStream(tmp)) {
                byte[] buf = new byte[65536]; int n;
                while (in != null && (n = in.read(buf)) > 0) out.write(buf, 0, n);
            } catch (Exception e) { tmp.delete(); log("No se pudo copiar el vídeo: " + e); return; }
            //noinspection ResultOfMethodCallIgnored
            busyFile().delete();
            boolean ok = tmp.renameTo(busyFile());
            log(ok ? "Vídeo listo para sonar junto a Spotify (" + (busyFile().length() / 1024) + " KB)" : "No se pudo guardar el vídeo");
        }, "copy-video").start();
    }
    private void stopBusyAudio() {
        js("window.__busySndOff&&window.__busySndOff()");
        if (busyPlayer != null) { try { busyPlayer.stop(); } catch (Exception ignored) {} busyPlayer.release(); busyPlayer = null; }
    }
    /** Volume 0..1; 0 or off stops it. Started at the page's position so it matches the picture. No audio focus request on purpose. */
    private void busyAudio(boolean on, float vol, float atSec) {
        if (!on || vol <= 0 || !busyFile().exists()) { stopBusyAudio(); return; }
        try {
            if (busyPlayer == null) {
                busyPlayer = new android.media.MediaPlayer();
                busyPlayer.setAudioAttributes(new android.media.AudioAttributes.Builder()
                        .setUsage(android.media.AudioAttributes.USAGE_MEDIA).setContentType(android.media.AudioAttributes.CONTENT_TYPE_MOVIE).build());
                /* the media player runs in another process that cannot open the app's private files by path: hand it an open file */
                try (java.io.FileInputStream fis = new java.io.FileInputStream(busyFile())) { busyPlayer.setDataSource(fis.getFD()); }
                busyPlayer.setLooping(true);
                busyPlayer.prepare();
                busyPlayer.seekTo(Math.max(0, (int) (atSec * 1000)));
                busyPlayer.start();
            }
            busyPlayer.setVolume(vol, vol);
        } catch (Exception e) { log("Sonido del vídeo: " + e); stopBusyAudio(); }
    }

    private boolean stopped;

    /* the game's music only plays while the app is on screen */
    @Override
    protected void onStop() {
        super.onStop();
        stopped = true;
        bgAt = System.currentTimeMillis();
        log("La app pasó a segundo plano");
        /* nobody sees the game now: it waits (the question keeps its time) until the app is back on screen. And the time
           off screen does not count in the 5 min within which the reader's page list may not send a comment again */
        TikTokLive.away(true);
        if (tap != null) tap.sleep();
        js("window.__appAway&&window.__appAway(1)");
        if (bgm != null) bgm.play("", 0f);
    }

    @Override
    protected void onStart() {
        super.onStart();
        stopped = false;
        if (bgAt > 0) { log("La app volvió a la pantalla tras " + Math.round((System.currentTimeMillis() - bgAt) / 1000.0) + " s"); bgAt = 0; }
        TikTokLive.away(false);
        if (tap != null) tap.wake();
        js("window.__appAway&&window.__appAway(0)");
        if (bgm != null && !bgmName.isEmpty()) bgm.play(bgmName, bgmVol);
    }

    @Override
    protected void onPause() {
        super.onPause();
        stopBusyAudio();   // the bubble is only seen while the app is on screen
    }

    @Override
    public void onBackPressed() {
        // Close the settings sheet first; leave the app only from the game screen.
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("(function(){var s=document.getElementById('sheet');if(s&&!s.hidden){document.getElementById('close').click();return 1}return 0})()",
                v -> { if (!"1".equals(v)) MainActivity.super.onBackPressed(); });
    }

    /* back from Android's "display over other apps" screen (or a new start): bring the floating stars back if they were on */
    @Override
    protected void onResume() {
        super.onResume();
        if (prefs.getBoolean("float_want", false) && FloatOverlay.allowed(this) && !FloatOverlay.get(this).isShown())
            FloatOverlay.get(this).show(prefs.getString("float_opts", "{}"));
    }

    @Override
    protected void onDestroy() {
        try { if (netCb != null) ((android.net.ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netCb); } catch (Exception ignored) {}
        ui.removeCallbacks(flusher);
        LiveService.listener = null;
        if (isFinishing()) LiveService.stop(this);
        FloatOverlay.get(this).hide();
        stopBusyAudio();
        if (sfx != null) sfx.release();
        Neural.listen(null);
        Neural.unlink(this);   // the voice's process ends with the game
        if (bgm != null) { bgm.release(); bgm = null; }
        if (music != null) music.stop();
        if (live != null) live.stop();
        live = null;
        pageReady = false;
        if (tap != null) { tap.stop(); tap = null; }
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
