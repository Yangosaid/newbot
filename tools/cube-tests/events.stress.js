/* 🧪 The event manager (app/src/main/assets/lib/live-events.js) under a simulated busy live: the real module, a simulated clock,
   no browser, no dependencies.   Run: node tools/cube-tests/events.stress.js   (about half a minute)
   Options: HOURS=2 SEEDS=2 (each load is run this long, with this many random seeds); RULE=old runs the same lives with the
   free-turn order and the saving of 2026-12-27 (every tap moves a person to the front, 10 min behind after a turn, a save per
   event), to compare: the fairness checks are then reported, not enforced. EM_PATH=… tests another copy of the module.

   The live, per load (light: 6 new people a minute, medium: 20, heavy: 60), as the 2-hour simulation in docs/cube-live/events.md:
   · people arrive at random and stay a while (45%: about 1 min, 40%: about 4 min, 15%: about 15 min); 40% tap or comment once,
     40% now and then (about every 45 s), 20% without a break (about every 2 s, 1-15 taps each time); a quarter of them write
   · gifts at random (light 0.3, medium 0.5, heavy 1 a minute) with coins as on a real live (60% 1, 15% 5, 10% 20, 8% 99,
     5% 199, 1.5% 500, 0.5% 1000); a third of the small ones come as a combo (2-6 parts over a few seconds, then its end)
   · the game: one challenge at a time, as long as the app's typical solve (2×2 13 s, 3×3 21 s … 7×7 160 s)
   · 2% of the events arrive twice (a reconnection); the connection is down for 2 minutes twice an hour (what is sent then is
     lost); the app crashes every 20 minutes (a new event manager from what was saved: taps not saved yet are lost) and the last
     gifts are sent again after it
   Checks (exit code 1 if one fails):
   · every gift that arrived is played exactly once (none lost, none twice), across the crashes; a repeated gift is ignored
   · never two challenges at once, the running one is never replaced; each challenge handed out is the first in the rule's
     order: gifts before free turns, more coins first, equal coins in arrival order
   · free turns do not run out while the connection is down
   · the cost: time per event (p99 under 0.5 ms on a desktop), saves (taps and comments at most once per 1.5 s), the saved
     state under 150 KB
   · fairness: someone who taps without a break gets the cube at most 6× as often (heavy), 5× (medium), 3× (light) as
     someone who tapped once; at least 85% (busy) / 75% (light) of free turns find their person still in the live
   · what the screen tells people, and whether it comes true: a gift's line says its place ("#2" or "next"): at least 80% of
     them must come true (the challenge starts no later than said; only a bigger gift, or one cut by a crash, goes ahead). A newcomer's line says "in
     line" (cube.html, tapHtml): no place. With RULE=old the newcomer's place is measured as the screen said it then ("#3 · ≈40 s"
     or "next" for everyone). */
"use strict";
const path = require("path");
const { EventManager, memStore } = require(process.env.EM_PATH || path.join(__dirname, "../../app/src/main/assets/lib/live-events.js"));

const DUR = { 2: 13, 3: 21, 4: 48, 5: 72, 6: 118, 7: 160 };   /* seconds a whole challenge takes (cube.html's starting values) */
const sizeOf = c => c >= 1000 ? 7 : c >= 500 ? 6 : c >= 100 ? 5 : c >= 10 ? 4 : 3;
const COINS = [[.6, 1], [.15, 5], [.10, 20], [.08, 99], [.05, 199], [.015, 500], [.005, 1000]];
const LOADS = [["light", 6, .3, 3, .75], ["medium", 20, .5, 5, .85], ["heavy", 60, 1, 6, .85]];
const HOURS = +(process.env.HOURS || 2), SEEDS = +(process.env.SEEDS || 2), OLD = process.env.RULE === "old";
const RULE = OLD ? { bumpMs: 0, againMs: 600000, saveMs: 0 } : {};

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const expo = (r, mean) => -Math.log(1 - r()) * mean;
const AV = i => "https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/" + (1e15 + i * 7919).toString(16) + "~c5_100x100.jpeg?lk3s=a5d48078&nonce=" + i + "&x-expires=1735430400&x-signature=AbCdEfGhIjKlMnOpQrStUvWxYz" + i + "%3D";

function makeLive(seed, perMin, giftsPerMin) {
  const r = rng(seed), T = HOURS * 3600e3, ev = [], people = [];
  const user = p => ({ id: p.id, nick: "Viewer " + p.n, avatar: AV(p.n), avatarHD: AV(p.n).replace("100x100", "720x720") });
  for (let t = expo(r, 60e3 / perMin); t < T; t += expo(r, 60e3 / perMin)) {
    const k = r(), stay = expo(r, k < .45 ? 60e3 : k < .85 ? 240e3 : 900e3), b = r();
    const p = { id: "u" + people.length, n: people.length, type: b < .4 ? "single" : b < .8 ? "sometimes" : "nonstop", arrive: t, leave: t + stay, turns: 0, gone: 0 };
    people.push(p); p.user = user(p); const writes = r() < .25;
    if (p.type === "single") { const u = t + r() * Math.min(stay, 30e3); if (u < T) ev.push({ t: u, p, kind: writes ? "chat" : "like", n: 1 }) }
    else for (let u = t + r() * 5e3; u < Math.min(p.leave, T); u += expo(r, p.type === "nonstop" ? 2e3 : 45e3)) ev.push({ t: u, p, kind: writes && r() < .5 ? "chat" : "like", n: p.type === "nonstop" ? 1 + Math.floor(r() * 15) : 1 });   /* the live ends at T */
  }
  let g = 0;
  for (let t = expo(r, 60e3 / giftsPerMin); t < T; t += expo(r, 60e3 / giftsPerMin)) {
    const here = people.filter(p => p.arrive <= t && p.leave > t), p = here.length ? here[Math.floor(r() * here.length)] : people[Math.floor(r() * people.length)];
    let x = r(), coins = 1; for (const [pr, c] of COINS) { if (x < pr) { coins = c; break } x -= pr }
    if (coins <= 5 && r() < .33) { const parts = 2 + Math.floor(r() * 5), st = p.id + "|" + coins + "|" + (++g); let u = t;
      for (let i = 0; i < parts; i++) { ev.push({ t: u, p, kind: "gift", coins, n: 1 + Math.floor(r() * 3), streak: st, end: i === parts - 1 }); u += 300 + r() * 900 } }
    else ev.push({ t, p, kind: "gift", coins, n: 1 });
  }
  ev.sort((a, b) => a.t - b.t); ev.forEach((e, i) => { e.id = "e" + i });
  const twice = ev.filter(() => r() < .02).map(e => Object.assign({}, e, { t: Math.min(T, e.t + 500 + r() * 2500), again: true }));
  return { ev: ev.concat(twice).sort((a, b) => a.t - b.t), people, T };
}

function run(live) {
  const clock = { t: 0 }, mem = memStore(); let sets = 0, softSets = 0, soft = false, maxState = 0, timers = [];
  const store = { get: k => mem.get(k), set: (k, v) => { sets++; if (soft) softSets++; if (v.length > maxState) maxState = v.length; mem.set(k, v) } };
  const defer = (f, ms) => { timers.push({ at: clock.t + ms, f: () => { soft = true; try { f() } finally { soft = false } } }); return timers.length };
  const make = () => new EventManager(Object.assign({ now: () => clock.t, store, defer, settleMs: 2500 }, RULE));
  let em = make();
  const P = new Map(live.people.map(p => [p.id, p])), bad = [], pushT = [], arrived = new Map(), played = new Map(), giftWait = [], freeWait = [];
  const promise = [], giftCh = new Set(); let said = 0, kept = 0, gSaid = 0, gKept = 0;
  let cur = null, curEnd = 0, free = 0, freeHere = 0, crashes = 0, outages = 0, offline = false, lost = 0, dupGifts = 0, dupIgnored = 0, lastGifts = [], aliveOff = null, events = 0;
  const due = () => { if (!timers.length) return; const now = timers.filter(x => x.at <= clock.t); if (!now.length) return; timers = timers.filter(x => x.at > clock.t); now.forEach(x => x.f()) };
  const ordered = q => {   /* the rule, checked on the copy the module gives: gifts (more coins, then arrival) before free turns */
    const g = q.filter(c => !c.resume && !c.pin), firstFree = g.findIndex(c => c.kind !== "gift");
    if (firstFree >= 0 && g.slice(firstFree).some(c => c.kind === "gift")) return "a gift waits behind a free turn";
    const gs = g.filter(c => c.kind === "gift");
    for (let i = 1; i < gs.length; i++) if (gs[i].value > gs[i - 1].value || (gs[i].value === gs[i - 1].value && gs[i].seq < gs[i - 1].seq)) return "gifts out of order: " + gs[i - 1].value + " before " + gs[i].value;
    return "";
  };
  const game = () => {
    if (cur && clock.t >= curEnd) {
      if (!em.complete(cur.id, { t: curEnd - cur.started })) bad.push("could not complete " + cur.id);
      if (cur.kind === "gift") (cur.eids || []).forEach(id => played.set(id, (played.get(id) || 0) + 1));
      cur = null;
    }
    if (cur) { if (em.next() !== null) bad.push("a second challenge was handed out while one runs"); const c = em.current(); if (!c || c.id !== cur.id) bad.push("the running challenge was replaced"); return }
    const q = em.peek(), c = em.next(); if (!c) return;
    if (!q.length || q[0].id !== c.id) bad.push("handed out " + c.kind + " " + c.id + " instead of the first in line " + (q[0] && q[0].id));
    const o = ordered(q); if (o) bad.push(o);
    cur = c; cur.started = clock.t; curEnd = clock.t + DUR[c.kind === "gift" ? sizeOf(c.value) : 2] * 1000;
    for (let i = promise.length - 1; i >= 0; i--) { const x = promise[i]; x.seen++; if (x.id === c.id) { if (x.g) gKept++; else kept++; promise.splice(i, 1) } else if (x.seen >= x.place) promise.splice(i, 1) }
    if (c.kind === "gift") { const first = Math.min(...(c.eids || []).map(id => arrived.has(id) ? arrived.get(id) : clock.t)); if (!c.resume) giftWait.push(clock.t - first) }
    else if (!c.resume) { const p = P.get(c.u.id); free++; p.turns++; if (clock.t < p.leave) freeHere++; freeWait.push(clock.t - c.t) }
  };
  const step = t => { while (clock.t < t) { clock.t = Math.min(t, clock.t + 700); due(); game() } };   /* the app's kick runs every 0.7 s */
  const nextCrash = () => (crashes + 1) * 20 * 60e3, outageAt = k => (k + .5) * 30 * 60e3;
  for (const e of live.ev) {
    step(e.t);
    /* the connection drops: every free turn waiting then must still wait when it is back, unless it was played meanwhile */
    if (!offline && outages < live.T / 1800e3 && clock.t >= outageAt(outages)) { offline = true; if (em.online) em.online(false); aliveOff = em.peek().filter(c => c.kind !== "gift").map(c => c.id) }
    if (offline && clock.t >= outageAt(outages) + 120e3) { offline = false; outages++;
      const now = new Set(em.peek().map(c => c.id).concat(cur ? [cur.id] : [])), gone = aliveOff.filter(id => !now.has(id) && !(em.history(200) || []).some(h => h.id === id));
      if (gone.length) bad.push(gone.length + " free turns ran out while the connection was down"); if (em.online) em.online(true) }
    if (offline) { lost++; continue }
    if (clock.t >= nextCrash()) {   /* the app is killed: a new event manager from what was saved; the game starts over */
      crashes++; timers = []; em = make(); cur = null;
      lastGifts.forEach(x => { const r = em.push(x); if (r.why === "dup") dupIgnored++; else bad.push("a gift sent again after the crash was not recognised") });
    }
    const p = e.p, msg = e.kind === "gift" ? { type: "gift", src: "live", id: e.id, user: p.user, coins: e.coins, count: e.n, gift: "G", streak: e.streak, end: e.end }
      : e.kind === "chat" ? { type: "chat", src: "live", id: e.id, user: p.user, text: "hola " + e.id } : { type: "like", src: "live", id: e.id, user: p.user, count: e.n };
    soft = e.kind !== "gift"; const a = process.hrtime.bigint(), res = em.push(msg); pushT.push(Number(process.hrtime.bigint() - a) / 1e6); soft = false; events++;
    /* a new gift, or (RULE=old) a new free turn: the place the screen says, and later whether it came true */
    if (res.ok && res.ch) {
      const isNew = e.kind === "gift" ? !giftCh.has(res.ch.id) : OLD && (res.fresh !== undefined ? res.fresh : res.ch.aseq === res.ch.seq);
      const ps = isNew ? em.place(res.ch.id) : 0;
      if (ps) { if (e.kind === "gift") { giftCh.add(res.ch.id); gSaid++ } else said++; promise.push({ id: res.ch.id, place: ps, seen: 0, g: e.kind === "gift" }) }
    }
    if (e.kind === "gift") {
      if (e.again) { dupGifts++; if (res.why === "dup") dupIgnored++; else bad.push("a gift sent twice was taken twice") }
      else { if (!res.ok) bad.push("a gift was refused: " + res.why); arrived.set(e.id, e.t); lastGifts.push(msg); if (lastGifts.length > 5) lastGifts.shift() }
    }
  }
  for (let guard = 0; guard < 4000 && (em.size() || cur); guard++) step(clock.t + 700);   /* the live ends: the game plays what still waits... */
  for (const [id] of arrived) { const n = played.get(id) || 0; if (n !== 1) bad.push("a gift was played " + n + " times (" + id + ")") }
  const q = (a, f) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(f * s.length))] };
  const byType = {}; for (const p of live.people) { const b = byType[p.type] || (byType[p.type] = { n: 0, got: 0 }); b.n++; if (p.turns) b.got++ }
  const share = t => byType[t] ? byType[t].got / byType[t].n : 0;
  return { kept: kept / Math.max(1, said), gKept: gKept / Math.max(1, gSaid), gSaid, events, gifts: arrived.size, dupGifts, dupIgnored, crashes, outages, lost, free, freePerH: free / HOURS, here: free ? freeHere / free : 1,
    single: share("single"), sometimes: share("sometimes"), nonstop: share("nonstop"), ratio: share("nonstop") / Math.max(1e-9, share("single")),
    gw50: q(giftWait, .5) / 1e3, gw90: q(giftWait, .9) / 1e3, fw50: q(freeWait, .5) / 1e3, fw90: q(freeWait, .9) / 1e3,
    p50: q(pushT, .5), p99: q(pushT, .99), max: q(pushT, 1), setsPerMin: sets / (live.T / 60e3), softPerMin: softSets / (live.T / 60e3), hardPerMin: (sets - softSets) / (live.T / 60e3),
    stateKB: maxState / 1024, bad, steady: share("nonstop") / Math.max(1e-9, share("sometimes")) };
}

console.log("Event manager under a simulated live (" + HOURS + " h, " + SEEDS + " seeds per load" + (OLD ? ", RULE=old: the order and saving of 2026-12-27" : "") + ")");
let fails = 0;
const fmt = (x, d) => x.toFixed(d == null ? 1 : d);
for (const [name, perMin, giftsPerMin, maxRatio, minHere] of LOADS) {
  const R = []; for (let s = 1; s <= SEEDS; s++) R.push(run(makeLive(s * 7919 + perMin, perMin, giftsPerMin)));
  const avg = k => R.reduce((a, r) => a + r[k], 0) / R.length, mx = k => Math.max(...R.map(r => r[k]));
  const bad = [].concat(...R.map(r => r.bad));
  const limits = [
    [mx("p99") < .5, "an event took " + fmt(mx("p99"), 3) + " ms at p99 (limit 0.5)"],
    [mx("stateKB") < 150, "the saved state reached " + fmt(mx("stateKB")) + " KB (limit 150)"],
    [OLD || mx("softPerMin") <= 60 / 1.5 + .5, "taps and comments saved " + fmt(mx("softPerMin")) + " times a minute (limit 40: once per 1.5 s)"],
  ];
  if (!OLD) limits.push([avg("gKept") >= .8, "only " + fmt(avg("gKept") * 100, 0) + "% of the places said to gifters came true (limit 80%)"], [avg("ratio") <= maxRatio, "someone tapping without a break got the cube " + fmt(avg("ratio")) + "× as often as someone who tapped once (limit " + maxRatio + "×)"],
    [avg("here") >= minHere, "only " + fmt(avg("here") * 100, 0) + "% of free turns found their person still there (limit " + minHere * 100 + "%)"]);
  const failed = bad.concat(limits.filter(l => !l[0]).map(l => l[1]));
  console.log("\n" + name.padEnd(7) + " " + perMin + " new people/min, " + giftsPerMin + " gifts/min · " + Math.round(avg("events")) + " events (" + fmt(avg("events") / (HOURS * 3600)) + "/s), " + Math.round(avg("gifts")) + " gifts, " + Math.round(avg("dupGifts")) + " sent twice, " + avg("crashes") + " crashes, " + avg("outages") + " outages (" + Math.round(avg("lost")) + " events lost in them)");
  console.log("  free turns " + fmt(avg("freePerH"), 0) + "/h · person still there " + fmt(avg("here") * 100, 0) + "% · got a free turn: tapped once " + fmt(avg("single") * 100, 0) + "%, now and then " + fmt(avg("sometimes") * 100, 0) + "%, nonstop " + fmt(avg("nonstop") * 100, 0) + "% → nonstop ÷ once " + fmt(avg("ratio")) + "×, nonstop ÷ now and then " + fmt(avg("steady")) + "×");
  console.log("  places said: to gifters, " + fmt(avg("gKept") * 100, 0) + "% came true (" + Math.round(avg("gSaid")) + ") · to newcomers, " + (OLD ? "to every one, " + fmt(avg("kept") * 100, 0) + "% came true" : "none (“in line”)"));
  console.log("  wait: gifts p50 " + fmt(avg("gw50"), 0) + " s, p90 " + fmt(avg("gw90"), 0) + " s · free turns p50 " + fmt(avg("fw50"), 0) + " s, p90 " + fmt(avg("fw90"), 0) + " s");
  console.log("  cost: per event p50 " + fmt(avg("p50") * 1000, 0) + " µs, p99 " + fmt(avg("p99") * 1000, 0) + " µs, max " + fmt(mx("max"), 1) + " ms · saves " + fmt(avg("setsPerMin")) + "/min (taps and comments " + fmt(avg("softPerMin")) + ", gifts, challenges and the rest " + fmt(avg("hardPerMin")) + ") · saved state at most " + fmt(mx("stateKB")) + " KB");
  /* problems of the same kind are counted together (the numbers in them aside) */
  const kinds = new Map(); failed.forEach(f => { const k = f.replace(/\d+(\.\d+)?/g, "#"), x = kinds.get(k); if (x) x.n++; else kinds.set(k, { n: 1, first: f }) });
  if (failed.length) { fails += failed.length; kinds.forEach(x => console.log("  ✗ " + (x.n > 1 ? x.n + "× " : "") + x.first)) } else console.log("  ✓ all checks passed");
}
console.log("\n" + (fails ? fails + " problems" : "ALL PASSED"));
process.exit(fails ? 1 : 0);
