package com.busbattle.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.TextView;

/**
 * Floating stars over any app (the game the host plays, YouTube, anything): tappers' photos float up like bubbles and
 * every gift slides in as a card with the supporter's photo, name and gift. The window never takes touches, so the game
 * below keeps working; a small ✥ handle moves it and ⤡ resizes it. With both cards on (supporter + tappers) each card
 * is its own window with its own handles, so the host places and sizes each one separately.
 */
final class FloatOverlay {
    private static FloatOverlay inst;
    static synchronized FloatOverlay get(Context c) { if (inst == null) inst = new FloatOverlay(c.getApplicationContext()); return inst; }

    private final Context ctx;
    private final WindowManager wm;
    private final SharedPreferences prefs;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final java.util.List<Pane> panes = new java.util.ArrayList<>();
    private volatile boolean shown;
    private String opts = "{}", layout = "";
    private final Runnable flusher = new Runnable() { @Override public void run() { for (Pane p : panes) p.flush(); if (shown) ui.postDelayed(this, 80); } };

    private FloatOverlay(Context c) {
        ctx = c;
        wm = (WindowManager) c.getSystemService(Context.WINDOW_SERVICE);
        prefs = c.getSharedPreferences("bus", Context.MODE_PRIVATE);
    }

    static boolean allowed(Context c) { return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c); }
    boolean isShown() { return shown; }

    private int dp(float v) { return Math.round(v * ctx.getResources().getDisplayMetrics().density); }
    private int type() { return Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE; }

    /** "all" = bubbles and cards in one tall window; "last" / "taps" / "mix" = one card; "duo" = both cards, each its own window. */
    void show(String options) {
        if (options != null) opts = options;
        if (!allowed(ctx)) return;
        String mode = "all"; float scale = 1f;
        try { org.json.JSONObject o = new org.json.JSONObject(opts); scale = (float) o.optDouble("size", 1.0); mode = o.optString("mode", "all"); } catch (Exception ignored) {}
        String[] keys = "duo".equals(mode) ? new String[]{"last", "taps"}
                : ("last".equals(mode) || "taps".equals(mode) || "mix".equals(mode)) ? new String[]{mode} : new String[]{"all"};
        String want = android.text.TextUtils.join(",", keys);
        if (shown && want.equals(layout)) { for (Pane p : panes) p.cfg(opts); return; }
        if (shown) removeAll();
        layout = want;
        DisplayMetrics dm = ctx.getResources().getDisplayMetrics();
        int below = -1;
        for (String k : keys) {
            Pane p = new Pane(k);
            below = p.open(opts, scale, dm, below);
            panes.add(p);
        }
        shown = true;
        prefs.edit().putBoolean("float_on", true).apply();
        ui.post(flusher);
    }

    void hide() {
        if (!shown) return;
        prefs.edit().putBoolean("float_on", false).apply();
        removeAll();
    }
    private void removeAll() {
        shown = false;
        for (Pane p : panes) p.close();
        panes.clear();
        layout = "";
    }

    /** About 20 s of made-up taps and gifts, so the host can check the stars over another app without a live. */
    void test() {
        final String[] names = {"Fatima", "Carlos", "Sara", "Youssef", "Lucia", "Omar", "Maria", "Hamza"};
        final int[] coins = {1, 1, 5, 30, 1, 99, 1, 500};
        for (int i = 0; i < 60; i++) {
            final int k = i;
            ui.postDelayed(() -> {
                try {
                    org.json.JSONObject e = new org.json.JSONObject().put("user", "test" + (k % 8)).put("nick", names[k % 8]);
                    if (k % 6 == 5) e.put("type", "gift").put("gift", "Regalo").put("coins", coins[(k / 6) % 8]).put("count", 1);
                    else e.put("type", "like").put("count", 1 + (k * 7) % 15);
                    event(e.toString());
                } catch (Exception ignored) {}
            }, 600L + i * 330L);
        }
    }

    /** A live event (same JSON as the games get), sent to every card window. Taps are dropped first if a page falls behind. */
    void event(String json) {
        if (!shown) return;
        boolean gift = json.contains("\"type\":\"gift\"");
        for (Pane p : panes) p.event(json, gift);
    }

    /** One floating window: a WebView that never takes touches, a ✥ handle to move it and a ⤡ handle to resize it. */
    private final class Pane {
        final String key;
        WebView web;
        TextView handle, sizer;
        WindowManager.LayoutParams lp, hp, sp;
        volatile boolean ready;
        String paneOpts = "{}";
        final java.util.concurrent.ConcurrentLinkedQueue<String> q = new java.util.concurrent.ConcurrentLinkedQueue<>();

        Pane(String key) { this.key = key; }
        private String pk(String n) { return "all".equals(key) ? n : n + "_" + key; }

        /** The game's options, with this window's own mode (a "duo" becomes one "last" and one "taps" window). */
        private String withMode(String o) {
            if ("all".equals(key)) return o;
            try { return new org.json.JSONObject(o).put("mode", key).toString(); } catch (Exception e) { return "{\"mode\":\"" + key + "\"}"; }
        }
        void cfg(String o) { paneOpts = withMode(o); q.add("window.__floatCfg&&window.__floatCfg(" + paneOpts + ")"); }

        @SuppressLint({"SetJavaScriptEnabled", "ClickableViewAccessibility"})
        int open(String o, float scale, DisplayMetrics dm, int below) {
            paneOpts = withMode(o);
            boolean card = !"all".equals(key);
            /* card windows start as a wide strip (about the gap between a game's pictures and its letter boxes) */
            int w = card ? Math.min(dm.widthPixels - dp(16), dp(380 * scale)) : dp(210 * scale);
            int h = card ? Math.max(dp(64), Math.round(dm.heightPixels * 0.085f * scale)) : Math.min(dm.heightPixels * 2 / 3, dp(430 * scale));
            w = prefs.getInt("float_w_" + key, w);
            h = prefs.getInt("float_h_" + key, h);

            web = new WebView(ctx);
            web.setBackgroundColor(Color.TRANSPARENT);
            web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            WebSettings s = web.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setAllowFileAccess(true);
            s.setMediaPlaybackRequiresUserGesture(false);
            web.setWebViewClient(new android.webkit.WebViewClient() {
                @Override public void onPageFinished(WebView v, String url) {
                    ready = true;
                    if (MainActivity.YOUTUBE) v.evaluateJavascript("window.__floatCfg&&window.__floatCfg({yt:true})", null);
                    v.evaluateJavascript("window.__floatCfg&&window.__floatCfg(" + paneOpts + ")", null);
                }
            });
            web.loadUrl("file:///android_asset/float.html");

            int flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                    | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED;
            lp = new WindowManager.LayoutParams(w, h, type(), flags, PixelFormat.TRANSLUCENT);
            lp.gravity = Gravity.TOP | Gravity.START;
            lp.x = prefs.getInt(pk("float_x"), card ? (dm.widthPixels - w) / 2 : dm.widthPixels - w - dp(8));
            lp.y = prefs.getInt(pk("float_y"), below >= 0 ? below : dm.heightPixels / 6);
            clampPos(dm);
            if (Build.VERSION.SDK_INT >= 31) lp.alpha = 0.8f;   // Android 12+ only lets touches pass through a window up to 80% opaque
            wm.addView(web, lp);

            /* ✥: drag to move this card, double tap to hide it for a moment */
            handle = knob("✥");
            hp = knobParams();
            handle.setOnTouchListener(new View.OnTouchListener() {
                float sx, sy; int ox, oy; boolean moved; long lastUp;
                @Override public boolean onTouch(View v, MotionEvent e) {
                    switch (e.getActionMasked()) {
                        case MotionEvent.ACTION_DOWN: sx = e.getRawX(); sy = e.getRawY(); ox = lp.x; oy = lp.y; moved = false; return true;
                        case MotionEvent.ACTION_MOVE:
                            float dx = e.getRawX() - sx, dy = e.getRawY() - sy;
                            if (!moved && Math.hypot(dx, dy) < dp(6)) return true;
                            moved = true; lp.x = ox + (int) dx; lp.y = oy + (int) dy; clampPos(ctx.getResources().getDisplayMetrics());
                            try { wm.updateViewLayout(web, lp); } catch (Exception ignored) {}
                            placeKnobs(); return true;
                        case MotionEvent.ACTION_UP:
                            if (moved) { prefs.edit().putInt(pk("float_x"), lp.x).putInt(pk("float_y"), lp.y).apply(); return true; }
                            long now = System.currentTimeMillis();
                            if (now - lastUp < 350) { int vis = web.getVisibility() == View.VISIBLE ? View.INVISIBLE : View.VISIBLE; web.setVisibility(vis); sizer.setVisibility(vis); lastUp = 0; }
                            else lastUp = now;
                            return true;
                    }
                    return false;
                }
            });

            /* ⤡: drag any way to make this card wider, taller, smaller or square */
            sizer = knob("⤡");
            sp = knobParams();
            sizer.setOnTouchListener(new View.OnTouchListener() {
                float sx, sy; int ow, oh;
                @Override public boolean onTouch(View v, MotionEvent e) {
                    DisplayMetrics d = ctx.getResources().getDisplayMetrics();
                    switch (e.getActionMasked()) {
                        case MotionEvent.ACTION_DOWN: sx = e.getRawX(); sy = e.getRawY(); ow = lp.width; oh = lp.height; return true;
                        case MotionEvent.ACTION_MOVE:
                            lp.width = Math.max(dp(90), Math.min(d.widthPixels, ow + (int) (e.getRawX() - sx)));
                            lp.height = Math.max(dp(48), Math.min(d.heightPixels, oh + (int) (e.getRawY() - sy)));
                            try { wm.updateViewLayout(web, lp); } catch (Exception ignored) {}
                            placeKnobs(); return true;
                        case MotionEvent.ACTION_UP: case MotionEvent.ACTION_CANCEL:
                            clampPos(d);
                            try { wm.updateViewLayout(web, lp); } catch (Exception ignored) {}
                            placeKnobs();
                            prefs.edit().putInt("float_w_" + key, lp.width).putInt("float_h_" + key, lp.height)
                                    .putInt(pk("float_x"), lp.x).putInt(pk("float_y"), lp.y).apply();
                            return true;
                    }
                    return false;
                }
            });
            placeKnobs();
            wm.addView(handle, hp);
            wm.addView(sizer, sp);
            return lp.y + lp.height + dp(8);
        }

        private TextView knob(String text) {
            TextView t = new TextView(ctx);
            t.setText(text);
            t.setTextColor(Color.WHITE);
            t.setTextSize(13);
            t.setGravity(Gravity.CENTER);
            GradientDrawable bg = new GradientDrawable();
            bg.setShape(GradientDrawable.OVAL);
            bg.setColor(0x66140d2a);
            bg.setStroke(dp(1), 0x55ffffff);
            t.setBackground(bg);
            return t;
        }
        private WindowManager.LayoutParams knobParams() {
            WindowManager.LayoutParams p = new WindowManager.LayoutParams(dp(28), dp(28), type(),
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT);
            p.gravity = Gravity.TOP | Gravity.START;
            return p;
        }
        private void clampPos(DisplayMetrics dm) {
            lp.x = Math.max(-lp.width / 2, Math.min(dm.widthPixels - lp.width / 2, lp.x));
            lp.y = Math.max(0, Math.min(dm.heightPixels - dp(60), lp.y));
        }
        private void placeKnobs() {
            hp.x = lp.x + lp.width - dp(28); hp.y = lp.y;
            sp.x = lp.x + lp.width - dp(28); sp.y = lp.y + lp.height - dp(28);
            if (handle.isAttachedToWindow()) try { wm.updateViewLayout(handle, hp); } catch (Exception ignored) {}
            if (sizer.isAttachedToWindow()) try { wm.updateViewLayout(sizer, sp); } catch (Exception ignored) {}
        }

        void event(String json, boolean gift) {
            if (q.size() > 150 && !gift) return;
            q.add("window.__bus&&window.__bus(" + json + ")");
        }
        void flush() {
            if (!ready || web == null || q.isEmpty()) return;
            StringBuilder b = new StringBuilder();
            String c; int n = 0;
            while (n < 120 && (c = q.poll()) != null) { b.append(c).append(';'); n++; }
            web.evaluateJavascript(b.toString(), null);
        }
        void close() {
            ready = false; q.clear();
            try { wm.removeView(handle); } catch (Exception ignored) {}
            try { wm.removeView(sizer); } catch (Exception ignored) {}
            try { wm.removeView(web); } catch (Exception ignored) {}
            if (web != null) web.destroy();
            web = null;
        }
    }
}
