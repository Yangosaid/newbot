// Desktop test of the web agent prompt: one constrained step. Usage: agent_test model.gguf system.txt user.txt grammar.gbnf
#include "../src/main/cpp/engine.h"
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <sstream>
static std::string rd(const char * f) { std::ifstream i(f); std::stringstream s; s << i.rdbuf(); return s.str(); }
int main(int argc, char ** argv) {
    if (argc < 5) return 1;
    std::string err = eng_load(argv[1], 4096, 4);
    if (!err.empty()) { printf("load %s\n", err.c_str()); return 1; }
    GenParams p; p.temp = 0.2f; p.top_p = 0.9f; p.top_k = 20; p.presence = 0; p.max_tokens = getenv("MAXTOK") ? atoi(getenv("MAXTOK")) : 220; p.grammar = rd(argv[4]);
    GenCallbacks cb; std::string out;
    cb.token = [&](const std::string & s) { out += s; return true; };
    GenResult r = eng_generate({{"system", rd(argv[2])}, {"user", rd(argv[3])}}, p, cb);
    printf("%s\n-- status=%d err=%s stop=%s prompt=%d gen=%d pp=%.1f tg=%.1f\n", out.c_str(), r.status, r.error.c_str(), r.stop.c_str(), r.n_prompt, r.n_gen,
           r.n_eval * 1000.0 / (r.t_prompt_ms + 1e-9), r.n_gen * 1000.0 / (r.t_gen_ms + 1e-9));
}
