package com.sandbox.ai;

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
 * The agent's browser: a second WebView for the government websites. It answers client-certificate requests with
 * the certificate the user installed in Android (Settings > Security > Install certificate), chosen once through the
 * system KeyChain dialog, so the app never sees or stores the private key itself. Opens afirma:// links in the
 * Cliente @firma app, saves downloads (justificantes) to Downloads, and, while the agent runs, only allows the
 * domains the user approved.
 */
final class Browser {
    static final int FILE_PICK = 8;
    final WebView view;
    private final Activity act;
    private final Consumer<String> emit;
    private final SharedPreferences prefs;
    private volatile boolean lock;                       // agent running: restrict navigation to the allow list
    private final List<String> allow = new ArrayList<>();
    ValueCallback<Uri[]> fileCb;

    Browser(Activity a, Consumer<String> emit) {
        act = a;
        this.emit = emit;
        prefs = a.getSharedPreferences("browser", Context.MODE_PRIVATE);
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
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return route(r.getUrl().toString()); }
            @Override public void onPageFinished(WebView v, String url) { ev("loaded", url); }
            @Override public void onReceivedClientCertRequest(WebView v, ClientCertRequest req) { clientCert(req); }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try { act.startActivityForResult(p.createIntent(), FILE_PICK); } catch (Exception e) { fileCb = null; return false; }
                ev("file", "");
                return true;
            }
        });
        view.setDownloadListener((url, ua, cd, mime, len) -> {
            if (!url.startsWith("http")) { ev("download_failed", url); return; }      // blob:/data: links are generated inside the page
            String name = URLUtil.guessFileName(url, cd, mime);
            String cookie = CookieManager.getInstance().getCookie(url);
            String h = "User-Agent: " + ua + "\n" + (cookie != null ? "Cookie: " + cookie + "\n" : "") + "Referer: " + view.getUrl();
            Core.get(act).download(url, name, name.endsWith(".gguf") ? "model" : "file", h);
            ev("download", name);
        });
    }

    private void ev(String type, String v) {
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
        act.runOnUiThread(() -> KeyChain.choosePrivateKeyAlias(act, alias -> {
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
                ev("cert_ok", chain[0].getSubjectX500Principal().getName());
            } catch (Exception e) {
                prefs.edit().remove("alias").apply();
                if (retryIfGone) clientCert(req); else { req.cancel(); ev("cert_fail", ""); }
            }
        }).start();
    }

    // ------------------------------------------------------------- calls from the UI
    void go(String url) { act.runOnUiThread(() -> { if (lock && !allowed(url)) ev("blocked", url); else view.loadUrl(url); }); }
    void back() { act.runOnUiThread(() -> { if (view.canGoBack()) view.goBack(); }); }
    void reload() { act.runOnUiThread(view::reload); }
    void eval(String id, String js) {
        act.runOnUiThread(() -> view.evaluateJavascript(js, r -> {
            try { emit.accept(new JSONObject().put("t", "bx").put("ev", "eval").put("id", id).put("r", r).toString()); } catch (Exception ignored) {}
        }));
    }
    void setAllow(String json, boolean lock) {
        allow.clear();
        try { JSONArray a = new JSONArray(json); for (int i = 0; i < a.length(); i++) allow.add(a.getString(i).toLowerCase().trim()); } catch (Exception ignored) {}
        this.lock = lock;
    }
    String certAlias() { return prefs.getString("alias", ""); }
    void forgetCert() {
        prefs.edit().remove("alias").apply();
        act.runOnUiThread(() -> { WebView.clearClientCertPreferences(null); CookieManager.getInstance().removeAllCookies(null); });
    }
    void onFileResult(int res, Intent data) {
        if (fileCb == null) return;
        fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
        fileCb = null;
    }
}
