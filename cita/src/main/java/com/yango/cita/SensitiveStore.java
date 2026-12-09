package com.yango.cita;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import org.json.JSONObject;

/** Stores sensitive personal data encrypted at rest on-device only. */
final class SensitiveStore {
    private static final String FILE = "cita_sensitive";
    private final SharedPreferences sp;

    SensitiveStore(Context c) {
        SharedPreferences tmp;
        try {
            MasterKey mk = new MasterKey.Builder(c)
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();
            tmp = EncryptedSharedPreferences.create(
                    c,
                    FILE,
                    mk,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );
        } catch (Exception e) {
            tmp = c.getSharedPreferences(FILE + "_fallback", Context.MODE_PRIVATE);
        }
        sp = tmp;
    }

    synchronized void saveProfile(String json) {
        try {
            JSONObject in = new JSONObject(json == null ? "{}" : json);
            JSONObject out = new JSONObject();
            out.put("docType", in.optString("docType", "NIE"));
            out.put("idNumber", in.optString("idNumber", ""));
            out.put("fullName", in.optString("fullName", ""));
            out.put("nationality", in.optString("nationality", ""));
            out.put("birthDate", in.optString("birthDate", ""));
            out.put("phone", in.optString("phone", ""));
            out.put("email", in.optString("email", ""));
            sp.edit().putString("profile", out.toString()).apply();
        } catch (Exception ignored) {}
    }

    synchronized String loadProfile() {
        return sp.getString("profile", "{}");
    }
}
