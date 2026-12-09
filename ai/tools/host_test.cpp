// Desktop test of engine.cpp: multi-turn chat, prompt cache reuse, thinking on/off, abort, bench.
// Build: see ai/tools/host_test.sh
#include "../src/main/cpp/engine.h"
#include <cstdio>
#include <cstdlib>

static std::string run(std::vector<std::pair<std::string, std::string>> & msgs, GenParams p, int stop_after = -1) {
    GenCallbacks cb;
    std::string out;
    int n = 0;
    cb.start = [](bool open) { printf("[think-open=%d] ", open); };
    cb.progress = [](int d, int t) { if (d == t) printf("[prompt %d] ", t); };
    cb.token = [&](const std::string & s) { out += s; fputs(s.c_str(), stdout); fflush(stdout); return stop_after < 0 || ++n < stop_after; };
    GenResult r = eng_generate(msgs, p, cb);
    printf("\n-- status=%d err=%s stop=%s prompt=%d eval=%d gen=%d trimmed=%d pp=%.1f t/s tg=%.1f t/s\n\n", r.status, r.error.c_str(),
           r.stop.c_str(), r.n_prompt, r.n_eval, r.n_gen, r.n_trimmed_msgs, r.n_eval * 1000.0 / (r.t_prompt_ms + 1e-9),
           r.n_gen * 1000.0 / (r.t_gen_ms + 1e-9));
    // what the UI stores: the answer after </think>
    size_t k = out.rfind("</think>");
    std::string content = k == std::string::npos ? out : out.substr(k + 8);
    while (!content.empty() && (content[0] == '\n' || content[0] == ' ')) content.erase(0, 1);
    msgs.push_back({"assistant", content});
    return content;
}

int main(int argc, char ** argv) {
    if (argc < 2) { fprintf(stderr, "usage: %s model.gguf\n", argv[0]); return 1; }
    std::string err = eng_load(argv[1], 4096, 4);
    if (!err.empty()) { printf("load error %s\n", err.c_str()); return 1; }
    printf("%s\n", eng_info().c_str());
    GenParams p;
    p.max_tokens = getenv("MAXTOK") ? atoi(getenv("MAXTOK")) : 120;
    std::vector<std::pair<std::string, std::string>> msgs = {{"system", "أنت مساعد مفيد. أجب باختصار."}};
    msgs.push_back({"user", "ما عاصمة هولندا؟"});
    run(msgs, p);
    msgs.push_back({"user", "وكم عدد سكانها تقريبا؟"});
    run(msgs, p);                                   // expect eval << prompt (cache reuse)
    msgs.push_back({"user", "Write one short sentence in English about it."});
    run(msgs, p);
    // regenerate the last answer: drop it and ask again (prefix differs -> recompute or seq_rm)
    msgs.pop_back();
    run(msgs, p);
    // thinking mode
    msgs.push_back({"user", "What is 17*23? Think briefly."});
    GenParams t = p; t.thinking = true; t.temp = 0.6f; t.top_p = 0.95f; t.max_tokens = 300;
    run(msgs, t);
    // abort after 5 tokens then continue
    msgs.push_back({"user", "Count from 1 to 50."});
    run(msgs, p, 5);
    msgs.push_back({"user", "شكرا"});
    run(msgs, p);
    printf("bench %s\n", eng_bench(128, 32).c_str());
    // context overflow: tiny context forces trimming
    eng_load(argv[1], 512, 4);
    std::vector<std::pair<std::string, std::string>> big = {{"system", "Be brief."}};
    for (int i = 0; i < 12; i++) { big.push_back({"user", "Tell me a fact number " + std::to_string(i) + " about the sea, in one long sentence please."}); big.push_back({"assistant", "The sea covers most of the planet and contains a great deal of salt water and many living creatures of every size."}); }
    big.push_back({"user", "Last question: what colour is the sky?"});
    p.max_tokens = 30;
    run(big, p);
    eng_unload();
    return 0;
}
