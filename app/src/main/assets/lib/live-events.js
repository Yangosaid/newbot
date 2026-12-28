/* 🎁 Live events → challenges: decides who is next. It knows nothing about cubes, hands or the screen.
   The game asks next() only when it is free, runs that challenge to the end, then calls complete(id).

   Rules (the streamer's brief; the order of the free turns changed on 2026-12-27 at the streamer's request, and on 2026-12-28 after
   a simulated 2-hour live with up to 60 new people a minute: docs/cube-live/events.md, tools/cube-tests/events.stress.js):
   1. Every pending gift goes before every free turn (a tap or a comment).
   2. Gifts: more coins first. The same coins: the one that arrived first (arrival sequence; the timestamp is kept too).
   3. Free turns, one per person, taps and comments alike: the newest first. Whoever tapped or commented last goes next, and a new
      tap or comment from someone already waiting moves them to the front again (in arrival order the line grew long, and people
      had left by the time their turn came), but at most once a minute (bumpMs): more taps in that minute change nothing, so tapping
      without a break does not win the cube (with every tap counted, in a busy live someone who never stopped tapping got it 24 times
      as often as someone who tapped once; now about 3 times). One tap is enough (tapN, 1 unless set). Someone whose free turn ended
      less than an hour ago (againMs) waits behind those who have not had one. A free turn is dropped after 3 minutes without a tap
      or a comment from that person (freeTtl; while the connection to the live is down that clock stops, for up to 10 minutes,
      because nobody's taps can arrive), and when 100 are waiting the one quiet the longest makes room for the newcomer.
   4. The running challenge is never interrupted, replaced or changed: next() gives nothing while one runs.
   5. A gift whose coin value is missing or invalid never gets a made-up value: it waits in the review list.
   6. The same event is never processed twice (event ids are kept across restarts and reconnections).
   7. Simulation and real events never mix: each mode has its own queue and its own storage.
   8. No gift is ever lost: every change to a gift, to the running challenge or by the streamer is saved at once; taps and comments
      (up to 50 a second in a busy live) are saved at most every 1.5 s (saveMs) and when the app is left (flush()), so a crash
      loses at most that much of them. A challenge cut by a crash is restarted from scratch (a fresh cube), so no result is ever
      shown that was not really reached.

   UMD: window.LiveEvents in the app, require() in Node for the tests (tools/cube-tests/events.test.js). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LiveEvents = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var CLS = { gift: 0, like: 1, comment: 1 };   /* 0 gifts, 1 free turns (taps and comments share one order) */
  var KEEP_SEEN = 6000, KEEP_MEM = 4000, KEEP_HIST = 40, KEEP_CHAT = 200, MAX_FREE = 100, MAX_REVIEW = 200, MAX_PAUSE = 600000;

  function memStore() { var m = {}; return { get: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null }, set: function (k, v) { m[k] = String(v) } } }
  function fresh() { return { v: 1, seq: 0, pin: 0, seen: [], queue: [], current: null, review: [], hist: [], chat: [], taps: {}, served: {}, likes: 0, stats: { gifts: 0, coins: 0, dup: 0, wrongMode: 0, done: 0, failed: 0, expired: 0, review: 0 }, paused: false, offAt: 0 } }
  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)) }
  function cleanUser(u) {
    u = u || {};
    var id = String(u.id != null && u.id !== "" ? u.id : (u.user || u.nick || "")).slice(0, 80);
    return { id: id, nick: String(u.nick || u.user || id).slice(0, 40), av: String(u.av || u.avatar || "").slice(0, 600), avHD: String(u.avHD || u.avatarHD || "").slice(0, 600) };
  }
  /* the order: a challenge cut by a crash first, then the streamer's own pick, then gifts (coins ↓, arrival ↑), then free turns:
     those who had none lately first (rec(id) says who had one), each group the newest tap or comment first */
  function cmp(a, b, rec) {
    if (!!a.resume !== !!b.resume) return a.resume ? -1 : 1;
    if ((a.pin || 0) !== (b.pin || 0)) { if (!a.pin) return 1; if (!b.pin) return -1; return a.pin - b.pin }
    var ca = CLS[a.kind], cb = CLS[b.kind];
    if (ca !== cb) return ca - cb;
    if (ca === 0) return a.value !== b.value ? b.value - a.value : a.seq - b.seq;
    if (rec) { var ra = rec(a.u.id), rb = rec(b.u.id); if (ra !== rb) return ra ? 1 : -1 }
    return (b.aseq || b.seq) - (a.aseq || a.seq);
  }

  function EventManager(o) {
    o = o || {};
    this.now = o.now || function () { return Date.now() };
    this.store = o.store || memStore();
    this.prefix = o.prefix || "cube_ev_";
    this.tapN = o.tapN || 1;                                    /* taps a person needs for a free turn */
    this.settleMs = o.settleMs == null ? 2500 : o.settleMs;     /* a gift streak still running: wait for its end (or this long without news) */
    this.freeTtl = o.freeTtl || o.commentTtl || 180000;         /* a free turn waits at most 3 min after that person's last tap or comment */
    this.againMs = o.againMs == null ? 3600000 : o.againMs;     /* after a free turn, an hour behind those who had none */
    this.bumpMs = o.bumpMs == null ? 60000 : o.bumpMs;          /* a waiting person moves to the front at most once a minute */
    this.saveMs = o.saveMs == null ? 1500 : o.saveMs;           /* taps and comments are saved at most this often; gifts at once */
    this.defer = o.defer !== undefined ? o.defer : (typeof setTimeout === "function" ? function (f, ms) { return setTimeout(f, ms) } : null);
    this._mseen = {}; this._mlist = []; this._dirty = false; this._last = 0; this._timer = null;
    this.onChange = o.onChange || null;
    this.mode = o.mode === "sim" ? "sim" : "live";
    this._load();
  }
  var P = EventManager.prototype;

  P._key = function () { return this.prefix + this.mode };
  P._load = function () {
    var s = null;
    try { s = JSON.parse(this.store.get(this._key()) || "null") } catch (e) { s = null }
    if (!s || s.v !== 1) s = fresh();
    var f = fresh();
    for (var k in f) if (!(k in s)) s[k] = f[k];
    /* a challenge that was running when the app stopped: back in line, first, from the start */
    if (s.current) { var c = s.current; c.status = "queued"; c.resume = true; c.tries = (c.tries || 0) + 1; delete c.started; s.queue.push(c); s.current = null }
    /* free turns saved by the earlier versions (likes, then comments, in arrival order): the time of their last activity is when they came */
    s.queue.forEach(function (q) { q.cls = CLS[q.kind]; if (q.cls === 1) { if (q.aseq == null) { q.aseq = q.seq; q.act = q.t } if (q.bump == null) q.bump = q.act || q.t } });
    /* the connection was down when the app stopped, long ago: the clock of the free turns runs again (their people are long gone) */
    if (s.offAt && this.now() - s.offAt > MAX_PAUSE) s.offAt = 0;
    this.s = s; this._seen = {};
    for (var i = 0; i < s.seen.length; i++) this._seen[s.seen[i]] = 1;
  };
  P._persist = function () {
    this._dirty = false; this._last = this.now();
    try { this.store.set(this._key(), JSON.stringify(this.s)) } catch (e) { /* storage full: keep running from memory */ }
  };
  /* onChange(em, soft): soft = only a tap or a comment changed the line (the page may repaint a moment later) */
  P._changed = function (soft) { if (this.onChange) try { this.onChange(this, !!soft) } catch (e) {} };
  /* gifts, the running challenge, the streamer's controls: saved at once */
  P._save = function () { this._persist(); this._changed(false) };
  /* taps and comments: saved at most every saveMs (later by a timer, or by the next save of any kind) */
  P._soft = function () {
    this._dirty = true; this._changed(true);
    var left = this.saveMs - (this.now() - this._last);
    if (left <= 0) this._persist(); else this._plan(left);
  };
  /* one timer at a time; when it fires after another save, it waits for the rest of the 1.5 s (no two saves close together) */
  P._plan = function (ms) {
    if (!this.defer || this._timer) return; var self = this;
    this._timer = this.defer(function () { self._timer = null; if (!self._dirty) return; var left = self.saveMs - (self.now() - self._last); if (left > 1) self._plan(left); else self._persist() }, Math.max(1, ms));
  };
  /* save now what is not saved yet (the page calls it when the app is left) */
  P.flush = function () { if (this._dirty) this._persist() };
  /* an event id seen before? taps and comments are remembered in memory only (a repeat after a restart only refreshes a turn);
     gifts in the saved state too, so a gift is never counted twice, even after a restart */
  P._seenMem = function (k) {
    if (this._mseen[k] || this._seen[k]) return false;
    this._mseen[k] = 1; this._mlist.push(k);
    if (this._mlist.length > KEEP_MEM * 1.5) { var old = this._mlist.splice(0, this._mlist.length - KEEP_MEM); for (var i = 0; i < old.length; i++) delete this._mseen[old[i]] }   /* in batches: cheap per event */
    return true;
  };
  P._seenAdd = function (k) {
    if (this._seen[k]) return false;
    this._seen[k] = 1; this.s.seen.push(k);
    if (this.s.seen.length > KEEP_SEEN) { var old = this.s.seen.splice(0, this.s.seen.length - KEEP_SEEN); for (var i = 0; i < old.length; i++) delete this._seen[old[i]] }
    return true;
  };
  P._new = function (kind, u, extra) {
    var s = this.s, t = this.now(), c = { id: kind[0] + (++s.seq), kind: kind, cls: CLS[kind], u: u, seq: s.seq, t: t, upd: t, status: "queued", value: 0 };
    for (var k in extra) c[k] = extra[k];
    s.queue.push(c); return c;
  };

  /* one event from a source. e = {type, src, id, user:{id,nick,av}, coins (per gift), count, gift, giftId, streak, end, ts, text}
     → {ok, why, ch} (ch: the challenge created or updated, a copy) */
  P.push = function (e) {
    var s = this.s;
    if (!e || !e.type) return { ok: false, why: "empty" };
    if ((e.src === "sim" ? "sim" : "live") !== this.mode) { s.stats.wrongMode++; return { ok: false, why: "mode" } }
    var u = cleanUser(e.user || e);
    if (!u.id) return { ok: false, why: "nouser" };
    var type = e.type === "chat" ? "comment" : e.type;
    if (type === "giftend") {   /* a streak's closing message (no new gifts in it): the challenge may start now */
      for (var g = 0; g < s.queue.length; g++) { var sq = s.queue[g]; if (sq.kind === "gift" && sq.streak && sq.streak === String(e.streak || "") && !sq.ended) { sq.ended = true; this._save(); return { ok: true, why: "", ch: clone(sq) } } }
      return { ok: false, why: "nostreak" };
    }
    if (e.id != null && e.id !== "" && !(type === "gift" ? this._seenAdd(type + ":" + e.id) : this._seenMem(type + ":" + e.id))) { s.stats.dup++; return { ok: false, why: "dup" } }
    var out = { ok: true, why: "", ch: null };
    if (type === "gift") {
      var unit = Number(e.coins), n = Math.floor(Number(e.count == null ? 1 : e.count));
      if (!(unit > 0) || !isFinite(unit) || !(n > 0) || !isFinite(n)) {
        s.review.unshift({ id: "r" + (++s.seq), u: u, coins: e.coins, count: e.count, gift: String(e.gift || ""), t: this.now(), why: "value" });
        if (s.review.length > MAX_REVIEW) s.review.length = MAX_REVIEW;
        s.stats.review++; this._save(); return { ok: false, why: "review" };
      }
      s.stats.gifts += n; s.stats.coins += unit * n;
      var st = e.streak ? String(e.streak) : null, c = null;
      if (st) for (var i = 0; i < s.queue.length; i++) { var q = s.queue[i]; if (q.kind === "gift" && q.streak === st && !q.ended) { c = q; break } }
      if (c) { c.count += n; c.value += unit * n; c.upd = this.now(); if (e.end) c.ended = true; if (e.id != null) c.eids.push(String(e.id)) }
      else c = this._new("gift", u, { value: unit * n, unit: unit, count: n, gift: String(e.gift || "").slice(0, 40), giftId: String(e.giftId || ""), streak: st, ended: !st || !!e.end, ts: Number(e.ts) || 0, eids: e.id != null ? [String(e.id)] : [] });
      out.ch = clone(c);
    } else if (type === "like" || type === "comment") {
      var f = null;
      if (type === "like") {
        var k = Math.max(1, Math.floor(Number(e.count) || 1));
        s.likes += k; f = e.noTurn ? null : this._free("like", u, k); out.taps = s.taps[u.id] || 0;   /* noTurn: counted, no turn (the streamer turned taps off) */
      } else {
        var text = String(e.text || "").trim();
        if (!text) return { ok: false, why: "empty" };
        s.chat.unshift({ u: { id: u.id, nick: u.nick }, text: text.slice(0, 300), t: this.now(), read: false });   /* no photo links: the list is for reading */
        if (s.chat.length > KEEP_CHAT) s.chat.length = KEEP_CHAT;
        f = this._free("comment", u, 0);
      }
      out.ch = f ? clone(f.c) : null; out.fresh = !!(f && f.fresh);   /* fresh: a turn made now (not one refreshed) */
      this._soft(); return out;
    } else return { ok: false, why: "ignored" };
    this._save();
    return out;
  };

  /* a tap or a comment: the person's one free turn is made, or moved to the front (the newest go first), at most once per bumpMs.
     → {c: the turn, fresh: made now}, or null (no turn: not enough taps yet, or their turn is on now) */
  P._free = function (kind, u, k) {
    var s = this.s, t = this.now(), id = u.id, c = null, i, q;
    if (s.current && CLS[s.current.kind] === 1 && s.current.u.id === id) return null;
    for (i = 0; i < s.queue.length; i++) { q = s.queue[i]; if (CLS[q.kind] === 1 && q.u.id === id) { c = q; break } }
    if (c) {
      c.kind = kind; c.act = t; if (k) c.taps = (c.taps || 0) + k;           /* still here: their 3 minutes start again */
      if (t - (c.bump != null ? c.bump : 0) >= this.bumpMs) { c.aseq = ++s.seq; c.bump = t }   /* to the front, once a minute at most */
      ["nick", "av", "avHD"].forEach(function (f) { if (u[f]) c.u[f] = u[f] });
      return { c: c, fresh: false };
    }
    if (kind === "like") { var tp = (s.taps[id] || 0) + k; if (tp < this.tapN) { s.taps[id] = tp; return null } delete s.taps[id]; k = tp }
    var n = 0, old = null;   /* the line is full: the one quiet the longest (last tap or comment) makes room */
    for (i = 0; i < s.queue.length; i++) { q = s.queue[i]; if (CLS[q.kind] === 1 && !q.pin && !q.resume) { n++; if (!old || (q.act || q.t) < (old.act || old.t)) old = q } }
    if (n >= MAX_FREE && old) { s.queue.splice(s.queue.indexOf(old), 1); s.stats.expired++ }
    c = this._new(kind, u, { taps: kind === "like" ? k : 0 }); c.act = t; c.aseq = c.seq; c.bump = t;
    return { c: c, fresh: true };
  };
  /* a free turn whose person has been quiet too long (they have probably left); the streamer's pick and a turn cut by a crash stay.
     While the connection is down nobody's taps can arrive, so that clock stops (for up to 10 minutes) */
  P._stale = function (q, t) { var off = this.s.offAt; if (off && t > off) t -= Math.min(t - off, MAX_PAUSE); return CLS[q.kind] === 1 && !q.pin && !q.resume && t - (q.act || q.t) > this.freeTtl };
  /* what is really waiting (stale free turns are left out at once, and removed at the next next()) */
  P._live = function () { var self = this, t = this.now(); return this.s.queue.filter(function (q) { return !self._stale(q, t) }) };
  P._order = function () {
    var s = this.s, t = this.now(), ms = this.againMs, sv = s.served;
    return this._live().sort(function (a, b) { return cmp(a, b, function (id) { return sv[id] != null && t - sv[id] < ms }) });
  };
  P._ready = function (c, t) { return c.kind !== "gift" || c.ended || t - c.upd >= this.settleMs };
  P._expire = function () {
    var s = this.s, self = this, t = this.now(), gone = 0;
    s.queue = s.queue.filter(function (q) { var old = self._stale(q, t); if (old) gone++; return !old });
    if (gone) s.stats.expired += gone;
    return gone;
  };
  /* the order of everything waiting (copies), first = next */
  P.peek = function (n) { var q = this._order(); return clone(n ? q.slice(0, n) : q) };
  /* the next challenge, or null: while one runs, while paused, or while the best one is a gift streak still being sent */
  P.next = function () {
    var s = this.s;
    if (s.current || s.paused) return null;
    if (this._expire()) this._save();
    if (!s.queue.length) return null;
    var q = this._order(), best = q[0], t = this.now();
    if (!this._ready(best, t)) return null;
    s.queue.splice(s.queue.indexOf(best), 1);
    if (best.kind === "gift" && !best.ended) best.ended = true;
    best.status = "running"; best.started = t; s.current = best;
    this._save();
    return clone(best);
  };
  P.size = function () { return this._live().length };
  P.current = function () { return clone(this.s.current) };
  P.busy = function () { return !!this.s.current };
  P.complete = function (id, result) {
    var s = this.s, c = s.current;
    if (!c || c.id !== id) return false;
    c.status = "done"; c.done = this.now(); delete c.resume; if (result) c.result = result; c.u = { id: c.u.id, nick: c.u.nick };   /* the list of what is done keeps names, not photo links */
    if (CLS[c.kind] === 1) { var sv = s.served, t = c.done, ms = this.againMs; sv[c.u.id] = t; for (var k in sv) if (t - sv[k] >= ms) delete sv[k] }
    s.hist.unshift(c); if (s.hist.length > KEEP_HIST) s.hist.length = KEEP_HIST;
    s.current = null; s.stats.done++; this._save(); return true;
  };
  /* the game could not finish it: back in line first (fresh start), after 3 tries it waits for the streamer in the review list */
  P.fail = function (id, why) {
    var s = this.s, c = s.current;
    if (!c || c.id !== id) return false;
    s.current = null; s.stats.failed++; c.tries = (c.tries || 0) + 1; delete c.started;
    if (c.tries >= 3) { s.review.unshift({ id: "r" + (++s.seq), u: c.u, coins: c.unit, count: c.count, gift: c.gift, t: this.now(), why: "failed: " + String(why || ""), ch: c }); }
    else { c.status = "queued"; c.resume = true; s.queue.push(c) }
    this._save(); return true;
  };
  /* the connection to the live: down (false) or back (true). While it is down the free turns do not age; when it is back their times
     move on by the time it was down (up to 10 minutes), so nobody loses a place because of the network */
  P.online = function (ok) {
    var s = this.s, t = this.now();
    if (!ok) { if (!s.offAt) { s.offAt = t; this._save() } return }
    if (!s.offAt) return;
    var d = Math.min(MAX_PAUSE, Math.max(0, t - s.offAt));
    s.queue.forEach(function (q) { if (CLS[q.kind] === 1) { q.act = (q.act || q.t) + d; if (q.bump != null) q.bump += d } });
    s.offAt = 0; this._save();
  };
  P.isOnline = function () { return !this.s.offAt };
  /* the streamer's controls */
  P.pause = function (on) { this.s.paused = on !== false; this._save() };
  P.paused = function () { return !!this.s.paused };
  P.pin = function (id) { var c = this._find(id); if (!c) return false; c.pin = ++this.s.pin; this._save(); return true };
  P.unpin = function (id) { var c = this._find(id); if (!c) return false; delete c.pin; this._save(); return true };
  P.drop = function (id) { var s = this.s, c = this._find(id); if (!c || c.kind === "gift") return false; s.queue.splice(s.queue.indexOf(c), 1); this._save(); return true };   /* gifts can never be dropped */
  P._find = function (id) { for (var i = 0; i < this.s.queue.length; i++) if (this.s.queue[i].id === id) return this.s.queue[i]; return null };
  /* a gift from the review list, once the streamer has checked its real coin value in TikTok */
  P.approve = function (rid, coins) {
    var s = this.s, r = null, i;
    for (i = 0; i < s.review.length; i++) if (s.review[i].id === rid) { r = s.review[i]; break }
    if (!r || !(Number(coins) > 0)) return false;
    s.review.splice(i, 1);
    if (r.ch) { var c = r.ch; c.status = "queued"; c.tries = 0; delete c.resume; s.queue.push(c) }
    else { var n = Math.max(1, Math.floor(Number(r.count) || 1)); this._new("gift", r.u, { value: Number(coins) * n, unit: Number(coins), count: n, gift: r.gift, giftId: "", streak: null, ended: true, eids: [], approved: true }) }
    this._save(); return true;
  };
  P.reviewList = function () { return clone(this.s.review) };
  P.place = function (id) { var q = this._order(); for (var i = 0; i < q.length; i++) if (q[i].id === id) return i + 1; return 0 };   /* no copies: called on every new turn */
  P.pendingFor = function (uid) { return this.s.queue.filter(function (q) { return q.u.id === uid && q.kind === "gift" }).length };
  P.tapsOf = function (uid) { return this.s.taps[uid] || 0 };
  P.comments = function (n) { return clone(this.s.chat.slice(0, n || 50)) };
  P.markRead = function () { this.s.chat.forEach(function (c) { c.read = true }); this._save() };
  P.history = function (n) { return clone(this.s.hist.slice(0, n || 20)) };
  P.summary = function () {
    var s = this.s, q = this._live(), by = function (k) { return q.filter(function (x) { return x.kind === k }).length };
    return { mode: this.mode, paused: s.paused, online: !s.offAt, current: clone(s.current), gifts: by("gift"), likes: by("like"), comments: by("comment"), free: by("like") + by("comment"), likeTotal: s.likes,
      unread: s.chat.filter(function (c) { return !c.read }).length, review: s.review.length, stats: clone(s.stats) };
  };
  /* simulation and the real live keep separate queues: switching swaps them, nothing is carried over */
  P.setMode = function (m) { m = m === "sim" ? "sim" : "live"; if (m === this.mode) return false; this._save(); this.mode = m; this._load(); this._save(); return true };
  P.clearAll = function () { if (this.mode !== "sim") return false; this.s = fresh(); this._seen = {}; this._save(); return true };   /* only the simulation can be wiped */

  return { EventManager: EventManager, cmp: cmp, memStore: memStore, CLS: CLS };
});
