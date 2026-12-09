// JNI bridge: com.sandbox.ai.Native  <->  engine.cpp
#include <android/log.h>
#include <jni.h>

#include <cstdio>
#include <string>
#include <vector>

#include "engine.h"
#include "llama.h"

#define TAG "sandbox-llm"

static std::string jstr(JNIEnv * env, jstring s) {
    if (!s) return "";
    const char * c = env->GetStringUTFChars(s, nullptr);
    std::string r(c);
    env->ReleaseStringUTFChars(s, c);
    return r;
}

static std::string jbytes(JNIEnv * env, jbyteArray a) {
    if (!a) return "";
    jsize n = env->GetArrayLength(a);
    std::string r(n, '\0');
    env->GetByteArrayRegion(a, 0, n, reinterpret_cast<jbyte *>(&r[0]));
    return r;
}

static jstring ascii(JNIEnv * env, const std::string & s) { return env->NewStringUTF(s.c_str()); }  // our JSON is ASCII-escaped

extern "C" JNIEXPORT void JNICALL Java_com_sandbox_ai_Native_init(JNIEnv *, jclass) {
    llama_log_set([](ggml_log_level level, const char * text, void *) {
        if (level >= GGML_LOG_LEVEL_WARN) __android_log_print(level >= GGML_LOG_LEVEL_ERROR ? ANDROID_LOG_ERROR : ANDROID_LOG_WARN, TAG, "%s", text);
    }, nullptr);
}

extern "C" JNIEXPORT jstring JNICALL Java_com_sandbox_ai_Native_load(JNIEnv * env, jclass, jstring path, jint n_ctx, jint n_threads) {
    return ascii(env, eng_load(jstr(env, path), n_ctx, n_threads));
}

extern "C" JNIEXPORT void JNICALL Java_com_sandbox_ai_Native_cacheDir(JNIEnv * env, jclass, jstring d) { eng_cache_dir(jstr(env, d)); }
extern "C" JNIEXPORT void JNICALL Java_com_sandbox_ai_Native_unload(JNIEnv *, jclass) { eng_unload(); }
extern "C" JNIEXPORT void JNICALL Java_com_sandbox_ai_Native_abort(JNIEnv *, jclass) { eng_abort(); }
extern "C" JNIEXPORT jstring JNICALL Java_com_sandbox_ai_Native_bench(JNIEnv * env, jclass, jint pp, jint tg) { return ascii(env, eng_bench(pp, tg)); }

// info() may contain non-ASCII model names: return bytes, decoded as UTF-8 in Java
extern "C" JNIEXPORT jbyteArray JNICALL Java_com_sandbox_ai_Native_info(JNIEnv * env, jclass) {
    std::string s = eng_info();
    jbyteArray a = env->NewByteArray((jsize) s.size());
    env->SetByteArrayRegion(a, 0, (jsize) s.size(), reinterpret_cast<const jbyte *>(s.data()));
    return a;
}

// roles: String[]; contents: byte[][] (UTF-8); f: temp, top_p, min_p, presence, repeat; i: top_k, max_tokens, thinking, seed
extern "C" JNIEXPORT jstring JNICALL Java_com_sandbox_ai_Native_generate(JNIEnv * env, jclass, jobjectArray roles, jobjectArray contents,
                                                                        jfloatArray f, jintArray i, jstring grammar, jobject cbObj) {
    std::vector<std::pair<std::string, std::string>> msgs;
    jsize n = env->GetArrayLength(roles);
    for (jsize k = 0; k < n; k++) {
        auto r = (jstring) env->GetObjectArrayElement(roles, k);
        auto c = (jbyteArray) env->GetObjectArrayElement(contents, k);
        msgs.push_back({jstr(env, r), jbytes(env, c)});
        env->DeleteLocalRef(r);
        env->DeleteLocalRef(c);
    }
    GenParams p;
    jfloat fv[5];
    jint iv[4];
    env->GetFloatArrayRegion(f, 0, 5, fv);
    env->GetIntArrayRegion(i, 0, 4, iv);
    p.temp = fv[0]; p.top_p = fv[1]; p.min_p = fv[2]; p.presence = fv[3]; p.repeat = fv[4];
    p.grammar = jstr(env, grammar);
    p.top_k = iv[0]; p.max_tokens = iv[1]; p.thinking = iv[2] != 0; p.seed = iv[3] < 0 ? 0xFFFFFFFFu : (unsigned) iv[3];

    jclass cls = env->GetObjectClass(cbObj);
    jmethodID mStart = env->GetMethodID(cls, "onStart", "(Z)V");
    jmethodID mProg = env->GetMethodID(cls, "onProgress", "(II)V");
    jmethodID mTok = env->GetMethodID(cls, "onToken", "([B)Z");

    GenCallbacks cb;
    cb.start = [&](bool open) { env->CallVoidMethod(cbObj, mStart, (jboolean) open); };
    cb.progress = [&](int d, int t) { env->CallVoidMethod(cbObj, mProg, d, t); };
    cb.token = [&](const std::string & s) {
        jbyteArray a = env->NewByteArray((jsize) s.size());
        env->SetByteArrayRegion(a, 0, (jsize) s.size(), reinterpret_cast<const jbyte *>(s.data()));
        jboolean go = env->CallBooleanMethod(cbObj, mTok, a);
        env->DeleteLocalRef(a);
        if (env->ExceptionCheck()) { env->ExceptionClear(); return false; }
        return (bool) go;
    };
    GenResult r = eng_generate(msgs, p, cb);
    std::string err = r.error.substr(0, 200);
    for (auto & ch : err) if (ch == '"' || ch == '\\' || (unsigned char) ch < 0x20) ch = ' ';
    char buf[512];
    snprintf(buf, sizeof buf,
             "{\"status\":%d,\"error\":\"%s\",\"stop\":\"%s\",\"n_prompt\":%d,\"n_eval\":%d,\"n_gen\":%d,\"trimmed\":%d,\"t_prompt\":%.1f,\"t_gen\":%.1f}",
             r.status, err.c_str(), r.stop.c_str(), r.n_prompt, r.n_eval, r.n_gen, r.n_trimmed_msgs, r.t_prompt_ms, r.t_gen_ms);
    std::string out(buf);
    for (auto & ch : out) if ((unsigned char) ch >= 0x80) ch = '?';
    return ascii(env, out);
}
