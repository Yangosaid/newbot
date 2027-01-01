/* A made-up live in the real page that speaks with the real engine, without a phone:
     node tools/math-tests/voice/live.js <model folder> <ONNX Runtime jar> <out folder> [seconds] [people] [voice] [lang] [question seconds]
   SP=guess,flash,,bal in the environment: the special rounds to come, in this order (empty = a plain question). GOAL=45/60: 45 of
   60 right answers of the goal everybody shares are there already.
   Needs the assets on http://127.0.0.1:8765 (or MATH_URL), a JDK, Playwright, and ffmpeg for the film with sound.
   It prints every line with the time it was asked for, the wait until it was heard and how long it was. */
"use strict";
const { chromium } = require("playwright"), { spawn, execFileSync } = require("child_process"), path = require("path"), fs = require("fs");
(async () => {
  const [model, jar, out, S = 60, N = 40, voice = "M4", lang = "en", time = 20] = process.argv.slice(2), root = path.join(__dirname, "../../.."), cls = path.join(out, "cls"), J = "app/src/main/java/com/busbattle/app/", V = "app/src/voice/java/com/busbattle/app/";
  fs.mkdirSync(cls, { recursive: true });
  execFileSync("javac", ["-proc:none", "-nowarn", "-encoding", "UTF-8", "-cp", jar, "-d", cls, J + "VoiceCore.java", V + "Supertonic.java", V + "SupertonicEngine.java", "tools/math-tests/voice/VoiceBench.java", "tools/math-tests/voice/LiveVoice.java"].map(x => x.startsWith("app/") || x.startsWith("tools/") ? path.join(root, x) : x), { stdio: "ignore" });
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 361, height: 781 }, recordVideo: { dir: out, size: { width: 361, height: 781 } } }), p = await c.newPage(), t0 = Date.now();
  const errs = []; p.on("pageerror", e => errs.push(String(e.stack || e).slice(0, 300)));
  const jv = spawn("java", ["-Xmx700m", "-Dstdout.encoding=UTF-8", "-cp", cls + ":" + jar, "com.busbattle.app.LiveVoice", model, "2", path.join(out, "voice.wav")], { stdio: ["pipe", "pipe", "inherit"] });
  let buf = "", bye, tVoice = 0; const said = new Map(), done = new Promise(r => bye = r), ev = o => p.evaluate(o => window.__nat && window.__nat(o), o).catch(() => {});
  jv.stdout.on("data", d => { buf += d; for (let i; (i = buf.indexOf("\n")) >= 0;) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.startsWith("{")) continue; const o = JSON.parse(l); if (o.ev === "bye") { bye(); continue; } if (o.ev === "st") { tVoice = Date.now(); ready(); } const x = said.get(o.id); if (x) { if (o.ev === "on") { x.wait = o.wait; x.ms = o.ms; } if (o.ev === "end") { x.whole = o.whole; x.rt = o.rt; } if (o.ev === "err") x.err = o.msg; } ev(o); } });
  let ready; const isReady = new Promise(r => ready = r);
  await p.exposeFunction("__toVoice", (...a) => { if (a[0] === "say") said.set(a[1], { at: Date.now(), text: a[6] }); jv.stdin.write(a.map(x => String(x).replace(/[\t\n]/g, " ")).join("\t") + "\n"); });
  await p.addInitScript(([voice, lang, time]) => {
    localStorage.setItem("math1", JSON.stringify({ v6: 1, v7: 1, v8: 1, v9: 1, v10: 1, v11: 1, safe: true, hostLed: false, autoPause: false, voz: "mucho", vozReg: "nat-" + lang, nvo: voice, vozVol: 100, diff: "easyp", time: +time, wait: -1, tour: 10, brk: 5, teams: true, vote: false, mus: 0 }));
    const go = (...a) => window.__toVoice(...a);
    window.BusApp = { getSource: () => "tiktok", getUser: () => "someone", getKey: () => "", ready() {}, connect() {}, natState: () => '{"st":"load"}', natLoad() {}, natGet() {}, natDel() {}, natSay: (id, t, l, v, s, vol) => go("say", id, l, v, s, vol, t), natPrep: (t, l, v, s) => go("prep", l, v, s, t), hush: () => go("stop") };
  }, [voice, lang, time]);
  await isReady; await p.goto(process.env.MATH_URL || "http://127.0.0.1:8765/math.html"); await p.waitForTimeout(1800); ev({ ev: "st", st: "ready", msg: "test" });
  await p.evaluate(([N, SP, GOAL]) => { const NM = ["Omar", "Lucía", "Valentina", "Sara", "carlos.mx", "Camila", "Pablo", "Aisha", "Hamza", "María José", "Mateo", "Diego", "𝓐𝓷𝓪", "Иван", "محمد", "user73920", "Renata", "Thiago", "Yuki", "Liam"], CC = ["🇲🇽", "🇪🇸", "🇪🇬", "🇵🇭"]; let q = "";
    const ppl = [...Array(+N).keys()].map(i => ({ u: "s" + i, nick: NM[i % NM.length] + (i >= NM.length ? " " + String.fromCharCode(65 + i % 26) : ""), sk: .6 + .38 * Math.random(), sp: 3 + 7 * Math.random() }));
    /* the order asked for: each one is set while the question before it is still on */
    const order = SP ? SP.split(",") : []; let rq = null; if (GOAL) { const [j, k] = GOAL.split("/").map(Number); __sp.goal.j = j; __sp.goal.k = k; __t.TOUR.q = 3; __sp.step(); }
    setInterval(() => { if (!order.length || !__R.q || __R.q === rq || __R.q.ch && __R.q.ch < 3) return; rq = __R.q; const k = order.shift(); __t.cfg().spec = !!k; __sp.force(k); }, 100);
    /* 🔎 a guess between the limits as they were 4 s ago (a live arrives late), everybody about every 10 s */
    const lim = []; setInterval(() => { const R = __R, t = performance.now(), g = R.q && R.q.g; if (!g || R.st !== "ask" && R.st !== "catch") { lim.length = 0; return; } lim.push([t, g.lo, g.hi]); while (lim.length > 1 && lim[1][0] < t - 4000) lim.shift(); if (t - R.t0 < 4500 || Math.random() > ppl.length / 50) return;
      const x = ppl[Math.floor(Math.random() * ppl.length)], [, lo, hi] = lim[0]; if (!R.got.has(x.u)) __bus({ type: "chat", user: x.u, nick: x.nick, text: String(lo + 1 + Math.floor(Math.random() * Math.max(1, hi - lo - 1))) }); }, 200);
    setInterval(() => { const m = __math(); if (!m.q || m.q === q || m.st !== "ask") return; q = m.q; const k = m.round; if (__R.q.g) return;
      ppl.forEach(x => { if (Math.random() < .35) return; const ok = Math.random() < x.sk; setTimeout(() => __bus({ type: "chat", user: x.u, nick: x.nick, text: String(ok ? m.a : Math.random() < .5 ? m.a + 10 : m.a + 1 + Math.floor(5 * Math.random())) + (Math.random() < .06 ? " " + CC[Math.floor(4 * Math.random())] : "") }), x.sp * (.6 + Math.random()) * 1000); });
      if (Math.random() < .5) setTimeout(() => __bus({ type: "chat", user: "w" + k, nick: NM[k % NM.length], text: ["hola", "easy", "how to play", "too hard", "wow"][k % 5] }), 5000); if (k % 4 === 0) setTimeout(() => __bus({ type: "gift", user: "g1", nick: "Rosa", gift: "Rose", coins: 1, count: 1 }), 7000); }, 200);
    __bus({ type: "viewers", count: 140, total: 500 }); }, [N, process.env.SP || "", process.env.GOAL || ""]);
  await p.waitForTimeout(S * 1000);
  const r = await p.evaluate(() => ({ err: __com.err, vz: __SES.vz, nat: { lat: __com.nat.lat, fail: __com.nat.fail, bad: __com.nat.bad }, dbg: __SES.dbg.filter(x => /Comment|Natural/.test(x)) }));
  jv.stdin.write("quit\n"); await done; const film = p.video(); await c.close(); const vid = await film.path(); await b.close();
  const L = [...said.values()]; for (const x of L) console.log(((x.at - t0) / 1000).toFixed(1).padStart(6), String(x.wait === undefined ? "—" : x.wait).padStart(5) + " ms", ((x.ms || 0) / 1000).toFixed(1).padStart(5) + " s", x.whole ? " " : x.wait === undefined ? "·" : "✂", x.err || "", x.text);
  const W = L.filter(x => x.wait !== undefined).map(x => x.wait).sort((a, b) => a - b); console.log(JSON.stringify({ lines: L.length, heard: W.length, wait: { middle: W[W.length >> 1], worst: W[W.length - 1] }, page: r, errors: errs }));
  const mp4 = path.join(out, "live.mp4"); execFileSync("ffmpeg", ["-v", "error", "-y", "-i", vid, "-itsoffset", String((tVoice - t0) / 1000), "-i", path.join(out, "voice.wav"), "-map", "0:v", "-map", "1:a", "-vf", "crop=360:780,scale=720:1560:flags=lanczos", "-c:v", "libx264", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-ss", "3", "-shortest", mp4]); fs.unlinkSync(vid); console.log(mp4);
})().catch(e => { console.error(e); process.exit(1); });
