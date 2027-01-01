package com.busbattle.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayInputStream;
import java.util.Collections;

/**
 * Reads the live through TikTok's own web page, opened hidden behind the game with the host's login (a switch in the math
 * page's Settings turns it off; TikTok refuses a login on the signed guest connection: "illegal secret key"). A small script
 * in the page copies the frames of the page's live socket to the app, which reads them with the same decoder as the guest
 * connection (messages seen twice are dropped by id). The video is blocked so the page costs almost no data.
 * What it adds to the guest connection, counted in the host's lives of 28 to 30 Dec 2026: 832 of 35,654 comments (2 in 100),
 * no gift (all 11 came by the guest connection too) and TikTok's messages to the host, such as the restriction notice.
 * Since build 297 it can also read the live alone, with no guest connection ({@code alone}): in the 57 lives of 21 Dec 2026 to
 * 1 Jan 2027 it brought every gift the guest brought, and in all but one (29 Dec 00:49) nearly every comment.
 */
final class WebTap {
    interface Sink {
        void frame(byte[] data);
        void chat(String nick, String text);
        /** How TikTok's page is doing: "load" it is loaded (again), "open" it opened the live's channel, "shut" that channel
            closed, "none" it has shown no live for 25 s, "err" the page did not load. */
        void page(String how);
        void log(String line);
    }

    /* Runs before the page's own scripts: wraps WebSocket so every frame of the live socket is copied to the app.
       If no socket frames come (TikTok changed how the page connects), the chat list on the page is read instead. */
    static final String HOOK = "(function(){if(window.__busTap)return;window.__busTap=1;var O=window.WebSocket,lastWs=0;"
            /* only the host's own live counts: when a live ends TikTok's page may go on to somebody else's */
            + "var P='',M=true;function mine(){try{var p=String(window.top.location.pathname);if(p!==P){P=p;M=BusTap.mine(p)}return M}catch(e){return true}}"
            + "function send(b){try{if(!mine())return;var u=new Uint8Array(b),s='',C=32768;for(var i=0;i<u.length;i+=C)s+=String.fromCharCode.apply(null,u.subarray(i,i+C));lastWs=Date.now();BusTap.frame(btoa(s))}catch(e){}}"
            + "function W(url,p){var ws=p===undefined?new O(url):new O(url,p);try{if(/webcast|im\\/push/.test(String(url))){ws.binaryType='arraybuffer';"
            + "ws.addEventListener('message',function(ev){var d=ev.data;if(d instanceof ArrayBuffer)send(d);else if(d&&d.arrayBuffer)d.arrayBuffer().then(send)});"
            + "ws.addEventListener('close',function(){try{BusTap.shut()}catch(e){}});BusTap.opened(String(url).slice(0,60))}}catch(e){}return ws}"
            + "W.prototype=O.prototype;W.CONNECTING=0;W.OPEN=1;W.CLOSING=2;W.CLOSED=3;window.WebSocket=W;"
            + "function scan(n){if(!n||n.nodeType!==1||Date.now()-lastWs<20000||!mine())return;var L=n.matches&&n.matches('[data-e2e=\"chat-message\"]')?[n]:n.querySelectorAll?n.querySelectorAll('[data-e2e=\"chat-message\"]'):[];"
            + "for(var i=0;i<L.length;i++){var el=L[i],o=el.querySelector('[data-e2e=\"message-owner-name\"]'),nick=o?o.textContent.trim():'',t=(el.innerText||el.textContent||'').trim();"
            /* the comment is the last line after the name's own line: badges such as a level ("16") or a rank ("N.º 2")
               are lines of their own (28 Dec: "16 · Putra Part II · N.º 2 · 4" came as one comment) */
            + "var ls=t.split(/\\n+/).map(function(x){return x.trim()}).filter(Boolean),k=nick?ls.indexOf(nick):-1;"
            + "if(k>=0&&k<ls.length-1)t=ls[ls.length-1];else if(nick&&t.indexOf(nick)===0)t=t.slice(nick.length).replace(/^[\\s:：]+/,'');if(t)BusTap.chat(nick,t)}}"
            + "function obs(){if(!document.body){setTimeout(obs,500);return}new MutationObserver(function(m){m.forEach(function(r){for(var i=0;i<r.addedNodes.length;i++)scan(r.addedNodes[i])})}).observe(document.body,{childList:true,subtree:true})}obs();"
            /* the page's own long tasks (over 50 ms): this page runs on the same thread as the game page, so its long tasks
               freeze the game too. Only counted (BusTap.busy), never changes what the page does. Only in the top frame: the
               hook also runs in the page's frames, and the top frame already sees their long tasks */
            + "try{if(window.top===window)new PerformanceObserver(function(l){var s=0,m=0,n=0;l.getEntries().forEach(function(e){s+=e.duration;n++;if(e.duration>m)m=e.duration});BusTap.busy(Math.round(s),Math.round(m),n)}).observe({type:'longtask'})}catch(e){}"
            + "})();";

    /* what the page itself shows when it opens no live: where it ended up, its title and the first lines of its visible text
       (a question or a check over the page first, then the page; menus left out). It only reads */
    static final String SAYS = "(function(){try{var d=document,b=d.body,l=location;if(!b)return'';"
            + "var S='nav,header,footer,aside,script,style,noscript,template,[role=navigation],[role=banner]',t=[];"
            + "[d.querySelector('[role=dialog],[class*=captcha]'),d.querySelector('main'),b].forEach(function(r){if(!r)return;var w=d.createTreeWalker(r,4,null),n;"
            + "while(t.length<12&&(n=w.nextNode())){var p=n.parentElement,s=n.nodeValue.replace(/\\s+/g,' ').trim();"
            + "if(s.length<2||!p||p.closest(S)||!p.getClientRects().length||t.indexOf(s)>=0)continue;t.push(s)}});"
            + "return (l.host=='www.tiktok.com'?'':l.host)+l.pathname.replace(/@[^\\/]*/,'@…').slice(0,60)+' «'+d.title.replace(/\\s+/g,' ').trim().slice(0,80)+'» '+t.join(' · ').slice(0,240)}catch(e){return''}})()";

    private final Activity act;
    private final Sink sink;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private WebView w;
    private String user = "";
    private volatile long lastFrame, startedAt;   // lastFrame: the live's socket, not the page's comment list
    private volatile int frames, chats;
    /* this page is the only thing that reads the live (no guest connection): see quietLimit */
    private volatile boolean alone;
    private volatile boolean heard;               // it has brought this live; false again when TikTok says the live ended
    void alone(boolean on) { alone = on; }
    void ended() { heard = false; }
    /* reloads in a row after which TikTok's page still sent no socket frame. On 29 Dec (00:48) the page sent almost none
       for 49 minutes and was reloaded 33 times then, every 50 s; after 8 of the 18 reloads with measured frames the game stuttered
       for 3.7 to 6.8 s. Now each reload that brings no frame doubles the wait: 45 s, 90 s, 180 s, then every 5 min */
    private volatile int dryReloads;
    static long quietLimit(int dry) { return Math.min(300000L, 45000L << Math.min(dry, 3)); }
    /* alone and no live read yet (or it ended): the host is about to go live, nobody is watching a game that waits, and only a
       new load of the page shows that the live began. So it looks every 45 s, without doubling; every 5 min when the app is
       off screen or 20 min have passed without a live */
    static long limitOf(boolean alone, boolean heard, boolean hidden, int dry) {
        return alone && !heard ? (hidden || dry > 26 ? 300000L : 45000L) : quietLimit(dry);
    }
    private long limit(int dry) { return limitOf(alone, heard, hidden, dry); }
    private volatile boolean hidden;
    /* how long the TikTok page kept the thread (its long tasks), written in the log 60 s after each load and every 5 min */
    private final Object busyLock = new Object();
    private long busyMs, busyFrom;
    private int busyN, busyMax;
    private boolean loadReported;
    private final Runnable watchdog = new Runnable() {
        @Override public void run() {
            if (w == null) return;
            long quiet = System.currentTimeMillis() - Math.max(lastFrame, startedAt);
            if (quiet > limit(dryReloads)) {
                int n = ++dryReloads;
                if (alone && !heard) { if (n == 1) sink.log("Lector web: aún no hay directo en tu página; la miro cada 45 s"); }
                else sink.log("Lector web: sin datos de TikTok, recargando la página del directo"
                    + (n > 1 ? " (" + n + " veces seguidas; si sigue sin datos, la próxima dentro de " + limit(n) / 1000 + " s)" : ""));
                load();
            }
            long t = System.currentTimeMillis();
            if (!loadReported && t - startedAt >= 60000) { loadReported = true; reportBusy(t); }
            else if (t - busyFrom >= 300000) reportBusy(t);
            ui.postDelayed(this, 10000);
        }
    };

    private final Runnable retry = () -> load();

    /* 25 s after a load (the live's channel opens in about 10 s on the host's phone) and no live: the log keeps what TikTok's
       page says. On 1 Jan 2027 TikTok stopped finding the host's account, and nothing in the log told whether the page spoke
       of a banned account, asked for a check or a login, or only said that the live had ended */
    private volatile long openedAt;
    private String said = "";
    private final Runnable ask = () -> askPage();
    private void askPage() {
        final WebView v = w;
        if (v == null || openedAt >= startedAt) return;
        sink.page("none");
        v.evaluateJavascript(SAYS, r -> {
            String t = plain(r);
            if (w != v || openedAt >= startedAt || t.isEmpty() || t.equals(said)) return;
            said = t;
            sink.log("Lector web: la página no abrió ningún directo en 25 s. Dice: " + t);
        });
    }
    /** The text in evaluateJavascript's answer (a JSON string, or null). */
    static String plain(String json) {
        try { Object o = new org.json.JSONTokener(json).nextValue(); return o instanceof String ? ((String) o).trim() : ""; } catch (Exception e) { return ""; }
    }

    /* This page alone reads the live and its channel was closed. If TikTok's page has not opened another after 8 s, it is loaded
       again. The watchdog alone took 50 s (TapDeviceTest, build 298). Why 8: on the host's phone the channel opened 9 s after a
       load (the middle one of 87 in the records since 21 Dec), and the game waits only when nothing has come for 20 s.
       Once a minute at most: a channel that is closed again and again is left to the watchdog */
    private volatile long shutAt;
    private long goneAt;
    private final Runnable gone = () -> {
        long t = System.currentTimeMillis();
        if (!heard || hidden || openedAt > shutAt || lastFrame > shutAt || t - goneAt < 60000) return;
        goneAt = t;
        reload("el canal del directo se cerró hace 8 s y la página no abrió otro");
    };

    WebTap(Activity act, Sink sink) { this.act = act; this.sink = sink; }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    void start(String user) {
        stop();
        this.user = user;
        dryReloads = 0;
        heard = false;
        said = "";
        w = new WebView(act);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUserAgentString(TikTokLive.UA);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setBlockNetworkImage(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
        w.addJavascriptInterface(new Object() {
            @JavascriptInterface public void frame(String b64) {
                try {
                    byte[] b = Base64.decode(b64, Base64.DEFAULT);
                    lastFrame = System.currentTimeMillis();
                    dryReloads = 0;
                    heard = true;
                    if (frames++ == 0) sink.log("Lector web conectado: leyendo los comentarios con tu sesión de TikTok");
                    sink.frame(b);
                } catch (Exception ignored) {}
            }
            @JavascriptInterface public void opened(String url) { openedAt = System.currentTimeMillis(); sink.log("Lector web: la página abrió el canal del directo"); sink.page("open"); }
            @JavascriptInterface public void shut() {
                sink.page("shut");
                if (!alone || !heard || hidden) return;
                shutAt = System.currentTimeMillis();
                ui.removeCallbacks(gone);
                ui.postDelayed(gone, 8300);     // reload() leaves a page alone that brought something in the last 8 s
            }
            /** Is this path of TikTok's page the host's own live? */
            @JavascriptInterface public boolean mine(String path) {
                boolean m = isMine(path, WebTap.this.user);
                if (!m) sink.log("Lector web: la página pasó a otro directo; no se lee");
                return m;
            }
            @JavascriptInterface public void busy(int ms, int max, int n) {
                synchronized (busyLock) { busyMs += ms; busyN += n; if (max > busyMax) busyMax = max; }
            }
            @JavascriptInterface public void chat(String nick, String text) {
                /* the list is not the socket: until build 296 a comment of the list put off the reload that brings the socket
                   back (31 Dec 20:40, the app back from the background: 2 min 45 s with the list only, no taps, no gifts) */
                heard = true;
                if (chats++ == 0) sink.log("Lector web: leyendo los comentarios de la lista de la página");
                sink.chat(nick, text);
            }
        }, "BusTap");
        final boolean early = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        if (early) WebViewCompat.addDocumentStartJavaScript(w, HOOK, Collections.singleton("*"));
        w.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) { if (!early) v.evaluateJavascript(HOOK, null); }
            @Override public void onPageFinished(WebView v, String url) { v.evaluateJavascript(HOOK, null); }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, android.webkit.WebResourceError e) {
                // the page itself did not load (no internet yet): try again in a few seconds
                if (r.isForMainFrame() && w == v) { sink.log("Lector web: la página no cargó, reintento en 5 s"); sink.page("err"); ui.removeCallbacks(retry); ui.postDelayed(retry, 5000); }
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                Fake f = fake;
                if (f != null) return f.answer(u);
                // the live video and its pieces: not needed to read the comments
                if (u.matches("(?i).*\\.(flv|m3u8|ts|mp4|m4s)(\\?.*)?$") || u.contains("pull-flv") || u.contains("pull-hls") || u.contains("/stage/stream-"))
                    return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                return null;
            }
        });
        // behind the game page (index 0), at phone size, so it runs normally but is never seen
        ViewGroup root = act.findViewById(android.R.id.content);
        root.addView(w, 0, new FrameLayout.LayoutParams(720, 1280));
        load();
        ui.postDelayed(watchdog, 10000);
    }

    /** Only for the test on a real Android (TapDeviceTest), which answers in TikTok's place. Null in the app. */
    interface Fake { WebResourceResponse answer(String url); }
    static volatile Fake fake;

    /* the address says whose live the page shows: "/@name/live". Somebody else's live and TikTok's general "/live" page are not
       read. An address of any other form says nothing against it, so the frames are read: a changed address must not cost the
       host's comments */
    private static final java.util.regex.Pattern WHOSE = java.util.regex.Pattern.compile("/@([^/]+)/live(?:/|$)");
    static boolean isMine(String path, String user) {
        java.util.regex.Matcher m = WHOSE.matcher(path == null ? "" : path);
        return m.find() ? m.group(1).equalsIgnoreCase(user) : path == null || !path.matches("(/[a-zA-Z-]{2,8})?/live(/.*)?");
    }

    /** The app is back on screen: if the live's socket is silent (Android cuts the app's internet in the background), the
        page is loaded again at once, or after 15 s if it was heard just before. */
    void wake() {
        hidden = false;
        if (w == null) return;
        if (!heard) dryReloads = 0;
        final long since = System.currentTimeMillis();
        ui.removeCallbacks(look);
        if (since - lastFrame > 10000) { reload("la app volvió a la pantalla"); return; }
        lookFrom = since;
        ui.postDelayed(look, 15000);
    }
    /** The app left the screen. */
    void sleep() { hidden = true; ui.removeCallbacks(look); }
    private long lookFrom;
    private final Runnable look = () -> { if (lastFrame < lookFrom) reload("la app volvió a la pantalla y el directo sigue callado"); };

    /** Reload the page now unless it brought data in the last few seconds (called when the network comes back or the
        main connection had to reconnect). */
    void reload(String why) {
        long t = System.currentTimeMillis();
        if (w == null || t - lastFrame < 8000 || t - startedAt < 20000) return;
        sink.log("Lector web: " + why + ", recargando la página del directo");
        load();
    }

    private void load() {
        if (w == null) return;
        ui.removeCallbacks(retry);
        if (busyFrom > 0) reportBusy(System.currentTimeMillis());
        startedAt = System.currentTimeMillis();
        busyFrom = startedAt;
        loadReported = false;
        ui.removeCallbacks(ask);
        ui.postDelayed(ask, 25000);
        sink.page("load");
        w.loadUrl("https://www.tiktok.com/@" + user + "/live");
    }

    /** One line in the log: how much of the shared thread the TikTok page took since the last line (nothing if it took none). */
    private void reportBusy(long t) {
        long ms; int n, mx;
        synchronized (busyLock) { ms = busyMs; n = busyN; mx = busyMax; busyMs = 0; busyN = 0; busyMax = 0; }
        long span = Math.max(1, (t - busyFrom) / 1000);
        busyFrom = t;
        if (n > 0) sink.log("Lector web: la página de TikTok ocupó el hilo " + ms + " ms en " + n + " tareas largas (la mayor " + mx + " ms) en " + span + " s");
    }

    boolean active() { return w != null && System.currentTimeMillis() - lastFrame < 60000; }

    void stop() {
        ui.removeCallbacks(watchdog);
        ui.removeCallbacks(retry);
        ui.removeCallbacks(ask);
        ui.removeCallbacks(look);
        ui.removeCallbacks(gone);
        if (w == null) return;
        WebView v = w;
        w = null;
        ViewGroup p = (ViewGroup) v.getParent();
        if (p != null) p.removeView(v);
        v.stopLoading();
        v.destroy();
    }
}
