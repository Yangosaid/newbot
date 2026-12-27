/* 🔊 The turn click and the solve's clock, in the real page (browser), on Playwright's clock (so the page sees an exact frame rate):
   · every turn that makes a sound schedules exactly one click, for the moment its pieces snap into line (where the flick's ease first
     reaches 90°, k = 0.588), not when the turn starts: its time on the audio clock matches that moment, less the audio output delay the
     browser reports (less one frame), to within 1 ms
   · the frames agree: the first frame that draws the layer at 90° (or back in place) is the first frame at or after that moment
   · the solve keeps its own clock: each turn starts where the one before it ended (or where a pause ended), not on the frame that
     noticed the end: a 3×3 (a CFOP plan) at 30 and at 20 frames a second, a 2×2 (a tap) at 30; a regrip in a 2×2 solve is off that
     clock, so the step after it starts a new stretch. Each turn is drawn on at least one frame, so after a turn shorter than one and
     a half frames the next may start late: such steps are counted apart, and may be at most 1 in 10. (Below about 14 frames a second
     most turns of the plan are shorter than a frame and the solve slows to one turn a frame: measured at 10.4, 15 of 55 steps late.)
   The page's clock is Playwright's, paused between the test's steps (its frames come every 16 ms of its own time, so a cap of 20 a
   second draws about 21, however busy the machine is); the audio clock runs in real time, so a click's delay is read when the page
   computes it.
   Needs Playwright with Chromium and the assets served locally:
     (cd app/src/main/assets && python3 -m http.server 8765 --bind 127.0.0.1) &   node tools/cube-tests/sound.browser.js   (about 8 minutes) */
"use strict";
const { chromium } = require("playwright");
const URL = process.env.CUBE_URL || "http://127.0.0.1:8765/cube.html";

async function run(fps, N) {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] });
  const p = await b.newPage({ viewport: { width: 361, height: 781 } }); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.addInitScript(fps => { localStorage.clear(); localStorage.setItem("cube1", JSON.stringify({ idle: false, q: "low", vol: 80, fps })) }, fps);
  await p.clock.install({ time: Date.now() });
  await p.goto(URL);
  /* from here the page's time moves only when the test moves it, so its frames come every 16 ms of its own time whatever else this
     machine is doing (left running, the clock follows real time between steps, and a busy machine skips frames: seen as 200 to 290 ms
     without a frame, the solve then losing that time, as it should after a real stall) */
  await p.clock.pauseAt(await p.evaluate(() => Date.now()) + 50);
  for (let i = 0; i < 900 && !(await p.evaluate(() => !!(window.UI && window.ARMS && window.__bus && window.HANDS && HANDS.R && HANDS.R.m))); i++) await p.clock.runFor(200);
  await p.evaluate(() => {
    const R = window.__snd = { turns: [], clicks: [], pauses: [], errs: [], frames: 0, t0: now() }; let cur = null, prevF = null; const RAD = 180 / Math.PI;
    const T = window.turn;
    window.turn = function (C, mv, ms, snd, nh, at) {
      const rec = { C, cube: C === CUBE, ms, snd: snd || 0, whole: !!mv.whole, a: mv.a, t0: at != null ? at : now(), clock: at != null, called: now(), run: RUN, clicks: 0, ca: null, startAt: [], pre: null, snapF: null, target: mv.h ? 180 : 90, done: false };
      R.turns.push(rec); cur = rec; let pr; try { pr = T.apply(this, arguments) } finally { cur = null }
      return pr.then(v => { rec.done = true; return v }) };
    /* the click's time as the page computes it: the audio clock read right before and after (it runs in real time, this page's clock does not) */
    const CA = window.clickAt; window.clickAt = function (a, at) { const ac0 = a.currentTime, r = CA(a, at), ac1 = a.currentTime; if (cur) cur.ca = { ac0, ac1, r, perf: now(), lat: a.outputLatency || 0 }; return r };
    const st = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when) { if (cur && this.buffer === NOISE) { cur.clicks++; cur.startAt.push(when || 0) } return st.apply(this, arguments) };
    const WU = window.waitUntil; window.waitUntil = function (Tm) { R.pauses.push({ T: Tm, after: R.turns.length }); return WU.apply(this, arguments) };
    /* right before each frame is drawn: each turn in flight, its layer's angle as drawn (back in place = done) */
    const RD = window.renderDOF; window.renderDOF = function () {
      try { const t = now(); R.frames++;
        for (const r of R.turns) { if (r.snapF != null || r.called > t) continue; const P = r.C.pivot, q = P.quaternion, A = AX[r.a], ang = Math.abs(2 * Math.atan2(q.x * A.x + q.y * A.y + q.z * A.z, q.w)) * RAD;
          if (!P.children.length || ang >= r.target - .05) { r.snapF = t; r.pre = prevF } }
        prevF = t } catch (e) { R.errs.push(e.message) }
      return RD.apply(this, arguments) } });
  const av = "http://127.0.0.1:8765/avatar/photo1.png";
  await p.route("**/avatar/**", r => r.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }));
  if (N === 3) await p.evaluate(e => __bus(e), { type: "gift", id: "g1", user: "ana", nick: "Ana", avatar: av, coins: 5, diamonds: 5, count: 1, gift: "Rose" });
  else await p.evaluate(e => __bus(e), { type: "like", id: "l0", user: "cy", nick: "Cy", avatar: av, count: 1 });   /* one tap is enough */
  let done = false; for (let i = 0; i < 240 && !done; i++) { await p.clock.runFor(1000); done = await p.evaluate(N => !!(window.__lastEngine && window.__lastEngine.N === N && !RUN), N) }
  const res = await p.evaluate(([fps, N]) => {
    const R = __snd, SK = SNAPK, out = { N, fpsSeen: +(R.frames / ((now() - R.t0) / 1000)).toFixed(1), FPSCAP, sound: 0, clicks: 0, missing: 0, extra: 0, worst: 0, offTime: 0, frameBad: [], frameBadN: 0, steps: 0, chained: 0, frameLimited: 0, lost: 0, lostMax: 0, unchained: [], last: LAST, errs: R.errs.slice(0, 3) };
    R.turns.forEach((r, i) => { out.clicks += r.clicks; if (!r.snd) { out.extra += r.clicks; return } out.sound++; if (r.clicks !== 1 || !r.ca) { if (r.clicks === 0) out.missing++; else out.extra += Math.max(0, r.clicks - 1); return }
      const c = r.ca, snap = r.t0 + (r.whole ? .5 : SK) * r.ms, comp = Math.max(0, c.lat - 1 / FPSCAP) * 1000, want = Math.max(c.perf, snap - comp);
      /* the delay the page gave the click, from the audio clock as it read it (between the two reads around its computation) */
      const lo = c.perf + (c.r - c.ac1) * 1000, hi = c.perf + (c.r - c.ac0) * 1000, off = want < lo ? lo - want : want > hi ? want - hi : 0;
      out.worst = Math.max(out.worst, off); if (r.startAt[0] !== c.r) out.offTime++;
      /* the frames: the first one that draws it at 90° (or back in place) is at or after the snap, and the one before it, if the turn was in flight
         then, is before it. "At 90°" is to within 0.05°, and the ease covers that in a 520th of the turn's time (0.17 ms for a turn of 89 ms):
         a frame that much before the snap counts as at it */
      if (r.snapF == null || r.snapF < snap - Math.max(.01, r.ms / 520) || (r.pre != null && r.pre > r.called && r.pre >= snap)) { out.frameBadN++; if (out.frameBad.length < 5) out.frameBad.push({ i, snap: +snap.toFixed(1), pre: r.pre, snapF: r.snapF, called: +r.called.toFixed(1), ms: +r.ms.toFixed(1) }) } });
    /* the solve's clock: steps (turns started together, whole-cube turns of the plan included), each against the end of the step before it,
       or the pause between them. A turn off the clock in between (a regrip of the 2×2 solve) starts a new stretch. */
    const S = []; R.turns.forEach((r, i) => { if (!r.run || !r.cube) return; if (!r.clock) { S.push({ off: true, i }); return } const l = S[S.length - 1]; if (l && !l.off && Math.abs(l.t0 - r.t0) < 1e-6) return; S.push({ t0: r.t0, ms: r.ms, i }) });
    for (let k = 1; k < S.length; k++) { const a = S[k - 1], b = S[k]; if (a.off || b.off) continue; const pz = R.pauses.filter(z => z.after > a.i && z.after <= b.i).pop();
      /* a step after a turn shorter than one and a half frames may start late: each turn is drawn on at least one frame, so a run of such
         turns falls behind by the rest of each frame until the clock lets go (more than 50 ms or 1.5 frames behind); counted apart */
      const want = pz ? pz.T : a.t0 + a.ms, d = b.t0 - want, fl = !pz && a.ms < 1.5 * 1000 / out.fpsSeen; out.steps++;
      if (Math.abs(d) < .01) out.chained++; else { if (fl) out.frameLimited++; if (out.unchained.length < 6) out.unchained.push({ k, d: +d.toFixed(2), pause: !!pz, prevMs: +a.ms.toFixed(1), frameLimited: fl }) }
      out.lost += d; out.lostMax = Math.max(out.lostMax, d) }
    out.lost = +out.lost.toFixed(1); out.lostMax = +out.lostMax.toFixed(2); out.worst = +out.worst.toFixed(3); return out }, [fps, N]);
  res.pageErrs = errs; res.done = done; await b.close(); return res;
}

(async () => {
  const fails = [];
  for (const [fps, N, minSteps] of [[30, 3, 30], [20, 3, 30], [30, 2, 5]]) {
    const r = await run(fps, N);
    console.log(N + "×" + N + " at " + fps + " fps: " + JSON.stringify(r));
    const tag = N + "×" + N + " at " + fps + " fps: ";
    if (!r.done) fails.push(tag + "the solve did not finish");
    if (Math.abs(r.fpsSeen - fps) > fps * .2) fails.push(tag + "the page saw " + r.fpsSeen + " frames a second");
    if (!r.sound) fails.push(tag + "no turn made a sound");
    if (r.missing || r.extra) fails.push(tag + r.missing + " turns without their click, " + r.extra + " clicks too many");
    if (r.worst > 1) fails.push(tag + "a click is " + r.worst + " ms off its snap");
    if (r.offTime) fails.push(tag + r.offTime + " clicks started at another time than the one computed");
    if (r.frameBadN) fails.push(tag + r.frameBadN + " turns whose frames do not agree with the snap: " + JSON.stringify(r.frameBad));
    if (r.steps < minSteps) fails.push(tag + "only " + r.steps + " solve steps seen");
    if (r.chained + r.frameLimited !== r.steps) fails.push(tag + (r.steps - r.chained - r.frameLimited) + " of " + r.steps + " steps did not start where the one before ended, after a turn of a frame and a half or more (lost " + r.lost + " ms, at most " + r.lostMax + ")");
    if (r.frameLimited > r.steps * .1) fails.push(tag + r.frameLimited + " of " + r.steps + " steps late after turns shorter than a frame and a half (more than 1 in 10)");
    if (r.errs.length || r.pageErrs.length) fails.push(tag + "errors: " + r.errs.concat(r.pageErrs).join(" | "));
  }
  console.log(fails.length ? "FAILED:\n  " + fails.join("\n  ") : "all checks passed"); process.exit(fails.length ? 1 : 0);
})();
