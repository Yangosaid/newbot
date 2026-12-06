package com.sandbox.ai;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final int PICK = 7;
    private WebView web;
    private Core core;
    private Core.Listener myListener;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        core = Core.get(this);
        LlmService.channels(this);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url.startsWith("http")) { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); return true; }
                return false;
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setBackgroundColor(0xFF0F1115);
        setContentView(web);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        web.loadUrl("file:///android_asset/index.html");
        myListener = json -> web.evaluateJavascript("window.__ev&&__ev(" + JSONObject.quote(json) + ")", null);
        core.listener = myListener;
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
    }

    @Override protected void onResume() {
        super.onResume();
        core.uiVisible = true;
        web.evaluateJavascript("window.__resume&&__resume()", null);
    }

    @Override protected void onPause() { core.uiVisible = false; super.onPause(); }

    @Override protected void onDestroy() {
        if (core.listener == myListener) core.listener = null;
        web.destroy();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.__back?__back():false", v -> { if (!"true".equals(v)) finish(); });
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == PICK && res == RESULT_OK && data != null && data.getData() != null) core.importUri(data.getData());
    }

    final class Bridge {
        @JavascriptInterface public String state() { return core.stateJson(); }
        @JavascriptInterface public String device() { return core.device(); }
        @JavascriptInterface public String models() { return core.models(); }
        @JavascriptInterface public String downloads() { return core.downloads(); }
        @JavascriptInterface public void download(String url, String file, String title) { core.download(url, file, title); }
        @JavascriptInterface public void cancelDownload(String file) { core.cancelDownload(file); }
        @JavascriptInterface public void deleteModel(String file) { core.deleteModel(file); }
        @JavascriptInterface public void load(String file, int ctx, int threads) { core.load(file, ctx, threads); }
        @JavascriptInterface public void unload() { core.unload(); }
        @JavascriptInterface public void generate(String req) { core.generate(req); }
        @JavascriptInterface public void stop() { core.stop(); }
        @JavascriptInterface public void ack(String msg) { core.ack(msg); }
        @JavascriptInterface public void bench() { core.bench(); }
        @JavascriptInterface public String importState() { return core.importState(); }
        @JavascriptInterface public void importModel() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(i, PICK); } catch (Exception ignored) {}
            });
        }
        @JavascriptInterface public void copy(String text) {
            ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            cm.setPrimaryClip(ClipData.newPlainText("text", text));
        }
        @JavascriptInterface public void share(String text) {
            runOnUiThread(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)));
        }
        /** Ask Android to stop limiting the app in the background (battery optimization). */
        @JavascriptInterface public void requestBattery() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) {}
                }
            });
        }
        /** Honor / Huawei "App launch" manager: set the app to "Manage manually" with all switches on. */
        @JavascriptInterface public void openAutostart() {
            runOnUiThread(() -> {
                String[][] targets = {
                    {"com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
                    {"com.hihonor.systemmanager", "com.hihonor.systemmanager.power.ui.HwPowerManagerActivity"},
                    {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
                    {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"}};
                for (String[] t : targets) {
                    try { startActivity(new Intent().setComponent(new ComponentName(t[0], t[1])).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return; }
                    catch (Exception ignored) {}
                }
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
            });
        }
        @JavascriptInterface public void appSettings() {
            runOnUiThread(() -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));
        }
    }
}
