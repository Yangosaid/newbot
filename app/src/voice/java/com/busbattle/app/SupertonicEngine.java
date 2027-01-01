package com.busbattle.app;

import java.io.File;

/** The Supertonic model behind the interface of VoiceCore: a sentence in, sound of one loudness out. Never twice the same take. */
public final class SupertonicEngine implements VoiceCore.Engine {
    private final Supertonic tts;
    private long n = System.nanoTime();

    public SupertonicEngine(File dir, int threads) throws Exception { tts = new Supertonic(dir, threads); }

    @Override public synchronized float[] make(String s, String lang, String voice, float speed, int steps, VoiceCore.Stop stop) throws Exception {
        final VoiceCore.Stop st = stop;
        float[] w = tts.say(s, lang, Supertonic.voice(voice), steps, speed, ++n * 7919, st == null ? null : st::now);
        return w == null ? null : Supertonic.level(w, 0.115f);
    }

    @Override public synchronized void close() { tts.close(); }
}
