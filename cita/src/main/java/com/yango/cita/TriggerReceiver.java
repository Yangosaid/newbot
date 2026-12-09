package com.yango.cita;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import java.security.SecureRandom;

/**
 * Fallback trigger for automation apps (MacroDroid, Tasker, Automate): a broadcast
 *   action  = com.yango.cita.TRIGGER
 *   package = com.yango.cita
 *   extra   = token (string) — must equal the token shown inside the app
 * starts a booking attempt immediately, exactly like a matching notification does. The token lives only on the phone
 * (generated on first use, never leaves the device); without it the broadcast is ignored.
 */
public class TriggerReceiver extends BroadcastReceiver {
    static final String ACTION = "com.yango.cita.TRIGGER";
    private static final String KEY = "trigger_token";

    @Override public void onReceive(Context c, Intent i) {
        if (i == null || !ACTION.equals(i.getAction())) return;
        String given = i.getStringExtra("token");
        if (given == null) given = i.getStringExtra("TOKEN");
        Hunter hu = Hunter.get(c.getApplicationContext());
        String expected = c.getSharedPreferences("cita", Context.MODE_PRIVATE).getString(KEY, "");
        if (expected.isEmpty() || given == null || !constantEquals(expected, given.trim())) {
            hu.log("🔕 تم تجاهل أمر تشغيل خارجي: الرمز غير صحيح", "notif_ignored");
            return;
        }
        String src = i.getStringExtra("source");
        hu.trigger("أمر خارجي" + (src == null || src.trim().isEmpty() ? "" : " (" + src.trim() + ")"));
    }

    /** Returns the phone-local token, creating it the first time. */
    static String token(Context c) {
        SharedPreferences p = c.getSharedPreferences("cita", Context.MODE_PRIVATE);
        String t = p.getString(KEY, "");
        if (t.isEmpty()) t = reset(c);
        return t;
    }

    static String reset(Context c) {
        String alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
        SecureRandom r = new SecureRandom();
        StringBuilder sb = new StringBuilder();
        for (int k = 0; k < 24; k++) sb.append(alphabet.charAt(r.nextInt(alphabet.length())));
        c.getSharedPreferences("cita", Context.MODE_PRIVATE).edit().putString(KEY, sb.toString()).apply();
        return sb.toString();
    }

    private static boolean constantEquals(String a, String b) {
        if (a.length() != b.length()) return false;
        int d = 0;
        for (int k = 0; k < a.length(); k++) d |= a.charAt(k) ^ b.charAt(k);
        return d == 0;
    }
}
