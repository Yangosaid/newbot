package com.busbattle.app;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.SoundPool;
import android.os.Build;
import android.speech.tts.TextToSpeech;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Short sound effects (assets/sfx/*.wav) played by Android's SoundPool. SoundPool never asks for the audio focus, so
 * Spotify keeps playing underneath. The painter's voice uses the phone's text-to-speech, which only lowers the music a
 * moment while it talks.
 */
final class Sfx {
    private final Context ctx;
    private SoundPool pool;
    private final Map<String, Integer> ids = new HashMap<>();
    private final Map<Integer, Boolean> loaded = new HashMap<>();
    private TextToSpeech tts;
    private boolean ttsReady;
    private String pendingText, pendingLang;
    /* the maths announcer's voice: its own pitch, speed and volume, and the best installed Spanish voice */
    private float pitch = 1.15f, rate = 1.05f, volume = 1f;
    private String voiceFor;

    Sfx(Context c) { ctx = c.getApplicationContext(); }

    private SoundPool pool() {
        if (pool == null) {
            pool = new SoundPool.Builder().setMaxStreams(8).setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()).build();
            pool.setOnLoadCompleteListener((p, id, status) -> { synchronized (loaded) { loaded.put(id, status == 0); } });
        }
        return pool;
    }

    /** Loads the named sounds ahead of time (comma separated), so the first play isn't late. */
    synchronized void preload(String names) {
        for (String n : names.split(",")) id(n.trim());
    }

    private Integer id(String name) {
        if (name.isEmpty() || !name.matches("[a-z0-9_]+")) return null;
        Integer id = ids.get(name);
        if (id != null) return id;
        try (AssetFileDescriptor fd = ctx.getAssets().openFd("sfx/" + name + ".wav")) {
            id = pool().load(fd, 1);
            ids.put(name, id);
            return id;
        } catch (Exception e) { return null; }
    }

    synchronized void play(String name, float vol, float rate) {
        Integer id = id(name);
        if (id == null) return;
        synchronized (loaded) { if (!Boolean.TRUE.equals(loaded.get(id))) return; }   // still loading: skip rather than play late
        float v = Math.max(0f, Math.min(1f, vol));
        pool().play(id, v, v, 1, 0, Math.max(0.5f, Math.min(2f, rate)));
    }

    /** The announcer: lang "es-ES" (Spain) or "es-US" (Latin America); vol 0–1. Interrupts what it was saying. */
    synchronized void announce(String text, String lang, float p, float r, float vol) {
        pitch = p; rate = r; volume = Math.max(0f, Math.min(1f, vol));
        if ("en-ryan".equals(lang)) {
            if (Neural.ready()) { stopTalking(); Neural.speak(text, r, volume); return; }
            lang = "en-US";   // the natural voice isn't loaded (yet): the phone's English voice meanwhile
        }
        sayRaw(text, lang);
    }

    synchronized void stopTalking() { try { if (tts != null) tts.stop(); } catch (Exception ignored) {} }
    synchronized void stopAll() { stopTalking(); Neural.stop(); }

    synchronized void say(String text, String lang) {
        pitch = 1.15f; rate = 1.05f; volume = 1f;
        sayRaw(text, lang);
    }

    private void sayRaw(String text, String lang) {
        if (text == null || text.isEmpty()) return;
        if (tts == null) {
            pendingText = text; pendingLang = lang;
            tts = new TextToSpeech(ctx, status -> {
                synchronized (Sfx.this) {
                    ttsReady = status == TextToSpeech.SUCCESS;
                    if (ttsReady && pendingText != null) { speak(pendingText, pendingLang); pendingText = null; }
                }
            });
            return;
        }
        if (!ttsReady) { pendingText = text; pendingLang = lang; return; }
        speak(text, lang);
    }

    private void speak(String text, String lang) {
        try {
            Locale l = "ar".equals(lang) ? new Locale("ar") : "en".equals(lang) || "en-US".equals(lang) ? Locale.US
                    : "en-GB".equals(lang) ? Locale.UK : "es-US".equals(lang) ? new Locale("es", "US") : new Locale("es", "ES");
            if (!String.valueOf(lang).equals(voiceFor)) {
                voiceFor = String.valueOf(lang);
                if (tts.isLanguageAvailable(l) >= TextToSpeech.LANG_AVAILABLE) tts.setLanguage(l);
                bestVoice(l);
                if (Build.VERSION.SDK_INT >= 21) tts.setAudioAttributes(new android.media.AudioAttributes.Builder()
                        .setUsage(android.media.AudioAttributes.USAGE_GAME).setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build());
            }
            tts.setPitch(pitch);
            tts.setSpeechRate(rate);
            android.os.Bundle b = new android.os.Bundle();
            b.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume);
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, b, "voice");
        } catch (Exception ignored) {}
    }

    /** The clearest installed voice for the language: same country first, highest quality, no "not installed" ones. */
    private void bestVoice(Locale want) {
        if (Build.VERSION.SDK_INT < 21) return;
        try {
            android.speech.tts.Voice best = null;
            int bestScore = -1;
            for (android.speech.tts.Voice v : tts.getVoices()) {
                Locale vl = v.getLocale();
                if (vl == null || !want.getLanguage().equals(vl.getLanguage())) continue;
                if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                int score = v.getQuality() + (want.getCountry().equals(vl.getCountry()) ? 1000 : 0) + (v.isNetworkConnectionRequired() ? 0 : 50);
                if (score > bestScore) { bestScore = score; best = v; }
            }
            if (best != null) tts.setVoice(best);
        } catch (Exception ignored) {}
    }

    synchronized void release() {
        if (pool != null) { pool.release(); pool = null; ids.clear(); synchronized (loaded) { loaded.clear(); } }
        if (tts != null) { try { tts.stop(); tts.shutdown(); } catch (Exception ignored) {} tts = null; ttsReady = false; }
    }
}
