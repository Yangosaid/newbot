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
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.webkit.ValueCallback;
import java.util.ArrayList;
import java.util.Locale;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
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
    private Browser browser;
    private LinearLayout root;
    private static final int ATTACH = 9;
    private ValueCallback<Uri[]> attachCb;
    private SpeechRecognizer sr;
    private TextToSpeech tts;
    private boolean ttsReady;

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
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (attachCb != null) attachCb.onReceiveValue(null);
                attachCb = cb;
                try { startActivityForResult(p.createIntent(), ATTACH); } catch (Exception e) { attachCb = null; return false; }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url.startsWith("http")) { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); return true; }
                return false;
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setBackgroundColor(0xFF0F1115);
        browser = new Browser(this, json -> web.evaluateJavascript("window.__ev&&__ev(" + JSONObject.quote(json) + ")", null));
        browser.view.setVisibility(View.GONE);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.addView(browser.view, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 0f));
        root.addView(web, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        web.loadUrl("file:///android_asset/index.html");
        myListener = json -> web.evaluateJavascript("window.__ev&&__ev(" + JSONObject.quote(json) + ")", null);
        core.listener = myListener;
        core.resumeDownloads();
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
    }

    @Override protected void onResume() {
        super.onResume();
        core.uiVisible = true;
        web.evaluateJavascript("window.__resume&&__resume()", null);
    }

    @Override protected void onPause() { core.uiVisible = false; super.onPause(); }

    private void js(String json) { web.evaluateJavascript("window.__ev&&__ev(" + JSONObject.quote(json) + ")", null); }

    private void listen(String lang) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 2);
            js("{\"t\":\"speech\",\"err\":\"perm\"}");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { js("{\"t\":\"speech\",\"err\":\"none\"}"); return; }
        if (sr != null) sr.destroy();
        sr = SpeechRecognizer.createSpeechRecognizer(this);
        sr.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle b) { js("{\"t\":\"speech\",\"ready\":true}"); }
            @Override public void onBeginningOfSpeech() {}
            @Override public void onRmsChanged(float v) {}
            @Override public void onBufferReceived(byte[] b) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onError(int e) { js("{\"t\":\"speech\",\"err\":\"" + e + "\"}"); }
            @Override public void onEvent(int t, Bundle b) {}
            @Override public void onPartialResults(Bundle b) { send(b, false); }
            @Override public void onResults(Bundle b) { send(b, true); }
            private void send(Bundle b, boolean fin) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r == null || r.isEmpty()) { if (fin) js("{\"t\":\"speech\",\"err\":\"empty\"}"); return; }
                try { js(new JSONObject().put("t", "speech").put("text", r.get(0)).put("final", fin).toString()); } catch (Exception ignored) {}
            }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        sr.startListening(i);
    }

    private void speak(String text, String lang) {
        if (tts == null) {
            tts = new TextToSpeech(this, st -> { ttsReady = st == TextToSpeech.SUCCESS; if (ttsReady) speak(text, lang); });
            return;
        }
        if (!ttsReady) return;
        tts.setLanguage(Locale.forLanguageTag(lang));
        tts.stop();
        // TextToSpeech has a max input length: speak in chunks
        int max = Math.max(500, TextToSpeech.getMaxSpeechInputLength() - 100);
        for (int k = 0, n = 0; k < text.length(); k += max, n++)
            tts.speak(text.substring(k, Math.min(text.length(), k + max)), n == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, "s" + n);
    }

    private void openOrShare(String kind, String name, boolean share) {
        Uri u = FilesProvider.uri(kind, name);
        String mime = FilesProvider.mime(name);
        Intent i;
        if (share) i = Intent.createChooser(new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null);
        else {
            if (mime.equals("application/vnd.android.package-archive") && Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                js("{\"t\":\"toast\",\"text\":\"اسمح للتطبيق بتثبيت التطبيقات ثم اضغط فتح مرة أخرى\"}");
                return;
            }
            i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        }
        try { startActivity(i); } catch (Exception e) { js("{\"t\":\"toast\",\"text\":\"لا يوجد تطبيق يفتح هذا النوع من الملفات\"}"); }
    }

    @Override protected void onDestroy() {
        if (sr != null) sr.destroy();
        if (tts != null) tts.shutdown();
        if (core.listener == myListener) core.listener = null;
        web.destroy();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.__back?__back():false", v -> { if (!"true".equals(v)) finish(); });
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == Browser.FILE_PICK) { browser.onFileResult(res, data); return; }
        if (req == ATTACH) { if (attachCb != null) attachCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data)); attachCb = null; return; }
        if (req == PICK && res == RESULT_OK && data != null && data.getData() != null) core.importUri(data.getData());
    }

    final class Bridge {
        @JavascriptInterface public int appVersion() {
            try { return (int) getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode(); } catch (Exception e) { return 0; }
        }
        @JavascriptInterface public String state() { return core.stateJson(); }
        @JavascriptInterface public String device() { return core.device(); }
        @JavascriptInterface public String models() { return core.models(); }
        @JavascriptInterface public String downloads() { return core.downloads(); }
        @JavascriptInterface public String download(String url, String file, String kind) { return core.download(url, file, kind, ""); }
        @JavascriptInterface public void dlAction(String id, String what) { core.dlAction(id, what); }
        @JavascriptInterface public String files() { return core.files(); }
        @JavascriptInterface public void deleteFile(String name) { core.deleteFile(name); }
        @JavascriptInterface public void http(String id, String url, String method, String headers, String body) { core.http(id, url, method, headers, body); }
        @JavascriptInterface public String readFile(String name, int max) { return core.readFile(name, max); }
        @JavascriptInterface public String writeFile(String name, String text) { return core.writeFile(name, text); }
        @JavascriptInterface public String openExternal(String url) { return startSafe(externalIntent(url)); }
        @JavascriptInterface public void alertUser(String title, String text) { LlmService.alert(MainActivity.this, title, text); }
        @JavascriptInterface public void hold(boolean on, String text) { core.hold(on, text); }
        @JavascriptInterface public void tick(String id, long ms) { core.tick(id, ms); }
        @JavascriptInterface public String alarm(int hour, int minute, String label) {
            return startSafe(new Intent(android.provider.AlarmClock.ACTION_SET_ALARM).putExtra(android.provider.AlarmClock.EXTRA_HOUR, hour)
                .putExtra(android.provider.AlarmClock.EXTRA_MINUTES, minute).putExtra(android.provider.AlarmClock.EXTRA_MESSAGE, label));
        }
        @JavascriptInterface public String timer(int seconds, String label) {
            return startSafe(new Intent(android.provider.AlarmClock.ACTION_SET_TIMER).putExtra(android.provider.AlarmClock.EXTRA_LENGTH, seconds)
                .putExtra(android.provider.AlarmClock.EXTRA_MESSAGE, label).putExtra(android.provider.AlarmClock.EXTRA_SKIP_UI, false));
        }
        @JavascriptInterface public String calendar(String title, long start, long end, String location, String notes) {
            return startSafe(new Intent(Intent.ACTION_INSERT).setData(android.provider.CalendarContract.Events.CONTENT_URI)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_BEGIN_TIME, start).putExtra(android.provider.CalendarContract.EXTRA_EVENT_END_TIME, end)
                .putExtra(android.provider.CalendarContract.Events.TITLE, title).putExtra(android.provider.CalendarContract.Events.EVENT_LOCATION, location)
                .putExtra(android.provider.CalendarContract.Events.DESCRIPTION, notes));
        }
        @JavascriptInterface public void openFile(String kind, String name) { runOnUiThread(() -> openOrShare(kind, name, false)); }
        @JavascriptInterface public void shareFile(String kind, String name) { runOnUiThread(() -> openOrShare(kind, name, true)); }
        @JavascriptInterface public void listen(String lang) { runOnUiThread(() -> listen(lang)); }
        @JavascriptInterface public void stopListen() { runOnUiThread(() -> { if (sr != null) sr.stopListening(); }); }
        @JavascriptInterface public void speak(String text, String lang) { runOnUiThread(() -> speak(text, lang)); }
        @JavascriptInterface public void stopSpeak() { runOnUiThread(() -> { if (tts != null) tts.stop(); }); }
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
        // ---------------------------------------------------------- agent browser
        /** pct = share of the screen for the website (0 hides it) */
        @JavascriptInterface public void browserMode(int pct) {
            runOnUiThread(() -> {
                LinearLayout.LayoutParams b = (LinearLayout.LayoutParams) browser.view.getLayoutParams();
                LinearLayout.LayoutParams w = (LinearLayout.LayoutParams) web.getLayoutParams();
                b.weight = pct; w.weight = Math.max(1, 100 - pct);
                browser.view.setVisibility(pct > 0 ? View.VISIBLE : View.GONE);
                browser.view.setLayoutParams(b); web.setLayoutParams(w);
            });
        }
        @JavascriptInterface public void browserGo(String url) { browser.go(url); }
        @JavascriptInterface public void browserBack() { browser.back(); }
        @JavascriptInterface public void browserReload() { browser.reload(); }
        @JavascriptInterface public void browserEval(String id, String js) { browser.eval(id, js); }
        @JavascriptInterface public void browserAllow(String json, boolean lock) { browser.setAllow(json, lock); }
        @JavascriptInterface public String certAlias() { return browser.certAlias(); }
        @JavascriptInterface public void forgetCert() { browser.forgetCert(); }
        @JavascriptInterface public void installCert() {
            runOnUiThread(() -> { try { startActivity(android.security.KeyChain.createInstallIntent()); } catch (Exception e) { startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS)); } });
        }

        @JavascriptInterface public void appSettings() {
            runOnUiThread(() -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));
        }
    }

    private Intent externalIntent(String url) {
        try {
            if (url.startsWith("intent:")) return Intent.parseUri(url, Intent.URI_INTENT_SCHEME).addCategory(Intent.CATEGORY_BROWSABLE).setComponent(null);
        } catch (Exception ignored) {}
        return new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url));
    }
    /** "" when opened, else an error text for the agent */
    private String startSafe(Intent i) {
        try { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); return ""; }
        catch (android.content.ActivityNotFoundException e) { return "no app can open this"; }
        catch (Exception e) { return String.valueOf(e.getMessage()); }
    }
}
