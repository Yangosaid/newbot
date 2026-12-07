package com.yango.cita;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.security.KeyChain;
import android.webkit.ClientCertRequest;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/**
 * The website browser: a second WebView for the ICP appointment site. It answers client-certificate requests with
 * the certificate the user installed in Android (Settings > Security > Install certificate), chosen once through the
 * system KeyChain dialog, so the app never sees or stores the private key itself. Opens afirma:// links in the
 * Cliente @firma app, saves downloads (justificantes) to Downloads, and, while the agent runs, only allows the
 * domains the user approved.
 */
final class Browser {
    static final int FILE_PICK = 8;
    final WebView view;
    private final Context act;          // the hunter's context wrapper (the screen's activity while it is shown)
    private final Consumer<String> emit;
    private final SharedPreferences prefs;
    private volatile boolean lock;                       // agent running: restrict navigation to the allow list
    private final List<String> allow = new ArrayList<>();
    ValueCallback<Uri[]> fileCb;
    private final android.os.Handler ui = new android.os.Handler(android.os.Looper.getMainLooper());

    Browser(Context a, Consumer<String> emit) {
        act = a;
        this.emit = emit;
        prefs = a.getApplicationContext().getSharedPreferences("browser", Context.MODE_PRIVATE);
        view = new WebView(a);
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                boolean b = route(r.getUrl().toString());
                Diag.line("→ nav " + (r.isRedirect() ? "redirect " : "") + (b ? "(handled here) " : "") + r.getUrl());
                return b;
            }
            @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap f) { Diag.line("▶ start " + url); }
            @Override public void onPageFinished(WebView v, String url) { Diag.line("■ finished " + url + " title=\"" + v.getTitle() + "\" progress=" + v.getProgress()); ev("loaded", url); }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, android.webkit.WebResourceError e) {
                Diag.line("✖ error " + (r.isForMainFrame() ? "MAIN " : "") + e.getErrorCode() + " " + e.getDescription() + " " + r.getUrl());
                if (r.isForMainFrame()) ev("neterror", e.getErrorCode() + " " + e.getDescription());
            }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, android.webkit.WebResourceResponse e) {
                Diag.line("✖ http " + (r.isForMainFrame() ? "MAIN " : "") + e.getStatusCode() + " " + e.getReasonPhrase() + " " + r.getUrl());
                if (r.isForMainFrame()) ev("httperror", String.valueOf(e.getStatusCode()));
            }
            @Override public void onReceivedSslError(WebView v, android.webkit.SslErrorHandler h, android.net.http.SslError e) {
                Diag.line("✖ ssl primary=" + e.getPrimaryError() + " " + e.getUrl() + " cert=" + e.getCertificate());
                String host = Uri.parse(e.getUrl()).getHost();
                if (host == null || !allowed(e.getUrl())) { h.cancel(); ev("sslerror", e.getUrl()); return; }
                new Thread(() -> {     // fetch the missing intermediate certificate and verify the full chain (see ChainFix)
                    String why = ChainFix.verify(e, host);
                    ui.post(() -> {
                        if (why.isEmpty()) { h.proceed(); ev("ssl_fixed", host); }
                        else { Diag.line("✖ ssl refused " + host + ": " + why); h.cancel(); ev("sslerror", host + ": " + why); }
                    });
                }).start();
            }
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                Diag.line("💥 renderer gone crash=" + d.didCrash());
                ev("gone", "");
                return true;
            }
            @Override public void onReceivedClientCertRequest(WebView v, ClientCertRequest req) { clientCert(req); }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
                Diag.line("console " + m.messageLevel() + " " + m.message() + " @" + m.sourceId() + ":" + m.lineNumber());
                return true;
            }
            @Override public boolean onJsAlert(WebView w, String url, String msg, android.webkit.JsResult r) { ev("jsalert", msg); r.confirm(); return true; }
            @Override public boolean onJsConfirm(WebView w, String url, String msg, android.webkit.JsResult r) { Diag.line("js confirm (yes): " + msg); r.confirm(); return true; }
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                Activity a = MainActivity.current;
                if (a == null) { fileCb = null; return false; }
                try { a.startActivityForResult(p.createIntent(), FILE_PICK); } catch (Exception e) { fileCb = null; return false; }
                ev("file", "");
                return true;
            }
        });
        view.setDownloadListener((url, ua, cd, mime, len) -> {
            if (!url.startsWith("http")) { ev("download_failed", url); return; }      // blob:/data: links are generated inside the page
            String name = URLUtil.guessFileName(url, cd, mime);
            try {   // justificante PDF: to the phone's Downloads folder
                android.app.DownloadManager.Request r = new android.app.DownloadManager.Request(Uri.parse(url));
                String cookie = CookieManager.getInstance().getCookie(url);
                if (cookie != null) r.addRequestHeader("Cookie", cookie);
                r.addRequestHeader("User-Agent", ua);
                r.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalPublicDir(android.os.Environment.DIRECTORY_DOWNLOADS, name);
                ((android.app.DownloadManager) act.getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(r);
                ev("download", name);
            } catch (Exception e) { ev("download_failed", name); }
        });
    }

    private void ev(String type, String v) {
        if (!"loaded".equals(type)) Diag.line("ev " + type + " " + v);
        try { emit.accept(new JSONObject().put("t", "bx").put("ev", type).put("v", v).put("url", String.valueOf(view.getUrl())).toString()); } catch (Exception ignored) {}
    }

    boolean allowed(String url) {
        String h = Uri.parse(url).getHost();
        if (h == null) return false;
        h = h.toLowerCase();
        for (String d : allow) if (h.equals(d) || h.endsWith("." + d)) return true;
        return false;
    }

    /** true = handled here (blocked or sent to another app) */
    private boolean route(String url) {
        if (url.startsWith("http://") || url.startsWith("https://")) {
            if (lock && !allowed(url)) { ev("blocked", url); return true; }
            return false;
        }
        try {   // afirma://, intent://, mailto:, tel: ...
            Intent i = url.startsWith("intent:") ? Intent.parseUri(url, Intent.URI_INTENT_SCHEME) : new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            i.setComponent(null);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
            ev("external", url);
        } catch (Exception e) { ev("no_app", url); }
        return true;
    }

    private void clientCert(ClientCertRequest req) {
        // the certificate identifies the user: only show it to the allowed (government) sites, never to other pages
        if (!allowed("https://" + req.getHost() + "/")) { req.ignore(); ev("cert_refused", req.getHost()); return; }
        String saved = prefs.getString("alias", null);
        if (saved != null) { proceed(req, saved, true); return; }
        Activity a = MainActivity.current;
        if (a == null) { req.cancel(); ev("cert_none", ""); return; }   // nobody to ask: choose the certificate in the app first
        a.runOnUiThread(() -> KeyChain.choosePrivateKeyAlias(a, alias -> {
            if (alias == null) { req.cancel(); ev("cert_none", ""); return; }
            prefs.edit().putString("alias", alias).apply();
            proceed(req, alias, false);
        }, new String[]{"RSA", "EC"}, null, req.getHost(), req.getPort(), null));
    }

    private void proceed(ClientCertRequest req, String alias, boolean retryIfGone) {
        new Thread(() -> {
            try {
                PrivateKey key = KeyChain.getPrivateKey(act, alias);
                X509Certificate[] chain = KeyChain.getCertificateChain(act, alias);
                if (key == null || chain == null) throw new IllegalStateException();
                req.proceed(key, chain);
                ev("cert_ok", "issuer: " + chain[0].getIssuerX500Principal().getName());   // never the holder's name / NIE
            } catch (Exception e) {
                prefs.edit().remove("alias").apply();
                if (retryIfGone) clientCert(req); else { req.cancel(); ev("cert_fail", ""); }
            }
        }).start();
    }

    // ------------------------------------------------------------- calls from the UI
    void go(String url) { ui.post(() -> { if (lock && !allowed(url) && !"about:blank".equals(url)) ev("blocked", url); else view.loadUrl(url); }); }
    void back() { ui.post(() -> { if (view.canGoBack()) view.goBack(); }); }
    void reload() { ui.post(view::reload); }
    void eval(String id, String js) {
        ui.post(() -> view.evaluateJavascript(js, r -> {
            try { emit.accept(new JSONObject().put("t", "bx").put("ev", "eval").put("id", id).put("r", r).toString()); } catch (Exception ignored) {}
        }));
    }
    void setAllow(String json, boolean lock) {
        allow.clear();
        try { JSONArray a = new JSONArray(json); for (int i = 0; i < a.length(); i++) allow.add(a.getString(i).toLowerCase().trim()); } catch (Exception ignored) {}
        this.lock = lock;
    }
    String certAlias() { return prefs.getString("alias", ""); }
    /** Choose the certificate now (before any site asks), through the system dialog. */
    void pickCert() {
        Activity a = MainActivity.current;
        if (a == null) return;
        a.runOnUiThread(() -> KeyChain.choosePrivateKeyAlias(a, alias -> {
            if (alias != null) prefs.edit().putString("alias", alias).apply();
            ev(alias != null ? "cert_picked" : "cert_none", alias == null ? "" : alias);
        }, new String[]{"RSA", "EC"}, null, "icp.administracionelectronica.gob.es", 443, null));
    }
    void forgetCert() {
        prefs.edit().remove("alias").apply();
        ui.post(() -> { WebView.clearClientCertPreferences(null); CookieManager.getInstance().removeAllCookies(null); });
    }
    void onFileResult(int res, Intent data) {
        if (fileCb == null) return;
        fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
        fileCb = null;
    }
}
