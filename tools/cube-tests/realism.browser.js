/* 🔬 Realism test (browser): three real challenges in the real page, as a viewer would trigger them (16 taps → 2×2, a 5-coin gift → 3×3,
   a 10-coin gift → 4×4), each with its own test portrait drawn here. ONLY=2|3|4 runs one of them; ONLY=5|6|7 a 100-, 500- or 1000-coin
   gift (5×5, 6×6, 7×7: real solves of 300 to 900 turns, 4 to 5 minutes each with the software renderer). Measures and checks:
   · 3×3 and bigger cubes are solved by the app's solvers (CFOP; Cage method from lib/big-solver.js), not by undoing the scramble;
     any fallback the app logs fails the test;
   · the drawn cube agrees with the mathematical engine after every single turn, and the photo is exact at every reveal
     (engine + every drawn piece + the photo check);
   · no fingertip inside the cube as it is drawn, the turning layer where it has turned to (with the finger, hand and phase when it
     happens; the count for the cube's box with turns ignored is logged too); while solving, how far each fingertip is from its
     contact point; how much of the photo the hands hide at the close-up; the cube resting on the mat when set down; props and timer
     resting on the desk / mat; screenshots of each reveal; page errors.
   Needs Playwright with Chromium (preinstalled in the dev container; not a project dependency) and the assets served locally:
     (cd app/src/main/assets && python3 -m http.server 8765 --bind 127.0.0.1) &   OUT=/some/dir node tools/cube-tests/realism.browser.js
   Runs in about 8 minutes with the software renderer.                                                                                 */
"use strict";
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.CUBE_URL || "http://127.0.0.1:8765/cube.html", OUT = process.env.OUT || os.tmpdir();
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage({ viewport: { width: 361, height: 781 } }); const errs = [];
  p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 200)) });
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem("cube1", JSON.stringify({ idle: false, q: "high" })) });
  await p.goto(URL); await p.waitForFunction(() => window.ARMS && window.__cube && window.CubeEngine && HANDS.L && HANDS.L.m, null, { timeout: 120000 });
  /* three different test portraits (face, eyes, smile, hair, a dark band at the bottom) so a wrong piece shows */
  const pics = await p.evaluate(() => [["#e85a4f", "#281e3c"], ["#3c8cdc", "#faE6c8"], ["#5abe78", "#1e2832"]].map(([bg, fg]) => {
    const c = document.createElement("canvas"); c.width = c.height = 512; const x = c.getContext("2d"); x.fillStyle = bg; x.fillRect(0, 0, 512, 512);
    x.fillStyle = "#ecc4a0"; x.beginPath(); x.ellipse(256, 236, 118, 136, 0, 0, 7); x.fill(); x.fillStyle = fg; x.beginPath(); x.ellipse(256, 150, 130, 70, 0, Math.PI, 0); x.fill();
    [206, 306].forEach(ex => { x.beginPath(); x.arc(ex, 214, 15, 0, 7); x.fill() }); x.strokeStyle = "#962832"; x.lineWidth = 10; x.beginPath(); x.arc(256, 260, 46, .3, Math.PI - .3); x.stroke();
    x.fillRect(0, 430, 512, 82); return c.toDataURL("image/png").split(",")[1] }));
  await p.route("**/avatar/**", r => { const m = /photo(\d)/.exec(r.request().url()); r.fulfill({ contentType: "image/png", body: Buffer.from(pics[(m ? +m[1] : 1) - 1], "base64") }) });
  await p.evaluate(() => {
    const R = window.__rt = { turns: 0, bad: 0, badAt: [], pen: [], penN: 0, samples: 0, contact: {}, reveals: [], hidden: [], onMat: [], over: {} }; let fly = 0; const T = window.turn;
    window.turn = function (C, mv) { fly++; return T.apply(this, arguments).then(v => { fly--; if (C === CUBE && fly === 0) { R.turns++; const a = agreeNow(C); if (a) { R.bad++; if (R.badAt.length < 5) R.badAt.push({ N: C.N, mv, a }) } } return v }) };
    const inv = new THREE.Matrix4(), v = new THREE.Vector3(), AM = []; scene.traverse(o => { if (o.isSkinnedMesh) AM.push(o) }); let seen = null;
    /* sampled inside the frame, right before it is drawn: the hands and the (wobbling) cube exactly as the viewer sees them */
    if (typeof window.renderDOF === "function") { const RD = window.renderDOF; window.renderDOF = function () { try { sample() } catch (e) { } return RD.apply(this, arguments) } } else setInterval(sample, 60);
    /* signed distance from a world point to the cube as it is drawn: the part that stays, and the layer(s) on the pivot, turned (negative inside) */
    function cubeSD(C, pw) { const q = C.g.worldToLocal(pw.clone()), s = C.s, h = s * C.N / 2, K = C.pivot.children, sc = C.g.scale.x;
      const box = (p, mn, mx) => { let o = 0, i = -1e9; for (const k of ["x", "y", "z"]) { const c = (mn[k] + mx[k]) / 2, hh = (mx[k] - mn[k]) / 2, d = Math.abs(p[k] - c) - hh; o += Math.max(d, 0) ** 2; i = Math.max(i, d) } return Math.sqrt(o) + Math.min(i, 0) };
      const full = { x: -h, y: -h, z: -h }, FULL = { x: h, y: h, z: h }; if (!K.length) return box(q, full, FULL) * sc;
      let ax = null; for (const k of ["x", "y", "z"]) { const vs = new Set(K.map(c => Math.round(c.position[k] / s * 2))); if (vs.size < C.N) { ax = k; break } }
      const qr = q.clone().applyQuaternion(C.pivot.quaternion.clone().invert()); if (!ax) return box(qr, full, FULL) * sc;
      const lo = Math.min(...K.map(c => c.position[ax])) - s / 2, hi = Math.max(...K.map(c => c.position[ax])) + s / 2, mn = Object.assign({}, full), mx = Object.assign({}, FULL); mn[ax] = lo; mx[ax] = hi; let d = box(qr, mn, mx);
      if (lo > -h + 1e-6) { const b2 = Object.assign({}, FULL); b2[ax] = lo; d = Math.min(d, box(q, full, b2)) }
      if (hi < h - 1e-6) { const a = Object.assign({}, full); a[ax] = hi; d = Math.min(d, box(q, a, FULL)) } return d * sc }
    function sample() { if (!CUBE) return; cubeRoot.updateMatrixWorld(); inv.copy(cubeRoot.matrixWorld).invert(); const N = CUBE.N, h = CUBE.s * N / 2 * CUBE.g.scale.x;
      ["L", "R"].forEach(k => { const H = HANDS[k]; if (!H || !H.m) return; ["thumb", "index", "middle", "ring", "pinky"].forEach(f => { fingerTip(H.m, f, v); const sd = cubeSD(CUBE, v); v.applyMatrix4(inv); R.samples++;
        /* inside the cube as it is drawn: the part that stays and the turning layer where it has turned to (a box that ignores the turn misses a
           fingertip in a turning layer's corner, and counts one in the space a turning layer has left) */
        const d = -sd, ho = k === "R" ? (HOR != null ? HOR : HO) : (HOL != null ? HOL : HO); if (h - Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) > 0) R.penBox = (R.penBox || 0) + 1;
        if (d > 0) { R.penN++; if (R.pen.length < 12) R.pen.push({ N, k, f, depth: +d.toFixed(3), RUN, SHW, HP: +HP.toFixed(2), HO: +ho.toFixed(2), ikw: +(H.ikw || 0).toFixed(2), CAMK: +CAMK.toFixed(2), phase: CUBE.phase || "", CY: +CY.toFixed(3), tilt: +(2 * Math.acos(Math.min(1, Math.abs(cubeRoot.quaternion.w)))).toFixed(2), rot: !!(H.rot && H.rot.a), fl: +(H.fl || 0).toFixed(2), err: H.ikf ? +H.ikf[f].toFixed(3) : null }) }
        if (RUN && HP === 0 && (H.ikw || 0) > .98 && H.ikf) { const c = R.contact[N + "." + f] || (R.contact[N + "." + f] = { n: 0, sum: 0, max: 0, far: 0 }), e = H.ikf[f]; c.n++; c.sum += e; c.max = Math.max(c.max, e); if (e > .1275) c.far++ } }) });
      if (CUBE.g.parent === cubeRoot && CY <= CUBE.s * N * .5 + CUBE.s * .047 + .013 + .003) { const bb = new THREE.Box3().setFromObject(CUBE.g); R.onMat.push({ N, gap: +(bb.min.y - (mat.position.y + .012)).toFixed(4) }) }   /* whenever it rests on the mat */
      if (CAMK > .97 && seen !== CUBE) { seen = CUBE; AM.forEach(o => { o.computeBoundingSphere(); o.computeBoundingBox() }); const rc = new THREE.Raycaster(), cp = new THREE.Vector3(); cam.getWorldPosition(cp); let hid = 0, n = 0; CUBE.g.updateMatrixWorld(); const s = CUBE.s * N / 2;
        for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { const w = new THREE.Vector3((i + .5) / 10 * 2 * s - s, (j + .5) / 10 * 2 * s - s, s * 1.001).applyMatrix4(CUBE.g.matrixWorld); const d = w.clone().sub(cp), L = d.length(); rc.set(cp, d.normalize()); rc.far = L - 1e-3; n++; if (rc.intersectObjects(AM, false).length) hid++ }
        R.hidden.push({ N, hidden: hid / n }) }
      if (CAMK > .97 && (R._ov = (R._ov || 0) + 1) % 4 === 0) overlays() }
    /* at the close-up nothing on screen may cover the photo: 100 points on the photo face are projected to the screen, and each one that is on
       screen is tested against every visible overlay that paints something (the card, its record stamp, the lines under it, the tap meter,
       the badges, the gear). Their wrapper (#topst) paints nothing and is not counted. */
    function overlays() { const N = CUBE.N, s = CUBE.s * N / 2, cr = document.getElementById("c").getBoundingClientRect(); cam.updateMatrixWorld(); CUBE.g.updateMatrixWorld();
      const rects = []; for (const id of ["card", "stamp", "how", "tick", "tap", "simB", "gear", "fast"]) { const el = document.getElementById(id); if (!el) continue; let op = 1, e = el, vis = true;
        while (e && e.nodeType === 1) { const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden") { vis = false; break } op *= +cs.opacity; e = e.parentElement }
        if (vis && op >= .1) rects.push([id, el.getBoundingClientRect()]) }
      let n = 0; const hit = {}; for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { const q = new THREE.Vector3((i + .5) / 10 * 2 * s - s, (j + .5) / 10 * 2 * s - s, s * 1.001).applyMatrix4(CUBE.g.matrixWorld).project(cam);
        const X = cr.left + (q.x + 1) / 2 * cr.width, Y = cr.top + (1 - q.y) / 2 * cr.height; if (X < 0 || Y < 0 || X > innerWidth || Y > innerHeight) continue; n++;
        for (const [id, r] of rects) if (X >= r.left && X <= r.right && Y >= r.top && Y <= r.bottom) hit[id] = (hit[id] || 0) + 1 }
      if (!n) return; for (const id in hit) { const f = hit[id] / n, key = N + "." + id; if (f > (R.over[key] || 0)) R.over[key] = +f.toFixed(3) } }
    let last = null; setInterval(() => { const L = window.__lastEngine; if (L && L !== last && window.__lastVerify) { last = L; R.reveals.push(Object.assign({ verify: window.__lastVerify, who: EM.current() && EM.current().u.nick }, L)) } }, 100) });
  const send = e => p.evaluate(e => __bus(e), e), av = i => "http://127.0.0.1:8765/avatar/photo" + i + ".png", ONLY = +(process.env.ONLY || 0), WANT = ONLY ? 1 : 3;
  const BIG = { 5: 100, 6: 500, 7: 1000 }[ONLY], LIMIT = BIG ? 1800000 : 520000;
  if (BIG) await send({ type: "gift", id: "g" + ONLY, user: "di", nick: "Di", avatar: av(1), coins: BIG, diamonds: BIG, count: 1, gift: "Gift" });
  if (!ONLY || ONLY === 3) await send({ type: "gift", id: "g1", user: "ana", nick: "Ana", avatar: av(1), coins: 5, diamonds: 5, count: 1, gift: "Rose" });
  if (!ONLY || ONLY === 4) await send({ type: "gift", id: "g2", user: "bo", nick: "Bo", avatar: av(2), coins: 10, diamonds: 10, count: 1, gift: "Gift" });
  if (!ONLY || ONLY === 2) for (let i = 0; i < 16; i++) await send({ type: "like", id: "l" + i, user: "cy", nick: "Cy", avatar: av(3), count: 1 });
  const t0 = Date.now(), shots = new Set();
  while (Date.now() - t0 < LIMIT) { const st = await p.evaluate(() => ({ n: __rt.reveals.length, cam: CAMK, busy: EM.busy(), q: EM.size(), N: CUBE && CUBE.N }));
    if (st.cam > .95 && !shots.has(st.N)) { shots.add(st.N); await p.screenshot({ path: path.join(OUT, "reveal-" + st.N + "x" + st.N + ".png") }) }
    if (st.n >= WANT && !st.busy && st.q === 0) break; await p.waitForTimeout(250) }
  const R = await p.evaluate(() => { const pr = {}; for (const k in __props) pr[k] = +(new THREE.Box3().setFromObject(__props[k]).min.y - table.position.y).toFixed(4);
    const con = {}; for (const k in __rt.contact) { const c = __rt.contact[k]; con[k] = { mean: +(c.sum / c.n).toFixed(3), max: +c.max.toFixed(3), farPct: +(100 * c.far / c.n).toFixed(1), n: c.n } }
    const om = {}; __rt.onMat.forEach(o => { const a = om[o.N] || (om[o.N] = { min: 9, max: -9 }); a.min = Math.min(a.min, o.gap); a.max = Math.max(a.max, o.gap) });
    return Object.assign({}, __rt, { log: document.getElementById("apLog").textContent, contact: con, onMat: om, timerVsMat: +(new THREE.Box3().setFromObject(timer).min.y - (mat.position.y + .012)).toFixed(4), propsAboveDesk: pr, stats: __cube.stats(), hist: EM.history(5).map(h => h.u.nick + ":" + h.status) }) });
  R.errs = errs; fs.writeFileSync(path.join(OUT, "realism-report.json"), JSON.stringify(R, null, 1));
  const fails = [];
  if (R.reveals.length < WANT) fails.push("only " + R.reveals.length + "/" + WANT + " reveals"); if (R.bad) fails.push(R.bad + " turns where the drawn cube ≠ engine");
  R.reveals.forEach(r => { if (!r.solved || r.agree !== 0 || !r.verify.ok) fails.push("reveal " + r.N + "×" + r.N + " not exact");
    if (r.N >= 4 && !new RegExp("🧠 " + r.N + "×" + r.N + ": \\d+ turns planned").test(R.log)) fails.push(r.N + "×" + r.N + " was not solved by the big-cube solver") });
  R.log.split("\n").filter(l => l.startsWith("⚠")).forEach(l => fails.push("app log: " + l));
  R.hidden.forEach(o => { if (o.hidden > .1) fails.push(o.N + "×" + o.N + ": hands hide " + Math.round(100 * o.hidden) + "% of the photo") });
  Object.entries(R.over).forEach(([k, f]) => { if (f > .01) fails.push("#" + k.split(".")[1] + " covers " + Math.round(100 * f) + "% of the " + k.split(".")[0] + "×" + k.split(".")[0] + " photo at the close-up") });
  if (R.penN) fails.push(R.penN + "/" + R.samples + " fingertip samples inside the cube"); Object.entries(R.onMat).forEach(([N, o]) => { if (o.min < -.002 || o.max > .01) fails.push(N + "×" + N + " set down " + o.min + "…" + o.max + " from the mat") }); if (Math.abs(R.timerVsMat) > .002) fails.push("timer " + R.timerVsMat + " off the mat");
  Object.entries(R.propsAboveDesk).forEach(([k, v]) => { if (Math.abs(v) > .002) fails.push(k + " " + v + " off the desk") }); if (errs.length) fails.push("page errors: " + errs.join(" | "));
  console.log("app log: " + R.log.split("\n").filter(l => /^(🧠|⚠)/.test(l)).join(" | "));
  console.log("turns checked " + R.turns + " · drawn≠engine " + R.bad + " · reveals " + JSON.stringify(R.reveals.map(r => ({ N: r.N, solved: r.solved, agree: r.agree, photo: r.verify.ok }))));
  console.log("photo hidden at close-up " + JSON.stringify(R.hidden) + " · fingertips inside " + R.penN + "/" + R.samples + " " + JSON.stringify(R.pen.slice(0, 4)) + " (inside the cube's box, turns ignored: " + (R.penBox || 0) + ")");
  console.log("on-screen overlays over the photo at the close-up (fraction of its area) " + JSON.stringify(R.over));
  console.log("contact while solving (gap, world units) " + JSON.stringify(R.contact)); console.log("cube on mat " + JSON.stringify(R.onMat) + " · timer vs mat " + R.timerVsMat + " · props " + JSON.stringify(R.propsAboveDesk));
  console.log("report + screenshots in " + OUT + "\n" + (fails.length ? "FAILED:\n  " + fails.join("\n  ") : "all checks passed")); await b.close(); process.exit(fails.length ? 1 : 0);
})();
