/* ✋ Measures (no pass/fail): the hands during a real solve, without the gift flow. A scrambled N×N, its plan from the app's own solvers
   (CFOP for 3×3, the Cage solver for 4×4 and up), played the way solve() plays it (all moves of an entry together, the hand on the first).
   On every frame, for each fingertip: its distance from its contact point (the hand's reach: "far" = more than a fingertip's radius,
   0.1275), and its pad's distance from the cube as it is drawn then, the turning layer where it has turned to ("off" = more than
   0.045 ≈ 2.5 mm; "INSIDE" = in the cube by more than 0.003). Grouped by what the hand does (idle, a finger turn, a wrist turn, an index
   flick, a whole-cube regrip) and which layer turns (outer, middle, inner, wide). Scene unit ≈ 5.6 cm (a 3×3 is 1.02 wide).
   Usage, with the assets served locally:
     (cd app/src/main/assets && python3 -m http.server 8765 --bind 127.0.0.1) &
     CLOCK=1 node tools/cube-tests/fingers.browser.js 4 100     # 4×4, the first 100 plan entries, at an exact 30 frames a second
   CLOCK=1: Playwright's clock (the page sees 30 frames a second; otherwise this machine's about 4). BASE=<url> for another server.
   A third argument (JSON) overrides grips for the run, e.g. '{"3":{...}}' (HCN entries), to try one without editing the page. */
const { chromium } = require("playwright"); const N = +(process.argv[2] || 4), LIM = +(process.argv[3] || 120), OV = JSON.parse(process.argv[4] || "{}");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage({ viewport: { width: 200, height: 200 } }); p.on("pageerror", e => console.log("ERR", e.message));
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem("cube1", JSON.stringify({ idle: false, q: "low" })) });
  const CLOCK = !!process.env.CLOCK; if (CLOCK) await p.clock.install({ time: Date.now() });
  await p.goto((process.env.BASE || "http://127.0.0.1:8765") + "/cube.html");
  const ready = () => p.evaluate(() => !!(window.ARMS && HANDS.L && HANDS.L.m && HANDS.R && HANDS.R.m && window.BigSolver));
  if (CLOCK) { const t0 = Date.now(); while (!(await ready())) { await p.clock.runFor(200); if (Date.now() - t0 > 180000) throw new Error("page not ready") } } else await p.waitForFunction(() => window.ARMS && HANDS.L && HANDS.L.m && HANDS.R && HANDS.R.m && window.BigSolver, null, { timeout: 120000 });
  await p.evaluate(() => { window.__dd = { done: false, res: null } });
  const job = p.evaluate(async ([N, LIM, OV]) => {
    for (const k in OV) HCN[k] = OV[k]; __dd.t0 = now(); FRN = 0;
    if (CUBE && CUBE.g.parent) CUBE.g.parent.remove(CUBE.g); CUBE = new Cube(N, null); cubeRoot.add(CUBE.g); HO = 0; HOL = null; HOR = null; HP = 0; CY = HY;
    cubeRoot.quaternion.copy(HOLD); SHW = 0; ["L", "R"].forEach(k => { const H = HANDS[k]; H.ikp = {}; H.pdp = {}; H.rot = null; H.fl = 0; H._shw = -1 }); busy = true; RUN = true; T0 = now();
    const M = scramble(N, { 2: 14, 3: 36, 4: 56, 5: 74, 6: 92, 7: 110 }[N]); M.forEach(mv => turnNow(CUBE, mv));
    const plan = N === 3 ? await planSolve(CUBE) : N >= 4 ? await BigSolver.planAsync(CUBE.st, { CFOP }, 6) : null; if (!plan) return { err: "no plan" };
    let cur = { kind: "idle", layer: "" }; const S = {}, F5 = ["thumb", "index", "middle", "ring", "pinky"];
    const RD = window.renderDOF; window.renderDOF = function () { try { ["L", "R"].forEach(k => { const H = HANDS[k]; if (!H.ikf || (H.ikw || 0) < .98) return;
      const st = H.rot && H.rot.a ? "wrist" : H.fl > .05 ? "flick" : cur.kind === "regrip" ? "regrip" : cur.kind === "turn" ? "fingers" : "idle", key = st + (cur.layer ? "/" + cur.layer : "");
      const hb = CUBE.s * CUBE.N / 2, r = .0085 * ARMK;
      F5.forEach(f => { const e = H.ikf[f], c = (S[f] = S[f] || {}), s = (c[key] = c[key] || { n: 0, sum: 0, far: 0, max: 0, gs: 0, off: 0 }); s.n++; s.sum += e; s.max = Math.max(s.max, e); if (e > .1275) s.far++;
        /* how far the fingertip's pad is from the cube's surface (what the eye sees: touching or not), not from its IK target */
        const sd = cubeSD(CUBE, fingerTip(H.m, f, new THREE.Vector3())), g = Math.max(0, sd - r * (f === "pinky" ? .8 : 1)); s.gs += g; if (g > .045) s.off++; if (sd < -.003) s.ins = (s.ins || 0) + 1 }) }) } catch (e) { console.log("diag", e.message) } return RD.apply(this, arguments) };
    /* signed distance from a world point to the cube as it is now drawn: the part that stays, and the layer(s) on the pivot, turned (negative inside) */
    function cubeSD(C, pw) { const q = C.g.worldToLocal(pw.clone()), s = C.s, h = s * C.N / 2, K = C.pivot.children, sc = C.g.scale.x;
      const box = (p, mn, mx) => { let o = 0, i = -1e9; for (const k of ["x", "y", "z"]) { const c = (mn[k] + mx[k]) / 2, hh = (mx[k] - mn[k]) / 2, d = Math.abs(p[k] - c) - hh; o += Math.max(d, 0) ** 2; i = Math.max(i, d) } return Math.sqrt(o) + Math.min(i, 0) };
      const full = { x: -h, y: -h, z: -h }, FULL = { x: h, y: h, z: h }; if (!K.length) return box(q, full, FULL) * sc;
      let ax = null; for (const k of ["x", "y", "z"]) { const v = new Set(K.map(c => Math.round(c.position[k] / s * 2))); if (v.size < C.N) { ax = k; break } }
      const qr = q.clone().applyQuaternion(C.pivot.quaternion.clone().invert()); if (!ax) return box(qr, full, FULL) * sc;
      const lo = Math.min(...K.map(c => c.position[ax])) - s / 2, hi = Math.max(...K.map(c => c.position[ax])) + s / 2; let d = 1e9;
      const mn = Object.assign({}, full), mx = Object.assign({}, FULL); mn[ax] = lo; mx[ax] = hi; d = Math.min(d, box(qr, mn, mx));
      if (lo > -h + 1e-6) { const a = Object.assign({}, full), b2 = Object.assign({}, FULL); b2[ax] = lo; d = Math.min(d, box(q, a, b2)) }
      if (hi < h - 1e-6) { const a = Object.assign({}, full), b2 = Object.assign({}, FULL); a[ax] = hi; d = Math.min(d, box(q, a, b2)) } return d * sc }
    const mid = (N - 1) / 2; let q = 0;
    const PM = plan.moves.slice(0, LIM); for (let qi = 0; qi < PM.length; qi++) { const m = PM[qi], mvs = m.L || tokMoves(m.t); if (m.pause) await wait(m.pause * .7);
      if (typeof WIDE !== "undefined") { WIDE = mvs.length > 1 && !mvs[0].whole ? { a: mvs[0].a, ls: mvs.map(x => x.l) } : null; const nx = PM[qi + 1], nl = nx && (nx.L || tokMoves(nx.t)); NEXTM = nl && nl.length && !nl[0].whole ? { mv: nl[0], ls: nl.length > 1 ? nl.map(x => x.l) : null } : null }
      const w = mvs[0].whole, ls = mvs.map(x => x.l), outer = ls.some(l => l === 0 || l === N - 1), inner = ls.some(l => l > 0 && l < N - 1);
      cur = { kind: w ? "regrip" : "turn", layer: w ? "" : mvs.length > 1 ? "wide" : outer ? "outer" : Math.abs(mvs[0].l - mid) < .6 ? "middle" : "inner" };
      await Promise.all(mvs.map((mv, i) => turn(CUBE, mv, m.ms, 0, i > 0))); cur = { kind: "idle", layer: "" }; q++ }
    window.renderDOF = RD; RUN = false; if (typeof WIDE !== "undefined") { WIDE = null; NEXTM = null }
    const out = {}; F5.forEach(f => { out[f] = {}; for (const k in S[f]) { const s = S[f][k]; out[f][k] = { n: s.n, mean: +(s.sum / s.n).toFixed(3), farPct: +(100 * s.far / s.n).toFixed(1), max: +s.max.toFixed(3), gap: +(s.gs / s.n).toFixed(3), offPct: +(100 * s.off / s.n).toFixed(1), ins: s.ins || 0 } } });
    const R0 = { played: q, of: plan.moves.length, out, fps: +(FRN / ((now() - __dd.t0) / 1000)).toFixed(1) }; __dd.done = true; __dd.res = R0; return R0 }, [N, LIM, OV]);
  let res; if (CLOCK) { while (!(await p.evaluate(() => __dd.done))) await p.clock.runFor(500); res = await p.evaluate(() => __dd.res) } else res = await job;
  if (res.err) { console.log(res.err); process.exit(1) }
  console.log(N + "×" + N + ": played " + res.played + " of " + res.of + " plan entries · " + res.fps + " frames a second as the page saw it" + (CLOCK ? " (virtual clock)" : ""));
  for (const f in res.out) { console.log("  " + f); Object.entries(res.out[f]).sort().forEach(([k, s]) => console.log("     " + k.padEnd(16) + " n " + String(s.n).padStart(4) + "  mean " + s.mean.toFixed(3) + "  far " + String(s.farPct).padStart(5) + "%  max " + s.max.toFixed(3) + "   surface gap " + s.gap.toFixed(3) + "  off(>2.5mm) " + String(s.offPct).padStart(5) + "%" + (s.ins ? "  INSIDE " + s.ins : ""))) }
  await b.close();
})();
