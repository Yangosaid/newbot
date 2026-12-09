package com.yango.cita;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.app.AlertDialog;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;

/** The screen: settings, status and log (assets/index.html), and the hunter's browser when the user wants to see it. */
public class MainActivity extends Activity {
    static volatile Activity current;
    private WebView web;
    private FrameLayout site;
    private Hunter hunter;
    private int sitePct;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        current = this;
        hunter = Hunter.get(this);
        hunter.browser();
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0f1218"));
        site = new FrameLayout(this);
        site.setVisibility(View.GONE);
        root.addView(site, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 0));
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        web.setBackgroundColor(Color.parseColor("#0f1218"));
        web.addJavascriptInterface(new Bridge(), "Android");
        // Without a WebChromeClient, window.confirm()/alert() in the UI page are silently answered "false": show real dialogs.
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsConfirm(WebView v, String url, String msg, JsResult res) {
                new AlertDialog.Builder(MainActivity.this).setMessage(msg).setPositiveButton("نعم", (d, w) -> res.confirm())
                        .setNegativeButton("إلغاء", (d, w) -> res.cancel()).setOnCancelListener(d -> res.cancel()).show();
                return true;
            }
            @Override public boolean onJsAlert(WebView v, String url, String msg, JsResult res) {
                new AlertDialog.Builder(MainActivity.this).setMessage(msg).setPositiveButton("حسناً", (d, w) -> res.confirm()).setOnCancelListener(d -> res.confirm()).show();
                return true;
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);
        web.loadUrl("file:///android_asset/index.html");
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        Hunter.listener = () -> web.evaluateJavascript("window.__state&&__state()", null);
        if (hunter.on()) HuntService.start(this, null);   // make sure the service runs (armed, waiting for alerts)
    }

    @Override protected void onResume() { super.onResume(); current = this; web.evaluateJavascript("window.__state&&__state()", null); }
    @Override protected void onDestroy() {
        showSite(0);
        if (current == this) current = null;
        Hunter.listener = null;
        super.onDestroy();
    }
    @Override public void onBackPressed() {
        if (sitePct > 0) { showSite(0); web.evaluateJavascript("window.__state&&__state()", null); return; }
        super.onBackPressed();   // the hunt continues in the background
    }
    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == Browser.FILE_PICK) hunter.browser().onFileResult(res, data);
    }

    /** Puts the hunter's WebView on screen (pct of the height) or takes it back off-screen. */
    private void showSite(int pct) {
        WebView v = hunter.browser().view;
        sitePct = pct;
        if (pct > 0) {
            if (v.getParent() != site) {
                if (v.getParent() != null) ((ViewGroup) v.getParent()).removeView(v);
                hunter.ctx.setBaseContext(this);          // dialogs and <select> lists need the activity
                site.addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            }
            LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams) site.getLayoutParams(); lp.weight = pct; site.setLayoutParams(lp);
            LinearLayout.LayoutParams lw = (LinearLayout.LayoutParams) web.getLayoutParams(); lw.weight = Math.max(1, 100 - pct); web.setLayoutParams(lw);
            site.setVisibility(View.VISIBLE);
        } else {
            if (v.getParent() == site) { site.removeView(v); hunter.ctx.setBaseContext(getApplicationContext()); hunter.sizeOffscreen(); }
            site.setVisibility(View.GONE);
        }
    }

    final class Bridge {
        @JavascriptInterface public String state() { return hunter.state(); }
        @JavascriptInterface public void saveCfg(String json) { hunter.p.edit().putString("cfg", json).apply(); }
        @JavascriptInterface public void saveProfile(String json) { hunter.saveProfile(json); }
        @JavascriptInterface public String loadProfile() { return hunter.loadProfile(); }
        @JavascriptInterface public void start() { runOnUiThread(hunter::start); }
        @JavascriptInterface public void stop() { runOnUiThread(hunter::stopPressed); }
        @JavascriptInterface public void captchaDone() { runOnUiThread(hunter::captchaDone); }
        @JavascriptInterface public void sendCode(String c) { runOnUiThread(() -> hunter.sendCode(c)); }
        @JavascriptInterface public void clearLog() { hunter.p.edit().remove("log").apply(); }
        /** Writes the redacted diagnostic report and opens the share sheet (WhatsApp/Telegram/mail/save). A copy goes to Downloads. */
        @JavascriptInterface public String exportLog() {
            try {
                java.io.File f = hunter.diag.export(hunter);
                Uri u = androidx.core.content.FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_STREAM, u)
                        .putExtra(Intent.EXTRA_SUBJECT, f.getName()).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> { try { startActivity(Intent.createChooser(i, "📤 تصدير السجل")); } catch (Exception ignored) {} });
                return f.getName();
            } catch (Exception e) { hunter.log("❌ تعذّر تصدير السجل: " + e, "err"); return ""; }
        }
        @JavascriptInterface public void showSite(int pct) { runOnUiThread(() -> MainActivity.this.showSite(pct)); }
        @JavascriptInterface public void openSite() { runOnUiThread(() -> { MainActivity.this.showSite(60); if (!hunter.on()) hunter.browser().go(Hunter.START); }); }
        @JavascriptInterface public void siteBack() { hunter.browser().back(); }
        @JavascriptInterface public String certAlias() { return getSharedPreferences("browser", MODE_PRIVATE).getString("alias", ""); }
        @JavascriptInterface public void pickCert() { hunter.browser().pickCert(); }
        @JavascriptInterface public void forgetCert() { hunter.browser().forgetCert(); }
        @JavascriptInterface public void installCert() {
            runOnUiThread(() -> { try { startActivity(android.security.KeyChain.createInstallIntent()); } catch (Exception e) { startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS)); } });
        }
        @JavascriptInterface public boolean batteryOk() { return ((PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName()); }
        @JavascriptInterface public void requestBattery() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); }
                catch (Exception e) { try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) {} }
            });
        }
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
        @JavascriptInterface public void share(String text) {
            runOnUiThread(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)));
        }
        @JavascriptInterface public boolean notifAccess() {
            try {
                String enabled = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
                if (enabled == null || enabled.isEmpty()) return false;
                String me = getPackageName() + "/" + AlertListener.class.getName();
                return enabled.contains(me);
            } catch (Exception e) { return false; }
        }
        @JavascriptInterface public void openNotifSettings() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); }
                catch (Exception e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
            });
        }
        @JavascriptInterface public String triggerToken() { return TriggerReceiver.token(MainActivity.this); }
        @JavascriptInterface public String resetTriggerToken() { return TriggerReceiver.reset(MainActivity.this); }
        @JavascriptInterface public void copy(String text) {
            runOnUiThread(() -> { try { ((android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(android.content.ClipData.newPlainText("cita", text)); } catch (Exception ignored) {} });
        }
        @JavascriptInterface public void simulateAlert() { hunter.onExternalAlert(Hunter.DEFAULT_ALERT_PACKAGE, "Extranjería Alerts (prueba)", "Cita disponible: POLICÍA-TOMA DE HUELLAS · Barcelona"); }
        @JavascriptInterface public void testAlert() { HuntService.alert(MainActivity.this, "🔔 تجربة التنبيه", "هكذا سيرنّ الهاتف عند وجود موعد."); }
    }
}
