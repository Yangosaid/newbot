/* Tests for the gift priority queue (app/src/main/assets/lib/live-events.js). Run: node tools/cube-tests/events.test.js
   No dependencies. Every rule of the brief has a test; the mandatory scenario is test 1. */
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

test("1. mandatory scenario: 10 is running; 20,100,50,100,5 then 200,50 arrive; nothing interrupts it; then 200,100a,100b,50a,50b,20,5, then likes, then comments", () => {
  const { em, clock, gift } = rig();
  gift("start", 10);
  const run = em.next();
  assert.strictEqual(run.value, 10);
  em.push({ type: "chat", src: "live", id: "c1", user: { id: "viewerC" }, text: "hola" });
  for (let i = 0; i < 20; i++) em.push({ type: "like", src: "live", id: "l" + i, user: { id: "viewerL" }, count: 1 });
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

test("6. gifts always before likes and comments, however many likes and comments came first", () => {
  const { em, clock, gift } = rig();
  for (let i = 0; i < 40; i++) em.push({ type: "chat", src: "live", id: "c" + i, user: { id: "c" + i }, text: "hi " + i });
  for (let i = 0; i < 90; i++) em.push({ type: "like", src: "live", id: "l" + i, user: { id: "l" + (i % 3) }, count: 5 });
  gift("late", 1);
  const order = drain(em, clock);
  assert.strictEqual(order[0], "late:1");
  const firstComment = order.findIndex(x => x.startsWith("comment")), lastLike = order.map(x => x.startsWith("like")).lastIndexOf(true);
  assert.ok(lastLike < firstComment, "a comment-challenge came before a like-challenge");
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

test("16. likes are counted, not queued one by one: one challenge per person at the threshold, the total kept", () => {
  const { em } = rig({ tapN: 15 });
  for (let i = 0; i < 100; i++) em.push({ type: "like", src: "live", id: "L" + i, user: { id: "fan" }, count: 1 });
  assert.strictEqual(em.summary().likeTotal, 100);
  assert.strictEqual(em.summary().likes, 1, "more than one pending like-challenge for the same person");
  em.push({ type: "like", src: "live", id: "M", user: { id: "fan2" }, count: 40 });
  assert.strictEqual(em.summary().likes, 2);
});

test("17. comments: kept for the streamer (unread count), one pending challenge per person, old ones expire", () => {
  const { em, clock } = rig({ commentTtl: 60000 });
  em.push({ type: "chat", src: "live", id: "a", user: { id: "c1" }, text: "¿cómo lo haces?" });
  em.push({ type: "chat", src: "live", id: "b", user: { id: "c1" }, text: "wow" });
  em.push({ type: "chat", src: "live", id: "c", user: { id: "c2" }, text: "   " });
  assert.strictEqual(em.summary().comments, 1);
  assert.strictEqual(em.summary().unread, 2);
  em.markRead(); assert.strictEqual(em.summary().unread, 0);
  clock.t += 61000;
  assert.strictEqual(em.next(), null); assert.strictEqual(em.summary().stats.expired, 1);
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

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
