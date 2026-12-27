/* 🪪 The scorecard at the top of the cube screen, in the real page (browser): nothing on it is cut off or covered.
   · the lines under the name fit (idle, a gift, a 7×7 result): a line too long is set smaller, never cut with "…";
     nicknames up to 20 characters fit too (the name may shrink to 58%); a longer one, Latin or Arabic, slides slowly to its end and
     back: at its start its first letter is at the card's edge, at the far end its last letter is in view, and it never ends in "…"
   · the record stamp never covers the top supporter's photo, and stays on the screen
   · times: under a minute 23.634, from a minute on 1:02.21 (as competition timers show them), always truncated; the timer
     keeps one width (the name beside it does not jump when the time passes 10 s or a minute), its digits sit on their unlit
     segments from the right, as on a real timer
   · confetti is gone 2.6 s after a solve, however slowly the page is drawn (here about 4 frames a second)
   Needs Playwright with Chromium and the assets served locally:
     (cd app/src/main/assets && python3 -m http.server 8765 --bind 127.0.0.1) &   node tools/cube-tests/card.browser.js   (about a minute) */
"use strict";
const { chromium } = require("playwright");
const URL = process.env.CUBE_URL || "http://127.0.0.1:8765/cube.html";
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage({ viewport: { width: 361, height: 781 } }); const errs = [], fails = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem("cube1", JSON.stringify({ idle: false })) });
  await p.goto(URL); await p.waitForFunction(() => window.UI && window.ARMS && window.liveTxt, null, { timeout: 120000 }); await p.waitForTimeout(1000);
  const look = () => p.evaluate(() => {
    /* the line's own width, to a fraction of a pixel (scrollWidth is rounded, and a line over by less than a pixel still ends in "…") */
    const need = e => { e.style.width = "max-content"; const w = e.getBoundingClientRect().width; e.style.width = ""; return w };
    const o = {}; ["cNm", "cSub"].forEach(id => { const e = document.getElementById(id); o[id] = { txt: e.textContent, px: parseFloat(getComputedStyle(e).fontSize), cut: need(e) > e.getBoundingClientRect().width } });
    /* a name that slides: where its text is at the start, and in the middle of the rest at the far end (the animation is paused at those times) */
    const nm = document.getElementById("cNm"), A = nm._mq; o.mq = null;
    if (A) { const box = nm.getBoundingClientRect(), r = document.createRange(), K = A.effect.getKeyframes(), T = A.effect.getTiming().duration, rtl = getComputedStyle(nm).direction === "rtl";
      r.selectNodeContents(nm); A.pause(); A.currentTime = 0; const s0 = r.getBoundingClientRect(); A.currentTime = (K[2].offset + K[3].offset) / 2 * T; const s1 = r.getBoundingClientRect(); A.currentTime = 0; A.play();
      o.mq = { rtl, clip: getComputedStyle(nm).textOverflow === "clip", startOk: rtl ? Math.abs(s0.right - box.right) < 1.5 : Math.abs(s0.left - box.left) < 1.5, endOk: rtl ? s1.left >= box.left - .5 : s1.right <= box.right + .5, cycle: Math.round(T) } }
    const st = document.getElementById("stamp"), sr = st.getBoundingClientRect(), sp = document.getElementById("sup"), pr = sp.getBoundingClientRect();
    o.stampOn = st.className === "on"; o.overSup = o.stampOn && pr.width > 0 && !(sr.right <= pr.left || sr.left >= pr.right || sr.bottom <= pr.top || sr.top >= pr.bottom);
    o.stampOff = sr.left < 0 || sr.right > innerWidth; const l = document.getElementById("lcd"); o.ghost = l.firstChild.textContent; o.live = document.getElementById("live").textContent; o.lcdW = Math.round(l.getBoundingClientRect().width);
    const sp2 = document.getElementById("live"), gi = l.firstChild; o.lcdFit = sp2.getBoundingClientRect().right - gi.getBoundingClientRect().right; o.lcdOver = sp2.scrollWidth > l.clientWidth; return o });
  const widths = new Set();
  /* after each change: until the card's own animations (the stamp, the supporter stepping aside) have ended; this renderer
     advances them only once per frame, about 4 times a second */
  const settled = () => p.waitForFunction(() => !document.getAnimations().some(a => a.playState === "running" && a.id !== "marquee" && a.effect && a.effect.target && document.getElementById("card").contains(a.effect.target)), null, { timeout: 8000, polling: 100 }).catch(() => fails.push("animations on the card did not end within 8 s"));
  const step = async (name, fn, arg, check) => { await p.evaluate(fn, arg); await p.waitForTimeout(400); await settled(); const o = await look(); widths.add(o.lcdW); check(o).forEach(f => fails.push(name + ": " + f)); console.log(name.padEnd(22), JSON.stringify({ nm: o.cNm.txt + " " + o.cNm.px + "px" + (o.mq ? " slides (" + (o.mq.rtl ? "rtl, " : "") + o.mq.cycle + " ms a cycle)" : o.cNm.cut ? " CUT" : ""), sub: o.cSub.txt + " " + o.cSub.px + "px" + (o.cSub.cut ? " CUT" : ""), lcd: o.live, stamp: o.stampOn ? (o.overSup ? "OVER THE SUPPORTER" : "clear") : "-" })) };
  const lines = o => [o.cSub.cut && "the line under the name is cut off", o.ghost !== (o.live.includes(":") ? "8:88.88" : "88.888") && "unlit segments " + o.ghost + " behind " + o.live,
    Math.abs(o.lcdFit) > 1 && "the time is " + o.lcdFit.toFixed(1) + " px off its unlit segments", o.lcdOver && "the time does not fit the timer",
    o.overSup && "the stamp covers the top supporter", o.stampOff && "the stamp is off the screen"].filter(Boolean);
  await step("idle", () => UI.idle(), null, o => lines(o).concat(o.cNm.cut ? ["the name is cut off"] : []));
  await p.evaluate(() => { window.suppList = () => [{ n: "Valentina", src: "" }, { n: "Bo", src: "" }]; paintSup() });
  await step("gift, 20-char name", () => { UI.who({ nick: "Valentina_Rodriguez7" }, { gift: "Galaxy", count: 3 }, 7); UI.lcd(62211, "go") }, null, o => lines(o).concat(o.cNm.cut ? ["a 20-character name is cut off"] : [], o.live !== "1:02.21" ? ["62.211 s shown as " + o.live] : []));
  await step("7×7 record", () => UI.result(162219, { best: true, place: 1 }, new Array(806), 7), null, o => lines(o).concat(o.live !== "2:42.21" ? ["162.219 s shown as " + o.live] : [], !o.stampOn ? ["no stamp"] : []));
  await step("3×3 third place", () => { UI.who({ nick: "Ana" }, { gift: "Rose", count: 1 }, 3); UI.result(6345, { best: false, place: 3 }, new Array(58), 3) }, null, o => lines(o).concat(o.live !== "6.345" ? ["6.345 s shown as " + o.live] : []));
  const slides = (o, rtl) => !o.mq ? (o.cNm.cut ? ["the long name is cut off and does not slide"] : []) : [!o.mq.clip && "the sliding name ends in “…”", !o.mq.startOk && "the sliding name does not start at the card's edge",
    !o.mq.endOk && "the sliding name never shows its last letter", o.mq.rtl !== rtl && "the name is laid out " + (o.mq.rtl ? "right to left" : "left to right")].filter(Boolean);
  await step("taps, long name", () => { UI.who({ nick: "Maximiliano_Hernández_2009" }, { tap: true, taps: 15 }, 2); UI.lcd(0, "") }, null, o => lines(o).concat(slides(o, false)));
  await step("taps, long Arabic name", () => { UI.who({ nick: "عبدالرحمن_بن_محمد_الهاشمي_٢٠٠٩" }, { tap: true, taps: 4 }, 3); UI.lcd(0, "") }, null, o => lines(o).concat(slides(o, true)));
  await step("short name after", () => { UI.who({ nick: "Ana" }, { gift: "Rose", count: 1 }, 3); UI.lcd(0, "") }, null, o => lines(o).concat(o.mq ? ["a short name still slides"] : [], o.cNm.cut ? ["a short name is cut off"] : []));
  await step("running, 9.9 s", () => UI.lcd(9987, "go"), null, o => lines(o));
  await step("running, 10 s", () => UI.lcd(10012, "go"), null, o => lines(o));
  if (widths.size !== 1) fails.push("the timer changes width: " + [...widths].join(", ") + " px");
  /* times, as the page formats them */
  const T = await p.evaluate(() => [[0, liveTxt(0)], [59999, liveTxt(59999)], [60000, liveTxt(60000)], [119999, liveTxt(119999)], [599999, fmt(599999)], [23638, fmt(23638)], [62211, fmtS(62211)], [23638, fmtS(23638)]]);
  const want = ["0.000", "59.999", "1:00.00", "1:59.99", "9:59.99", "23.63", "1:02.21", "23.63 s"];
  T.forEach(([ms, s], i) => { if (s !== want[i]) fails.push("time " + ms + " ms shown as " + s + ", not " + want[i]) });
  console.log("times".padEnd(22), T.map(t => t[1]).join(" · "));
  /* confetti, at this page's slow frame rate */
  const cf = await p.evaluate(async () => { confetti(120); const t0 = performance.now(); let fr = 0; await new Promise(r => { (function f() { fr++; if (performance.now() - t0 < 2600) requestAnimationFrame(f); else r() })() }); return { left: CF.p.length, fps: +(fr / 2.6).toFixed(1) } });
  console.log("confetti".padEnd(22), JSON.stringify(cf)); if (cf.left) fails.push(cf.left + " confetti pieces still falling 2.6 s after (at " + cf.fps + " fps)");
  await b.close();
  if (errs.length) fails.push("page errors: " + errs.join(" | "));
  console.log(fails.length ? "FAILED:\n  " + fails.join("\n  ") : "all checks passed"); process.exit(fails.length ? 1 : 0);
})();
