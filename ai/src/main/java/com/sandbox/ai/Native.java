package com.sandbox.ai;

/** JNI entry points of libsandbox.so (llama.cpp). All calls except abort() must come from one worker thread. */
final class Native {
    static { System.loadLibrary("sandbox"); init(); }

    interface Callback {
        void onStart(boolean thinkingOpen);
        void onProgress(int done, int total);
        boolean onToken(byte[] utf8);
    }

    static native void init();
    static native String load(String path, int nCtx, int nThreads);
    static native void unload();
    static native void cacheDir(String dir);
    static native void abort();
    static native String bench(int pp, int tg);
    static native byte[] info();
    static native String generate(String[] roles, byte[][] contents, float[] f, int[] i, String grammar, Callback cb);

    private Native() {}
}
