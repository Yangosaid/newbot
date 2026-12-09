// Small chat engine over llama.cpp, independent of JNI so it can be tested on a desktop (see ai/tools/host_test.cpp).
#pragma once
#include <functional>
#include <string>
#include <utility>
#include <vector>

struct GenParams {
    bool     thinking   = false;
    float    temp       = 0.7f;
    float    top_p      = 0.8f;
    int      top_k      = 20;
    float    min_p      = 0.0f;
    float    presence   = 1.5f;   // Qwen3.5 model card recommends presence_penalty 1.5 for small quantized models
    float    repeat     = 1.0f;
    int      max_tokens = 2048;
    unsigned seed       = 0xFFFFFFFF;
    std::string grammar;          // optional GBNF: constrains the output (the web agent's JSON actions)
};

struct GenCallbacks {
    std::function<void(bool thinking_open)>       start;     // after the prompt is ready; true = output starts inside <think>
    std::function<void(int done, int total)>      progress;  // prompt processing progress, in tokens
    std::function<bool(const std::string & text)> token;     // complete UTF-8 text; return false to stop
};

struct GenResult {
    int         status = 0;      // 0 ok, otherwise error
    std::string error;
    std::string stop;            // eog | max | ctx | abort | stopword | error
    int         n_prompt = 0;    // tokens of the full prompt
    int         n_eval   = 0;    // prompt tokens actually computed (the rest came from the cache)
    int         n_gen    = 0;
    int         n_trimmed_msgs = 0; // oldest messages dropped to fit the context
    double      t_prompt_ms = 0, t_gen_ms = 0;
};

// messages: (role, content) with role system|user|assistant; the last one must be a user message
std::string eng_load(const std::string & path, int n_ctx, int n_threads); // "" on success, else error text
void        eng_unload();
bool        eng_loaded();
GenResult   eng_generate(const std::vector<std::pair<std::string, std::string>> & msgs, const GenParams & p, GenCallbacks & cb);
void        eng_abort();
std::string eng_bench(int pp, int tg);   // JSON {pp,tg} tokens per second
std::string eng_info();                  // JSON with model and system information
void        eng_cache_dir(const std::string & dir);  // where the system-prompt snapshot is saved between runs
