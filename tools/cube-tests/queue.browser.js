/* 👥 Taps, comments and gifts on the cube screen, in the real page (browser): what people see when they take part, quiet or busy.
   · the streamer paused the line: a tap → "in line · en la fila", never "now"
   · quiet live: one tap → the line under the card says "now · ahora" (the cube starts for them at once), with the photo and the name
   · busy live (a newcomer every second, 10 people tapping without a break, for 40 s): every name stays at least 1.1 s (before,
     a newer one replaced it at once and names flashed by unread); nobody is shown twice; no place is promised to a tap or a
     comment ("in line · en la fila": the newest go first, so a place said came true for 0-26% of them before); the "next" row
     shows at most 6 photos and the count
   · a gift during all that: its thank-you line is on the screen at once (it never waits behind a tap's line)
   · the connection drops and comes back (status events): the event manager knows (free turns do not run out meanwhile)
   · the app is left (the page is hidden): taps not saved yet are saved at once
   · the time the page spends on each tap or comment (the 3D scene drawn twice a second here, so that the page is not busy drawing)
   Needs Playwright with Chromium and the assets served locally:
     (cd app/src/main/assets && python3 -m http.server 8765 --bind 127.0.0.1) &   node tools/cube-tests/queue.browser.js   (about 2 minutes)
   SHOTS=dir saves screenshots of the three moments there. */
"use strict";
const { chromium } = require("playwright");
const URL = process.env.CUBE_URL || "http://127.0.0.1:8765/cube.html", SHOTS = process.env.SHOTS || "";
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage({ viewport: { width: 361, height: 781 }, deviceScaleFactor: SHOTS ? 2 : 1 }); const errs = [], fails = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/tiktokcdn/, r => r.abort());
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem("cube1", JSON.stringify({ idle: false })) });
  await p.goto(URL); await p.waitForFunction(() => window.UI && window.ARMS && window.__bus && window.EM, null, { timeout: 120000 }); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    window.FPSCAP = 2;
    /* every change of the line under the card: when, whose name, what it says */
    window.__lines = []; const k = document.getElementById("tick");
    new MutationObserver(() => { const n = k.querySelector(".tt b"), s = k.querySelector(".tt small"), g = k.querySelector(".tg"); const on = k.classList.contains("on");
      const last = __lines[__lines.length - 1], row = { t: performance.now(), on, name: n ? n.textContent : "", kind: s ? s.textContent : "", says: g ? g.textContent : "", cu: !!window.CLOSEUP };
      if (!last || last.name !== row.name || last.on !== row.on || last.says !== row.says) __lines.push(row) }).observe(k, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  });
  const shot = async n => { if (SHOTS) await p.screenshot({ path: SHOTS + "/" + n + ".png" }) };

  /* 0. the streamer paused the line: a tap's line must not say "now" (the cube does not start) */
  const z = await p.evaluate(async () => { EM.pause(true); __bus({ type: "like", id: "p1", user: "pablo", nick: "Pablo", count: 1 });
    await new Promise(r => setTimeout(r, 400)); const row = __lines.find(x => x.name === "Pablo");
    const c = EM.peek().find(x => x.u && x.u.id === "pablo"); if (c) EM.drop(c.id); EM.pause(false); return row ? row.says : null });   /* his turn is taken away, so the cube is free for the next step */
  if (z == null) fails.push("paused: no line for the one who tapped"); else if (!/in line · en la fila/.test(z)) fails.push("paused: the line says “" + z + "” while the line is paused");
  console.log("paused, one tap".padEnd(24), z);
  await p.waitForTimeout(3000);

  /* 1. quiet: one tap */
  await p.evaluate(() => __bus({ type: "like", id: "q1", user: "lucia", nick: "Lucía", count: 1 }));
  await p.waitForTimeout(700);
  let L = await p.evaluate(() => __lines.slice());
  const q = L.find(x => x.name === "Lucía");
  if (!q) fails.push("quiet: no line for the one who tapped"); else if (!/now · ahora/.test(q.says)) fails.push("quiet: the line says “" + q.says + "”, not now");
  console.log("quiet, one tap".padEnd(24), q ? q.kind + " · " + q.name + " · " + q.says : "—");
  await shot("1-quiet-tap"); await p.waitForTimeout(3500);

  /* 2. busy: a newcomer every second and 10 people tapping without a break, for 40 s; the page's time per event */
  const r = await p.evaluate(async () => {
    __lines.length = 0; const T = []; let n = 0, i = 0; const t0 = performance.now();
    const send = e => { const a = performance.now(); __bus(e); T.push(performance.now() - a) };
    await new Promise(done => { const iv = setInterval(() => {
      const t = performance.now() - t0; if (t > 40000) { clearInterval(iv); done(); return }
      i++; send({ type: "like", id: "s" + i, user: "fan" + (i % 10), nick: "Fan" + (i % 10), count: 1 + (i % 5) });
      if (i % 3 === 0) { n++; send(n % 4 ? { type: "like", id: "n" + n, user: "new" + n, nick: "New" + n, count: 1 } : { type: "chat", id: "n" + n, user: "new" + n, nick: "New" + n, text: "hola" }) }
    }, 333) });
    T.sort((a, b) => a - b);
    const nx = document.getElementById("next");
    return { n: T.length, p50: T[T.length >> 1], p99: T[Math.floor(T.length * .99)], max: T[T.length - 1], lines: __lines.slice(), av: nx.querySelectorAll(".n").length, count: (nx.querySelector(".cm") || {}).textContent || "", waiting: EM.size() };
  });
  /* how long each name stayed: until the next change; hidden by the solve's close-up (nothing covers the cube then) is counted apart */
  const shown = r.lines.filter(x => x.on && x.name), stay = [], cut = [];
  for (let j = 0; j < r.lines.length - 1; j++) { const a = r.lines[j], z = r.lines[j + 1]; if (!a.on || !a.name || (z.on && z.name === a.name)) continue;
    (z.on ? stay : cut).push([a.name, z.t - a.t]) }
  /* nobody's arrival line (a tap or a comment) shown twice: it may come back only after the solve's close-up put it away (it is
     queued again then); the line with their result when their turn ends is another line */
  const twice = [], back = new Map(), arrival = x => /Tap · Toque|Comment · Comentario/.test(x.kind);
  for (let j = 0; j < r.lines.length; j++) { const a = r.lines[j], b = r.lines[j - 1], z = r.lines[j + 1]; if (!a.on || !a.name || !arrival(a)) continue;
    if (back.has(a.name) && !(b && b.on && b.name === a.name) && !back.get(a.name)) twice.push(a.name);
    if (!(z && z.on && z.name === a.name)) back.set(a.name, !!(z && !z.on && z.cu)) }
  const short = stay.filter(s => s[1] < 1100), names = shown.map(x => x.name);
  const inLine = shown.filter(x => /in line · en la fila/.test(x.says)).length, promised = shown.filter(x => /Tap · Toque|Comment · Comentario/.test(x.kind) && /next · siguiente|#\d/.test(x.says)).length;
  if (short.length) fails.push("busy: " + short.length + " names were shown less than 1.1 s (" + short.slice(0, 3).map(s => s[0] + " " + Math.round(s[1]) + " ms").join(", ") + ")");
  if (twice.length) fails.push("busy: shown twice: " + twice.slice(0, 5).join(", "));
  if (!inLine) fails.push("busy: the line never said “in line” although a newcomer came every second");
  if (promised) fails.push("busy: " + promised + " lines promised a place to a tap or a comment");
  const nowBusy = shown.filter(x => /now · ahora/.test(x.says)).length;   /* Lucía's solve is still running when this starts, and the line never empties */
  if (nowBusy) fails.push("busy: " + nowBusy + " lines said “now” while the cube was solving for someone else");
  if (r.av > 6) fails.push("busy: the next row shows " + r.av + " photos");
  if (!/⏳\s*\d+/.test(r.count)) fails.push("busy: the next row has no count (" + r.count + ")");
  if (r.p99 > 8) fails.push("busy: an event took " + r.p99.toFixed(1) + " ms at p99 (limit 8 ms here)");
  console.log("busy, 40 s".padEnd(24), r.n + " events · per event p50 " + r.p50.toFixed(2) + " ms, p99 " + r.p99.toFixed(2) + " ms, max " + r.max.toFixed(1) + " ms · " + shown.length + " lines, " + new Set(names).size + " names, shortest " + Math.round(Math.min(...stay.map(s => s[1]))) + " ms (" + cut.length + " put away for a close-up) · in line " + inLine + ", with a place " + promised + " · next row " + r.av + " photos, " + r.count + " · waiting " + r.waiting);
  await shot("2-busy");

  /* 3. a gift while the tap lines take turns */
  const g = await p.evaluate(async () => {
    /* newcomers tap until a tap's line has just come on the screen (less than 0.3 s ago); then the gift, at once */
    let i = 0, tapLine = null;
    for (let k = 0; k < 60 && !tapLine; k++) { const t0 = performance.now(); i++; __bus({ type: "like", id: "z" + i, user: "zz" + i, nick: "Zed" + i, count: 1 });
      await new Promise(r => setTimeout(r, 250)); tapLine = __lines.slice().reverse().find(x => x.on && /Tap · Toque/.test(x.kind) && x.t >= t0 && performance.now() - x.t < 300) }
    const t = performance.now(); __bus({ type: "gift", id: "G1", user: "valen", nick: "Valentina", coins: 99, count: 1, gift: "Hat" });
    await new Promise(r => setTimeout(r, 150)); const k = document.getElementById("tick"), nm = (k.querySelector(".tt b") || {}).textContent, on = k.classList.contains("on");
    const seen = __lines.find(x => x.t >= t && x.name === "Valentina");
    return { nm, on, after: seen ? seen.t - t : null, small: (k.querySelector(".tt small") || {}).textContent, tap: tapLine && tapLine.name };
  });
  if (!g.tap) fails.push("gift: no tap line came on the screen to test the gift against");
  if (!(g.on && g.nm === "Valentina")) fails.push("gift: 150 ms after the gift the line shows “" + g.nm + "”, not the gift's thanks");
  console.log("gift during taps".padEnd(24), "a tap's line (" + g.tap + ") just shown, then the gift: " + (g.after == null ? "not shown" : "shown after " + Math.round(g.after) + " ms") + " · " + g.small + " · " + g.nm);
  await shot("3-gift");

  /* 4. the connection drops and comes back; 5. the app is left */
  const c = await p.evaluate(() => { __bus({ type: "status", ok: false, text: "Sin conexión" }); const off = EMS.live.isOnline(); __bus({ type: "status", ok: true, text: "Conectado" }); return { off, on: EMS.live.isOnline() } });
  if (c.off !== false || c.on !== true) fails.push("status: the event manager did not follow the connection (" + JSON.stringify(c) + ")");
  const h = await p.evaluate(async () => {
    await new Promise(r => setTimeout(r, 1700)); __bus({ type: "like", id: "h1", user: "last1", nick: "Last1", count: 1 }); __bus({ type: "like", id: "h2", user: "last2", nick: "Last2", count: 1 });
    const before = (localStorage.getItem("cube_ev_live") || "").includes("last2");
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange"));
    return { before, after: (localStorage.getItem("cube_ev_live") || "").includes("last2") };
  });
  if (!h.after) fails.push("hidden: the last taps were not saved when the app was left");
  console.log("connection, leaving".padEnd(24), "offline seen " + (c.off === false) + ", back " + c.on + " · last tap saved before leaving " + h.before + ", after " + h.after);

  if (errs.length) fails.push("page errors: " + errs.slice(0, 3).join(" | "));
  console.log(fails.length ? "\n✗ " + fails.join("\n✗ ") : "\nALL PASSED");
  await b.close(); process.exit(fails.length ? 1 : 0);
})();
