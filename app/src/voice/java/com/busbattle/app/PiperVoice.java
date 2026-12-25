package com.busbattle.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;

import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig;

import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/** Piper voice through sherpa-onnx: each sentence is played as soon as it is made, so the first words come quickly. */
final class PiperVoice implements Neural.Engine {
    private OfflineTts tts;
    private AudioTrack track;
    private int rate;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AtomicInteger gen = new AtomicInteger();

    @Override public void init(Context c, File dir) {
        OfflineTtsVitsModelConfig v = new OfflineTtsVitsModelConfig();
        v.setModel(new File(dir, "model.onnx").getAbsolutePath());
        v.setTokens(new File(dir, "tokens.txt").getAbsolutePath());
        v.setDataDir(new File(dir, "espeak-ng-data").getAbsolutePath());
        v.setNoiseScale(0.667f); v.setNoiseScaleW(0.8f); v.setLengthScale(1f);
        OfflineTtsModelConfig m = new OfflineTtsModelConfig();
        m.setVits(v);
        m.setNumThreads(Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
        m.setProvider("cpu");
        OfflineTtsConfig cfg = new OfflineTtsConfig();
        cfg.setModel(m);
        cfg.setMaxNumSentences(1);
        cfg.setSilenceScale(0.2f);
        tts = new OfflineTts(null, cfg);
        rate = tts.sampleRate();
        int min = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT);
        track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                        .setSampleRate(rate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setBufferSizeInBytes(Math.max(min, rate * 4)).setTransferMode(AudioTrack.MODE_STREAM).build();
        tts.generate("Ready.", 0, 1f);   // warm-up: the first real line is then as fast as the rest
    }

    @Override public void speak(final String text, final float speed, final float vol) {
        final int my = gen.incrementAndGet();
        halt();
        worker.execute(() -> {
            if (my != gen.get()) return;
            try {
                track.setVolume(Math.max(0f, Math.min(1f, vol)));
                track.play();
                tts.generateWithCallback(text, 0, Math.max(0.6f, Math.min(1.6f, speed)), samples -> {
                    if (my != gen.get()) return 0;   // a newer line: stop making this one
                    track.write(samples, 0, samples.length, AudioTrack.WRITE_BLOCKING);
                    return my == gen.get() ? 1 : 0;
                });
            } catch (Exception ignored) {}
        });
    }

    private void halt() {
        try { if (track != null) { track.pause(); track.flush(); } } catch (Exception ignored) {}
    }

    @Override public void stop() { gen.incrementAndGet(); halt(); }
}
