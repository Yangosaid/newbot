/* Tests for the cube's mathematics (app/src/main/assets/lib/cube-engine.js). Run: node tools/cube-tests/engine.test.js
   Cross-checked against the CFOP solver the app uses (lib/cfop.js), so the engine's notation is the solver's. */
"use strict";
const assert = require("assert"), path = require("path");
const E = require(path.join(__dirname, "../../app/src/main/assets/lib/cube-engine.js"));
global.window = global.window || {}; require(path.join(__dirname, "../../app/src/main/assets/lib/cfop.js")); const CFOP = global.window.CFOP;
let passed = 0, failed = 0; const seed = { s: 12345 }; const rnd = () => (seed.s = (seed.s * 1103515245 + 12345) % 2147483648) / 2147483648;
function test(name, fn) { const t = Date.now(); try { fn(); passed++; console.log("  ✓ " + name + "  (" + (Date.now() - t) + " ms)") } catch (e) { failed++; console.log("  ✗ " + name + "\n      " + String(e && e.stack || e).split("\n").slice(0, 3).join("\n      ")) } }
const same = (a, b) => a.P.every((q, i) => q.p.join() === b.P[i].p.join() && q.m.join() === b.P[i].m.join());
const randomMoves = (N, n) => Array.from({ length: n }, () => ({ a: "xyz"[Math.floor(rnd() * 3)], l: Math.floor(rnd() * N), d: rnd() < .5 ? 1 : -1, h: rnd() < .2 }));
console.log("Cube engine (picture-cube mathematics)");

test("invalid moves are refused (axis, layer, direction)", () => {
  const st = E.create(3);
  [{ a: "w", l: 0, d: 1 }, { a: "x", l: 3, d: 1 }, { a: "x", l: -1, d: 1 }, { a: "x", l: 1.5, d: 1 }, { a: "x", l: 0, d: 2 }, { a: "x", l: 0, d: 0 }, null].forEach(m => assert.throws(() => E.move(st, m)));
  assert.ok(E.pictureSolved(st), "a refused move changed the cube");
});
test("piece counts: N³−(N−2)³ pieces for N = 2…7", () => { for (let N = 2; N <= 7; N++) assert.strictEqual(E.create(N).P.length, N ** 3 - Math.max(0, N - 2) ** 3) });
test("every layer turn has order 4, every half turn order 2, a move and its inverse cancel (N = 2…7)", () => {
  for (let N = 2; N <= 7; N++) for (const a of "xyz") for (let l = 0; l < N; l++) {
    const st = E.create(N); for (let k = 0; k < 4; k++) E.move(st, { a, l, d: 1 }); assert.ok(same(st, E.create(N)));
    E.move(st, { a, l, d: 1, h: true }); assert.ok(!E.pictureSolved(st) || l === -1); E.move(st, { a, l, d: -1, h: true }); assert.ok(same(st, E.create(N)));
  }
});
test("known identities: (R U R' U')×6 = I, (R2 U2)×6 = I, M4 = I", () => {
  const run = (s, N, k) => { const st = E.create(N); for (let i = 0; i < k; i++) E.run(st, E.tokens(s, N)); return st };
  for (const N of [3, 4, 5, 7]) { assert.ok(same(run("R U R' U'", N, 6), E.create(N))); assert.ok(same(run("R2 U2", N, 6), E.create(N))); assert.ok(!E.pictureSolved(run("R U R' U'", N, 3))) }
  assert.ok(same(run("M", 3, 4), E.create(3)));
});
test("a whole-cube turn keeps the picture solved; one layer does not; a twisted photo centre is caught", () => {
  for (let N = 2; N <= 7; N++) { const st = E.run(E.create(N), E.tokens("x y2 z'", N)); assert.ok(E.pictureSolved(st)); E.move(st, { a: "y", l: 0, d: 1 }); assert.ok(!E.pictureSolved(st)) }
  const st = E.create(3), c = st.P.find(q => q.h.join() === "0,0,2"); c.m = E._m.rotOf({ a: "z", d: 1 });
  assert.ok(E.colourSolved(st) && !E.pictureSolved(st), "the photo centre's twist was not seen");
  const s5 = E.create(5), a = s5.P.find(q => q.h.join() === "2,2,4"), b = s5.P.find(q => q.h.join() === "-2,2,4"); [a.p, b.p] = [b.p, a.p];
  const R = E._m.rotOf({ a: "z", d: 1 }); a.m = R; b.m = E._m.mul(R, E._m.mul(R, R));
  assert.ok(!E.pictureSolved(s5), "two photo pieces swapped went unnoticed");
});
test("the engine agrees with the CFOP solver's own cube on 500 random 3×3 move sequences (notation and facelets)", () => {
  const T = ["U", "U'", "U2", "R", "R'", "R2", "F", "F'", "F2", "D", "D'", "D2", "L", "L'", "L2", "B", "B'", "B2", "M", "M'", "E", "S'", "x", "y'", "z2", "r", "u'", "f2"];
  for (let i = 0; i < 500; i++) { const seq = Array.from({ length: 1 + Math.floor(rnd() * 25) }, () => T[Math.floor(rnd() * T.length)]).join(" ");
    const c = new CFOP.Cube(); c.move(seq); const st = E.run(E.create(3), E.tokens(seq, 3)); const mine = E.facelets3(st);
    const rel = s => { const m = {}; for (let f = 0; f < 6; f++) m[s[f * 9 + 4]] = "URFDLB"[f]; return s.replace(/./g, ch => m[ch]) };
    assert.strictEqual(rel(mine), rel(c.asString()), "differs after: " + seq) }
});
test("3×3: CFOP solutions from the engine's state really solve it (300 scrambles), checked piece by piece", () => {
  let tw = 0;
  for (let i = 0; i < 300; i++) { const st = E.run(E.create(3), E.scramble(3, 30, rnd)); const sl = CFOP.solve(E.facelets3(st), { tps: 13 });
    assert.ok(sl.stats.solved); E.run(st, E.tokens(sl.moves.map(m => m.t).join(" "), 3)); assert.ok(E.colourSolved(st)); if (!E.pictureSolved(st)) tw++ }
  console.log("      (photo centre left turned in " + tw + "/300: the app tries other holds, then falls back to the exact undo)");
});
test("2×2 optimal solver: 400 scrambles solved, never more than 11 turns", () => {
  let max = 0, sum = 0;
  for (let i = 0; i < 400; i++) { const st = E.run(E.create(2), E.scramble(2, 14, rnd)); const r = E.solve2(st); E.run(st, r.pre); E.run(st, r.moves);
    assert.ok(E.pictureSolved(st), "not solved"); max = Math.max(max, r.moves.length); sum += r.moves.length }
  assert.ok(max <= 11, "longest " + max); console.log("      (average " + (sum / 400).toFixed(1) + " turns, longest " + max + ")");
});
test("scrambles break the photo up: never solved, at most a quarter of the photo pieces untouched (N = 2…7, 200 each)", () => {
  for (let N = 2; N <= 7; N++) for (let i = 0; i < 200; i++) { const st = E.run(E.create(N), E.scramble(N, { 2: 14, 3: 36, 4: 56, 5: 74, 6: 92, 7: 110 }[N], rnd)); assert.ok(!E.pictureSolved(st)); assert.ok(E.photoIntact(st) <= .25, N + "×" + N + " " + E.photoIntact(st)) }
});
test("the optimizer never changes the result and never makes a solution longer (N = 2…7, 300 random sequences)", () => {
  let saved = 0;
  for (let i = 0; i < 300; i++) { const N = 2 + (i % 6), seq = randomMoves(N, 60).concat(E.inverse(randomMoves(N, 6))); const opt = E.simplify(seq);
    assert.ok(same(E.run(E.create(N), seq), E.run(E.create(N), opt))); assert.ok(E.qtm(opt) <= E.qtm(seq)); saved += seq.length - opt.length }
  const back = E.simplify([{ a: "x", l: 0, d: 1 }, { a: "y", l: 1, d: 1 }, { a: "y", l: 1, d: -1 }, { a: "x", l: 0, d: 1 }]); assert.deepStrictEqual(back, [{ a: "x", l: 0, d: 1, h: true }]);
  console.log("      (" + saved + " moves saved)");
});
test("undoing the scramble (optimized) restores the exact picture for N = 3…7 (100 each)", () => {
  for (let N = 3; N <= 7; N++) for (let i = 0; i < 100; i++) { const M = E.scramble(N, 60, rnd), st = E.run(E.create(N), M); E.run(st, E.simplify(E.inverse(M))); assert.ok(E.pictureSolved(st)) }
});
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
