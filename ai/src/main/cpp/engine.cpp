#include "engine.h"

#include "chat.h"
#include "common.h"
#include "llama.h"
#include "sampling.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <functional>
#include <mutex>
#include <sstream>

using Msgs = std::vector<std::pair<std::string, std::string>>;

static llama_model *              g_model = nullptr;
static llama_context *            g_ctx   = nullptr;
static common_chat_templates_ptr  g_tmpls;
static std::atomic<bool>          g_abort{false};
static std::mutex                 g_mx;
static int                        g_n_ctx = 0, g_threads = 0;

// What memory sequence 0 holds right now, so the next turn only computes the new tokens.
static std::vector<llama_token>   g_tokens;
static Msgs                       g_msgs;      // conversation behind g_tokens; the last entry is the raw assistant output
static bool                       g_cache_ok = false;
static std::vector<uint8_t>       g_snap;         // memory state of seq 0 just before the last prompt token
static std::vector<llama_token>   g_snap_tokens;
static std::vector<uint8_t>       g_sys_snap;     // memory state right after the system prompt (and the next turn's header):
static std::vector<llama_token>   g_sys_tokens;   // a new conversation with the same instructions starts from here
static std::string                g_sys_key;      // system text + thinking flag behind g_sys_len
static size_t                     g_sys_len = 0;
static std::vector<llama_token>   g_sys_pref;     // those tokens
static std::string                g_cache_dir;    // the system snapshot is also kept on disk, so it survives restarts
static std::string                g_model_path;
static Msgs                       g_last_req;     // last request and the exact prompt tokens it produced
static std::vector<llama_token>   g_last_target;

static constexpr int N_BATCH = 256;            // small batches: smooth progress and quick abort on a phone

static bool abort_cb(void *) { return g_abort.load(); }
static double now_ms() {
    return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count();
}

static std::string jesc(const std::string & s) {
    std::string o;
    for (unsigned char c : s) {
        switch (c) {
            case '"': o += "\\\""; break;
            case '\\': o += "\\\\"; break;
            case '\n': o += "\\n"; break;
            case '\r': break;
            case '\t': o += "\\t"; break;
            default:
                if (c < 0x20) { char b[8]; snprintf(b, sizeof b, "\\u%04x", c); o += b; } else o += (char) c;
        }
    }
    return o;
}

// length of the longest prefix of s that does not end inside a UTF-8 sequence
static size_t utf8_complete(const std::string & s) {
    size_t n = s.size();
    if (!n) return 0;
    size_t i = n;
    int back = 0;
    while (i > 0 && back < 4) {
        unsigned char c = s[i - 1];
        if ((c & 0xC0) != 0x80) {          // lead byte (or ASCII)
            int need = c < 0x80 ? 1 : (c & 0xE0) == 0xC0 ? 2 : (c & 0xF0) == 0xE0 ? 3 : (c & 0xF8) == 0xF0 ? 4 : 1;
            return (int) (n - (i - 1)) >= need ? n : i - 1;
        }
        --i; ++back;
    }
    return n;
}

static std::string trim(const std::string & s) {
    size_t a = s.find_first_not_of(" \n\r\t"), b = s.find_last_not_of(" \n\r\t");
    return a == std::string::npos ? "" : s.substr(a, b - a + 1);
}

static void unload_locked() {
    g_tmpls.reset();
    if (g_ctx) { llama_free(g_ctx); g_ctx = nullptr; }
    if (g_model) { llama_model_free(g_model); g_model = nullptr; }
    g_tokens.clear(); g_msgs.clear(); g_cache_ok = false;
    g_snap.clear(); g_snap.shrink_to_fit(); g_snap_tokens.clear(); g_last_req.clear(); g_last_target.clear();
    g_sys_snap.clear(); g_sys_snap.shrink_to_fit(); g_sys_tokens.clear(); g_sys_key.clear(); g_sys_len = 0; g_sys_pref.clear();
}

std::string eng_load(const std::string & path, int n_ctx, int n_threads) {
    std::lock_guard<std::mutex> lk(g_mx);
    static bool inited = false;
    if (!inited) { llama_backend_init(); inited = true; }
    unload_locked();

    auto mp = llama_model_default_params();
    mp.n_gpu_layers = 0;
    g_model = llama_model_load_from_file(path.c_str(), mp);
    if (!g_model) return "load_failed";
    g_model_path = path;

    const int train = llama_model_n_ctx_train(g_model);
    if (train > 0 && n_ctx > train) n_ctx = train;

    auto cp = llama_context_default_params();
    cp.n_ctx = n_ctx;
    cp.n_batch = N_BATCH;
    cp.n_ubatch = N_BATCH;
    cp.n_threads = n_threads;
    cp.n_threads_batch = n_threads;
    cp.abort_callback = abort_cb;
    cp.abort_callback_data = nullptr;
    g_ctx = llama_init_from_model(g_model, cp);
    if (!g_ctx) { llama_model_free(g_model); g_model = nullptr; return "context_failed"; }
    g_n_ctx = (int) llama_n_ctx(g_ctx);
    g_threads = n_threads;
    try {
        g_tmpls = common_chat_templates_init(g_model, "");
    } catch (const std::exception & e) {
        unload_locked();
        return std::string("template: ") + e.what();
    }
    return "";
}

void eng_unload() { std::lock_guard<std::mutex> lk(g_mx); unload_locked(); }
bool eng_loaded() { return g_ctx != nullptr; }
void eng_abort() { g_abort = true; }

static common_chat_params render(const Msgs & msgs, bool add_gen, bool thinking) {
    common_chat_templates_inputs in;
    for (auto & m : msgs) {
        common_chat_msg cm;
        cm.role = m.first;
        cm.content = m.second;
        in.messages.push_back(cm);
    }
    in.add_generation_prompt = add_gen;
    in.use_jinja = true;
    in.enable_thinking = thinking;
    return common_chat_templates_apply(g_tmpls.get(), in);
}

static std::vector<llama_token> tokenize_prompt(const std::string & text) {
    const llama_vocab * vocab = llama_model_get_vocab(g_model);
    bool add_bos = llama_vocab_get_add_bos(vocab);
    if (add_bos && llama_vocab_bos(vocab) != LLAMA_TOKEN_NULL) {
        std::string bos = common_token_to_piece(vocab, llama_vocab_bos(vocab), true);
        if (!bos.empty() && text.compare(0, bos.size(), bos) == 0) add_bos = false;   // the template already wrote it
    }
    return common_tokenize(vocab, text, add_bos, true);
}

static bool ends_open_think(const std::string & prompt, const common_chat_params & cp) {
    std::string tag = cp.thinking_start_tag.empty() ? "<think>" : cp.thinking_start_tag;
    size_t e = prompt.find_last_not_of(" \n\r\t");
    if (e == std::string::npos) return false;
    std::string t = prompt.substr(0, e + 1);
    return t.size() >= tag.size() && t.compare(t.size() - tag.size(), tag.size(), tag) == 0;
}

void eng_cache_dir(const std::string & dir) { std::lock_guard<std::mutex> lk(g_mx); g_cache_dir = dir; }

// One file per model: header (magic, hash of model+ctx+tokens), tokens, memory state.
static std::string sys_file() {
    if (g_cache_dir.empty()) return "";
    char b[32]; snprintf(b, sizeof b, "%016zx", std::hash<std::string>{}(g_model_path));
    return g_cache_dir + "/sys-" + b + ".bin";
}
static size_t sys_hash(const std::vector<llama_token> & t) {
    std::string k = g_model_path + "|" + std::to_string(g_n_ctx) + "|";
    k.append(reinterpret_cast<const char *>(t.data()), t.size() * sizeof(llama_token));
    return std::hash<std::string>{}(k);
}
static void sys_save() {
    std::string f = sys_file(); if (f.empty() || g_sys_tokens.empty()) return;
    FILE * fp = fopen((f + ".tmp").c_str(), "wb"); if (!fp) return;
    uint32_t magic = 0x53595331, n = (uint32_t) g_sys_tokens.size(); uint64_t h = sys_hash(g_sys_tokens), sz = g_sys_snap.size();
    bool ok = fwrite(&magic, 4, 1, fp) == 1 && fwrite(&h, 8, 1, fp) == 1 && fwrite(&n, 4, 1, fp) == 1 &&
              fwrite(g_sys_tokens.data(), sizeof(llama_token), n, fp) == n && fwrite(&sz, 8, 1, fp) == 1 && fwrite(g_sys_snap.data(), 1, sz, fp) == sz;
    fclose(fp);
    if (ok) rename((f + ".tmp").c_str(), f.c_str()); else remove((f + ".tmp").c_str());
}
// load the saved snapshot if it is exactly for these instruction tokens
static bool sys_load(const std::vector<llama_token> & want) {
    std::string f = sys_file(); if (f.empty() || want.empty()) return false;
    FILE * fp = fopen(f.c_str(), "rb"); if (!fp) return false;
    uint32_t magic = 0, n = 0; uint64_t h = 0, sz = 0; bool ok = false;
    if (fread(&magic, 4, 1, fp) == 1 && magic == 0x53595331 && fread(&h, 8, 1, fp) == 1 && h == sys_hash(want) &&
        fread(&n, 4, 1, fp) == 1 && n == want.size()) {
        std::vector<llama_token> t(n);
        if (fread(t.data(), sizeof(llama_token), n, fp) == n && t == want && fread(&sz, 8, 1, fp) == 1 && sz < ((uint64_t) 1 << 30)) {
            std::vector<uint8_t> st(sz);
            if (fread(st.data(), 1, sz, fp) == sz) { g_sys_snap.swap(st); g_sys_tokens = t; ok = true; }
        }
    }
    fclose(fp);
    return ok;
}

// Number of prompt tokens that any conversation starting with this system message shares: the common prefix of two
// renders that differ only in the user text (template-agnostic; includes the user turn header).
static size_t system_prefix_len(const Msgs & msgs, bool thinking) {
    if (msgs.size() < 2 || msgs[0].first != "system" || msgs[0].second.size() < 200) return 0;
    std::string key = msgs[0].second + (thinking ? "\x01" : "\x00");
    if (key == g_sys_key) return g_sys_len;
    size_t n = 0;
    try {
        auto a = tokenize_prompt(render({msgs[0], {"user", "Hello"}}, true, thinking).prompt.str());
        auto b = tokenize_prompt(render({msgs[0], {"user", "?"}}, true, thinking).prompt.str());
        while (n < a.size() && n < b.size() && a[n] == b[n]) n++;
        g_sys_pref.assign(a.begin(), a.begin() + n);
    } catch (...) { n = 0; g_sys_pref.clear(); }
    g_sys_key = key; g_sys_len = n;
    return n;
}

GenResult eng_generate(const Msgs & msgs_in, const GenParams & p, GenCallbacks & cb) {
    std::lock_guard<std::mutex> lk(g_mx);
    g_abort = false;
    GenResult r;
    if (!g_ctx) { r.status = 1; r.error = "no_model"; r.stop = "error"; return r; }
    if (msgs_in.empty() || msgs_in.back().first != "user") { r.status = 1; r.error = "bad_messages"; r.stop = "error"; return r; }

    const int reserve = std::min(512, g_n_ctx / 4);
    Msgs msgs = msgs_in;
    std::vector<llama_token> target;
    common_chat_params cpar;
    std::string prompt_text;
    bool have = false;

    // 1) Incremental: same conversation plus one new user message. Append only "end of the last answer + new turn",
    //    template-agnostic: take the rendered text after the last answer's content.
    if (g_cache_ok && g_msgs.size() >= 2 && msgs.size() == g_msgs.size() + 1) {
        size_t ai = g_msgs.size() - 1;
        const std::string ans = trim(msgs[ai].second), usr = trim(msgs.back().second);  // templates usually strip()
        bool same = g_msgs[ai].first == "assistant" && msgs[ai].first == "assistant" && !ans.empty() && !usr.empty() &&
                    g_msgs[ai].second.find(ans) != std::string::npos;
        for (size_t i = 0; same && i < ai; i++) same = msgs[i] == g_msgs[i];
        if (same) {
            try {
                cpar = render(msgs, true, p.thinking);
                prompt_text = cpar.prompt.str();
                size_t u = prompt_text.rfind(usr);
                size_t k = u == std::string::npos || u == 0 ? std::string::npos : prompt_text.rfind(ans, u - 1);
                if (k != std::string::npos && k + ans.size() <= u) {
                    auto add = common_tokenize(llama_model_get_vocab(g_model), prompt_text.substr(k + ans.size()), false, true);
                    if ((int) (g_tokens.size() + add.size()) + reserve <= g_n_ctx) {
                        target = g_tokens;
                        target.insert(target.end(), add.begin(), add.end());
                        have = true;
                    }
                }
            } catch (...) {}
        }
    }

    // 1b) Same request as last time (regenerate): reuse its exact tokens so the snapshot below matches.
    if (!have && !g_last_target.empty() && msgs == g_last_req) {
        try { cpar = render(msgs, true, p.thinking); prompt_text = cpar.prompt.str(); target = g_last_target; have = true; } catch (...) {}
    }

    // 2) Full render, dropping the oldest turns while it does not fit.
    if (!have) {
        while (true) {
            try {
                cpar = render(msgs, true, p.thinking);
            } catch (const std::exception & e) {
                r.status = 2; r.error = std::string("template: ") + e.what(); r.stop = "error"; return r;
            }
            prompt_text = cpar.prompt.str();
            target = tokenize_prompt(prompt_text);
            if ((int) target.size() + reserve <= g_n_ctx) break;
            size_t first = (!msgs.empty() && msgs[0].first == "system") ? 1 : 0;
            if (msgs.size() - first <= 1) { r.status = 3; r.error = "too_long"; r.stop = "error"; r.n_prompt = (int) target.size(); return r; }
            msgs.erase(msgs.begin() + first);
            r.n_trimmed_msgs++;
            while (msgs.size() - first > 1 && msgs[first].first != "user") { msgs.erase(msgs.begin() + first); r.n_trimmed_msgs++; }
        }
    }
    r.n_prompt = (int) target.size();
    g_last_req = msgs_in;
    g_last_target = target;

    size_t sys_end = system_prefix_len(msgs, p.thinking);
    if (sys_end && sys_end == g_sys_pref.size() && !(g_sys_tokens.size() == sys_end && g_sys_tokens == g_sys_pref) &&
        std::equal(g_sys_pref.begin(), g_sys_pref.end(), target.begin()) && target.size() > sys_end) sys_load(g_sys_pref);

    // Reuse the longest common prefix that is already in memory.
    llama_memory_t mem = llama_get_memory(g_ctx);
    size_t n = 0;
    while (n < g_tokens.size() && n < target.size() && g_tokens[n] == target[n]) n++;
    if (n == target.size() && n > 0) n--;   // always compute the last prompt token to get logits
    if (n < g_tokens.size() && !llama_memory_seq_rm(mem, 0, (llama_pos) n, -1)) {   // recurrent / hybrid memory cannot cut in the middle
        llama_memory_clear(mem, true);
        n = 0;
    }
    // A saved snapshot that covers more of this prompt than memory does: the state before the last prompt token of an
    // earlier turn (regenerate / edit the last message), or the one after the instructions (a new conversation,
    // also right after the app starts, from disk).
    {
        size_t sn = g_snap_tokens.size(), ss = g_sys_tokens.size();
        bool snap_ok = sn > n && sn < target.size() && std::equal(g_snap_tokens.begin(), g_snap_tokens.end(), target.begin());
        bool sys_ok = ss > n && ss < target.size() && std::equal(g_sys_tokens.begin(), g_sys_tokens.end(), target.begin());
        if (snap_ok || sys_ok) {
            bool use_snap = snap_ok && (!sys_ok || sn >= ss);
            llama_memory_clear(mem, true);
            const auto & st = use_snap ? g_snap : g_sys_snap;
            if (llama_state_seq_set_data(g_ctx, st.data(), st.size(), 0) > 0) n = use_snap ? sn : ss;
            else { llama_memory_clear(mem, true); n = 0; }
        }
    }
    g_tokens.assign(target.begin(), target.begin() + n);
    g_cache_ok = false;
    if (cb.start) cb.start(ends_open_think(prompt_text, cpar));

    const double t0 = now_ms();
    common_batch batch(g_ctx);
    const int total = (int) (target.size() - n);
    const size_t last = target.size() - 1;
    if (sys_end <= n || sys_end >= last || g_sys_pref.size() != sys_end || !std::equal(g_sys_pref.begin(), g_sys_pref.end(), target.begin()) ||
        (g_sys_tokens.size() == sys_end && std::equal(g_sys_tokens.begin(), g_sys_tokens.end(), target.begin()))) sys_end = 0;
    for (size_t i = n; i < target.size();) {
        size_t cnt = std::min((size_t) N_BATCH, target.size() - i);
        if (sys_end && i < sys_end && i + cnt > sys_end) cnt = sys_end - i;   // stop after the instructions: snapshot them
        if (sys_end && i == sys_end) {
            size_t sz = llama_state_seq_get_size(g_ctx, 0);
            if (sz && sz < (size_t) 400 << 20) {
                g_sys_snap.resize(sz);
                if (llama_state_seq_get_data(g_ctx, g_sys_snap.data(), sz, 0) == sz) { g_sys_tokens.assign(target.begin(), target.begin() + sys_end); sys_save(); }
                else { g_sys_snap.clear(); g_sys_tokens.clear(); }
            }
        }
        if (i < last && i + cnt > last) cnt = last - i;          // stop just before the last token: snapshot, then decode it
        if (i == last && last > n) {
            size_t sz = llama_state_seq_get_size(g_ctx, 0);
            g_snap.resize(sz);
            if (sz && llama_state_seq_get_data(g_ctx, g_snap.data(), sz, 0) == sz) g_snap_tokens.assign(target.begin(), target.begin() + last);
            else { g_snap.clear(); g_snap_tokens.clear(); }
        }
        batch.clear();
        for (size_t j = 0; j < cnt; j++) batch.add(target[i + j], (llama_pos) (i + j), 0, i + j == target.size() - 1);
        int rc = llama_process(g_ctx, LLAMA_PROCESS_TYPE_DECODE, batch.get());
        if (rc != 0) {
            llama_memory_clear(mem, true);
            g_tokens.clear();
            r.stop = g_abort ? "abort" : "error";
            if (!g_abort) { r.status = 4; r.error = "decode_failed"; }
            r.n_eval = (int) (i - n);
            r.t_prompt_ms = now_ms() - t0;
            return r;
        }
        g_tokens.insert(g_tokens.end(), target.begin() + i, target.begin() + i + cnt);
        if (cb.progress) cb.progress((int) (i + cnt - n), total);
        i += cnt;
    }
    r.n_eval = total;
    const double t1 = now_ms();
    r.t_prompt_ms = t1 - t0;

    common_params_sampling sp;
    sp.temp = p.temp;
    sp.top_k = p.top_k;
    sp.top_p = p.top_p;
    sp.min_p = p.min_p;
    sp.penalty_present = p.presence;
    sp.penalty_repeat = p.repeat;
    sp.seed = p.seed;
    if (!p.grammar.empty()) sp.grammar = common_grammar(COMMON_GRAMMAR_TYPE_USER, p.grammar);
    common_sampler * smpl = common_sampler_init(g_model, sp);
    if (!smpl) { r.status = 5; r.error = "grammar"; r.stop = "error"; return r; }
    const llama_vocab * vocab = llama_model_get_vocab(g_model);

    std::string pend, raw;
    int n_past = (int) g_tokens.size();
    bool broken = false;
    for (int i = 0; i < p.max_tokens; i++) {
        if (g_abort) { r.stop = "abort"; break; }
        if (n_past >= g_n_ctx) { r.stop = "ctx"; break; }
        llama_token t = common_sampler_sample(smpl, g_ctx, -1);
        common_sampler_accept(smpl, t, true);
        if (llama_vocab_is_eog(vocab, t)) { r.stop = "eog"; break; }
        batch.clear();
        batch.add(t, n_past, 0, true);
        if (llama_process(g_ctx, LLAMA_PROCESS_TYPE_DECODE, batch.get()) != 0) {
            r.stop = g_abort ? "abort" : "error";
            broken = true;
            break;
        }
        g_tokens.push_back(t);
        n_past++;
        r.n_gen++;
        pend += common_token_to_piece(g_ctx, t, true);
        size_t ok = utf8_complete(pend);
        if (ok) {
            std::string s = pend.substr(0, ok);
            pend.erase(0, ok);
            raw += s;
            if (cb.token && !cb.token(s)) { r.stop = "abort"; break; }
        }
    }
    if (r.stop.empty()) r.stop = "max";
    if (!pend.empty()) raw += pend;
    common_sampler_free(smpl);
    r.t_gen_ms = now_ms() - t1;

    if (broken) {
        llama_memory_clear(mem, true);
        g_tokens.clear();
        g_cache_ok = false;
    } else {
        g_msgs = msgs;
        g_msgs.push_back({"assistant", raw});
        g_cache_ok = true;
    }
    return r;
}

std::string eng_bench(int pp, int tg) {
    std::lock_guard<std::mutex> lk(g_mx);
    if (!g_ctx) return "{\"error\":\"no_model\"}";
    g_abort = false;
    llama_memory_t mem = llama_get_memory(g_ctx);
    llama_memory_clear(mem, true);
    g_tokens.clear();
    g_cache_ok = false;
    pp = std::min(pp, g_n_ctx - tg - 8);
    const llama_vocab * vocab = llama_model_get_vocab(g_model);
    std::vector<llama_token> toks = common_tokenize(vocab, "The quick brown fox jumps over the lazy dog. ", false, false);
    common_batch batch(g_ctx);
    double t0 = now_ms();
    for (int i = 0; i < pp; i += N_BATCH) {
        int cnt = std::min(N_BATCH, pp - i);
        batch.clear();
        for (int j = 0; j < cnt; j++) batch.add(toks[(i + j) % toks.size()], i + j, 0, i + j == pp - 1);
        if (llama_process(g_ctx, LLAMA_PROCESS_TYPE_DECODE, batch.get()) != 0) { llama_memory_clear(mem, true); return "{\"error\":\"decode\"}"; }
    }
    double t1 = now_ms();
    for (int i = 0; i < tg; i++) {
        batch.clear();
        batch.add(toks[i % toks.size()], pp + i, 0, true);
        if (llama_process(g_ctx, LLAMA_PROCESS_TYPE_DECODE, batch.get()) != 0) { llama_memory_clear(mem, true); return "{\"error\":\"decode\"}"; }
    }
    double t2 = now_ms();
    llama_memory_clear(mem, true);
    char b[160];
    snprintf(b, sizeof b, "{\"pp\":%.2f,\"tg\":%.2f,\"npp\":%d,\"ntg\":%d}", pp * 1000.0 / (t1 - t0), tg * 1000.0 / (t2 - t1), pp, tg);
    return b;
}

std::string eng_info() {
    std::ostringstream o;
    o << "{\"system\":\"" << jesc(llama_print_system_info()) << "\"";
    if (g_model) {
        char desc[256];
        llama_model_desc(g_model, desc, sizeof desc);
        o << ",\"desc\":\"" << jesc(desc) << "\",\"size\":" << llama_model_size(g_model)
          << ",\"params\":" << llama_model_n_params(g_model) << ",\"n_ctx\":" << g_n_ctx
          << ",\"n_ctx_train\":" << llama_model_n_ctx_train(g_model) << ",\"threads\":" << g_threads;
    }
    o << "}";
    return o.str();
}
