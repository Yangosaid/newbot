/* Tests for the big-cube solver (app/src/main/assets/lib/big-solver.js). Run: node tools/cube-tests/bigsolver.test.js
   4×4 … 7×7 solved the way people solve them (Cage method: inner 3×3 or corners, then edges, then centres, all with
   3-cycles), from the pieces alone: the solver is never given the scramble. Every plan is played back on the engine
   exactly as the app's hands play it (whole-cube turns included) and must end with the picture exact. */
"use strict";
const assert = require("assert"), path = require("path");
const E = require(path.join(__dirname, "../../app/src/main/assets/lib/cube-engine.js"));
const B = require(path.join(__dirname, "../../app/src/main/assets/lib/big-solver.js"));
global.window = global.window || {}; require(path.join(__dirname, "../../app/src/main/assets/lib/cfop.js")); const CFOP = global.window.CFOP;
let passed = 0, failed = 0; const seed = { s: 4242 }; const rnd = () => (seed.s = (seed.s * 1103515245 + 12345) % 2147483648) / 2147483648;
function test(name, fn) { const t = Date.now(); try { fn(); passed++; console.log("  ✓ " + name + "  (" + (Date.now() - t) + " ms)") } catch (e) { failed++; console.log("  ✗ " + name + "\n      " + (e && e.stack || e).toString().split("\n").slice(0, 4).join("\n      ")) } }
async function testAsync(name, fn) { const t = Date.now(); try { await fn(); passed++; console.log("  ✓ " + name + "  (" + (Date.now() - t) + " ms)") } catch (e) { failed++; console.log("  ✗ " + name + "\n      " + (e && e.stack || e).toString().split("\n").slice(0, 4).join("\n      ")) } }
const LEN = { 4: 56, 5: 74, 6: 92, 7: 110 }, TPS = { 4: 9.5, 5: 9, 6: 8.5, 7: 8 };
/* the pieces only: no move counter, nothing of how the cube got this way */
const bare = st => ({ N: st.N, P: st.P.map(q => ({ h: q.h.slice(), p: q.p.slice(), m: q.m.slice(), n: q.n })) });
const scrambled = (N, len) => bare(E.run(E.create(N), E.scramble(N, len || LEN[N])));
/* play a plan the way the app does: every entry's layers (several for wide moves and whole-cube turns) */
function play(st, plan) { const t = E.copy(st); plan.moves.forEach(m => E.run(t, m.L.map(x => ({ a: x.a, l: x.l, d: x.d, h: !!x.h })))); return t }
const stats = {};
console.log("Big-cube solver (Cage method, 4×4 … 7×7)");

test("tables: every wing and centre orbit has 3-cycles; 300 of each orbit's, picked at random, move exactly their three pieces on the engine", () => {
  for (let N = 4; N <= 7; N++) {
    const g = B.geometry(N), wings = g.ORB.filter(b => b.type === "wing").length, centres = g.ORB.filter(b => b.type === "centre").length;
    assert.strictEqual(wings, Math.floor((N - 2) / 2), N + "×" + N + ": wing orbits");
    assert.strictEqual(centres, ((N - 2) ** 2 - N % 2) / 4, N + "×" + N + ": centre orbits (the centres of a face, less the fixed one, in fours)");
    g.ORB.forEach((b, ok) => {
      assert.strictEqual(b.slots.length, 24, "every wing and centre orbit of a cube has 24 places");
      assert.ok(b.n > 24 * 23 * 22 / 3 * .8, N + "×" + N + " " + b.type + ": only " + b.n + " of 4048 3-cycles reachable");
      for (let k = 0; k < 300; k++) {
        const e = B._entry(N, ok, Math.floor(rnd() * b.n)), alg = e.moves;
        const st = E.run(E.create(N), alg), moved = [];
        st.P.forEach((q, i) => { if (q.p.join() !== q.h.join() || !E._m.eq(q.m, E._m.I)) moved.push(i) });
        assert.strictEqual(moved.length, 3, N + "×" + N + ": a 3-cycle moved " + moved.length + " pieces");
        /* the piece from slot c1 is now in c2, c2's in c3, c3's in c1 */
        const at = s => st.P.findIndex(q => q.p.join() === g.H[s].join());
        assert.deepStrictEqual([at(e.cyc[1]), at(e.cyc[2]), at(e.cyc[0])], [e.cyc[0], e.cyc[1], e.cyc[2]], N + "×" + N + ": the pieces went round the other way");
      }
    });
  }
});

test("random scrambles: 25 each of 4×4 and 5×5, 12 each of 6×6 and 7×7; played back as the hands play them, the picture is exact every time", () => {
  for (const [N, R] of [[4, 25], [5, 25], [6, 12], [7, 12]]) {
    const s = stats[N] = { turns: [], ms: [], regrips: [], time: [] };
    for (let r = 0; r < R; r++) {
      const st = scrambled(N), t = Date.now(), p = B.plan(st, { CFOP, random: rnd });
      s.ms.push(Date.now() - t);
      assert.ok(p && p.solved, N + "×" + N + " scramble " + r + ": no plan");
      assert.ok(E.pictureSolved(play(st, p)), N + "×" + N + " scramble " + r + ": played back, the picture is not exact");
      s.turns.push(p.turns); s.regrips.push(p.counts.regrips);
      s.time.push(p.moves.reduce((a, m) => a + m.ms + m.pause, 0) / 1000);
    }
  }
});

test("every entry is something hands can do: valid layers, a whole-cube turn moves all N layers, a wide turn neighbouring layers of one axis", () => {
  for (let N = 4; N <= 7; N++) for (let r = 0; r < 4; r++) {
    const p = B.plan(scrambled(N), { CFOP, random: rnd });
    p.moves.forEach(m => {
      assert.ok(m.L.length >= 1 && m.ms > 0 && m.pause >= 0 && typeof m.phase === "string");
      m.L.forEach(x => { assert.ok("xyz".includes(x.a) && Number.isInteger(x.l) && x.l >= 0 && x.l < N && (x.d === 1 || x.d === -1) && typeof x.h === "boolean", JSON.stringify(x)); assert.strictEqual(x.a, m.L[0].a); assert.strictEqual(x.d, m.L[0].d) });
      const ls = m.L.map(x => x.l).sort((a, b) => a - b);
      if (m.rot) { assert.deepStrictEqual(ls, [...Array(N).keys()], "a whole-cube turn must move every layer"); assert.ok(m.L.every(x => x.whole)) }
      else { assert.ok(m.L.every(x => !x.whole)); assert.strictEqual(new Set(ls).size, ls.length); assert.ok(ls[ls.length - 1] - ls[0] === ls.length - 1, "a wide turn must be neighbouring layers"); assert.ok(ls[0] === 0 || ls[ls.length - 1] === N - 1 || ls.length === 1, "a wide turn starts at an outer layer") }
    });
    const order = ["inspect", "inner", "corners", "parity", "edges", "centres"], seen = p.moves.map(m => order.indexOf(m.phase));
    assert.ok(seen.every(x => x >= 0), "unknown phase");
    for (let i = 1; i < seen.length; i++) if (!(seen[i] >= seen[i - 1] || seen[i - 1] === 3 && seen[i] === 4 || seen[i - 1] === 4 && seen[i] === 3)) assert.fail("phases out of order: " + order[seen[i - 1]] + " then " + order[seen[i]]);
  }
});

test("the cube held any way at the start (24 ways) is turned in the hands first (inspection), then solved", () => {
  const ROT = ["", "y", "y'", "y2", "x", "x y", "x y'", "x y2", "x'", "x' y", "x' y'", "x' y2", "x2", "x2 y", "x2 y'", "x2 y2", "z", "z y", "z y'", "z y2", "z'", "z' y", "z' y'", "z' y2"];
  for (const N of [4, 5]) ROT.forEach(r => {
    const st = bare(E.run(E.run(E.create(N), E.scramble(N, LEN[N])), r ? E.tokens(r, N) : [])), p = B.plan(st, { CFOP, random: rnd });
    assert.ok(E.pictureSolved(play(st, p)), N + "×" + N + " held as " + r);
  });
});

test("special positions: one inner slice turned (odd wing orbit: the parity turn), two photo pieces swapped, plain centres swapped (already right), solved cube", () => {
  for (let N = 4; N <= 7; N++) {
    for (let l = 1; l < N - 1; l++) {
      if (N % 2 && l === (N - 1) / 2) continue;
      const st = bare(E.run(E.create(N), [{ a: "x", l, d: 1 }])), p = B.plan(st, { CFOP, random: rnd });
      assert.ok(E.pictureSolved(play(st, p)), N + "×" + N + ": inner slice " + l);
      assert.ok(p.counts.parity >= 1, N + "×" + N + ": an odd wing orbit and no parity turn");
    }
    const o = N - 1, sw = bare(E.create(N)), a = sw.P.find(q => q.n === 1 && q.h[2] === o && q.h[0] === o - 2 && q.h[1] === o - 2), b = sw.P.find(q => q.n === 1 && q.h[2] === o && q.h[0] === -(o - 2) && q.h[1] === o - 2);
    const R = E._m.rotOf({ a: "z", d: 1 }); [a.p, b.p] = [b.p, a.p]; a.m = R; b.m = E._m.mul(R, E._m.mul(R, R));
    assert.ok(!E.pictureSolved(sw), "the swap should break the picture");
    const ps = B.plan(sw, { CFOP, random: rnd }); assert.ok(E.pictureSolved(play(sw, ps)), N + "×" + N + ": two photo pieces swapped");
    const pc = bare(E.create(N)), u1 = pc.P.find(q => q.n === 1 && q.h[1] === o && q.h[0] === o - 2 && q.h[2] === o - 2), u2 = pc.P.find(q => q.n === 1 && q.h[1] === o && q.h[0] === -(o - 2) && q.h[2] === o - 2);
    [u1.p, u2.p] = [u2.p, u1.p]; u1.m = E._m.rotOf({ a: "y", d: 1, h: true }); u2.m = u1.m.slice();
    assert.ok(E.pictureSolved(pc), "plain centres of one colour are interchangeable");
    const pp = B.plan(pc, { CFOP, random: rnd }); assert.strictEqual(pp.counts.centres, 0, "it moved plain centres that were already right");
    const ss = B.plan(bare(E.create(N)), { CFOP, random: rnd }); assert.ok(ss.solved);
    assert.strictEqual(ss.turns, 0, N + "×" + N + ": a solved cube needs no turns, it took " + ss.turns);
  }
});

test("wide turns: a 3×3 'r' is the outer layer and the inner layers up to the middle, 'x' every layer, 'M' the middle", () => {
  const L = (t, N) => B.bigTok(t, N).map(m => m.a + m.l + (m.d > 0 ? "+" : "-") + (m.h ? "2" : "")).sort().join(" ");
  assert.strictEqual(L("r", 5), "x2- x3- x4-"); assert.strictEqual(L("r'", 7), "x3+ x4+ x5+ x6+"); assert.strictEqual(L("l2", 5), "x0+2 x1+2 x2+2");
  assert.strictEqual(L("Rw", 5), "x2- x3- x4-"); assert.strictEqual(L("M", 5), "x2+"); assert.strictEqual(L("x", 5), "x0- x1- x2- x3- x4-"); assert.strictEqual(L("U", 7), "y6-");
  /* on the inner 3×3 (corners, middle edges, fixed centres) a wide turn does what the 3×3 turn does */
  for (const N of [5, 7]) for (const t of ["r", "l'", "u2", "d", "f'", "b", "M", "E'", "S2", "x", "y'", "z2", "R", "U'"]) {
    const big = E.run(E.create(N), B.bigTok(t, N)), small = E.run(E.create(3), E.tokens(t, 3)), sub = B._sub3(big);
    assert.ok(sub.P.every((q, i) => q.p.join() === small.P[i].p.join() && E._m.eq(q.m, small.P[i].m)), N + "×" + N + ": " + t);
  }
});

testAsync("planned in slices: the stream never waits more than a moment (largest gap between slices, 7×7, tables built cold); plans asked for during the build share it", async () => {
  B._bases(64);   /* drops the tables: they are built again, in slices */
  let last = Date.now(), worst = 0; const iv = setInterval(() => { const t = Date.now(); worst = Math.max(worst, t - last); last = t }, 1);
  /* as in the app: the tables are being built (startup) when two 7×7 gifts arrive */
  const b1 = B.prepare(7, 6), b2 = B.prepare(7, 6), s1 = scrambled(7), s2 = scrambled(7);
  assert.strictEqual(b1, b2, "a second build of the same tables was started");
  const [p, q] = await Promise.all([B.planAsync(s1, { CFOP, random: rnd }, 6), B.planAsync(s2, { CFOP, random: rnd }, 6), b1]); clearInterval(iv);
  assert.ok(p && p.solved && q && q.solved);
  assert.ok(E.pictureSolved(play(s1, p)) && E.pictureSolved(play(s2, q)), "a plan made during the build does not solve its cube");
  console.log("      largest gap: " + worst + " ms");
  assert.ok(worst < 120, "a slice took " + worst + " ms");
}).then(() => {
  test("realistic: turns and times like a fast person solving with this method (averages)", () => {
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length, lim = { 4: [150, 300], 5: [250, 450], 6: [450, 750], 7: [650, 1050] };
    for (const N of [4, 5, 6, 7]) {
      const s = stats[N], t = avg(s.turns), sec = avg(s.time);
      console.log("      " + N + "×" + N + ": " + Math.round(t) + " turns [" + Math.min(...s.turns) + "…" + Math.max(...s.turns) + "], " + avg(s.regrips).toFixed(1) + " regrips, ~" + Math.round(sec) + " s at " + TPS[N] + " turns/s, planned in " + Math.round(avg(s.ms)) + " ms (max " + Math.max(...s.ms) + ")");
      assert.ok(t >= lim[N][0] && t <= lim[N][1], N + "×" + N + ": " + Math.round(t) + " turns");
      assert.ok(Math.max(...s.ms) < 3000, N + "×" + N + ": planning took " + Math.max(...s.ms) + " ms");
    }
  });
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
});
