/* Grip check (browser): holds a cube of every size in the real page and measures, for the solve grip and for the show-to-camera grip,
   · how far each fingertip is from its contact point (world units; a fingertip's radius is 0.1275, a 3×3 is 1.02 wide = 5.7 cm),
   · how deep any knuckle or the wrist goes inside the cube, · how much of the photo face the hands hide from the close-up camera.
   Each grip is measured at five cube heights across the breathing range (±0.008) and the worst is reported: a grip found from one start pose
   once flipped between a good hold and a thumb 6 cm away for a quarter-millimetre change in height.
   Needs Playwright with Chromium (preinstalled in the dev container; not a project dependency) and the assets served locally:
     (cd app/src/main/assets && python3 -m http.server 8765 --bind 127.0.0.1) &   node tools/cube-tests/grip-check.browser.js           */
"use strict";
const { chromium } = require("playwright");
const URL = process.env.CUBE_URL || "http://127.0.0.1:8765/cube.html";
const LIMIT = { solveFinger: 0.2, showTotal: 1.0, showHidden: 0.08 };
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage({ viewport: { width: 361, height: 781 } }); const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem("cube1", JSON.stringify({ idle: false, q: "low" })) });
  await p.goto(URL); await p.waitForFunction(() => window.ARMS && HANDS.L && HANDS.L.m && HANDS.R && HANDS.R.m, null, { timeout: 120000 });
  const res = await p.evaluate(() => {
    const F5 = ["thumb", "index", "middle", "ring", "pinky"], AM = []; scene.traverse(o => { if (o.isSkinnedMesh) AM.push(o) });
    function hold(N, show, bob) { if (CUBE && CUBE.g.parent) CUBE.g.parent.remove(CUBE.g); CUBE = new Cube(N, null); cubeRoot.add(CUBE.g); HO = 0; HOL = null; HOR = null; HP = 0; CY = HY; BOB = bob;
      cubeRoot.quaternion.identity(); SHW = 0; ["L", "R"].forEach(k => { const H = HANDS[k]; H.ikp = {}; H.pdp = {}; H.rot = null; H.fl = 0; H._shw = 0 }); for (let i = 0; i < 4; i++) placeHands();
      if (show) { cubeRoot.quaternion.copy(SHOW); SHW = 1; for (let i = 0; i < 5; i++) placeHands() } }
    function measure1(N, show, bob) { hold(N, show, bob); cubeRoot.updateMatrixWorld(); scene.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(cubeRoot.matrixWorld).invert(), h = CUBE.s * N / 2, v = new THREE.Vector3(); let ik = 0, pen = 0; const per = {};
      F5.forEach(f => per[f] = 0); ["L", "R"].forEach(k => { const H = HANDS[k]; F5.forEach(f => { const e = H.ikf[f]; ik += e; per[f] = Math.max(per[f], +e.toFixed(3));
        for (const pt of [1, 2, 3]) { jointPos(H.m, f, pt, v); v.applyMatrix4(inv); const d = h - Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)); if (d > 0) pen += d } });
        H.m.hand.getWorldPosition(v); v.applyMatrix4(inv); const d = h * 1.15 - Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)); if (d > 0) pen += d });
      let hidden = 0; if (show) { AM.forEach(o => { o.computeBoundingSphere(); o.computeBoundingBox() }); const rc = new THREE.Raycaster(), cw = new THREE.Vector3(); cubeRoot.getWorldPosition(cw);
        const cp = new THREE.Vector3(cw.x * .9, cw.y + .6 * CLOSE / 3.5, cw.z + CLOSE); let n = 0, hid = 0; CUBE.g.updateMatrixWorld();
        for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { const w = new THREE.Vector3((i + .5) / 10 * 2 * h - h, (j + .5) / 10 * 2 * h - h, h * 1.001).applyMatrix4(CUBE.g.matrixWorld); const d = w.clone().sub(cp), L = d.length(); rc.set(cp, d.normalize()); rc.far = L - 1e-3; n++; if (rc.intersectObjects(AM, false).length) hid++ } hidden = hid / n }
      return { ik: +ik.toFixed(3), pen: +pen.toFixed(3), hidden: +hidden.toFixed(3), per } }
    function measure(N, show) { let w = null; for (const bob of [-.008, -.004, 0, .004, .008]) { const r = measure1(N, show, bob);
        if (!w) w = r; else { w.ik = Math.max(w.ik, r.ik); w.pen = Math.max(w.pen, r.pen); w.hidden = Math.max(w.hidden, r.hidden); for (const f of F5) w.per[f] = Math.max(w.per[f], r.per[f]) } }
      BOB = 0; return w }
    const out = { solve: {}, show: {} }; for (let N = 2; N <= 7; N++) { out.solve[N] = measure(N, false); out.show[N] = measure(N, true) } return out });
  let bad = 0; console.log("Grip check (fingertip gap in world units; 0.1275 = one fingertip radius)\n");
  for (const mode of ["solve", "show"]) for (const N in res[mode]) { const r = res[mode][N], worst = Math.max(...Object.values(r.per));
    const ok = mode === "solve" ? worst <= LIMIT.solveFinger && r.pen === 0 : r.ik <= LIMIT.showTotal && r.hidden <= LIMIT.showHidden && r.pen === 0; if (!ok) bad++;
    console.log((ok ? "  ✓ " : "  ✗ ") + mode.padEnd(5) + " " + N + "×" + N + "  total gap " + r.ik.toFixed(3) + "  worst finger " + worst.toFixed(3) + "  inside cube " + r.pen + (mode === "show" ? "  photo hidden " + (100 * r.hidden).toFixed(0) + "%" : "") + "   " + JSON.stringify(r.per)) }
  if (errs.length) { bad++; console.log("page errors:", errs) } console.log("\n" + (bad ? bad + " FAILED" : "all passed")); await b.close(); process.exit(bad ? 1 : 0);
})();
