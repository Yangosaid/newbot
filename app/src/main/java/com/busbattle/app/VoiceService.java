package com.busbattle.app;

import android.app.Service;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Message;
import android.os.Messenger;
import android.os.RemoteException;

import java.io.File;
import java.io.FileWriter;
import java.io.PrintWriter;

/**
 * Process ":voice": loads the Piper engine and speaks. Kept apart from the game so that a crash of the native speech
 * engine (or the phone killing it for memory) only stops the voice: the game sees the link drop and uses the phone's
 * own voice again.
 */
public final class VoiceService extends Service {
    static final int LOAD = 1, SPEAK = 2, STOP = 3, STATE = 10;
    private Neural.Engine engine;
    private Messenger client;
    private Messenger me;

    @Override public void onCreate() {
        super.onCreate();
        final File crash = new File(getFilesDir(), "voice/crash.txt");
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            try (PrintWriter w = new PrintWriter(new FileWriter(crash))) { e.printStackTrace(w); } catch (Exception ignored) {}
            if (prev != null) prev.uncaughtException(t, e);
        });
        HandlerThread ht = new HandlerThread("voice");
        ht.start();
        me = new Messenger(new Handler(ht.getLooper()) {
            @Override public void handleMessage(Message m) {
                if (m.replyTo != null) client = m.replyTo;
                Bundle b = m.getData();
                try {
                    if (m.what == LOAD) load(b.getString("dir"));
                    else if (m.what == SPEAK && engine != null) engine.speak(b.getString("text"), b.getFloat("speed", 1f), b.getFloat("vol", 1f));
                    else if (m.what == STOP && engine != null) engine.stop();
                } catch (Throwable e) { send("error:" + e); }
            }
        });
    }

    private void load(String dir) {
        if (engine != null) { send("ready"); return; }
        send("loading");
        try {
            Neural.Engine e = (Neural.Engine) Class.forName("com.busbattle.app.PiperVoice").newInstance();
            e.init(this, new File(dir));
            engine = e;
            send("ready");
        } catch (Throwable t) { send("error:" + t); }
    }

    private void send(String st) {
        if (client == null) return;
        Message m = Message.obtain(null, STATE);
        Bundle b = new Bundle(); b.putString("st", st); m.setData(b);
        try { client.send(m); } catch (RemoteException ignored) {}
    }

    @Override public IBinder onBind(Intent i) { return me.getBinder(); }
}
