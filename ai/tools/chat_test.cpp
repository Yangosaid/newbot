// Desktop test of multi-turn conversations (the chat agent's tool loop).
// Usage: chat_test model.gguf script.txt — sections "### system|user|assistant" add messages, "### gen" generates and
// appends the answer (without its thinking) as an assistant message. Env: MAXTOK, THINK=1, CTX.
#include "../src/main/cpp/engine.h"
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <sstream>
int main(int argc, char ** argv) {
    if (argc < 3) return 1;
    if (getenv("CACHE")) eng_cache_dir(getenv("CACHE"));
    std::string err = eng_load(argv[1], getenv("CTX") ? atoi(getenv("CTX")) : 8192, 4);
    if (!err.empty()) { printf("load %s\n", err.c_str()); return 1; }
    std::ifstream in(argv[2]); std::string line, role, buf;
    std::vector<std::pair<std::string, std::string>> msgs;
    auto flush = [&]() {
        while (!buf.empty() && buf.back() == '\n') buf.pop_back();
        if (!role.empty() && role != "gen") msgs.push_back({role, buf});
        buf.clear();
    };
    auto gen = [&]() {
        GenParams p; p.thinking = getenv("THINK") != nullptr; p.temp = p.thinking ? 0.8f : 0.6f; p.top_p = 0.95f; p.top_k = 20; p.presence = 0;
        p.max_tokens = getenv("MAXTOK") ? atoi(getenv("MAXTOK")) : 700;
        GenCallbacks cb; std::string out;
        cb.token = [&](const std::string & s) { out += s; return true; };
        GenResult r = eng_generate(msgs, p, cb);
        printf("\n===== GEN (prompt=%d eval=%d gen=%d pp=%.1f tg=%.1f stop=%s %s)\n%s\n", r.n_prompt, r.n_eval, r.n_gen,
               r.n_eval * 1000.0 / (r.t_prompt_ms + 1e-9), r.n_gen * 1000.0 / (r.t_gen_ms + 1e-9), r.stop.c_str(), r.error.c_str(), out.c_str());
        fflush(stdout);
        size_t k = out.find("</think>");
        std::string ans = k == std::string::npos ? out : out.substr(k + 8);
        size_t t = ans.rfind("</tool_call>");
        if (t != std::string::npos) ans = ans.substr(0, t + 12);
        size_t a = ans.find_first_not_of(" \n"), b = ans.find_last_not_of(" \n");
        msgs.push_back({"assistant", a == std::string::npos ? "" : ans.substr(a, b - a + 1)});
    };
    while (std::getline(in, line)) {
        if (line.rfind("### ", 0) == 0) { flush(); role = line.substr(4); if (role == "gen") gen(); if (role == "new") { msgs.clear(); role.clear(); } continue; }
        buf += line + "\n";
    }
    flush();
}
