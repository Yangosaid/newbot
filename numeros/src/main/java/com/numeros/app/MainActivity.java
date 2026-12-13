package com.numeros.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicInteger;

public final class MainActivity extends Activity {
    private WebView web;
    private SharedPreferences prefs;
    private TikTokLive live;
    private WebTap tap;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private volatile boolean pageReady;
    private final ConcurrentLinkedQueue<String> queue = new ConcurrentLinkedQueue<>();
    private final AtomicInteger queued = new AtomicInteger();
    private final Runnable flush = new Runnable() {
        @Override public void run() { flushQueue(); ui.postDelayed(this, 60); }
    };

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences("numeros_live", MODE_PRIVATE);
        web = new WebView(this);
        web.setBackgroundColor(0xff080d1b);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(true);
        settings.setDefaultTextEncodingName("UTF-8");
        web.addJavascriptInterface(new Bridge(), "BusApp");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, android.webkit.WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("file".equals(u.getScheme())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("file:///android_asset/numeros.html");
        ui.postDelayed(flush, 60);
        if (!prefs.getString("user", "").isEmpty()) startLive();
    }

    private synchronized void startLive() {
        if (live != null) live.stop();
        if (tap != null) { tap.stop(); tap = null; }
        String user = TikTokLive.normalize(prefs.getString("user", ""));
        String key = prefs.getString("key", "");
        if (user.isEmpty()) { live = null; return; }
        TikTokLive tt = new TikTokLive(user, key, prefs.getString("tts", ""), prefs.getString("ttidc", ""),
                new TikTokLive.Listener() {
                    @Override public void onEvent(String json) {
                        if (json.contains("\"type\":\"status\"")) send("window.__bus&&window.__bus(" + safe(json) + ")");
                        else if (json.contains("\"type\":\"host\"")) send("window.__bus&&window.__bus(" + safe(json) + ")");
                        else {
                            if (queued.get() > 800 && json.contains("\"type\":\"like\"")) return;
                            send("window.__bus&&window.__bus(" + safe(json) + ")");
                        }
                    }
                    @Override public void onLog(String line) {
                        send("window.__busLog&&window.__busLog(" + JSONObject.quote(line) + ")");
                    }
                });
        live = tt;
        if (!prefs.getString("tts", "").isEmpty()) {
            tap = new WebTap(this, new WebTap.Sink() {
                @Override public void frame(byte[] data) { tt.feedFrame(data); }
                @Override public void chat(String nick, String text) { tt.webChat(nick, text); }
                @Override public void log(String line) { send("window.__busLog&&window.__busLog(" + JSONObject.quote(line) + ")"); }
            });
            tap.start(user);
        }
        tt.start();
    }

    private static String cookieVal(String cookies,String name) {
        if(cookies==null)return "";
        for(String part:cookies.split(";")){String p=part.trim();if(p.startsWith(name+"="))return p.substring(name.length()+1);}
        return "";
    }

    private static String safe(String json) {
        StringBuilder b = null;
        for (int i=0;i<json.length();i++) {
            char c=json.charAt(i);
            if (c<0x7f && c!=0) { if(b!=null)b.append(c); continue; }
            if(b==null){b=new StringBuilder(json.length()+32);b.append(json,0,i);}
            b.append(String.format("\\u%04x",(int)c));
        }
        return b==null?json:b.toString();
    }

    private void send(String js) {
        if (!pageReady) return;
        queue.add(js);
        queued.incrementAndGet();
    }

    private void flushQueue() {
        if (!pageReady || web == null) { queue.clear(); queued.set(0); return; }
        StringBuilder b = new StringBuilder();
        String s; int n=0;
        while(n++<300 && (s=queue.poll())!=null){b.append(s).append(';');queued.decrementAndGet();}
        if(b.length()>0) web.evaluateJavascript(b.toString(),null);
    }

    private void loginTikTok() {
        final Dialog dialog = new Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        final WebView w = new WebView(this);
        WebSettings st = w.getSettings(); st.setJavaScriptEnabled(true); st.setDomStorageEnabled(true);
        st.setUserAgentString(TikTokLive.UA);
        CookieManager cm = CookieManager.getInstance(); cm.setAcceptCookie(true); cm.setAcceptThirdPartyCookies(w,true);
        w.setWebViewClient(new WebViewClient());
        FrameLayout root = new FrameLayout(this);
        root.addView(w,new FrameLayout.LayoutParams(-1,-1));
        Button close = new Button(this); close.setText("✕");
        FrameLayout.LayoutParams cp = new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.END);
        root.addView(close,cp); dialog.setContentView(root);
        final Runnable[] poll = new Runnable[1];
        poll[0]=new Runnable(){@Override public void run(){
            if(!dialog.isShowing())return;
            String c=cm.getCookie("https://www.tiktok.com");
            String sid=cookieVal(c,"sessionid");
            if(!sid.isEmpty()){
                prefs.edit().putString("tts",sid).putString("ttidc",cookieVal(c,"tt-target-idc")).apply();
                cm.flush(); dialog.dismiss(); send("window.__loginState&&window.__loginState(true)"); startLive();
            } else ui.postDelayed(this,1000);
        }};
        close.setOnClickListener(v->dialog.dismiss());
        dialog.setOnDismissListener(d->{ui.removeCallbacks(poll[0]);w.stopLoading();w.destroy();});
        dialog.show(); w.loadUrl("https://www.tiktok.com/login"); ui.postDelayed(poll[0],1200);
    }

    @Override protected void onDestroy() {
        ui.removeCallbacks(flush);
        if(live!=null)live.stop();
        if(tap!=null)tap.stop();
        if(web!=null){web.stopLoading();web.destroy();web=null;}
        super.onDestroy();
    }

    public final class Bridge {
        @JavascriptInterface public String getUser(){return prefs.getString("user","");}
        @JavascriptInterface public String getKey(){return prefs.getString("key","");}
        @JavascriptInterface public String version(){return "1.0";}
        @JavascriptInterface public boolean tiktokSession(){return !prefs.getString("tts","").isEmpty();}
        @JavascriptInterface public void ready(){pageReady=true;}
        @JavascriptInterface public void connect(String user,String key){
            ui.post(()->{prefs.edit().putString("user",user==null?"":user.trim().replace("@",""))
                    .putString("key",key==null?"":key.trim()).apply(); startLive();});
        }
        @JavascriptInterface public void tiktokLogin(){ui.post(()->loginTikTok());}
        @JavascriptInterface public void tiktokLogout(){
            prefs.edit().remove("tts").remove("ttidc").apply();
            CookieManager.getInstance().removeAllCookies(null);
            ui.post(()->{if(tap!=null){tap.stop();tap=null;}});
        }
    }
}
