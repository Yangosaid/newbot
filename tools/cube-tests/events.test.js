/* Tests for the gift priority queue (app/src/main/assets/lib/live-events.js). Run: node tools/cube-tests/events.test.js
   No dependencies. Every rule of the brief has a test; the mandatory scenario is test 1. Free turns (taps and comments) go
   newest first since 2026-12-27 (the streamer's request): tests 1, 6, 16, 17 were changed for it, 20 to 23 are new. Since 2026-12-28
   a waiting person moves to the front at most once a minute, someone served waits an hour behind newcomers, the connection state
   stops the 3-minute clock, and taps and comments are saved in batches: tests 20 to 22 were changed for it, 25 to 29 are new.
   The same module under a simulated busy live (thousands of people, 2 hours): tools/cube-tests/events.stress.js */
"use strict";
const assert = require("assert");
const path = require("path");
const { EventManager, memStore } = require(process.env.EM_PATH || path.join(__dirname, "../../app/src/main/assets/lib/live-events.js"));

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ✓ " + name) }
  catch (e) { failed++; console.log("  ✗ " + name + "\n      " + (e && e.stack || e).split("\n").slice(0, 3).join("\n      ")) }
}
function rig(o) {
  const clock = { t: 1_000_000 }, store = (o && o.store) || memStore();
  const em = new EventManager(Object.assign({ now: () => clock.t, store, settleMs: 2500 }, o || {}));
  let n = 0;
  const gift = (user, coins, extra) => { clock.t += 7; n++; return em.push(Object.assign({ type: "gift", src: em.mode, id: "e" + n + "_" + user, user: { id: user, nick: user }, coins, count: 1, gift: "G" }, extra || {})) };
  return { em, clock, store, gift };
}
/* run the queue to the end: the nick and coins of every challenge in the order the game would get them */
function drain(em, clock) {
  const out = [];
  for (let guard = 0; guard < 1000; guard++) {
    const c = em.next();
    if (!c) { if (!em.peek().length) break; clock.t += 3000; continue }
    assert.strictEqual(em.next(), null, "a second challenge was handed out while one is running");
    out.push(c.kind === "gift" ? c.u.nick + ":" + c.value : c.kind + ":" + c.u.nick);
    clock.t += 1000; assert.ok(em.complete(c.id));
  }
  return out;
}

console.log("Event manager (gift priority)");

test("1. mandatory scenario: 10 is running; 20,100,50,100,5 then 200,50 arrive; nothing interrupts it; then 200,100a,100b,50a,50b,20,5, then the free turns, the newest first", () => {
  const { em, clock, gift } = rig();
  gift("start", 10);
  const run = em.next();
  assert.strictEqual(run.value, 10);
  em.push({ type: "chat", src: "live", id: "c1", user: { id: "viewerC" }, text: "hola" });
  for (let i = 0; i < 20; i++) em.push({ type: "like", src: "live", id: "l" + i, user: { id: "viewerL" }, count: 1 });   /* viewerL tapped after viewerC wrote */
  [["u20", 20], ["u100a", 100], ["u50a", 50], ["u100b", 100], ["u5", 5]].forEach(([u, c]) => { gift(u, c); assert.strictEqual(em.next(), null, "interrupted by a gift of " + c) });
  [["u200", 200], ["u50b", 50]].forEach(([u, c]) => { gift(u, c); assert.strictEqual(em.next(), null) });
  assert.deepStrictEqual(em.current().id, run.id, "the running challenge changed");
  assert.deepStrictEqual(em.peek().map(c => c.kind === "gift" ? c.value : c.kind), [200, 100, 100, 50, 50, 20, 5, "like", "comment"]);
  assert.ok(em.complete(run.id));
  assert.deepStrictEqual(drain(em, clock), ["u200:200", "u100a:100", "u100b:100", "u50a:50", "u50b:50", "u20:20", "u5:5", "like:viewerL", "comment:viewerC"]);
});

test("2. different values: A100 B5 C50 D20 → A C D B, whatever the arrival order", () => {
  const { em, clock, gift } = rig();
  gift("A", 100); gift("B", 5); gift("C", 50); gift("D", 20);
  assert.deepStrictEqual(drain(em, clock), ["A:100", "C:50", "D:20", "B:5"]);
});

test("3. equal values: Ahmed 10:00:01, Mohamed 10:00:03, Ali 10:00:05 (all 50) → in that order", () => {
  const { em, clock } = rig();
  [["Ahmed", 1000], ["Mohamed", 2000], ["Ali", 2000]].forEach(([u, dt], i) => { clock.t += dt; em.push({ type: "gift", src: "live", id: "x" + i, user: { id: u, nick: u }, coins: 50, count: 1 }) });
  assert.deepStrictEqual(drain(em, clock), ["Ahmed:50", "Mohamed:50", "Ali:50"]);
});

test("4. equal values in the same millisecond: still first come, first served (arrival sequence)", () => {
  const { em, clock } = rig();
  ["p1", "p2", "p3", "p4"].forEach((u, i) => em.push({ type: "gift", src: "live", id: "s" + i, user: { id: u, nick: u }, coins: 30, count: 1 }));
  assert.deepStrictEqual(drain(em, clock), ["p1:30", "p2:30", "p3:30", "p4:30"]);
});

test("5. dynamic re-ordering: Ahmed 10 running; Mohamed 20, Ali 100, Yousef 5, Saeed 50, then a 200 → 200, Ali, Saeed, Mohamed, Yousef", () => {
  const { em, clock, gift } = rig();
  gift("Ahmed", 10); const a = em.next();
  gift("Mohamed", 20); gift("Ali", 100); gift("Yousef", 5); gift("Saeed", 50);
  assert.deepStrictEqual(em.peek().map(c => c.u.nick), ["Ali", "Saeed", "Mohamed", "Yousef"]);
  gift("Big", 200);
  assert.deepStrictEqual(em.peek().map(c => c.u.nick), ["Big", "Ali", "Saeed", "Mohamed", "Yousef"]);
  em.complete(a.id);
  assert.deepStrictEqual(drain(em, clock), ["Big:200", "Ali:100", "Saeed:50", "Mohamed:20", "Yousef:5"]);
});

test("6. gifts always before taps and comments, however many taps and comments came first; then the newest free turn first", () => {
  const { em, clock, gift } = rig();
  for (let i = 0; i < 40; i++) { clock.t += 5; em.push({ type: "chat", src: "live", id: "c" + i, user: { id: "c" + i }, text: "hi " + i }) }
  for (let i = 0; i < 90; i++) { clock.t += 5; em.push({ type: "like", src: "live", id: "l" + i, user: { id: "l" + (i % 3) }, count: 5 }) }
  gift("late", 1);
  const order = drain(em, clock);
  assert.strictEqual(order[0], "late:1");
  /* l2, l1, l0 tapped last (in that order back from the end), then the comments from the newest c39 to the oldest c0 */
  assert.deepStrictEqual(order.slice(1, 6), ["like:l2", "like:l1", "like:l0", "comment:c39", "comment:c38"]);
  assert.strictEqual(order[order.length - 1], "comment:c0");
});

test("7. one supporter, several gifts: each one kept (own challenge), counted, never merged into another person's", () => {
  const { em, clock, gift } = rig();
  gift("sara", 10); gift("sara", 10); gift("omar", 10); gift("sara", 99);
  assert.strictEqual(em.pendingFor("sara"), 3);
  assert.strictEqual(em.summary().stats.coins, 129);
  assert.deepStrictEqual(drain(em, clock), ["sara:99", "sara:10", "sara:10", "omar:10"]);
});

test("8. the same event twice (and again after a restart or a reconnection) is processed once", () => {
  const store = memStore();
  const { em } = rig({ store });
  const e = { type: "gift", src: "live", id: "MSG-1", user: { id: "z" }, coins: 5, count: 1 };
  assert.ok(em.push(e).ok);
  assert.strictEqual(em.push(e).why, "dup");
  const em2 = new EventManager({ store, now: () => 2e6 });
  assert.strictEqual(em2.push(e).why, "dup", "a replay after restart was processed again");
  assert.strictEqual(em2.peek().length, 1);
  assert.strictEqual(em2.summary().stats.dup, 1);
});

test("9. a gift without a real coin value is never queued with an invented value: it waits for review", () => {
  const { em } = rig();
  [undefined, null, 0, -5, "abc", NaN, Infinity].forEach((v, i) => assert.strictEqual(em.push({ type: "gift", src: "live", id: "bad" + i, user: { id: "u" + i }, coins: v, count: 1 }).why, "review"));
  assert.strictEqual(em.push({ type: "gift", src: "live", id: "badn", user: { id: "un" }, coins: 5, count: 0 }).why, "review");
  assert.strictEqual(em.peek().length, 0);
  assert.strictEqual(em.reviewList().length, 8);
  const r = em.reviewList()[0];
  assert.ok(em.approve(r.id, 30));
  assert.strictEqual(em.peek()[0].value, 30);
});

test("10. a gift streak (combo) is one challenge with the real total; it starts only once the streak has ended", () => {
  const { em, clock } = rig();
  const st = { type: "gift", src: "live", user: { id: "rose", nick: "rose" }, coins: 1, gift: "Rose", streak: "rose|5655|77" };
  em.push(Object.assign({ id: "r1", count: 1 }, st));
  assert.strictEqual(em.next(), null, "started while the streak was still running");
  clock.t += 500; em.push(Object.assign({ id: "r2", count: 2 }, st));
  clock.t += 500; em.push(Object.assign({ id: "r3", count: 2, end: true }, st));
  const c = em.next();
  assert.strictEqual(c.value, 5); assert.strictEqual(c.count, 5); assert.deepStrictEqual(c.eids, ["r1", "r2", "r3"]);
});

test("10b. the streak's closing message (no new gifts in it) lets the challenge start at once", () => {
  const { em } = rig();
  const st = { type: "gift", src: "live", user: { id: "rose" }, coins: 1, streak: "rose|1|9" };
  em.push(Object.assign({ id: "q1", count: 3 }, st));
  assert.strictEqual(em.next(), null);
  assert.ok(em.push({ type: "giftend", src: "live", user: { id: "rose" }, streak: "rose|1|9" }).ok);
  assert.strictEqual(em.next().value, 3);
});

test("11. a higher streak still being sent is waited for (a lower ready gift does not jump ahead); a silent streak starts after the settle time", () => {
  const { em, clock } = rig();
  em.push({ type: "gift", src: "live", id: "big1", user: { id: "big" }, coins: 100, count: 1, streak: "big|1|1" });
  em.push({ type: "gift", src: "live", id: "small", user: { id: "small" }, coins: 1, count: 1 });
  assert.strictEqual(em.next(), null);
  clock.t += 2600;
  assert.strictEqual(em.next().u.id, "big");
});

test("12. a streak that continues after its challenge started becomes a new challenge (the running one is not touched)", () => {
  const { em, clock } = rig();
  const st = { type: "gift", src: "live", user: { id: "k" }, coins: 10, streak: "k|1|1" };
  em.push(Object.assign({ id: "k1", count: 1 }, st)); clock.t += 3000;
  const run = em.next(); assert.strictEqual(run.value, 10);
  em.push(Object.assign({ id: "k2", count: 3, end: true }, st));
  assert.strictEqual(em.current().value, 10, "the running challenge was changed");
  em.complete(run.id);
  assert.strictEqual(em.next().value, 30);
});

test("13. simulation and real events never mix: separate queues, separate storage, test gifts refused in the real mode", () => {
  const store = memStore();
  const em = new EventManager({ store, mode: "live" });
  assert.strictEqual(em.push({ type: "gift", src: "sim", id: "t1", user: { id: "tester" }, coins: 99, count: 1 }).why, "mode");
  em.push({ type: "gift", src: "live", id: "real1", user: { id: "real" }, coins: 1, count: 1 });
  em.setMode("sim");
  assert.strictEqual(em.peek().length, 0, "the real gift appeared in the simulation");
  assert.strictEqual(em.push({ type: "gift", src: "live", id: "real2", user: { id: "real" }, coins: 1, count: 1 }).why, "mode");
  em.push({ type: "gift", src: "sim", id: "t2", user: { id: "tester" }, coins: 99, count: 1 });
  em.setMode("live");
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["real"]);
  assert.strictEqual(em.clearAll(), false, "the real queue can be wiped");
  assert.ok(store.get("cube_ev_live") && store.get("cube_ev_sim"));
});

test("14. crash in the middle of a challenge: after restart it runs again first (fresh), even before a bigger gift; nothing is lost", () => {
  const store = memStore();
  const { em, gift } = rig({ store });
  gift("cut", 10); const run = em.next(); gift("other", 500);
  const em2 = new EventManager({ store, now: () => 9e6 });
  assert.strictEqual(em2.busy(), false);
  const again = em2.next();
  assert.strictEqual(again.id, run.id); assert.strictEqual(again.tries, 1);
  em2.complete(again.id);
  assert.strictEqual(em2.next().u.id, "other");
});

test("15. a challenge the game could not finish is retried first; after 3 failures it goes to review (never lost)", () => {
  const { em, gift } = rig();
  gift("f", 10); gift("g", 1);
  for (let i = 0; i < 3; i++) { const c = em.next(); assert.strictEqual(c.u.id, "f"); assert.ok(em.fail(c.id, "test")) }
  assert.strictEqual(em.reviewList().length, 1);
  assert.strictEqual(em.next().u.id, "g");
  em.complete(em.current().id);
  assert.ok(em.approve(em.reviewList()[0].id, 10));
  assert.strictEqual(em.next().u.id, "f");
});

test("16. taps are counted, not queued one by one: one tap is enough, more taps while waiting go to the same turn; a threshold still works if set", () => {
  const { em } = rig();
  const r = em.push({ type: "like", src: "live", id: "L0", user: { id: "fan" }, count: 1 });
  assert.ok(r.ch && r.ch.kind === "like", "one tap did not give a turn");
  for (let i = 1; i < 100; i++) em.push({ type: "like", src: "live", id: "L" + i, user: { id: "fan" }, count: 1 });
  assert.strictEqual(em.summary().likeTotal, 100);
  assert.strictEqual(em.summary().likes, 1, "more than one pending turn for the same person");
  assert.strictEqual(em.peek()[0].taps, 100);
  const t15 = rig({ tapN: 15 }).em;
  for (let i = 0; i < 14; i++) assert.strictEqual(t15.push({ type: "like", src: "live", id: "T" + i, user: { id: "fan" }, count: 1 }).ch, null);
  assert.strictEqual(t15.summary().likes, 0); assert.strictEqual(t15.tapsOf("fan"), 14);
  assert.ok(t15.push({ type: "like", src: "live", id: "T14", user: { id: "fan" }, count: 1 }).ch);
  t15.push({ type: "like", src: "live", id: "M", user: { id: "fan2" }, count: 40 });
  assert.strictEqual(t15.summary().likes, 2);
});

test("17. comments: kept for the streamer (unread count), one pending turn per person; a turn is dropped after the time without a tap or a comment from that person", () => {
  const { em, clock } = rig({ freeTtl: 60000 });
  em.push({ type: "chat", src: "live", id: "a", user: { id: "c1" }, text: "¿cómo lo haces?" });
  em.push({ type: "chat", src: "live", id: "b", user: { id: "c1" }, text: "wow" });
  em.push({ type: "chat", src: "live", id: "c", user: { id: "c2" }, text: "   " });
  assert.strictEqual(em.summary().comments, 1);
  assert.strictEqual(em.summary().unread, 2);
  em.markRead(); assert.strictEqual(em.summary().unread, 0);
  em.push({ type: "chat", src: "live", id: "d", user: { id: "c3" }, text: "hi" });
  clock.t += 50000; em.push({ type: "like", src: "live", id: "e", user: { id: "c3" }, count: 1 });   /* c3 is still here: their time starts again */
  clock.t += 11000;
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["c3"]); assert.strictEqual(em.summary().stats.expired, 0);
  assert.strictEqual(em.next().u.id, "c3"); assert.strictEqual(em.summary().stats.expired, 1);
});

test("18. pause, resume, the streamer's own pick, and gifts can never be dropped", () => {
  const { em, gift } = rig();
  gift("a", 50); gift("b", 5);
  em.pause(); assert.strictEqual(em.next(), null); em.pause(false);
  const b = em.peek()[1]; assert.ok(em.pin(b.id));
  assert.strictEqual(em.next().u.id, "b");
  assert.strictEqual(em.drop(em.peek()[0].id), false);
});

test("19. 2000 random events: every gift handed out exactly once, never two at a time, always in the rule's order", () => {
  for (let run = 0; run < 25; run++) {
    const { em, clock } = rig();
    const sent = [], got = [];
    let current = null;
    for (let i = 0; i < 80; i++) {
      clock.t += Math.floor(Math.random() * 3);
      const r = Math.random();
      if (r < .6) { const v = [1, 5, 10, 20, 50, 100, 200, 500][Math.floor(Math.random() * 8)]; const id = "g" + i; em.push({ type: "gift", src: "live", id, user: { id: "u" + (i % 9) }, coins: v, count: 1 }); sent.push(id); if (Math.random() < .1) em.push({ type: "gift", src: "live", id, user: { id: "u" }, coins: v, count: 1 }) }
      else if (r < .8) em.push({ type: "like", src: "live", id: "l" + i, user: { id: "v" + (i % 4) }, count: 10 });
      else em.push({ type: "chat", src: "live", id: "c" + i, user: { id: "w" + (i % 5) }, text: "x" });
      if (Math.random() < .3) {
        if (current) { em.complete(current.id); current = null }
        const want = em.peek()[0], c = em.next();
        if (c) { assert.strictEqual(c.id, want.id); if (c.kind === "gift") got.push(c.eids[0]); current = c }
      }
      if (current) assert.strictEqual(em.next(), null);
    }
    if (current) em.complete(current.id);
    let c; while ((c = em.next())) { if (c.kind === "gift") got.push(c.eids[0]); em.complete(c.id) }
    assert.deepStrictEqual(got.slice().sort(), sent.slice().sort(), "a gift was lost or handed out twice");
  }
});

test("20. free turns: whoever tapped or commented last goes next; a new tap or comment moves a waiting person to the front (a minute after the last move); one turn per person, tap or comment", () => {
  const { em, clock, gift } = rig();
  const tap = (id, n) => { clock.t += 10; return em.push({ type: "like", src: "live", id: "t" + clock.t, user: { id, nick: id }, count: n || 1 }) };
  const say = id => { clock.t += 10; return em.push({ type: "chat", src: "live", id: "s" + clock.t, user: { id, nick: id }, text: "hola" }) };
  tap("ana"); say("bo"); tap("cy"); say("di");
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["di", "cy", "bo", "ana"]);
  clock.t += 60000; tap("ana");   /* a minute later ana taps again: first now; still one turn for her */
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["ana", "di", "cy", "bo"]);
  say("cy");    /* cy writes after tapping: the same turn, moved to the front, now a comment */
  assert.deepStrictEqual(em.peek().map(c => c.kind + ":" + c.u.id), ["comment:cy", "like:ana", "comment:di", "comment:bo"]);
  gift("rich", 1);
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["rich", "cy", "ana", "di", "bo"]);
  const run = em.next(); assert.strictEqual(run.u.id, "rich");
  tap("bo");    /* a tap while a gift runs: bo to the front of the free turns, the gift is not touched */
  assert.strictEqual(em.current().id, run.id); assert.deepStrictEqual(em.peek().map(c => c.u.id), ["bo", "cy", "ana", "di"]);
  em.complete(run.id); const b = em.next(); assert.strictEqual(b.u.id, "bo");
  assert.strictEqual(tap("bo").ch, null, "a tap during your own turn gave you a second one");
  assert.strictEqual(em.summary().free, 3);
});

test("21. someone who just had a free turn waits behind those who have not had one (an hour); after that the newest-first order again", () => {
  const { em, clock } = rig();
  const tap = id => { clock.t += 10; em.push({ type: "like", src: "live", id: "t" + clock.t, user: { id }, count: 1 }) };
  tap("old"); tap("fan");
  let c = em.next(); assert.strictEqual(c.u.id, "fan"); clock.t += 20000; em.complete(c.id);
  tap("fan");   /* fan taps again at once: behind old, who has not had a turn */
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["old", "fan"]);
  c = em.next(); assert.strictEqual(c.u.id, "old"); em.complete(c.id);
  tap("new"); assert.deepStrictEqual(em.peek().map(c => c.u.id), ["new", "fan"]);
  const r2 = rig({ againMs: 600000 }); r2.em.push({ type: "like", src: "live", id: "a", user: { id: "x" }, count: 1 }); const x = r2.em.next(); r2.em.complete(x.id);
  r2.clock.t += 600001; r2.em.push({ type: "like", src: "live", id: "b", user: { id: "y" }, count: 1 }); r2.clock.t += 10; r2.em.push({ type: "like", src: "live", id: "c", user: { id: "x" }, count: 1 });
  assert.deepStrictEqual(r2.em.peek().map(c => c.u.id), ["x", "y"], "10 minutes later x still waited behind y (againMs set to 10 min)");
  /* the default: an hour */
  for (const [later, want] of [[59 * 60000, ["y", "x"]], [60 * 60000 + 1, ["x", "y"]]]) {
    const r3 = rig(); r3.em.push({ type: "like", src: "live", id: "a", user: { id: "x" }, count: 1 }); const c3 = r3.em.next(); r3.em.complete(c3.id);
    r3.clock.t += later; r3.em.push({ type: "like", src: "live", id: "b", user: { id: "y" }, count: 1 }); r3.clock.t += 10; r3.em.push({ type: "like", src: "live", id: "c", user: { id: "x" }, count: 1 });
    assert.deepStrictEqual(r3.em.peek().map(c => c.u.id), want, (later / 60000).toFixed(0) + " min after x's turn");
  }
});

test("22. the free line is capped at 100: the one quiet the longest makes room for a newcomer; gifts are never dropped", () => {
  const { em, clock, gift } = rig();
  gift("g", 5);
  for (let i = 0; i < 100; i++) { clock.t += 10; em.push({ type: "like", src: "live", id: "l" + i, user: { id: "v" + i }, count: 1 }) }
  clock.t += 10; em.push({ type: "like", src: "live", id: "again0", user: { id: "v0" }, count: 1 });   /* v0 is active again: not the quietest any more (not moved forward: less than a minute) */
  clock.t += 10; const r = em.push({ type: "chat", src: "live", id: "new", user: { id: "newcomer" }, text: "hi" });
  assert.ok(r.ch && r.fresh, "a newcomer was refused because the line was full");
  const ids = em.peek().map(c => c.u.id);
  assert.strictEqual(ids.length, 101); assert.strictEqual(ids[0], "g"); assert.strictEqual(ids[1], "newcomer"); assert.strictEqual(ids[2], "v99");
  assert.ok(ids.includes("v0"), "v0 tapped a moment ago and was dropped");
  assert.ok(!ids.includes("v1"), "the quietest one (v1) was kept"); assert.ok(ids.includes("v2"));
});

test("23. a line saved by the earlier version (likes, then comments, in arrival order) loads and follows the new order", () => {
  const store = memStore(), t = 1_000_000;
  const q = [["like", "a", 1], ["comment", "b", 2], ["gift", "g", 3], ["like", "c", 4]].map(([k, id, n]) => ({ id: k[0] + n, kind: k, cls: { gift: 0, like: 1, comment: 2 }[k], u: { id, nick: id, av: "", avHD: "" }, seq: n, t: t + n, upd: t + n, status: "queued", value: k === "gift" ? 5 : 0, ended: true }));
  store.set("cube_ev_live", JSON.stringify({ v: 1, seq: 4, pin: 0, seen: [], queue: q, current: null, review: [], hist: [], chat: [], taps: {}, likes: 0, stats: { gifts: 1, coins: 5, dup: 0, wrongMode: 0, done: 0, failed: 0, expired: 0, review: 0 }, paused: false }));
  const { em } = rig({ store });
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["g", "c", "b", "a"]);
});

test("24. taps turned off by the streamer (noTurn): a tap is counted but gives no turn; a comment still does", () => {
  const { em } = rig();
  const r = em.push({ type: "like", src: "live", id: "n1", user: { id: "a" }, count: 3, noTurn: true });
  assert.ok(r.ok && !r.ch, "a tap gave a turn while taps were off");
  assert.strictEqual(em.size(), 0); assert.strictEqual(em.summary().likeTotal, 3);
  assert.ok(em.push({ type: "chat", src: "live", id: "n2", user: { id: "a" }, text: "hola" }).ch, "a comment gave no turn");
  em.push({ type: "like", src: "live", id: "n3", user: { id: "b" }, count: 1 });
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["b", "a"], "taps back on: a tap gives a turn again");
});

test("25. tapping without a break: moved to the front at most once a minute; every tap still keeps the turn from running out", () => {
  const { em, clock } = rig();
  const tap = id => { clock.t += 1000; return em.push({ type: "like", src: "live", id: "t" + clock.t + id, user: { id }, count: 1 }) };
  tap("spam"); tap("a"); tap("b");
  for (let i = 0; i < 30; i++) assert.strictEqual(tap("spam").fresh, false, "a tap on a waiting turn was reported as a new turn");
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["b", "a", "spam"], "30 more taps in half a minute moved spam forward");
  for (let i = 0; i < 31; i++) tap("spam");   /* a minute since the turn was made: moved once */
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["spam", "b", "a"]);
  tap("c"); for (let i = 0; i < 50; i++) tap("spam");   /* less than a minute since the last move: behind the newcomer */
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["c", "spam", "b", "a"]);
  for (let i = 0; i < 10; i++) { clock.t += 99000; tap("spam") }   /* 17 minutes, a tap every 100 s: the others ran out (3 min), spam is still in line */
  assert.deepStrictEqual(em.peek().map(c => c.u.id), ["spam"]);
  assert.strictEqual(em.summary().free, 1);
});

test("26. saving: gifts, a challenge starting or ending and the streamer's actions at once; taps and comments at most every 1.5 s and when the app is left (flush); a crash loses no gift", () => {
  const mem = memStore(); let sets = 0; const store = { get: k => mem.get(k), set: (k, v) => { sets++; mem.set(k, v) } };
  const timers = []; const { em, clock, gift } = rig({ store, defer: f => { timers.push(f); return timers.length } });
  const tap = id => { clock.t += 50; return em.push({ type: "like", src: "live", id: "t" + clock.t, user: { id }, count: 1 }) };
  tap("a"); assert.strictEqual(sets, 1, "the first tap is saved at once");
  for (let i = 0; i < 20; i++) tap("p" + i);   /* 20 taps in one second */
  assert.strictEqual(sets, 1, "taps in the same 1.5 s were each saved"); assert.strictEqual(timers.length, 1, "more than one save was planned");
  clock.t += 1500; timers.shift()(); assert.strictEqual(sets, 2, "the planned save did not happen");
  let saved = JSON.parse(mem.get("cube_ev_live")); assert.strictEqual(saved.queue.length, 21);
  gift("g", 5); assert.strictEqual(sets, 3, "a gift was not saved at once");
  const c = em.next(); assert.strictEqual(sets, 4, "the start of a challenge was not saved at once");
  em.complete(c.id); assert.strictEqual(sets, 5, "the end of a challenge was not saved at once");
  em.pause(true); assert.strictEqual(sets, 6, "pause was not saved at once"); em.pause(false);
  tap("late1"); tap("late2"); const before = sets; em.flush(); assert.strictEqual(sets, before + 1, "flush did not save");
  em.flush(); assert.strictEqual(sets, before + 1, "flush saved with nothing new");
  /* a crash: taps since the last save may be lost (at most 1.5 s of them), never a gift */
  tap("lost"); gift("g2", 1); tap("lost2");
  const again = new EventManager({ store, now: () => clock.t, settleMs: 2500 });
  const ids = again.peek().map(x => x.u.id);
  assert.ok(ids.includes("g2"), "the gift was lost in the crash"); assert.ok(ids.includes("lost"), "a tap saved together with the gift was lost");
  /* a timer that fires late (the phone was busy) does not save again right after a tap that already saved: it waits for the rest of the 1.5 s */
  const m2 = memStore(); let n2 = 0; const st2 = { get: k => m2.get(k), set: (k, v) => { n2++; m2.set(k, v) } }, tm = [];
  const r2 = rig({ store: st2, defer: f => { tm.push(f); return tm.length } }), tp = id => r2.em.push({ type: "like", src: "live", id: "q" + r2.clock.t + id, user: { id }, count: 1 });
  tp("a"); r2.clock.t += 100; tp("b");          /* saved at once, then a save planned for 1.4 s later */
  r2.clock.t += 1500; tp("c");                  /* the timer is late: 1.6 s since the save, so this tap saves at once */
  r2.clock.t += 20; tp("d"); assert.strictEqual(n2, 2);
  r2.clock.t += 30; tm.shift()(); assert.strictEqual(n2, 2, "the late timer saved 50 ms after the last save"); assert.strictEqual(tm.length, 1, "the late timer did not plan the rest");
  r2.clock.t += 1500; tm.shift()(); assert.strictEqual(n2, 3, "tap d was never saved");
});

test("27. the connection to the live is lost: free turns do not run out while it is down (up to 10 min); when it is back their time goes on from where it stopped; gifts are not touched", () => {
  const { em, clock, gift } = rig();
  em.push({ type: "like", src: "live", id: "a", user: { id: "a" }, count: 1 }); gift("g", 5);
  clock.t += 120000; em.online(false); assert.strictEqual(em.isOnline(), false);
  clock.t += 300000; assert.ok(em.peek().some(c => c.u.id === "a"), "a ran out while the connection was down");
  em.online(true); assert.ok(em.peek().some(c => c.u.id === "a"), "a ran out when the connection came back");
  clock.t += 50000; assert.ok(em.peek().some(c => c.u.id === "a"), "2 min 50 s of silence while connected: a should still wait");
  clock.t += 20000; assert.ok(!em.peek().some(c => c.u.id === "a"), "3 min 10 s of silence while connected: a should have run out");
  assert.ok(em.peek().some(c => c.u.id === "g"), "a gift was dropped");
  /* down for longer than 10 minutes: the clock runs again after 10 */
  const r = rig(); r.em.push({ type: "like", src: "live", id: "b", user: { id: "b" }, count: 1 }); r.em.online(false);
  r.clock.t += 12 * 60000; assert.ok(r.em.peek().some(c => c.u.id === "b"), "12 min down (counts as 2): b should still wait");
  r.clock.t += 2 * 60000; assert.ok(!r.em.peek().some(c => c.u.id === "b"), "14 min down (counts as 4): b should have run out");
  /* the state survives a restart; long ago it is forgotten */
  const s2 = rig(); s2.em.push({ type: "like", src: "live", id: "c", user: { id: "c" }, count: 1 }); s2.em.online(false);
  const back = new EventManager({ store: s2.store, now: () => s2.clock.t }); assert.strictEqual(back.isOnline(), false);
  s2.clock.t += 11 * 60000; const later = new EventManager({ store: s2.store, now: () => s2.clock.t }); assert.strictEqual(later.isOnline(), true);
});

test("28. the same tap or comment again (same id) is ignored; their ids are kept in memory (a bounded list), gift ids in the saved state", () => {
  const { em, store, gift } = rig();
  assert.ok(em.push({ type: "like", src: "live", id: "x1", user: { id: "a" }, count: 1 }).ok);
  assert.strictEqual(em.push({ type: "like", src: "live", id: "x1", user: { id: "a" }, count: 1 }).why, "dup");
  assert.strictEqual(em.push({ type: "chat", src: "live", id: "m1", user: { id: "b" }, text: "hi" }).ok, true);
  assert.strictEqual(em.push({ type: "chat", src: "live", id: "m1", user: { id: "b" }, text: "hi" }).why, "dup");
  gift("g", 5); em.flush();
  const seen = JSON.parse(store.get("cube_ev_live")).seen;
  assert.ok(!seen.some(k => /^(like|comment):/.test(k)), "tap or comment ids were saved"); assert.ok(seen.some(k => /^gift:/.test(k)), "the gift id was not saved");
  for (let i = 0; i < 10000; i++) em.push({ type: "like", src: "live", id: "n" + i, user: { id: "u" + (i % 500) }, count: 1 });
  assert.ok(em._mlist.length <= 6000, "the memory of tap ids grew to " + em._mlist.length);
  assert.strictEqual(Object.keys(em._mseen).length, em._mlist.length);
  assert.strictEqual(em.push({ type: "like", src: "live", id: "n9999", user: { id: "u499" }, count: 1 }).why, "dup", "a recent id was forgotten");
});

test("29. the saved state stays small in a busy live: comments and the list of what is done keep names, not photo links, tap ids are not saved; 20,000 events from 3,000 people → under 120 KB", () => {
  const { em, store, clock } = rig();
  const av = i => "https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/" + (1e15 + i * 7919).toString(16) + "~c5_100x100.jpeg?lk3s=a5d48078&nonce=" + i + "&refresh_token=" + "0".repeat(32) + "&x-expires=1735430400&x-signature=AbCdEfGhIjKlMnOpQrStUvWxYz" + i + "%3D";
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 20000; i++) {
    clock.t += 50; const id = Math.floor(rnd() * 3000), user = { id: "u" + id, nick: "Viewer " + id, avatar: av(id), avatarHD: av(id).replace("100x100", "720x720") };
    const k = rnd();
    if (k < .002) em.push({ type: "gift", src: "live", id: "g" + i, user, coins: [1, 5, 99][i % 3], count: 1, gift: "G" });   /* about 40 gifts in 17 minutes */
    else if (k < .3) em.push({ type: "chat", src: "live", id: "c" + i, user, text: "hola hola que tal " + i });
    else em.push({ type: "like", src: "live", id: "l" + i, user, count: 1 + (i % 9) });
    if (i % 300 === 0) { const c = em.current(); if (c) em.complete(c.id, { t: 9000 }); em.next() }
  }
  em.flush(); const raw = store.get("cube_ev_live"), st = JSON.parse(raw);
  assert.ok(!st.chat.some(c => JSON.stringify(c).includes("http")), "comments keep photo links");
  assert.ok(!st.hist.some(h => JSON.stringify(h).includes("http")), "the list of what is done keeps photo links");
  assert.ok(st.hist.length > 0 && st.chat.length > 0);
  const kb = x => JSON.stringify(x).length / 1024, free = st.queue.filter(q => q.kind !== "gift");
  assert.ok(kb(st.chat) < 25 && kb(st.hist) < 15 && kb(st.seen) < 10, "comments " + kb(st.chat).toFixed(0) + " KB, done " + kb(st.hist).toFixed(0) + " KB, ids " + kb(st.seen).toFixed(0) + " KB");
  assert.ok(free.length <= 100 && free.every(q => JSON.stringify(q).length < 1024), "a waiting free turn takes more than 1 KB, or more than 100 wait");
  assert.ok(raw.length < 120 * 1024, "the saved state is " + Math.round(raw.length / 1024) + " KB");
  console.log("      (saved state " + Math.round(raw.length / 1024) + " KB: " + st.queue.length + " waiting, " + st.chat.length + " comments, " + st.hist.length + " done, " + st.seen.length + " gift ids)");
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
