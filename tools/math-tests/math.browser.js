/* 🧮 The math game in the real page (browser), on Playwright's clock: the changes made after the lives of 26–27 Dec 2026.
   · questions with two right answers: 🕖 + 🕗 is 15 (hours added) or 3 (the clock), 🕒 + 12h is 3 or 15 (12 h or 24 h);
     both score, the reveal shows both; the octopus has no squid next to it; 1 + 2 + … + 10 says "every number from 1 to 10";
     the clock sums with examples start with ⏰ (🕐 is the one o'clock face)
   · the answer to the previous question, sent again just after the new one started, is never a wrong answer: someone new gets
     +2 in the first 10 s, a repeat is set apart (not ❌) in the first 15 s, after that it is an ordinary wrong answer; a late
     wrong answer to it (the same number that person sent there) is set apart in the first 15 s too
   · the final question (×3) lasts as long as the others; while it is open the line under it says a new tournament comes next
   · the card after the champion asks for nothing: no rose, no goal, no "be the first", no amounts; the podium or the supporters by name
   · TikTok's notice: kept in full (2 000 characters) in the stats, a small mark on the stream for 6 s, "⚠️ Stats" on the tab
   · the announcer is a digital voice: "🤖 AI voice" shows while it talks
   · the stats: the sheet has every live with a "live" column and the new question columns; with no data in this live,
     Stats and the export use the last live that has data
   And after the lives of 28 Dec 2026 (01:13 and 03:16):
   · the reveal shows the working when 2 or more got it wrong (10 − 2 + 2 = 8 + 2 = 10, left → right)
   · never the same answer as the question before; the final ×3 in the easy modes has no trick and no answer over 150
   · a long frame is split in this page's own code (by name), the drawing and the rest outside the page; the summary adds the
     floating card's own time and the hidden TikTok comment reader's long tasks
   And after the lives of 28 Dec 2026 (12:50, 15:00 and 19:47):
   · not the answer of any of the last 3 questions, not the same fact within 10 (4 × 5, 5 × 4, ? × 4 = 20 and 20 ÷ 4 are one fact)
   · the live connection lost (after it had worked) and nothing from the live for 12 s: the game waits («Reconnecting») and goes on
     by itself when the connection, a comment or a touch of the host comes back; the tournament clock waits too
   · the summary says which connection was used, how many comments each one brought and where TikTok's notice came from
   And after the live of 28 Dec 2026 (21:33):
   · a pause keeps each answer's seconds (an answer sent while paused counts as at the pause)
   · the final ×3 in the easy modes is never «? − a = b»
   · the summary also says the gift and tap messages each connection brought, and the page list's repeats not sent
   And after the lives of 29 Dec 2026:
   · the summary says when the app was in the background (and how soon after TikTok's notice), when Android blocked the
     app's internet, and how often the web reader reloaded TikTok's page
   · the game waits while the app is off screen (and goes on by itself when it is back)
   And the new look (build 283), at the host's phone size: the winners board (the fastest big, the others beside it, nothing on
   top of anything), the clock stays on screen in the break, «Top levels» is never cut off
   And the web reader switch (build 284): the login stays and the reader is off, on again with one tap, an older app shows no
   switch; the stats say the live had no reader (and so cannot show TikTok's notices) and when the switch was used
   And each TikTok live its own record (build 285): another room once the record has viewers starts a new one (the switch
   carries over, the counts start again), and no lines with the last viewer count once TikTok says the live is over
   And off screen the record is saved 2 s after each new log line and with each sheet line (build 286)
   And new viewers that stop arriving are written in the record, never on screen, and what TikTok sends the host's session
   is kept, read only (build 288), and the winter look: snow on one canvas, frost and sky, off with ❄️, no falling snow
   with «reduce motion», nothing of any holiday (build 288)
   And build 289: «444…» for 4 is right and a phone number is no answer; the list of lives in Stats (TikTok's notice with the web
   reader on and off, and what the host says); the true text at the login; the snow in a thread of its own, or on the page
   And the look of build 291: every picture and the icon font load (also when the page is opened as a file), the question as large
   as its card allows, the winners' names on a short card, the pause card and the messages in front of the country call, the call
   once and not twice, no flakes over the writing after an answer, another view and another colour for each tournament
   And build 295: the questions drawn by what kept the viewers, the special rounds (guess the number, flash sum, balance, chain),
   the goal everybody shares with its ×2 question, the record, the brake that switches off a round that loses viewers
   (the questions themselves: rounds.test.js); build 296: a natural voice that is heard too late gives way to the phone's
   Needs Playwright with Chromium and the assets served locally:
     (cd app/src/main/assets && python3 -m http.server 8765 --bind 127.0.0.1) &   node tools/math-tests/math.browser.js   (about 2 minutes)
   It runs in eight parts (a to h), each in its own browser, three at the same time; PART=c runs only that one.
   SHOTS=dir also saves three screenshots (the reveal, the card, the question with the voice mark); SCALE=2 makes them sharp. */
"use strict";
const { chromium } = require("playwright");
const URL = process.env.MATH_URL || "http://127.0.0.1:8765/math.html";
/* no PART given: every part in a process of its own, three at a time (more than that slows the parts that measure time),
   the longest ones first; each part's lines are printed when it ends */
if (!process.env.PART) {
  const { spawn } = require("child_process"), t0 = Date.now(), todo = ["b", "c", "d", "f", "a", "e", "h", "g"], sec = () => Math.round((Date.now() - t0) / 1000); let left = todo.length, bad = 0, n = 0;
  const next = () => { const part = todo.shift(); if (!part) return; const c = spawn(process.execPath, [__filename], { env: { ...process.env, PART: part } }); let out = "";
    c.stdout.on("data", d => out += d); c.stderr.on("data", d => out += d);
    c.on("close", code => { n += (out.match(/^[✔✘] /gm) || []).length; if (code) bad++;
      console.log("── part " + part + " · ended at " + sec() + " s" + (code ? " · FAILED (" + code + ")" : "") + "\n" + out.trimEnd());
      if (!--left) { console.log("\n" + n + " checks in " + sec() + " s: " + (bad ? bad + " part(s) FAILED" : "ALL PASSED")); process.exit(bad ? 1 : 0) } next() }) };
  next(); next(); next();
  return;
}
const PART = process.env.PART;
let fails = 0; const ok = (c, m, extra) => { console.log((c ? "✔ " : "✘ ") + m + (extra !== undefined ? "  → " + JSON.stringify(extra) : "")); if (!c) fails++ };

(async () => {
  const b = await chromium.launch(); let st;
  if (PART === "a" || PART === "b" || PART === "c") {
  const p = await b.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: +process.env.SCALE || 1 });
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  const T0 = Date.parse("2026-12-27T20:00:00Z"), OLD = T0 - 2 * 3600e3;
  await p.addInitScript(([OLD]) => {
    localStorage.clear();
    localStorage.setItem("math1", JSON.stringify({ v6: 1, v7: 1, v8: 1, v9: 1, v10: 1, v11: 1, safe: true, hostLed: false, voz: "mucho", vozReg: "en-US", diff: "mix", time: 30, wait: -1, tour: 10, brk: 5, gcard: true, gthx: true, vote: false, sup: false, autoPause: false, teams: false }));
    /* an earlier live with data (the current one has none yet) */
    const rows = [0, 1, 2].map(i => ({ t: OLD + 30000 * (i + 1), v: 100 - i * 10, vt: 300, act: 40, c: 50, a: 45, ok: 30, l: 0, g: 0, coins: 0, j: 10, f: 1, sh: 0, ph: "question", phs: "question", r: i + 1, tour: 1, cat: "easy" }));
    const rounds = [{ t: OLD + 40000, r: 1, tour: 1, cat: "fun", lv: 8, boss: false, q: "🕒 + 12h = ?", a: 3, secs: 30, who: 29, ok: 5, bad: 40, first: 11.2, v0: 100, v1: 95 }];
    localStorage.setItem("mlog_idx", JSON.stringify([OLD]));
    localStorage.setItem("mlog_" + OLD, JSON.stringify({ start: OLD, src: "tiktok", app: "math", ver: "test", rows, rounds, ev: [{ t: OLD + 80000, k: "warn", text: "LIVE visibility restricted (old live)" }], dbg: [] }));
  }, [OLD]);
  await p.clock.install({ time: T0 });
  await p.goto(URL);
  await p.clock.pauseAt(T0 + 3000);
  await p.clock.runFor(500);
  ok(await p.evaluate(() => typeof window.__math === "function" && !!window.__R && !!window.__makers), "the page loaded");
  const say = (u, text) => p.evaluate(([u, text]) => __t.onEvent({ type: "chat", user: u, nick: u, text }), [u, text]);

  if (PART === "a") {

  /* 1 · the question makers: 300 of each */
  const mk = await p.evaluate(() => {
    const o = { n: 0, bad: [], squid: 0, oct: 0, clk: 0, clkAlt: 0, clkBad: [], look: 0, lookAlt: 0, lookBad: [], figOld: 0, figNew: 0, sumDots: 0, sumBad: [] };
    const CL = Array.from("🕐🕑🕒🕓🕔🕕🕖🕗🕘🕙🕚🕛");
    for (const kind of Object.keys(__makers)) __makers[kind].forEach((f, i) => {
      for (let r = 0; r < 300; r++) {
        const q = f(); if (!q) continue; o.n++; const t = String(q.t);
        if (q.alt) q.alt.forEach(x => { if (x === q.a || x !== Math.round(x) || x < 0) o.bad.push(kind + i + " " + t + " alt " + x) });
        if (/🦑/.test(t)) o.squid++;
        if (/^🐙 × \d+ = \? 💪$/.test(t)) o.oct++;
        let m = t.match(/^(\S+) \+ (\d+)h = \?$/u);
        if (m && CL.indexOf(m[1]) >= 0) { o.clk++; const a = CL.indexOf(m[1]) + 1, bb = +m[2], want = (a + bb - 1) % 12 + 1;
          if (q.a !== want || (a + bb > 12 ? !(q.alt && q.alt.length === 1 && q.alt[0] === a + bb) : !!q.alt)) o.clkBad.push(t + " a=" + q.a + " alt=" + q.alt); if (q.alt) o.clkAlt++ }
        m = t.match(/^(\S+) ([+−]) (\S+) = \?$/u);
        if (m && /^[\u{1F550}-\u{1F55B}]$/u.test(m[1]) && /^[\u{1F550}-\u{1F55B}]$/u.test(m[3])) { o.look++; const a = m[1].codePointAt(0) - 0x1F54F, bb = m[3].codePointAt(0) - 0x1F54F, s = m[2] === "+" ? a + bb : a - bb;
          if (q.a !== s || (m[2] === "+" && s > 12 ? !(q.alt && q.alt[0] === s - 12) : !!q.alt) || !/Add the hours/.test(q.lab || "")) o.lookBad.push(t + " a=" + q.a + " alt=" + q.alt + " " + q.lab); if (q.alt) o.lookAlt++ }
        if (/^🕐 \d+ \+ \d+ = /m.test(t)) o.figOld++; if (/^⏰ \d+ \+ \d+ = /m.test(t)) o.figNew++;
        if (/^1 \+ 2 \+/.test(t)) { if (/…/.test(t)) { o.sumDots++; if (!/^1 \+ 2 \+ 3 \+ … \+ 10 = \?$/.test(t) || !/Every number from 1 to 10/.test(q.lab)) o.sumBad.push(t + " " + q.lab) }
          else { const terms = t.replace(" = ?", "").split(" + ").map(Number); if (terms.some((x, j) => x !== j + 1) || q.a !== terms.length * (terms.length + 1) / 2) o.sumBad.push(t) } }
      } });
    return o });
  ok(mk.n > 20000 && !mk.bad.length, "every question: other right answers are whole numbers ≥ 0, different from the answer", { n: mk.n, bad: mk.bad.slice(0, 3) });
  ok(mk.clk > 50 && !mk.clkBad.length && mk.clkAlt > 0, "🕒 + 12h: the clock answer, and the 24-hour answer when past 12", { n: mk.clk, alt: mk.clkAlt, bad: mk.clkBad.slice(0, 3) });
  ok(mk.look > 50 && !mk.lookBad.length && mk.lookAlt > 0, "🕖 + 🕗: the hours added, and the clock answer when past 12", { n: mk.look, alt: mk.lookAlt, bad: mk.lookBad.slice(0, 3) });
  ok(mk.squid === 0 && mk.oct > 0, "🐙 × n = ? 💪 (no squid)", { squid: mk.squid, oct: mk.oct });
  ok(mk.figOld === 0 && mk.figNew > 0, "clock sums with examples start with ⏰", { old: mk.figOld, new: mk.figNew });
  ok(mk.sumDots > 0 && !mk.sumBad.length, "1 + 2 + …: in full up to 7, 10 says every number from 1 to 10", { dots: mk.sumDots, bad: mk.sumBad.slice(0, 3) });

  /* 2 · reading an answer with another right answer */
  const ra = await p.evaluate(() => [__readAns("15", 3, [15]), __readAns("3", 3, [15]), __readAns("son las 15", 3, [15]), __readAns("7", 3, [15]), __readAns("15 o 3", 3, [15]), __readAns("15", 3)]);
  ok(JSON.stringify(ra) === "[15,3,15,7,3,15]", "readAns: 15, 3, «son las 15», 7, «15 o 3», no alt", ra);

  /* 3 · a round where 15 and 3 are both right */
  await p.evaluate(() => { __t.startRound(); __R.prev = null;   /* the question before was a random one: its answer could be one of the numbers below */
    __R.q = { t: "🕖 + 🕗 = ?", a: 15, alt: [3], lv: 7, k: "test-alt", lab: "🕐 Add the hours · Suma las horas" }; __t.paintQ() });
  await p.clock.runFor(2000);
  for (const [u, t] of [["u1", "15"], ["u2", "3"], ["u3", "4"], ["u7", "15"], ["u8", "3"], ["u9", "15"], ["u10", "son las 3"], ["u11", "12"], ["u12", "16"], ["u13", "16"], ["u14", "16"]]) { await say(u, t); await p.clock.runFor(700) }
  st = await p.evaluate(() => ({ hits: __R.hits.length, bad: __R.bad, who: __R.who.size, altn: __R.altn }));
  ok(st.hits === 6 && st.bad === 5 && st.who === 11 && st.altn === 3, "6 right (3 of them with 3, the other answer), 5 wrong (4, 12, and 16 three times)", st);
  await p.evaluate(() => __t.reveal());
  st = await p.evaluate(() => ({ rA: document.getElementById("rA").textContent, last: __SES.rounds[__SES.rounds.length - 1] }));
  ok(st.rA === "15 · 3", "the reveal shows both answers", st.rA);
  ok(st.last.alt === "3" && st.last.ok === 6 && st.last.p50 != null && st.last.p90 >= st.last.p50 && st.last.wtop === 16 && st.last.wtopn === 3 && st.last.altn === 3, "the round in the stats: also right, how many used it, half and 90 % times, the most common wrong answer", st.last);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/math-reveal.png" });

  /* 4 · the previous answer, sent again after the next question started */
  await p.clock.runFor(1000);
  await p.evaluate(() => { __t.startRound(); __R.q = { t: "2 + 2 = ?", a: 4, lv: 1, k: "test-echo" }; __t.paintQ() });
  const pts0 = await p.evaluate(() => ({ u1: __pts("u1"), u4: __pts("u4") }));
  await p.clock.runFor(2000); await say("u1", "15"); await say("u1", "15"); await say("u2", "3");   /* already right before: repeats */
  await say("u4", "15");                                                                                /* new: still +2 */
  st = await p.evaluate(() => ({ bad: __R.bad, echo: __R.echo, who: __R.who.size, wrong: Object.keys(__R.wrong).length, u1: __pts("u1"), u4: __pts("u4") }));
  ok(st.bad === 0 && st.echo === 3 && st.who === 0 && st.wrong === 0, "repeats of 15 or 3 in the first seconds: not wrong, not counted as playing", st);
  ok(st.u4 === pts0.u4 + 2 && st.u1 === pts0.u1, "someone new with the previous answer gets +2; a repeat gives nothing", { before: pts0, after: { u1: st.u1, u4: st.u4 } });
  await say("u11", "12"); await say("u12", "16"); await say("u15", "16");   /* u11 and u12 send again what they sent there; u15 did not answer there */
  st = await p.evaluate(() => ({ bad: __R.bad, echo: __R.echo, who: __R.who.size }));
  ok(st.bad === 1 && st.echo === 5 && st.who === 1, "the same wrong number again from the same person in the first 15 s: not wrong; from someone else it is", st);
  await p.clock.runFor(9000); await say("u5", "15");                                                    /* 11 s: no points, still not wrong */
  st = await p.evaluate(() => ({ bad: __R.bad, echo: __R.echo, u5: __pts("u5") }));
  ok(st.bad === 1 && st.echo === 6 && st.u5 === 0, "at 11 s: no points any more, still not a wrong answer", st);
  await p.clock.runFor(5000); await say("u6", "15"); await say("u13", "16");                            /* 16 s: ordinary wrong answers */
  st = await p.evaluate(() => ({ bad: __R.bad, echo: __R.echo }));
  ok(st.bad === 3 && st.echo === 6, "at 16 s they are ordinary wrong answers", st);
  await say("u1", "4"); await say("u2", "4"); await say("u3", "4"); await say("u7", "4"); await say("u8", "4");
  await p.evaluate(() => __t.reveal()); await p.clock.runFor(4000);

  /* 5 · TikTok's notice */
  const long = "WebcastPerceptionMessage · ttlive_bricHealth_popupTitle · LIVE visibility restricted · ttlive_bricHealth_popupBody · Your LIVE is not eligible for recommendation " + "·x".repeat(800) + " END";
  await p.evaluate(t => __t.onEvent({ type: "warn", text: t }), long);
  st = await p.evaluate(() => ({ toast: document.getElementById("toast").innerText, tab: document.querySelector('.tab[data-p="pStat"]').textContent, len: __SES.ev.filter(e => e.k === "warn").pop().text.length }));
  ok(st.toast === "⚠️ TikTok › ⚙️ Stats" && st.tab === "⚠️ Stats" && st.len === Math.min(2000, long.length), "the notice: a small mark on the stream, «⚠️ Stats» on the tab, the text kept in full", st);
  await p.clock.runFor(6500);
  ok(await p.evaluate(() => { const el = document.getElementById("toast"); return el.hidden || el.innerText !== "⚠️ TikTok › ⚙️ Stats" }), "the mark goes after 6 s");
  st = await p.evaluate(() => { __t.paintStats(); return { warn: document.getElementById("stWarn").textContent, hid: document.getElementById("stWarn").hidden, sum: document.getElementById("stSum").textContent } });
  ok(!st.hid && /END/.test(st.warn) && /old live/.test(st.warn), "Stats show the whole notice (this live and the last one with data)", st.warn.length);

  /* 6 · the final question */
  st = await p.evaluate(() => { __t.TOUR.end = Date.now() + 20000; __t.startRound(); return { final: !!__R.final, dur: __R.dur, q: __t.qTime(__R.q), nx: __t.nextUp() } });
  ok(st.final && st.dur === st.q && st.dur === 30, "the final question lasts as long as the others (30 s)", st);
  ok(/New tournament right after/.test(st.nx), "while the final is open: «a new tournament right after»", st.nx);

  /* 7 · the end of the tournament and the card after the champion */
  await p.evaluate(() => { for (const u of ["u1", "u2", "u7"]) __t.onEvent({ type: "chat", user: u, nick: u, text: String(__R.q.a) }); __t.reveal() });
  await p.clock.runFor(4500);   /* the reveal of the final lasts 4 s */
  st = await p.evaluate(() => ({ st: __R.st, round: document.getElementById("round").textContent }));
  ok(st.st === "break" && /Next tournament/.test(st.round) && !/Break|Pausa/.test(st.round), "the break says «Next tournament», not «Break»", st);
  await p.clock.runFor(15000);   /* the break is 20 s in TikTok-safe mode: champion 0–8 s, top levels 8–14.5 s, then the card */
  const card = () => p.evaluate(() => { const g = document.getElementById("bGift"); return { shown: !g.hidden, html: g.innerHTML, text: g.innerText } });
  let c = await card();
  ok(c.shown, "the card is shown after the champion");
  ok(!/🌹|🎯|Be the first|Sé el primero|كن الأول|🪙|keeps it going|lo mantiene|تُبقيها/.test(c.html), "it asks for nothing: no rose, no goal, no «be the first», no coins", c.text.slice(0, 160));
  ok(/Podium|Podio|منصة/.test(c.text) && /u1|u2|u7/.test(c.text) && /pts/.test(c.text), "with no supporters: the podium of the tournament, by name", c.text.replace(/\s+/g, " ").slice(0, 160));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/math-card.png" });
  await p.evaluate(() => { __t.onEvent({ type: "gift", user: "g1", nick: "Lucía", coins: 99, count: 1, gift: "Star" }); __t.onEvent({ type: "gift", user: "g2", nick: "Omar", coins: 1, count: 5, gift: "Rose" }) });
  await p.clock.runFor(1500);
  c = await card();
  ok(/Lucía/.test(c.text) && /Omar/.test(c.text) && !/🪙|\b99\b/.test(c.html) && /Thank you for supporting|Gracias por apoyar|شكراً لدعمكم/.test(c.text), "with supporters: their names and a thank-you, no amounts", c.text.replace(/\s+/g, " ").slice(0, 160));
  st = await p.evaluate(() => __t.GC_L.map(x => x[2] + " " + x[3]).join(" | "));
  ok(!/🌹/.test(st) && /Thanks for playing/.test(st) && /Gratis para todos/.test(st), "the three lines: thanks, and that playing is free", st);
  ok(await p.evaluate(() => !document.getElementById("oGoal") && __t.goalOf === "undefined"), "the goal setting is gone");


  /* 8 · the stats: the last live with data, every live in the sheet */
  st = await p.evaluate(() => { __SES.rows.length = 0;   /* this live has no 30-second rows yet, however long the steps before took */
    __t.paintStats(); return { sum: document.getElementById("stSum").textContent } });
  ok(/^\(The last live with data\)/.test(st.sum) && /⚠️ TikTok notices/.test(st.sum) && /Few got it right/.test(st.sum) && /12h/.test(st.sum), "Stats: the last live with data while this one has none yet", st.sum.split("\n").slice(0, 3));
  for (let i = 0; i < 3; i++) { await p.evaluate(() => __stRow()); await p.clock.runFor(1000) }
  st = await p.evaluate(() => ({ csv: __t.csvOf(__t.livesWithData()), sum: __t.stSummary(__t.lastLive()), last: __t.lastLive() === __SES }));
  const lines = st.csv.replace(/^\ufeff/, "").split("\n");
  ok(lines[0].startsWith("live,time,viewers") && lines.filter(l => /,🕒 \+ 12h = \?,/.test(l)).length === 1 && lines.some(l => /,🕖 \+ 🕗 = \?,15,3,/.test(l)), "the sheet: a «live» column, the old live and this one, the other right answer", lines[0]);
  ok(lines.some(l => l.startsWith("live,time,round,tournament,type,boss,question,answer,also_right,") && /half_right_by_s,90pct_right_by_s,most_common_wrong,times,answers_to_previous_question,written_before_question,right_with_the_other_answer/.test(l)), "the sheet: the new question columns");
  ok(lines.filter(l => /,TikTok notice,/.test(l)).length === 2, "the sheet: both TikTok notices at the end");
  ok(st.last && /Not counted as wrong: 6 answers to the previous question/.test(st.sum) && /Right answers arrive: half within/.test(st.sum) && /Questions with two right answers: 1 · 50% of their right answers were the other one/.test(st.sum), "the summary of this live: late answers set apart, when the right answers arrive, how often the other answer was used", st.sum.split("\n").filter(l => /Not counted|arrive|two right/.test(l)));

  /* 9 · the digital voice says it is one while it talks */
  await p.clock.runFor(8000);
  st = await p.evaluate(() => { __t.startRound(); const before = document.getElementById("aiV").hidden; document.getElementById("bVoz").click(); return { before, after: document.getElementById("aiV").hidden, text: document.getElementById("aiV").textContent, lvl: document.getElementById("lvl").hidden, w: document.getElementById("aiV").scrollWidth <= document.getElementById("aiV").clientWidth + 1 } });
  ok(st.after === false && st.text === "🤖 AI voice" && st.lvl, "«🤖 AI voice» shows while the announcer talks, in the place of the level", st);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/math-voice.png" });
  await p.evaluate(() => { __t.cfg().voz = "off" });   /* no other line from now on */
  await p.clock.runFor(9000);
  ok(await p.evaluate(() => document.getElementById("aiV").hidden && !document.getElementById("lvl").hidden), "and goes when it stops (the level comes back)");
  ok(await p.evaluate(() => { __t.VZ.busy = 0; for (let i = 0; i < 20; i++) { __t.vz("welcome", null, 3); __com.say("welcome", null, 4) } return document.getElementById("aiV").hidden }), "with the announcer off it never shows");

  }
  if (PART === "b") {
  /* 10 · a crowd plays for 4 minutes (the page's own test crowd, 40 people, 1-minute tournaments): the game keeps going */
  st = await p.evaluate(() => { const c = __t.cfg(); c.tour = 1; c.voz = "mucho"; __t.TOUR.end = Date.now() + 60000; const r0 = __SES.rounds.length, e0 = __SES.ev.filter(e => e.k === "tour_end").length;
    document.querySelector('[data-sim="40"]').onclick(); return { r0, e0 } });
  for (let i = 0; i < 24; i++) await p.clock.runFor(10000);
  const soak = await p.evaluate(([r0, e0]) => { document.querySelector('[data-sim="0"]') && document.querySelector('[data-sim="0"]').onclick();
    const R = __SES.rounds.slice(r0); return { rounds: R.length, tours: __SES.ev.filter(e => e.k === "tour_end").length - e0, finals: R.filter(r => r.cat === "final").length,
      finalSecs: R.filter(r => r.cat === "final").map(r => r.secs), withTimes: R.filter(r => r.p50 != null).length, hits: R.reduce((s, r) => s + r.ok, 0), bad: R.reduce((s, r) => s + r.bad, 0), st: __R.st } }, [st.r0, st.e0]);
  ok(soak.rounds >= 5 && soak.tours >= 2 && soak.finals >= 2 && soak.withTimes >= 3 && soak.hits > 0, "a crowd plays 4 minutes: questions, finals and tournament ends go on", soak);
  ok(soak.finalSecs.every(x => x <= 31), "every final lasts the question time (30 s)", soak.finalSecs);
  }
  if (PART === "a") {
  /* 11 · finding the freezes on the phone: the heavy steps are timed, long frames are written with what ran in them, the saved size once */
  st = await p.evaluate(() => { const f = __t.timed("testStep", function (a, b) { return this.k + a + b }); const r = f.call({ k: 1 }, 2, 3);
    __t.slowNote("testStep", 40); __t.slowNote("testStep", 60); __t.slowNote("testStep", 170, ", test");
    return { r, slow: __SES.slow.testStep, lines: __SES.dbg.filter(l => /Slow testStep/.test(l)), saved: __SES.dbg.filter(l => /Saved on this phone: levels of \d+ players \(\d+ KB\), \d+ lives, \d+ KB in all/.test(l)).length } });
  ok(st.r === 6 && st.slow && st.slow[0] === 2 && st.slow[1] === 170 && st.lines.length === 1 && /Slow testStep 170 ms \(\w+, round \d+, \d+ players, test\)/.test(st.lines[0]), "a timed step gives the same result; over 50 ms it is counted, over 150 ms written in the log", st);
  ok(st.saved === 1, "the log says once how much the phone has saved", st.saved);
  /* a real task of the page (a message, not a timer: the test clock runs the timers itself) that keeps it busy for about half a second */
  await p.evaluate(() => { const ch = new MessageChannel(); ch.port1.onmessage = function busyTest() { let x = 0; for (let i = 0; i < 1.5e8; i++) x = (x + i) % 1000003; window.__busy = x }; ch.port2.postMessage(0) });
  await p.waitForTimeout(2500);
  st = await p.evaluate(() => ({ froze: __SES.dbg.filter(l => /Screen froze \d+ ms \(\w+, round \d+, \d+ players\)/.test(l)), frame: __SES.dbg.filter(l => /Slow frame \d+ ms/.test(l)), sum: __t.stSummary(__SES).split("\n").filter(l => /froze|slow steps/.test(l)) }));
  ok(st.froze.length >= 1 && st.frame.length >= 1 && st.sum.length === 1 && /^The screen froze (once|\d+ times) over 150 ms \(the longest \d+ ms\) · slow steps \(over 50 ms\): testStep 2× \(max 170 ms\)/.test(st.sum[0]), "a real freeze of the page: written with its length and what ran; the summary counts it", { froze: st.froze.slice(-1), frame: st.frame.slice(-1), sum: st.sum });
  /* 12 · the working on the reveal (the lives of 28 Dec: most wrong answers were the order of operations) */
  st = await p.evaluate(() => { const W = __t.why, f = (t, a) => { const w = W({ t, a }); return w ? w.s + (w.r ? " | " + w.r : "") : null };
    return [f("10 − 2 + 2 = ?", 10), f("24 − 9 − 3 = ?", 12), f("8 − 8 ÷ 2 = ?", 4), f("72 ÷ 4 × 2 = ?", 36), f("(3 + 5) × 3 = ?", 24), f("? + 9 = 21", 12), f("30 − ? = 23", 7), f("44 × 11 = ?", 484), f("🕖 + 🕗 = ?", 15), f("1 + 1 + 1 + 1 + 1 × 0 = ?", 4)] });
  ok(JSON.stringify(st) === JSON.stringify(["10 − 2 + 2 = 8 + 2 = 10 | left → right · de izquierda a derecha", "24 − 9 − 3 = 15 − 3 = 12 | left → right · de izquierda a derecha",
    "8 − 8 ÷ 2 = 8 − 4 = 4 | × ÷ first · primero × ÷", "72 ÷ 4 × 2 = 18 × 2 = 36 | left → right · de izquierda a derecha", "(3 + 5) × 3 = 8 × 3 = 24", "21 − 9 = 12", "30 − 23 = 7", null, null, null]),
    "the working: each step, the rule when the order changes the answer, the sum that gives a missing number; nothing for one sign, emoji or 4+ signs", st);
  st = await p.evaluate(() => { const ev = x => Function("return " + x.replace(/−/g, "-").replace(/×/g, "*").replace(/÷/g, "/"))(); let n = 0, shown = 0; const bad = [];
    for (const kind of Object.keys(__makers)) __makers[kind].forEach(f => { for (let i = 0; i < 300; i++) { const q = f(); if (!q) continue; n++; const w = __t.why(q); if (!w) continue; shown++;
      const parts = w.s.split(" = "); if (+parts[parts.length - 1] !== q.a) bad.push(q.t + " → " + w.s);
      parts.slice(/\?/.test(q.t.replace(/ = \?$/, "")) ? 0 : 1).forEach(x => { if (/\?/.test(x)) return; const v = ev(x); if (!(v >= 0) || v !== Math.round(v)) bad.push(q.t + " → " + w.s) });
      if (!/\?/.test(q.t.replace(/ = \?$/, "")) && ev(q.t.replace(/ = \?$/, "")) !== q.a) bad.push("answer " + q.t) } });
    return { n, shown, bad: bad.slice(0, 3), nbad: bad.length } });
  ok(st.n > 20000 && st.shown > 5000 && !st.nbad, "the working of 300 questions from every maker: always ends at the answer, every step a whole number ≥ 0", st);
  const roundWith = async (t, a, answers) => { await p.evaluate(([t, a]) => { __t.startRound(); __R.prev = null; __R.q = { t, a, lv: 1, k: "why-" + t + Math.random() }; __t.paintQ() }, [t, a]);
    await p.clock.runFor(1500); let i = 0; for (const x of answers) { await say("Ana Ben Cleo Dani Eli".split(" ")[i] + (t.length + i++), x); await p.clock.runFor(400) } await p.evaluate(() => __t.reveal());
    return p.evaluate(() => { const e = document.getElementById("rWhy"); return { hidden: e.hidden, text: e.textContent, fits: e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= document.getElementById("reveal").getBoundingClientRect().right } }) };
  st = await roundWith("12 − 2 + 2 = ?", 12, ["12", "8", "8", "12", "8"]);
  ok(!st.hidden && st.text === "🧮 12 − 2 + 2 = 10 + 2 = 12left → right · de izquierda a derecha" && st.fits, "the reveal shows the working when 2 or more got it wrong, inside the card", st);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/math-why.png" });
  await p.clock.runFor(15000);
  st = await roundWith("9 − 4 + 3 = ?", 8, ["8", "8", "2", "8"]);
  ok(st.hidden, "with fewer than 2 wrong answers it is not shown", st);
  await p.clock.runFor(15000);

  /* 13 · never the same answer as the question just before; the final ×3 in the easy modes: no trick, no answer over 150 */
  st = await p.evaluate(() => { const c = __t.cfg(), d0 = c.diff, o = {}; ["easyp", "mix", "easy"].forEach(d => { c.diff = d; __R.final = false; let same = 0, prev = null;
      for (let i = 0; i < 1500; i++) { __R.prev = prev; const q = __t.newQ(); if (prev && [q.a].concat(q.alt || []).some(x => [prev.a].concat(prev.alt || []).indexOf(x) >= 0)) same++; prev = { a: q.a, alt: q.alt } } o[d] = same });
    c.diff = d0; return o });
  ok(st.easyp === 0 && st.mix === 0 && st.easy === 0, "1500 questions in a row in each easy mode: never the answer of the one before", st);
  st = await p.evaluate(() => { const c = __t.cfg(), d0 = c.diff, r = { n: 0, trick: 0, big: 0, lv: {}, notFinal: 0 }; c.diff = "easyp"; c.voz = "off";
    for (let i = 0; i < 80; i++) { __t.TOUR.end = Date.now() + 5000; __R.forceKind = ""; __t.startRound(); if (!__R.final) { r.notFinal++; continue } r.n++; const q = __R.q; r.lv[q.lv] = (r.lv[q.lv] || 0) + 1; if (q.lv === 4) r.trick++; if (q.a > 150) r.big++ }
    c.diff = d0; __t.TOUR.end = Date.now() + 600000; return r });
  ok(st.n === 80 && st.trick === 0 && st.big === 0 && (st.lv[1] || 0) + (st.lv[2] || 0) === 80, "80 finals in the easy+ mode: a plain sum, no trick question, no answer over 150", st);
  await p.clock.runFor(3000);

  /* 16 · not the answer of any of the last 3 questions, not the same fact within 10 (28 Dec: 4 × 5, then 5 × 4) */
  st = await p.evaluate(() => { const F = __t.factKey; return [F({ t: "4 × 5 = ?", a: 20 }), F({ t: "5 × 4 = ?", a: 20 }), F({ t: "? × 4 = 20", a: 5 }), F({ t: "20 ÷ 4 = ?", a: 5 }),
    F({ t: "4 + 5 = ?", a: 9 }), F({ t: "10 − 2 + 2 = ?", a: 10 }), F({ t: "🕖 + 🕗 = ?", a: 15 }), F({ t: "x", a: 1, h: "<b>fig</b>" })] });
  ok(st[0] === "x|4,5,20" && st[1] === st[0] && st[2] === st[0] && st[3] === st[0] && st[4] === "p|4,5,9" && st[5] === "p|2,2,10,10" && st[6] === null && st[7] === null,
    "one fact: 4 × 5, 5 × 4, ? × 4 = 20 and 20 ÷ 4; 4 + 5 is another; clock emoji and figures have none", st);
  st = await p.evaluate(() => { const c = __t.cfg(), d0 = c.diff, o = {}; ["easyp", "mix", "easy"].forEach(d => { c.diff = d; __R.final = false; __R.prev = null; let ans = 0, fact = 0; const A = [], K = [];
      for (let i = 0; i < 2000; i++) { const q = __t.newQ(), qa = [q.a].concat(q.alt || []), k = __t.factKey(q);
        if (A.slice(-3).some(r => r.some(x => qa.indexOf(x) >= 0))) ans++; if (k && K.slice(-10).indexOf(k) >= 0) fact++; A.push(qa); if (k) K.push(k) } o[d] = { ans, fact } });
    c.diff = d0; return o });
  ok(["easyp", "mix", "easy"].every(d => st[d].ans === 0 && st[d].fact === 0), "2000 questions in a row in each easy mode: never an answer of the last 3, never a fact of the last 10", st);

  }
  if (PART === "c") {
  /* 17 · the live connection lost (28 Dec 12:58 and 20:03: the phone's internet dropped): the game waits, and goes on when it is back */
  const pz = () => p.evaluate(() => ({ why: __t.paused(), overlay: !document.getElementById("pause").hidden, text: document.getElementById("pause").textContent,
    left: Math.round((__R.end - performance.now()) / 1000), st: __R.st, q: __R.q && __R.q.t, tour: Math.round((__t.TOUR.end - Date.now()) / 1000) }));
  await p.evaluate(() => { const c = __t.cfg(); c.voz = "off"; c.tour = 10; __t.TOUR.end = Date.now() + 600000; __R.forceKind = ""; __t.startRound(); __t.onEvent({ type: "status", ok: false, text: "Buscando el directo" }) });
  await p.clock.runFor(20000);
  st = await pz();
  ok(st.why === "" && !st.overlay, "before the connection has ever worked, a lost connection pauses nothing (practice without a live)", st);
  await p.evaluate(() => { __t.startRound(); __t.onEvent({ type: "status", ok: true, text: "Conectado" }); __t.onEvent({ type: "viewers", count: 120, total: 500 });
    __t.onEvent({ type: "status", ok: false, text: "Sin conexión: Unable to resolve host" }) });
  const z0 = await pz(); await p.clock.runFor(6000); const z6 = await pz(); await p.clock.runFor(8000); const z14 = await pz();
  await p.clock.runFor(60000); const z74 = await pz();
  await p.evaluate(() => __t.onEvent({ type: "status", ok: true, text: "Conectado" })); const zb = await pz();
  ok(z6.why === "" && z14.why === "net" && z14.overlay && /Reconnecting/.test(z14.text) && z74.why === "net" && z74.st === "ask" && z74.q === z14.q,
    "the connection lost and nothing from the live for 12 s: the game waits on the same question («Reconnecting»), a minute offline moves nothing", { z6: z6.why, z14, z74 });
  ok(zb.why === "" && !zb.overlay && zb.st === "ask" && zb.q === z14.q && zb.left >= 15 && z0.tour - zb.tour >= 10 && z0.tour - zb.tour <= 20,
    "the connection back: the same question goes on (at least 15 s left) and the tournament clock lost only the time before the pause", { zb, tourBefore: z0.tour });
  await p.evaluate(() => __t.onEvent({ type: "status", ok: false, text: "Sin conexión" }));
  for (let i = 0; i < 6; i++) { await p.clock.runFor(4000); await p.evaluate(() => __t.onEvent({ type: "viewers", count: 100, total: 600 })) }
  st = await pz();
  ok(st.why === "", "the normal connection says it is lost but the live keeps sending (through the web reader): no pause", st);
  await p.clock.runFor(14000); const zc0 = await pz(); await say("Back1", "7"); const zc1 = await pz();
  await p.evaluate(() => __t.onEvent({ type: "status", ok: false, text: "Sin conexión" })); await p.clock.runFor(14000); const zt0 = await pz();
  await p.mouse.click(200, 300); const zt1 = await pz(); await p.clock.runFor(30000); const zt2 = await pz();
  await p.evaluate(() => __t.onEvent({ type: "status", ok: true, text: "Conectado" }));
  st = await p.evaluate(() => ({ log: __SES.dbg.filter(l => /⏸ Paused|▶️ Resumed/.test(l)).map(l => l.replace(/^.*?(⏸|▶️)/, "$1").replace(/\d+ s/g, "N s")),
    ev: __SES.ev.filter(e => e.k === "pause" || e.k === "resume").length, sum: __t.stSummary(__SES).split("\n").filter(l => /waited/.test(l)) }));
  ok(zc0.why === "net" && zc1.why === "" && zt0.why === "net" && zt1.why === "" && zt2.why === "" && st.log.length === 6 && st.ev === 6 && /^The game waited 3 times while the live connection was lost \(\d+ s in all\)$/.test(st.sum[0] || ""),
    "it also goes on with the first comment or a touch of the host (then no new wait while still offline); each pause is in the log, the events and the summary", { zc: [zc0.why, zc1.why], zt: [zt0.why, zt1.why, zt2.why], st });

  /* 18 · the summary says which connection brought the comments and TikTok's notice (counted by TikTokLive.java) */
  st = await p.evaluate(() => { const S = JSON.parse(JSON.stringify(__SES)); S.dbg = S.dbg.concat(["8:00:00 PM  conn: 20:00:00  Sesión de TikTok guardada: abriendo el lector web para leer todos los comentarios",
      "8:02:00 PM  conn: 20:02:00  Comentarios por conexión (desde el inicio): 100 por las dos · 3 solo por la conexión normal · 40 solo por el lector web",
      "8:07:00 PM  conn: 20:07:00  Comentarios por conexión (desde el inicio): 900 por las dos · 12 solo por la conexión normal · 88 solo por el lector web",
      "8:15:00 PM  conn: 20:15:00  El aviso de TikTok llegó por el lector web (tu sesión)", "8:15:01 PM  conn: 20:15:01  El aviso de TikTok llegó también por la conexión normal"]);
    const T = JSON.parse(JSON.stringify(__SES)); T.dbg = T.dbg.concat(["9:00:00 PM  conn: 21:00:00  Usuario @someone, sin clave Euler",
      "9:05:00 PM  conn: 21:05:00  Comentarios por conexión (desde el inicio): 0 por las dos · 750 solo por la conexión normal · 0 solo por el lector web"]);
    /* a long live: the log kept only its last 600 lines, the record still knows the reader ran and where the notice came from */
    const U = JSON.parse(JSON.stringify(__SES)); U.dbg = U.dbg.filter(l => !/Lector web|Sesión de TikTok|El aviso de TikTok/.test(l)).concat(["10:00:00 PM  conn: 22:00:00  Comentarios por conexión (desde el inicio): 5 por las dos · 1 solo por la conexión normal · 0 solo por el lector web"]);
    U.reader = true; U.notSrc = ["22:10:00  El aviso de TikTok llegó por la conexión normal"];
    const f = x => __t.stSummary(x).split("\n").filter(l => /^(Connection|Comments by connection|TikTok's notice came)/.test(l));
    /* 28 Dec 21:33 on: gifts and tap messages by connection, and the page list's repeats that were not sent */
    const V = JSON.parse(JSON.stringify(__SES)); V.dbg = V.dbg.concat(["11:00:00 PM  conn: 23:00:00  Comentarios por conexión (desde el inicio): 10 por las dos · 2 solo por la conexión normal · 1 solo por el lector web · 3 de la lista de la página (11 repetidos no enviados)",
      "11:00:00 PM  conn: 23:00:00  Regalos por conexión (desde el inicio, mensajes): 4 por las dos · 1 solo por la conexión normal · 0 solo por el lector web",
      "11:00:00 PM  conn: 23:00:00  Toques por conexión (desde el inicio, mensajes): 50 por las dos · 30 solo por la conexión normal · 20 solo por el lector web"]);
    const v = __t.stSummary(V).split("\n").filter(l => /^(Comments|Gift messages|Tap messages) by connection/.test(l));
    return [f(S), f(T), f(U), { reader: __SES.reader, notSrc: __SES.notSrc, np: __SES.np }, v] });
  ok(JSON.stringify(st[0]) === JSON.stringify(["Connection: normal (guest) + web reader (your TikTok login)",
      "Comments by connection: 1000 in all · by both 900 · only by the normal connection 12 · only by the web reader 88 (the web reader alone brought 9%)",
      "TikTok's notice came by the web reader (your login), also by the normal connection"])
    && JSON.stringify(st[1]) === JSON.stringify(["Connection: normal (guest) only, the web reader was off", "Comments by connection: 750 in all · by both 0 · only by the normal connection 750 · only by the web reader 0 (the web reader alone brought 0%)"])
    && JSON.stringify(st[2]) === JSON.stringify(["Connection: normal (guest) + web reader (your TikTok login)", "Comments by connection: 6 in all · by both 5 · only by the normal connection 1 · only by the web reader 0 (the web reader alone brought 0%)", "TikTok's notice came by the normal connection"])
    && st[3].np === 3
    && JSON.stringify(st[4]) === JSON.stringify(["Comments by connection: 16 in all · by both 10 · only by the normal connection 2 · only by the web reader 1 · read from the page's list 3, its repeats not sent 11 (the web reader alone brought 25%)",
      "Gift messages by connection: 5 in all · by both 4 · only by the normal connection 1 · only by the web reader 0 (the web reader alone brought 0%)",
      "Tap messages by connection: 100 in all · by both 50 · only by the normal connection 30 · only by the web reader 20 (the web reader alone brought 20%)"]),
    "the summary: the connection used, the comments each one brought (the last count), where TikTok's notice came from", st);
  /* 19 · a pause keeps each answer's seconds (28 Dec 22:10: after an 18 s pause the first right answer read −13 s) */
  st = await p.evaluate(() => { const c = __t.cfg(); c.voz = "off"; __t.TOUR.end = Date.now() + 600000; __R.forceKind = ""; __t.startRound(); return { a: __R.q.a, dur: __R.dur } });
  const right = String(st.a), qdur = st.dur, r0 = await p.evaluate(() => __SES.rounds.length);
  await p.clock.runFor(5000); await say("Pz1", right);
  await p.evaluate(() => __t.pause("idle")); await p.clock.runFor(4000); await say("Pz2", right);   // while paused: counts as at the pause
  await p.clock.runFor(14000); await p.evaluate(() => __t.resume("touch")); await p.clock.runFor(2000); await say("Pz3", right);
  for (let i = 0; i < 6 && await p.evaluate(r0 => __SES.rounds.length === r0, r0); i++) await p.clock.runFor(5000);
  st = await p.evaluate(r0 => { const r = __SES.rounds[r0]; return r && { first: r.first, p50: r.p50, p90: r.p90, ok: r.ok, secs: r.secs } }, r0);
  ok(st && st.ok === 3 && st.first >= 4.8 && st.first <= 5.3 && st.p50 >= 4.8 && st.p50 <= 5.3 && st.p90 >= 6.8 && st.p90 <= 7.4 && st.secs <= qdur + 1,
    "an 18 s pause in a question: the answers keep their seconds (5, 5 for the one sent while paused, 7) and the question's time leaves the pause out", Object.assign({ questionTime: qdur }, st));

  /* 20 · the final ×3 in the easy modes: no "? − a = b" (28 Dec 22:04: 37 of 92 answered 3 to "? − 6 = 3") */
  st = await p.evaluate(() => { const c = __t.cfg(), d0 = c.diff, o = { finals: 0, minusQ: 0, normal: 0, normalMinusQ: 0 }; c.diff = "easyp";
    for (let i = 0; i < 1500; i++) { __R.forceKind = "mid"; __R.final = true; __R.prev = null; const q = __t.newQ(); o.finals++; if (/^\? − \d+ = \d+$/.test(q.t)) o.minusQ++ }
    for (let i = 0; i < 1500; i++) { __R.forceKind = "mid"; __R.final = false; __R.prev = null; const q = __t.newQ(); o.normal++; if (/^\? − \d+ = \d+$/.test(q.t)) o.normalMinusQ++ }
    __R.forceKind = ""; __R.final = false; c.diff = d0; return o });
  ok(st.minusQ === 0 && st.normalMinusQ > 0, "1500 finals of the medium kind in the easy+ mode: never «? − a = b» (it still comes in ordinary questions)", st);
  /* 21 · 29 Dec: the app in the background (and how soon after TikTok's notice), Android blocking the app's internet and
     the web reader reloading TikTok's page: kept in the live's record and shown in the summary */
  await p.evaluate(() => { ["bg", "bgMs", "bgMax", "bgAfter", "blk", "rl"].forEach(k => delete __SES[k]); __t.appLog("19:40:10  El aviso de TikTok llegó por el lector web (tu sesión)") });
  await p.clock.runFor(23000);
  await p.evaluate(() => { __t.appLog("19:40:33  La app pasó a segundo plano"); __t.appLog("19:40:33  Android bloqueó la red de esta app (el teléfono sigue con internet)") });
  await p.clock.runFor(30000);
  st = await p.evaluate(() => {
    ["19:41:03  La app volvió a la pantalla tras 30 s", "19:41:03  Android devolvió la red a esta app", "19:41:30  Lector web: sin datos de TikTok, recargando la página del directo",
     "19:43:00  Lector web: sin datos de TikTok, recargando la página del directo (2 veces seguidas; si sigue sin datos, la próxima dentro de 180 s)",
     "19:50:00  La app pasó a segundo plano", "19:50:20  La app volvió a la pantalla tras 20 s"].forEach(l => __t.appLog(l));
    const S = __SES, f = x => __t.stSummary(x).split("\n").filter(l => /^(The app was in the background|After TikTok's notice|Android blocked|The web reader reloaded)/.test(l));
    /* an older record without the counters: the same lines, from its log */
    const O = JSON.parse(JSON.stringify(S)); ["bg", "bgMs", "bgMax", "bgAfter", "blk", "rl"].forEach(k => delete O[k]);
    return { bg: S.bg, bgMs: S.bgMs, bgMax: S.bgMax, bgAfter: S.bgAfter, blk: S.blk, rl: S.rl, f: f(S), old: f(O) } });
  const want21 = ["The app was in the background 2 times (50 s in all, the longest 30 s)", "After TikTok's notice the app went to the background 23 s later",
    "Android blocked this app's internet once while the phone was online", "The web reader reloaded TikTok's page 2 times because the page sent no data"];
  ok(st.bg === 2 && st.bgMs === 50000 && st.bgMax === 30000 && JSON.stringify(st.bgAfter) === "[23]" && st.blk === 1 && st.rl === 2
    && JSON.stringify(st.f) === JSON.stringify(want21) && JSON.stringify(st.old) === JSON.stringify([want21[0], want21[2], want21[3]]),
    "the app in the background (23 s after TikTok's notice), Android blocking its internet, the reader's reloads: in the live's record and the summary", st);
  /* 22 · 29 Dec 20:25: the app left the screen 4 s after TikTok's notice and came back 12 min later; the question had run
     on (729 s) and so had the tournament. Now the game waits while the app is off screen and goes on when it is back */
  const aw = () => p.evaluate(() => ({ why: __t.paused(), away: __t.away(), overlay: !document.getElementById("pause").hidden, text: document.getElementById("pause").textContent,
    left: Math.round((__R.end - performance.now()) / 1000), st: __R.st, q: __R.q && __R.q.t, tour: Math.round((__t.TOUR.end - Date.now()) / 1000) }));
  st = await p.evaluate(() => { const c = __t.cfg(); c.voz = "off"; c.tour = 10; __t.TOUR.end = Date.now() + 600000; __R.forceKind = ""; delete __SES.ap; delete __SES.apMs;
    __t.onEvent({ type: "status", ok: true, text: "Conectado" }); __t.onEvent({ type: "viewers", count: 150, total: 600 }); __t.startRound(); return { a: String(__R.q.a), r0: __SES.rounds.length, dur: __R.dur } });
  const a22 = st.a, r22 = st.r0, q22dur = st.dur;
  await p.clock.runFor(5000); await say("Aw1", a22);
  const w0 = await aw();
  await p.evaluate(() => window.__appAway(1));                     // what MainActivity says in onStop
  const w1 = await aw();
  await p.clock.runFor(3000); await say("Aw2", a22);                 // still reaches the game in the seconds before Android cuts the app's internet
  await p.evaluate(() => __t.onEvent({ type: "status", ok: false, text: "Sin conexión: WebSocket: Software caused connection abort" }));
  await p.clock.runFor(120000); const w2 = await aw();
  await p.evaluate(() => window.__appAway(0));                     // onStart: back on screen, but the connection is still lost
  const w3 = await aw(); await p.clock.runFor(1500); const w4 = await aw();
  await p.evaluate(() => __t.onEvent({ type: "status", ok: true, text: "Conectado" })); const w5 = await aw();
  await p.clock.runFor(2000); await say("Aw3", a22);
  ok(w0.why === "" && w1.why === "away" && w1.overlay && /waits for the host/.test(w1.text) && w2.why === "away" && w2.st === w0.st && w2.q === w0.q,
    "the app off screen: the game waits on the same question, in the same step", { w0, w1, w2 });
  ok(w3.why === "" && w3.st === w0.st && w3.q === w0.q && w3.left >= w0.left - 1 && w3.tour >= w0.tour - 2 && w4.why === "net" && /Reconnecting/.test(w4.text) && w5.why === "" && w5.q === w0.q,
    "back on screen it goes on with the time it had left, and the tournament clock lost none of the 2 min; with the live connection still lost it waits for it, and goes on when it is back", { w3, w4, w5 });
  for (let i = 0; i < 8 && await p.evaluate(r0 => __SES.rounds.length === r0, r22); i++) await p.clock.runFor(5000);
  st = await p.evaluate(r0 => { const r = __SES.rounds[r0]; return r && { ok: r.ok, first: r.first, p50: r.p50, p90: r.p90, secs: r.secs, ap: __SES.ap, apMs: __SES.apMs,
    log: __SES.dbg.filter(l => /the app left the screen|the app is back on screen/.test(l)).map(l => l.replace(/^.*?(⏸|▶️)/, "$1")),
    sum: __t.stSummary(__SES).split("\n").filter(l => /off screen|while the live connection was lost/.test(l)) } }, r22);
  ok(st && st.ok === 3 && st.first >= 4.8 && st.first <= 5.3 && st.p50 >= 4.8 && st.p50 <= 5.3 && st.p90 >= 6.8 && st.p90 <= 8.3 && st.secs <= q22dur + 1 && st.ap === 1 && st.apMs >= 122000 && st.apMs <= 124000
    && JSON.stringify(st.log) === JSON.stringify(["⏸ Paused: the app left the screen", "▶️ Resumed after 123 s: the app is back on screen"])
    && /^The game waited while the app was off screen: once \(123 s in all\)$/.test(st.sum[st.sum.length - 1] || ""),
    "the answers keep their seconds (5; 5 for the one sent off screen, as at the pause; 7 to 8 after), the 123 s off screen are left out of the question's time; the log, the record and the summary say it", Object.assign({ questionTime: q22dur }, st));
  /* the page also pauses when it is hidden (the WebView tells it when the app leaves the screen); other pauses stay as they were */
  st = await p.evaluate(() => { const vis = h => { Object.defineProperty(document, "hidden", { configurable: true, get: () => h }); document.dispatchEvent(new Event("visibilitychange")) };
    __t.startRound(); const o = {}; vis(true); o.hid = __t.paused(); vis(false); o.shown = __t.paused();
    __t.pause("idle"); vis(true); o.idleHid = __t.paused(); vis(false); o.idleShown = __t.paused(); __t.resume("touch");
    __t.onEvent({ type: "status", ok: false, text: "Sin conexión" }); o.net0 = __t.paused(); return o });
  await p.clock.runFor(14000);
  st = Object.assign(st, await p.evaluate(() => { const o = {}; o.net = __t.paused(); window.__appAway(1); o.netAway = __t.paused();
    __t.onEvent({ type: "status", ok: true, text: "Conectado" }); o.netBackWhileAway = __t.paused(); window.__appAway(0); o.netBack = __t.paused();
    delete document.hidden; return o }));
  ok(st.hid === "away" && st.shown === "" && st.idleHid === "idle" && st.idleShown === "idle" && st.net === "net" && st.netAway === "net" && st.netBackWhileAway === "net" && st.netBack === "",
    "the page hidden and shown: the same wait; a pause for another reason stays as it was, and a wait for the connection does not end while the app is off screen", st);

  }
  await p.clock.runFor(3000);
  ok(!errs.length, "no errors in the page", errs.slice(0, 3));
  }

  if (PART === "d") {
  /* 14 · the long frames on a page with the real clock: this page's own code by name, the rest outside it */
  const q2 = await b.newPage({ viewport: { width: 393, height: 852 } }); const errs2 = []; q2.on("pageerror", e => errs2.push(e.message));
  await q2.addInitScript(() => { localStorage.clear(); localStorage.setItem("math1", JSON.stringify({ v6: 1, v7: 1, v8: 1, v9: 1, v10: 1, v11: 1, safe: true, hostLed: false, voz: "off", diff: "easyp", time: 30, wait: -1, tour: 10, brk: 5, gcard: true, gthx: true, vote: false, sup: false, autoPause: false, teams: false })) });
  await q2.goto(URL); await q2.waitForTimeout(1500);
  await q2.evaluate(() => { setTimeout(function busyTimer() { let x = 0; for (let i = 0; i < 1.2e8; i++) x = (x + i) % 1000003; window.__b1 = x }, 0) });
  await q2.waitForTimeout(1500);
  /* a task that is not one of this page's timers, frames or app events (here a message; on the phone: the TikTok reader page,
     memory clean-up, Android): counted outside */
  await q2.evaluate(() => { const ch = new MessageChannel(); ch.port1.onmessage = function () { let x = 0; for (let i = 0; i < 1.2e8; i++) x = (x + i) % 1000003; window.__b2 = x }; ch.port2.postMessage(0) });
  await q2.waitForTimeout(1500);
  /* a batch of 300 small app events one after the other (the app sends comments like this, every 60 ms): this page's time */
  await q2.evaluate(() => { const ch = new MessageChannel(); ch.port1.onmessage = function () { for (let i = 0; i < 300; i++) window.__bus({ type: "chat", user: "b" + i, nick: "b" + i, text: "hola " + i });
    let x = 0; for (let i = 0; i < 4e5; i++) x += i; }; ch.port2.postMessage(0) });
  await q2.waitForTimeout(1500);
  st = await q2.evaluate(() => { const L = __SES.dbg.filter(l => /Slow frame/.test(l)), m = L.map(l => /Slow frame (\d+) ms .*: this page (\d+) ms(?: \(([^)]*)\))? · drawing (\d+) ms .* · outside this page (\d+) ms/.exec(l)).filter(Boolean).map(x => ({ d: +x[1], own: +x[2], names: x[3] || "", out: +x[5] }));
    const E = __t.own().filter(o => o[2] === "event"), ev = { entries: E.length, ms: Math.round(E.reduce((a, o) => a + o[1] - o[0], 0) * 10) / 10 };
    return { lines: L.slice(-4), ev, mine: m.filter(x => /busyTimer/.test(x.names) && x.own >= 0.7 * x.d), outside: m.filter(x => x.out >= 0.7 * x.d && x.d >= 300), lf: __SES.lf } });
  ok(st.mine.length >= 1 && st.outside.length >= 1, "a slow frame from this page's timer says its name and time; a busy thread outside the page's code is counted outside", st);
  ok(st.ev.entries >= 1 && st.ev.entries <= 3 && st.ev.ms >= 1, "300 small app events one after the other are kept as one stretch of this page's time (not dropped one by one)", st.ev);
  /* the floating card's time comes only from its frame (a message from anywhere else is ignored); read at once, before its
     own report every 5 s comes in */
  st = await q2.evaluate(() => { const f = document.getElementById("mix").contentWindow;
    __SES.dbg.push("3:20:00 AM  conn: 03:20:00  Lector web: la página de TikTok ocupó el hilo 4200 ms en 31 tareas largas (la mayor 640 ms) en 300 s");
    const t = Date.now(); [t - 60000, t - 30000, t].forEach((x, i) => __SES.rows.push({ t: x, v: 10 + i, vt: 20, act: 5, c: 3, a: 2, ok: 1, l: 0, g: 0, coins: 0, j: 1, f: 0, sh: 0, ph: "question", phs: "question", r: 1, tour: 1, cat: "easy" }));
    return new Promise(r => { window.addEventListener("message", function h(m) { if (!m.data || m.data.floatMs !== 99999) return; window.removeEventListener("message", h);
        r({ float: __SES.lf.float, sum: __t.stSummary(__SES).split("\n").filter(l => /Long frames|comment reader/.test(l)) }) });
      f.eval('parent.postMessage({floatMs:1234},"*")'); window.postMessage({ floatMs: 99999 }, "*") }) });
  ok(st.float === 1234 && st.sum.length === 2 && /^Long frames \(over 50 ms\): \d+, [\d.]+ s in all · this page's code [\d.]+ s · drawing [\d.]+ s · outside this page [\d.]+ s/.test(st.sum[0]) && /floating card's code .* 1\.2 s/.test(st.sum[0])
    && st.sum[1] === "The TikTok comment reader page (on the same thread as the game): 4.2 s in 31 long tasks over 5 min (the longest 640 ms)", "the summary: long frames split in three, the floating card's own time (only from that frame), the comment reader's long tasks", st);
  ok(!errs2.length, "no errors in the second page", errs2.slice(0, 3));

  /* 15 · as on the phone: the page opened as a file (file://), where Chromium names no script in a long frame */
  const q3 = await b.newPage({ viewport: { width: 361, height: 781 } }); const errs3 = []; q3.on("pageerror", e => errs3.push(e.message));
  await q3.goto("file://" + require("path").resolve(__dirname, "../../app/src/main/assets/math.html")); await q3.waitForTimeout(6500);
  await q3.evaluate(() => { setTimeout(function busyTimer() { let x = 0; for (let i = 0; i < 1.2e8; i++) x = (x + i) % 1000003; window.__b = x }, 0) });
  await q3.waitForTimeout(1500);
  st = await q3.evaluate(() => ({ line: __SES.dbg.filter(l => /Slow frame/.test(l) && /busyTimer/.test(l)).slice(-1)[0] || "", floatFromFrame: __SES.lf.float >= 0 && typeof __SES.lf.float === "number", round: __math().st }));
  ok(/this page (\d+) ms \(busyTimer \1\)/.test(st.line) && st.round === "ask" && !errs3.length, "opened as a file like on the phone: the game runs, and a slow frame says which of its functions ran", { st, errs: errs3.slice(0, 3) });
  /* 23 · the new look (build 283), at the size of the host's phone (361 × 781): the winners board in the announcement (the
     fastest big, the next 7 beside it, nothing on top of anything, nothing outside the card, then pages of names for the rest),
     the clock and the tournament number stay on screen in the break, and «Top levels» is never cut off */
  const q4 = await b.newPage({ viewport: { width: 361, height: 781 } }); const errs4 = []; q4.on("pageerror", e => errs4.push(e.message));
  await q4.addInitScript(() => { localStorage.clear(); localStorage.setItem("math1", JSON.stringify({ v6: 1, v7: 1, v8: 1, v9: 1, v10: 1, v11: 1, safe: true, hostLed: false, voz: "off", diff: "easyp", time: 30, wait: -1, tour: 10, brk: 5, gcard: true, gthx: true, vote: false, sup: false, autoPause: false, teams: false, mus: 0, vol: 0 })) });
  const T4 = Date.parse("2026-12-29T21:00:00Z");
  await q4.clock.install({ time: T4 }); await q4.goto(URL); await q4.clock.pauseAt(T4 + 2000); await q4.clock.runFor(500);
  const until4 = async (want, max) => { for (let i = 0; i < max && await q4.evaluate(w => __R.st !== w, want); i++) await q4.clock.runFor(500) };
  const NICKS = ["Valentina_Lopez_2026", "Mateo", "Sofía 🌸", "J", "Camila Rodríguez", "Lucas10", "Ana", "Benjamín_mx", "Isa", "Tomás", "Emma", "Leo"];
  const board = () => q4.evaluate(() => { const w = document.getElementById("rWin"), R0 = w.getBoundingClientRect(), wb = w.querySelector(".wb");
    const els = [...w.querySelectorAll(".wh,.wk")].map(e => { const r = e.getBoundingClientRect(); return { k: e.className, x: r.left, y: r.top, r: r.right, b: r.bottom, nm: (e.querySelector(".nm") || {}).textContent || "", nmW: (e.querySelector(".nm") || {}).clientWidth || 0 } });
    const inside = els.every(e => e.x >= R0.left - 1 && e.r <= R0.right + 1 && e.y >= R0.top - 1 && e.b <= R0.bottom + 1);
    let overlap = 0; for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = els[i], c = els[j]; if (a.x < c.r - 1 && c.x < a.r - 1 && a.y < c.b - 1 && c.y < a.b - 1) overlap++ }
    return { cls: wb ? wb.className : "", hero: els.filter(e => e.k === "wh").map(e => e.nm), chips: els.filter(e => /^wk/.test(e.k)).map(e => e.nm), minNameW: Math.min(...els.map(e => e.nmW)), inside, overlap, wall: (w.querySelector(".wall") || {}).textContent || "" } });
  const play = async n => { const a = await q4.evaluate(() => { __t.startRound(); return String(__R.q.a) });
    for (let i = 0; i < n; i++) { await q4.evaluate(([u, t]) => __t.onEvent({ type: "chat", user: "w" + u, nick: t[0], text: t[1] }), [i, [NICKS[i], a]]); await q4.clock.runFor(150) }
    await until4("reveal", 80); await q4.waitForTimeout(1900); return board() };
  await q4.evaluate(() => { __t.onEvent({ type: "status", ok: true, text: "Conectado" }); __t.onEvent({ type: "viewers", count: 120, total: 300 }) });
  const B = {}; for (const n of [1, 3, 8, 12]) { B[n] = await play(n); if (n === 12) { await q4.clock.runFor(3200); B.wall = await board() } await until4("ask", 60) }
  ok(B[1].cls === "wb n1" && B[1].hero.length === 1 && /Valentina_Lopez_2026/.test(B[1].hero[0]) && !B[1].chips.length && B[1].inside, "one right answer: alone and big on the winners board", B[1]);
  ok(B[3].cls === "wb n3" && /🥇/.test(B[3].hero[0]) && B[3].chips.length === 2 && /🥈 Mateo/.test(B[3].chips[0]) && /🥉 Sofía/.test(B[3].chips[1]) && B[3].inside && !B[3].overlap, "three: the fastest big with 🥇, then 🥈 and 🥉 beside it in one column", B[3]);
  ok(B[8].cls === "wb n5" && B[8].chips.length === 7 && B[8].inside && !B[8].overlap && B[8].minNameW >= 44, "eight: the fastest and 7 more in two columns, all inside the card, none on top of another, every name at least 44 px wide", B[8]);
  ok(B[12].chips.length === 7 && B[12].inside && !B[12].overlap && ["Isa", "Tomás", "Emma", "Leo"].every(x => B.wall.wall.indexOf(x) >= 0), "twelve: 8 on the board, then a page with the other 4", { board: B[12], wall: B.wall.wall });
  for (let k = 0; k < 4; k++) await play(12);
  await q4.evaluate(() => window.__endTour()); await until4("break", 200); await q4.clock.runFor(1000);
  st = await q4.evaluate(() => ({ W: innerWidth, top: [...document.querySelectorAll("#top .pill")].filter(e => !e.hidden && e.offsetWidth).map(e => { const r = e.getBoundingClientRect(); return [e.id, e.textContent, Math.round(r.left), Math.round(r.right)] }) }));
  ok(st.top.length >= 2 && st.top.every(x => x[2] >= 0 && x[3] <= st.W) && st.top.some(x => x[0] === "timer" && /^\d+:\d\d$/.test(x[1])) && st.top.some(x => x[0] === "round" && /Next tournament/.test(x[1]) && /Próximo torneo/.test(x[1])), "the break: «Next tournament / Próximo torneo», the tournament and the clock all on screen (until build 282 the clock was pushed off the right edge)", st);
  for (let i = 0; i < 90 && await q4.evaluate(() => document.getElementById("bHall").hidden); i++) await q4.clock.runFor(1000);
  await q4.waitForTimeout(400);
  st = await q4.evaluate(() => { const h = document.getElementById("bHall"), K = document.getElementById("brk").getBoundingClientRect(), r = e => e.getBoundingClientRect();
    return { shown: !h.hidden, rows: h.querySelectorAll(".hr").length, fits: h.scrollHeight <= h.clientHeight + 1, title: r(h.querySelector("h2")).top >= K.top + 2, foot: r(h.querySelector(".ft")).bottom <= K.bottom - 2 } });
  ok(st.shown && st.rows >= 3 && st.fits && st.title && st.foot, "«Top levels» in the break: the title, every row and the note under them inside the card (until build 282 the title and the note were cut off)", st);
  ok(!errs4.length, "no errors in the page at the phone's size", errs4.slice(0, 3));
  }

  if (PART === "e") {
  /* 24. how the game reads the live (build 297; until 296 a switch for the web reader): my page only, both, the normal
     connection only, or none. The page talks to a stand-in for the app (BusApp), as the app's own bridge would answer */
  const q5 = await b.newPage({ viewport: { width: 361, height: 781 } }); const errs5 = []; q5.on("pageerror", e => errs5.push(e.message));
  await q5.addInitScript(() => { localStorage.clear(); localStorage.setItem("math1", JSON.stringify({ v6: 1, v7: 1, v8: 1, v9: 1, v10: 1, v11: 1, safe: true, hostLed: false, voz: "off", diff: "easyp", time: 30, wait: -1, tour: 10, brk: 5, gcard: true, gthx: true, vote: false, sup: false, autoPause: false, teams: false, mus: 0, vol: 0 }));
    window.__cn = { m: "page", login: true, calls: [] }; window.BusApp = { getSource: () => "tiktok", getUser: () => "someone", getKey: () => "", ready() {}, connect() {}, tiktokSession: () => window.__cn.login, connMode: () => window.__cn.m, setConnMode: m => { window.__cn.calls.push(m); window.__cn.m = m }, tiktokLogin: () => window.__cn.calls.push("login"), tiktokLogout: () => { window.__cn.login = false; window.__cn.m = "guest" } } });
  await q5.goto(URL); await q5.waitForTimeout(900);
  const login = () => q5.evaluate(() => { const g = id => document.getElementById(id), r = [...g("cnG").querySelectorAll("input")];
    return { shown: !g("ttLogin").hidden, four: g("cnG").hidden ? 0 : r.length, m: (r.filter(x => x.checked).map(x => x.value)).join(), note: g("cnN").hidden ? "" : g("cnN").textContent, ar: g("cnN").querySelectorAll('[dir="rtl"]').length, st: g("ttSt").textContent, cls: g("ttSt").className, calls: window.__cn.calls.join() } });
  const choose = async m => { await q5.evaluate(m => document.querySelector(`#cnG input[value="${m}"]`).click(), m); await q5.waitForTimeout(380); return login() };
  let lg = await login();
  ok(lg.shown && lg.four === 4 && lg.m === "page" && /no guest enters it/.test(lg.note) && /Nobody can promise/.test(lg.note) && lg.ar === 1 && lg.st === "✅ Logged in" && lg.cls === "ok" && !lg.calls, "logged in: four ways to read the live, «my page only» is the one in use, and its text says what it does and that nothing is promised (English and Arabic)", { ...lg, note: lg.note.length });
  const ways = []; for (const m of ["both", "guest", "none", "page"]) { lg = await choose(m); ways.push([m, lg.m === m, lg.note.slice(0, 24)]) }
  ok(ways.every(w => w[1]) && new Set(ways.map(w => w[2])).size === 4 && lg.calls === "both,guest,none,page", "each choice: the app is told once, and the text below explains that way", { ways, calls: lg.calls });
  /* the texts hold what the lives showed, in both languages, and promise nothing (until build 288 the text said that TikTok holds
     back most comments without a login, which the lives did not show) */
  const tx5 = await q5.evaluate(() => { const o = {}, m0 = window.__cn.m; for (const m of ["page", "both", "guest", "none"]) { window.__cn.m = m; window.__busLogin(); const e = document.getElementById("cnN"); o[m] = [...e.children].map(x => x.textContent) } window.__cn.m = m0; window.__busLogin(); o.all = document.documentElement.outerHTML.includes("holds back most"); return o });
  ok(/in the 57 lives since 21 December it brought every gift/.test(tx5.page[0]) && /Nobody can promise that TikTok's notice will stop/.test(tx5.page[0]) && /In 24 of 26 restricted lives .* that may be a coincidence/.test(tx5.both[0]) && /On 30 December 2026 a live read this way was restricted too/.test(tx5.guest[0]) && /if TikTok's notice comes even so, the app's connection is not the reason/.test(tx5.none[0])
    && ["page", "both", "guest", "none"].every(m => tx5[m].length === 2 && /[\u0600-\u06ff]{3}/.test(tx5[m][1])) && !tx5.all, "the text of each way: what it showed in past lives and what it does not prove, in English and Arabic");
  const evc = await q5.evaluate(() => window.__SES.ev.filter(e => e.k === "conn").map(e => e.m).join());
  ok(evc === "both,guest,none,page", "the choices are written in the live's record", evc);
  await q5.evaluate(() => document.getElementById("ttOut").click()); await q5.waitForTimeout(380); lg = await login();
  ok(lg.four === 4 && lg.m === "guest" && lg.st === "⚠️ Not logged in" && lg.cls === "bad", "logged out: the normal connection reads, the choice stays", { ...lg, note: 0 });
  await q5.evaluate(() => { window.__cn.calls = [] }); lg = await choose("page");
  ok(lg.calls === "page,login", "«my page only» without a login: TikTok's login opens", lg.calls);
  await q5.evaluate(() => { window.BusApp = { tiktokSession: () => true, tiktokLogin() {}, tiktokLogout() {} }; window.__busLogin() }); lg = await login();
  ok(lg.shown && !lg.four && !lg.note && lg.st === "✅ Logged in", "an app without the choice (an older version): only the login", lg);
  /* the app's lines (MainActivity.startLive): with the reader, and with the switch off */
  const OPEN = "Sesión de TikTok guardada: abriendo el lector web para leer todos los comentarios",
    OFF = "Lectura con tu sesión apagada (interruptor en Ajustes); tu sesión sigue guardada en el teléfono",
    PAGE = "Conexión normal apagada: solo lee la página de tu cuenta", NONE = "Conexión normal apagada: el juego no lee el directo", GUEST = "Conexión normal encendida";
  const live = (lines, more) => q5.evaluate(([lines, more]) => { const S = window.__SES, t = window.__t;
    lines.forEach(l => t.appLog("21:00:00  " + l)); const a = { reader: !!S.reader, sw: (S.rdSw || []).map(x => x[1]).join(",") };
    t.onEvent({ type: "viewers", count: 25 }); window.__stRow(); window.__stRow(); a.sum = t.stSummary();
    if (more) { more.forEach(l => t.appLog("21:10:00  " + l)); a.sw2 = (S.rdSw || []).map(x => x[1]).join(","); a.sum2 = t.stSummary() }
    return a }, [lines, more || null]);
  const conn = s => (/Connection: [^\n]*/.exec(s) || [""])[0], swl = s => (/The web reader \(your login\), by the switch[^\n]*/.exec(s) || [""])[0];
  let lv = await live([OPEN, OFF, OFF], [OPEN]);
  ok(lv.reader && lv.sw === "0" && conn(lv.sum) === "Connection: normal (guest) only, the web reader was off" && /^The web reader \(your login\), by the switch in Settings: off at \d\d:\d\d · TikTok's notices reach the app only through the web reader/.test(swl(lv.sum)),
    "the reader opened when the app started, then off before the first viewer: the live is «normal (guest) only», and the stats say they cannot show TikTok's notices (a second start while off adds nothing)", { conn: conn(lv.sum), sw: swl(lv.sum) });
  ok(lv.sw2 === "0,1" && conn(lv.sum2) === "Connection: normal (guest) + web reader (your TikTok login)" && /: off at \d\d:\d\d · on at \d\d:\d\d$/.test(swl(lv.sum2)), "on again: both times, and the reader counts again", { conn: conn(lv.sum2), sw: swl(lv.sum2) });
  await q5.reload(); await q5.waitForTimeout(1200);
  lv = await live([OFF]);
  ok(!lv.reader && lv.sw === "0" && conn(lv.sum) === "Connection: normal (guest) only, the web reader was off" && /off at/.test(swl(lv.sum)), "the app started with the switch off: its line is not taken for the reader", { reader: lv.reader, conn: conn(lv.sum), sw: swl(lv.sum) });
  await q5.reload(); await q5.waitForTimeout(1200);
  lv = await live([OPEN, "Lector web conectado: leyendo los comentarios con tu sesión de TikTok"]);
  ok(lv.reader && lv.sw === "" && conn(lv.sum) === "Connection: normal (guest) + web reader (your TikTok login)" && !swl(lv.sum), "never switched: the stats as before (no switch line)", { conn: conn(lv.sum), sw: swl(lv.sum) });
  await q5.reload(); await q5.waitForTimeout(800);
  const page5 = await q5.evaluate(([OPEN, PAGE, GUEST]) => { const t = window.__t, S = window.__SES, a = {}, M = 60000, sum = () => t.stSummary().split("\n").filter(l => /^(Connection|The normal connection)/.test(l));
    [OPEN, PAGE, "Tu página lee la sala 7001"].forEach(l => t.appLog("21:00:00  " + l)); t.onEvent({ type: "viewers", count: 25, total: 30 }); window.__stRow(); window.__stRow();
    a.room = S.room; a.pin = !!S.pin; a.gin = S.gin || 0; a.one = sum(); a.csv = t.csvOf([S]).split("\n").pop().split(",").slice(-7).join();
    /* the host brings the normal connection in, and eight minutes later TikTok's notice comes */
    S.gd[0][0] -= M; S.rows.forEach(r => { r.t -= 30000 }); t.appLog("21:02:00  " + GUEST); t.appLog("21:02:03  Conectado a la sala 7001"); a.same = S === window.__SES && S.room === "7001"; S.gin -= 8 * M;
    S.ev.push({ t: Date.now(), k: "warn", text: "LIVE visibility restricted" }); window.__stRow(); a.two = sum(); document.getElementById("gear").click(); document.querySelector('.tab[data-p="pStat"]').click(); a.row = document.querySelector("#nlL .nr .n2").textContent; a.csv2 = t.csvOf([S]).split("\n").pop().split(",").slice(-7).join(); return a }, [OPEN, PAGE, GUEST]);
  ok(page5.room === "7001" && page5.pin && !page5.gin && page5.one.length === 1 && page5.one[0] === "Connection: only your TikTok page (your login), the normal connection (guest) was off" && /,on,auto,off,no,,off,$/.test("," + page5.csv), "my page only: the room comes from the page, the stats and the sheet say that no guest read it", page5);
  ok(page5.same && /^Connection: normal \(guest\) \+ web reader/.test(page5.two[0]) && /came into the live at \d\d:\d\d; TikTok's notice came 8\.0 min later$/.test(page5.two[1]) && /by your choice: off at \d\d:\d\d · on at \d\d:\d\d$/.test(page5.two[2]) && /page \+ normal \(the normal one for part of it\), notice 8 min after 👤/.test(page5.row) && /,part,8\.0$/.test(page5.csv2),
    "the normal connection brought in during the live: when it came, and how many minutes before TikTok's notice", { two: page5.two, row: page5.row, csv: page5.csv2 });
  await q5.reload(); await q5.waitForTimeout(800);
  const none5 = await q5.evaluate(async ([OFF, NONE]) => { const t = window.__t, S = window.__SES, a = {}, g = id => document.getElementById(id), wait = ms => new Promise(r => setTimeout(r, ms));
    [OFF, NONE].forEach(l => t.appLog("21:00:00  " + l)); window.__bus({ type: "status", ok: false, text: "x", code: "off" }); const sp = [];
    const Q = [["12 + 3 × 4 = ?", 24], ["7 + 8 = ?", 15], ["9 − 2 = ?", 7], ["5 × 5 = ?", 25], ["6 + 6 = ?", 12]];
    for (const [q, n] of Q) { t.startRound(); window.__R.prev = null; window.__R.q = { t: q, a: n, lv: 1, k: "no" + q }; t.paintQ(); t.reveal() }
    const c = g("reveal"); a.card = { solo: c.classList.contains("solo"), red: c.classList.contains("none"), nobody: !g("rNone").hidden, txt: g("rAns").textContent, font: parseFloat(getComputedStyle(g("rA")).fontSize) };
    a.past = [...document.querySelectorAll("#rankEmpty .past div")].map(x => x.textContent); a.head = g("rkH").textContent; a.ask = document.body.innerText.includes("Write your country"); a.boss = 0; for (let i = 0; i < 70; i++) { t.startRound(); sp.push(window.__R.q.sp || ""); if (window.__R.boss || window.__R.final) a.boss++ } a.sp = [...new Set(sp)].sort().join(); a.tour = t.TOUR.no;
    a.pause = !g("pause").hidden; window.__stRow(); window.__stRow(); a.conn = t.stSummary().split("\n").filter(l => /^Connection/.test(l)).join(); g("gear").click(); document.querySelector('.tab[data-p="pStat"]').click(); a.row = document.querySelector("#nlL .nr").textContent; return a }, [OFF, NONE]);
  ok(none5.card.solo && !none5.card.red && !none5.card.nobody && none5.card.font >= 54 && none5.past.join("|") === "6 + 6 = 12|5 × 5 = 25|9 − 2 = 7|7 + 8 = 15" && /Last questions/.test(none5.head) && !none5.ask && /flash/.test(none5.sp) && !/guess/.test(none5.sp) && !none5.boss && !none5.pause,
    "no connection: a quiz by itself. The answer large and calm, never «nobody got it», the last questions instead of a ranking, no call for countries, no secret number, no boss, no wait for the live", none5);
  ok(none5.conn === "Connection: none, as you chose: nothing read this live" && /no connection/.test(none5.row) && /Did TikTok show its notice/.test(none5.row), "the stats say so, and ask the host whether TikTok's notice came (nothing can tell the app)", { conn: none5.conn, row: none5.row });
  await q5.reload(); await q5.waitForTimeout(800);
  const wait5 = await q5.evaluate(async () => { const a = {}, g = id => document.getElementById(id), wait = ms => new Promise(r => setTimeout(r, ms)), P0 = performance.now.bind(performance), D0 = Date.now.bind(Date); let k = 0; performance.now = () => P0() + k; Date.now = () => D0() + k;
    const st = (ok, code) => window.__bus({ type: "status", ok, text: "Sin conexión con @someone", code }); window.__busLogin();
    st(false, "nopage"); await wait(1100); k += 76000; await wait(1100); a.hint = !g("toast").hidden && g("toast").textContent; a.st = g("st").textContent; a.cls = g("st").className;
    st(true, "own"); a.own = g("st").textContent; window.__bus({ type: "viewers", count: 20, total: 30 }); st(false, "quiet"); k += 13000; await wait(1100); a.paused = !g("pause").hidden; a.early = !!g("pzG"); k += 46000; await wait(1100); a.btn = (g("pzG") || {}).textContent;
    g("pzG").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); a.calls = window.__cn.calls.join(); a.back = g("pause").hidden; return a });
  ok(/Live not found yet/.test(wait5.hint) && /shows no live yet/.test(wait5.st) && /calm/.test(wait5.cls) && /through your account's page/.test(wait5.own), "my page shows no live for 75 s: one line for the host; found: the status says it reads from the account's page", wait5);
  ok(wait5.paused && !wait5.early && /use the normal connection too/.test(wait5.btn) && wait5.calls === "both" && wait5.back, "my page goes silent: the game waits, and after 45 s one tap brings the normal connection in and the game goes on", wait5);
  ok(!errs5.length, "no errors in the page with the four ways", errs5.slice(0, 3));

  /* 25. each TikTok live has its own record (build 285): on 29 Dec at 23:58 two lives were one record (the second began
     50 s after the first ended, the reader switched off in between) and the last viewer count went on after the end */
  await q5.reload(); await q5.waitForTimeout(1200);
  const two = await q5.evaluate(([OPEN, OFF]) => { const t = window.__t, a = {}, S1 = window.__SES, rows = S => S.rows.map(r => r.v).join(",");
    t.appLog("23:59:03  Conectado a la sala 7724864180604111638"); t.appLog("23:59:03  " + OPEN);
    t.onEvent({ type: "viewers", count: 154, total: 395 }); window.__stRow(); window.__stRow(); S1.rows.forEach(r => { r.t -= 60000 });
    a.room1 = S1.room; a.rows1 = rows(S1);
    t.appLog("00:07:01  El usuario no está en directo ahora · reintento en 15 s"); window.__stRow(); window.__stRow();
    a.rowsAfterEnd = rows(S1);
    t.appLog("00:07:05  " + OFF);
    t.appLog("00:07:55  Conectado a la sala 7724864180604111638"); a.sameRoom = window.__SES === S1;
    t.appLog("00:07:01  El usuario no está en directo ahora · reintento en 15 s");
    t.appLog("00:07:55  Conectado a la sala 7724866456215931670"); const S2 = window.__SES;
    a.split = S2 !== S1; a.room2 = S2.room; a.rowsNew = S2.rows.length; a.start = S2.start >= S1.start;
    a.sw2 = JSON.stringify(S2.rdSw) === JSON.stringify(S1.rdSw.slice(-1)); a.reader2 = !!S2.reader; a.lf = S2.lf !== S1.lf && S2.lf.n === 0; a.slow = S2.slow !== S1.slow;
    a.ended = S1.dbg.some(l => /The live ended \(TikTok room 7724864180604111638\)/.test(l)); a.began = S2.dbg.some(l => /A new live: TikTok room 7724866456215931670/.test(l)) && S2.dbg.some(l => /conn: .*Conectado a la sala 7724866456215931670/.test(l));
    a.statsOld = t.lastLive() === S1 || (t.lastLive().start === S1.start);
    window.__stRow(); t.onEvent({ type: "viewers", count: 4, total: 4 }); window.__stRow(); window.__stRow();
    a.rows2 = rows(S2); a.statsNew = t.lastLive() === S2;
    a.kept = t.livesWithData().map(S => S.room || "").join(",");
    a.sum2 = t.stSummary(S2); a.sum1 = t.stSummary(S1);
    const csv = t.csvOf(t.livesWithData()), lv = S => new Date(S.start).toLocaleString(); a.csvBoth = lv(S1) !== lv(S2) && csv.includes(lv(S1)) && csv.includes(lv(S2));
    return a }, [OPEN, OFF]);
  ok(two.room1 === "7724864180604111638" && two.rows1 === "154,154" && two.rowsAfterEnd === "154,154", "TikTok says the live is over and nothing comes: no more lines with the old viewer count", { rows: two.rowsAfterEnd });
  ok(two.sameRoom, "the connection back to the same room: still the same record");
  ok(two.split && two.room2 === "7724866456215931670" && two.rowsNew === 0 && two.start && two.ended && two.began, "another room once the record has viewers: the record closes and a new one begins, both say so in their log", two);
  ok(two.rows2 === "0,4,4", "the new live starts from 0 viewers, not the last live's 154", { rows: two.rows2 });
  ok(two.sw2 && !two.reader2 && conn(two.sum2) === "Connection: normal (guest) only, the web reader was off" && conn(two.sum1) === "Connection: normal (guest) + web reader (your TikTok login)",
    "the switch carries over: the new live is «normal (guest) only», the first one had the reader", { c1: conn(two.sum1), c2: conn(two.sum2) });
  ok(two.lf && two.slow, "long frames and slow steps start again for the new live");
  ok(two.statsOld && two.statsNew && /7724864180604111638/.test(two.kept) && /7724866456215931670/.test(two.kept) && two.csvBoth, "Stats show the first live until the new one has data; both are kept and both are in the sheet", { kept: two.kept, csvBoth: two.csvBoth });
  /* with the reader on, the new live's record has it once the reader writes its own line again (it reloads for the new live) */
  await q5.reload(); await q5.waitForTimeout(800);
  const on = await q5.evaluate(OPEN => { const t = window.__t, a = {}, S1 = window.__SES;
    t.appLog("10:00:00  " + OPEN); t.appLog("10:00:04  Conectado a la sala 111"); t.appLog("10:00:09  Lector web conectado: leyendo los comentarios con tu sesión de TikTok");
    t.onEvent({ type: "viewers", count: 30, total: 40 }); window.__stRow();
    t.appLog("10:09:01  El usuario no está en directo ahora · reintento en 15 s"); t.appLog("10:09:40  Conectado a la sala 222"); const S2 = window.__SES;
    a.split = S2 !== S1; a.kept1 = t.livesWithData().some(S => S.room === "111" && S.rows.length === 1); a.before = !!S2.reader; a.sw = S2.rdSw === undefined;
    t.appLog("10:09:41  Lector web: la conexión volvió, recargando la página del directo"); a.after = !!S2.reader;
    t.onEvent({ type: "viewers", count: 5, total: 5 }); window.__stRow(); window.__stRow();
    a.c2 = (/Connection: [^\n]*/.exec(t.stSummary(S2)) || [""])[0]; return a }, OPEN);
  ok(on.split && !on.before && on.sw && on.after && on.c2 === "Connection: normal (guest) + web reader (your TikTok login)",
    "reader on: the new live has no reader until the reader's own line comes (it reloads for the new live), then «+ web reader»", on);
  ok(on.kept1, "a first live of one line with viewers (under a minute) is kept too");
  ok(!errs5.length, "no errors in the page with two lives", errs5.slice(0, 3));

  /* 26. off screen the record is saved more often (build 286): on 30 Dec at 10:18 it ends as the page was hidden, before
     the app wrote that it had left the screen, and Android closed the app later. Hidden: 2 s after each new log line and
     with each sheet line; on screen as before */
  await q5.reload(); await q5.waitForTimeout(800);
  const hid = await q5.evaluate(async () => { const t = window.__t, S = window.__SES, key = "mlog_" + S.start, a = {}, rec = () => JSON.parse(localStorage.getItem(key) || "null"),
      wait = ms => new Promise(r => setTimeout(r, ms)), vis = h => { for (const [k, v] of [["hidden", h], ["visibilityState", h ? "hidden" : "visible"]]) Object.defineProperty(document, k, { configurable: true, get: () => v });
        document.dispatchEvent(new Event("visibilitychange")) };
    t.appLog("10:12:11  Conectado a la sala 7725022045226208022"); t.onEvent({ type: "viewers", count: 152, total: 305 }); window.__stRow(); window.__stRow();
    a.onScreen = rec() === null; a.cfg0 = !!S.cfg0 && S.cfg0.voz === t.cfg().voz && S.cfg0.diff === t.cfg().diff && S.cfg0 !== t.cfg();
    vis(true); const r0 = rec(); a.atOnce = !!r0 && r0.rows.length === 2;
    a.awayNow = S.dbg.some(l => /Paused: the app left the screen/.test(l)) && !r0.dbg.some(l => /Paused: the app left the screen/.test(l));
    t.appLog("10:18:50  La app pasó a segundo plano"); t.appLog("10:18:55  Android bloqueó la red de esta app (el teléfono sigue con internet)");
    a.notYet = !rec().dbg.some(l => /segundo plano/.test(l));
    await wait(2400); const r1 = rec();
    a.lines = ["Paused: the app left the screen", "segundo plano", "bloqueó la red"].every(x => r1.dbg.some(l => l.includes(x)));
    window.__stRow(); a.row = rec().rows.length === 3 && S.rows.length === 3;
    vis(false); await wait(50); t.appLog("10:19:30  La app volvió a la pantalla tras 40 s"); await wait(2400);
    a.backNoSave = !rec().dbg.some(l => /volvió a la pantalla/.test(l)) && S.dbg.some(l => /volvió a la pantalla/.test(l));
    window.__stRow(); a.rowOnScreen = rec().rows.length === 3; window.__stRow(); await wait(1000); a.every4 = rec().rows.length === 5;
    delete document.hidden; delete document.visibilityState; return a });
  ok(hid.onScreen, "on screen with 2 lines: nothing written yet (every 4 lines, as before)", hid);
  ok(hid.cfg0, "the live's record keeps the settings it began with (a copy: the announcer, the questions…)");
  ok(hid.atOnce && hid.awayNow, "hidden: saved at once, before the game writes its pause (what the phone saved on 30 Dec)");
  ok(hid.notYet && hid.lines, "the lines written after that (the pause, «La app pasó a segundo plano», Android blocking the network) are saved within 2 s");
  ok(hid.row, "hidden: each sheet line is saved at once");
  ok(hid.backNoSave && hid.rowOnScreen && hid.every4, "back on screen: no extra saving (the 4th line saves when the page is idle, as before)");
  ok(!errs5.length, "no errors in the page off screen", errs5.slice(0, 3));

  /* 27. build 288: new viewers that stop arriving are written in the record (TikTok's restriction stops them; this works
     with the reader off, when no notice reaches the app), and what TikTok sends the host's session is kept, read only */
  await q5.reload(); await q5.waitForTimeout(800);
  const dr = await q5.evaluate(() => { const t = window.__t, S = window.__SES, a = {}, now = Date.now(),
      row = (ago, j, c, v) => ({ t: now - ago * 1000, v, vt: v, act: 10, c, a: 0, ok: 0, l: 0, g: 0, coins: 0, j, f: 0, sh: 0, ph: "question", phs: "question", r: 1, tour: 1, cat: "easy" }),
      fill = (from, step) => { S.rows.length = 0; for (let i = 0; i < 10; i++) S.rows.push(row(from - i * step, 20, 60, 150)) },
      drops = () => S.ev.filter(e => e.k === "drop").length;
    t.onEvent({ type: "viewers", count: 150, total: 400 });
    // a lost connection: everything stops, the comments too
    fill(330, 30); S.rows.push(row(30, 0, 0, 150)); window.__stRow(); a.loss = drops() === 0;
    // the same fall in the first minutes of a live: not counted
    fill(170, 15); S.rows.push(row(20, 2, 50, 150)); t.onEvent({ type: "join", user: "j1" }); t.onEvent({ type: "join", user: "j2" });
    for (let i = 0; i < 50; i++) t.onEvent({ type: "chat", user: "d" + i, nick: "d" + i, text: "hola " + i });
    window.__stRow(); a.early = drops() === 0;
    // build 290 · the app off screen for 145 s (30 Dec 15:15): its line has no joins, but the live had gone on as before
    fill(445, 30); S.rows.push(Object.assign(row(145, 11, 100, 150), { phs: "question+reveal+paused" })); window.__stRow(); a.away = drops() === 0 && S.rows[S.rows.length - 1].t - S.rows[S.rows.length - 2].t > 100000;
    // the wrong line that builds 288 and 289 wrote then stays in the record, and is not shown
    S.ev.push({ t: Date.now(), k: "drop", jb: 20, jn: 5.5, v: 150, notice: false }); a.awayOld = !/New viewers stopped/.test(t.stSummary(S)) && !/New viewers stopped/.test(t.csvOf([S])); S.ev.pop();
    // 5.5 minutes in: joins 20 -> 2 a line while 150 viewers keep commenting
    fill(330, 30); S.rows.push(row(30, 2, 50, 150)); t.onEvent({ type: "join", user: "j3" }); t.onEvent({ type: "join", user: "j4" });
    for (let i = 0; i < 50; i++) t.onEvent({ type: "chat", user: "e" + i, nick: "e" + i, text: "hola " + i });
    window.__stRow(); const d = S.ev.filter(e => e.k === "drop")[0] || {};
    a.drop = drops() === 1 && d.jb === 20 && d.jn === 2 && d.v === 150 && d.notice === false;
    window.__stRow(); window.__stRow(); a.once = drops() === 1;
    a.log = S.dbg.some(l => /New viewers stopped: 20\.0 → 2\.0 every 30 s while 150 viewers/.test(l) && /no notice reached the app/.test(l));
    a.toast = !/viewers stopped|📉/.test(document.getElementById("toast").textContent);
    t.onEvent({ type: "note", m: "AISummary", text: "A maths quiz where viewers answer in the comments", hex: "" });
    t.onEvent({ type: "note", m: "OecLiveManager", text: "", hex: "0a0b08" });
    const notes = S.ev.filter(e => e.k === "note"); a.notes = notes.length === 2 && notes[1].hex === "0a0b08";
    const sum = t.stSummary(S), csv = t.csvOf([S]);
    a.sum = /📉 New viewers stopped at .* 20 → 2 every 30 s, 150 viewers stayed and kept commenting\. TikTok's restriction is the likely reason \(no notice reached the app\)/.test(sum);
    a.sumNote = /TikTok's messages to the host \(read only\):\n.*AISummary: A maths quiz where viewers answer/.test(sum) && !/OecLiveManager/.test(sum);
    a.csv = csv.includes('New viewers stopped,"20 -> 2 every 30 s, 150 viewers, no notice"') && csv.includes("TikTok to the host: AISummary,A maths quiz") && csv.includes("TikTok to the host: OecLiveManager,bytes 0a0b08");
    a.screen = !document.body.innerText.includes("A maths quiz where viewers") || !!document.getElementById("sheet").hidden;
    return a });
  ok(dr.loss && dr.early, "a lost connection (comments stop too) and a fall in the first 4 minutes are not counted", dr);
  ok(dr.away && dr.awayOld, "a line that covers time off screen (145 s, 0 joins) is left out; the wrong line written that way before is not shown", dr);
  ok(dr.drop && dr.once, "joins 20 → 2 a line while 150 viewers keep commenting: one «new viewers stopped» in the record, with «no notice reached the app»", dr);
  ok(dr.log && dr.toast, "it goes in the log, never on screen (no toast)", dr);
  ok(dr.notes && dr.sumNote, "TikTok's messages to the host's session are kept; the summary lists the ones with words", dr);
  ok(dr.sum && dr.csv, "the summary and the sheet say when the new viewers stopped; the sheet has the host messages (bytes when there are no words)", dr);
  ok(!errs5.length, "no errors in the page with the new records", errs5.slice(0, 3));

  /* 28. the winter look (build 288, new pictures in build 291): on by default, only the snow and the sky move, off with the
     ❄️ switch and still with «reduce motion»; nothing of any holiday anywhere in the page */
  await q5.reload(); await q5.waitForTimeout(800);
  const wi = await q5.evaluate(async () => { const a = {}, st = document.getElementById("stage"), disp = id => getComputedStyle(document.getElementById(id)).display,
      props = el => el.getAnimations().map(x => x.effect.getKeyframes().flatMap(k => Object.keys(k).filter(p => !["offset", "easing", "composite", "computedOffset"].includes(p)))).flat();
    a.on = st.classList.contains("winter") && disp("wSky") === "block" && disp("wCap1") === "block" && disp("wCap2") === "block";
    const cv = document.getElementById("wSnow"), aur = document.querySelector("#wSky .aur"), lit = () => { const c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; const g = c.getContext("2d"); g.drawImage(cv, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n };
    /* its count comes from the worker every 15 drawings: from one step to the next that comes at least 2 s later */
    const step = after => new Promise(r => { const f = __snow.frames, h = () => __snow.frames > f && performance.now() >= after ? r([__snow.frames, performance.now()]) : setTimeout(h, 5); h() });
    const s0 = await step(0), s1 = await step(s0[1] + 2000);
    a.flakes = __snow.n.join(); a.fps = Math.round((s1[0] - s0[0]) / (s1[1] - s0[1]) * 1000); a.lit = lit(); a.mode = __snow.mode;
    a.snow = __snow.run && a.flakes === "30,18,8" && a.fps >= 20 && a.fps <= 40 && a.lit > 100;
    a.sky = aur.getAnimations().length === 1 && [...new Set(props(aur))].sort().join() === "opacity";
    /* all that moves is behind the cards: the sky comes before them on the stage and has no z-index of its own */
    const sky = document.getElementById("wSky"), q = document.getElementById("qcard"), rk = document.getElementById("rank");
    a.behind = getComputedStyle(sky).zIndex === "auto" && getComputedStyle(sky).pointerEvents === "none" && !!(sky.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING) && sky.contains(cv);
    /* the ice is the cards' own background (under the writing); the snow lies on the two top edges: 12 and 7.5 px of it stand
       above the edge */
    a.frost = /webp/.test(getComputedStyle(q).backgroundImage) && /webp/.test(getComputedStyle(rk).backgroundImage) && /webp/.test(getComputedStyle(document.getElementById("pad")).backgroundImage);
    const c1 = document.getElementById("wCap1").getBoundingClientRect(), c2 = document.getElementById("wCap2").getBoundingClientRect();
    a.caps = [Math.round(c1.top + 12 - q.getBoundingClientRect().top), Math.round(c2.top + 7.5 - rk.getBoundingClientRect().top)]; a.capsOn = a.caps.every(v => Math.abs(v) <= 1);
    /* the light in the ice (--gl) shows the state of the question: pink for the ×3 final, green once it is solved, and back */
    const gl = () => getComputedStyle(q).getPropertyValue("--gl").trim(), wait = ms => new Promise(r => setTimeout(r, ms)), gl0 = gl();
    q.classList.add("final"); await wait(650); a.final = gl() === "rgb(255, 74, 166)"; q.classList.remove("final");
    q.classList.add("solved"); await wait(650); a.solved = gl() === "rgb(53, 226, 140)" && getComputedStyle(q).borderTopColor === "rgb(125, 255, 176)"; q.classList.remove("solved"); await wait(650); a.back = gl() === gl0 && gl0 !== "rgb(53, 226, 140)";
    const sw = document.getElementById("oWinter"); a.box = sw.checked; sw.click();
    await new Promise(r => setTimeout(r, 200)); const g0 = __snow.frames; await new Promise(r => setTimeout(r, 700));
    a.off = !st.classList.contains("winter") && disp("wSky") === "none" && disp("wCap1") === "none" && disp("wCap2") === "none" && !/webp/.test(getComputedStyle(q).backgroundImage) && JSON.parse(localStorage.getItem("math1")).winter === false
      && !__snow.run && __snow.frames === g0 && lit() === 0;
    const html = document.documentElement.outerHTML;
    a.clean = !/christmas|navidad|xmas|new year|año nuevo|santa claus|papá noel|🎄|🎅|🤶|⛄|☃|🔔|🕯|🎆|🎇|🧨/i.test(html);
    return a });
  ok(wi.on && wi.box, "winter is on by default: the snow, the sky, the snow on the two cards; the ❄️ switch is checked", wi);
  ok(wi.snow && wi.sky, "56 flakes at three distances (30 far, 18 middle, 8 near) drawn on one canvas about 30 times a second; the sky changes by opacity only", wi);
  ok(wi.behind, "all the snow falls behind the cards: nothing crosses the question or the names, nothing takes a touch", wi);
  ok(wi.frost && wi.capsOn, "the question card, the leaderboard and the keypad are blocks of ice (a picture under the writing); the snow lies exactly on the two top edges", wi);
  ok(wi.final && wi.solved && wi.back, "in winter the light in the ice shows the state: pink for the ×3 final, green for a solved question, then the tournament's colour again", wi);
  ok(wi.off, "❄️ off: no snow (nothing drawn any more), no sky, no frost, no snow on the cards, and it is saved", wi);
  ok(wi.clean, "nothing of any holiday in the page (no trees, figures, bells, candles, fireworks or greetings)", wi);
  /* a page with nothing set beforehand (the pages above start from fixed settings at every load) */
  const q6 = await b.newPage({ viewport: { width: 361, height: 781 }, reducedMotion: "reduce" }); const errs6 = []; q6.on("pageerror", e => errs6.push(e.message));
  await q6.goto(URL); await q6.waitForTimeout(800);
  const rm = await q6.evaluate(() => ({ on: document.getElementById("stage").classList.contains("winter"),
    still: !__snow.run && __snow.frames === 0 && getComputedStyle(document.getElementById("wSnow")).display === "none" && document.querySelector("#wSky .aur").getAnimations().length === 0 }));
  ok(rm.on && rm.still, "with the phone's «reduce motion» no flakes fall and the sky stands still (the ice and the snow on the cards stay)", rm);
  await q6.evaluate(() => document.getElementById("oWinter").click()); await q6.reload(); await q6.waitForTimeout(800);
  const wi2 = await q6.evaluate(() => { const st = document.getElementById("stage"), a = { stillOff: !st.classList.contains("winter") && !document.getElementById("oWinter").checked };
    document.getElementById("oWinter").click(); a.backOn = st.classList.contains("winter") && JSON.parse(localStorage.getItem("math1")).winter === true && !__snow.run; return a });
  ok(wi2.stillOff && wi2.backOn, "after a restart it stays off; one tap turns it back on", wi2);
  ok(!errs5.length && !errs6.length, "no errors in the page with the winter look", errs5.concat(errs6).slice(0, 3));

  /* 29. build 289 · a long run of digits: the right answer written again and again is that answer, any other is no answer
     (30 Dec 13:27: "444…", 22 digits, was the most common «wrong answer» to "12 ÷ 3") */
  const q7 = await b.newPage({ viewport: { width: 361, height: 781 } }); const errs7 = []; q7.on("pageerror", e => errs7.push(e.message));
  const CFG7 = { v6: 1, v7: 1, v8: 1, v9: 1, v10: 1, v11: 1, safe: true, hostLed: false, voz: "off", diff: "easyp", time: 30, wait: -1, tour: 10, brk: 5, gcard: true, gthx: true, vote: false, sup: false, autoPause: false, teams: false, mus: 0, vol: 0 };
  await q7.goto(URL); await q7.evaluate(c => { localStorage.clear(); localStorage.setItem("math1", JSON.stringify(c)) }, CFG7); await q7.reload(); await q7.waitForTimeout(800);
  const lg7 = await q7.evaluate(() => { const r = __readAns, a = {};
    a.same = [r("4444444444444444444444", 4), r("15151515", 15), r("44444", 4), r("33333", 15, [3]), r("@ana_2024 4444444 !!", 4), r("00000", 0)];
    a.none = [r("612345678", 4), r("4444444", 5), r("11112222333", 12)]; a.words = r("99999999 cuatro", 4);
    a.rest = [r("4444", 4), r("12345", 7), r("123456", 7), r("12 4444444444", 12), r("7", 3)];
    __t.startRound(); __R.prev = null; __R.q = { t: "12 ÷ 3 = ?", a: 4, lv: 1, k: "test-long" }; __t.paintQ();
    [["z1", "4444444444444444444444"], ["z2", "4444444"], ["z3", "612345678"], ["z4", "5"]].forEach(([u, t]) => __t.onEvent({ type: "chat", user: u, nick: u, text: t }));
    a.round = { hits: __R.hits.length, bad: __R.bad, who: __R.who.size }; return a });
  ok(JSON.stringify(lg7.same) === "[4,15,4,3,4,0]" && JSON.stringify(lg7.none) === "[null,null,null]" && lg7.words === 4, "«444…» (22 digits) for 4, 15151515 for 15, 33333 for the other right answer: right; a phone number or any other run of 7 digits or more: no answer", lg7);
  ok(JSON.stringify(lg7.rest) === "[4444,12345,123456,12,7]", "shorter numbers are read as before", lg7.rest);
  ok(lg7.round.hits === 2 && lg7.round.bad === 1 && lg7.round.who === 3, "in a round: the two «444…» are right, the phone number is not an answer, 5 is wrong", lg7.round);

  /* 30. build 289 · TikTok's notice, live by live: the web reader on and off, the minute of the notice, and with the reader
     off (no notice can reach the app) the host says with one tap whether TikTok showed it */
  await q7.evaluate(c => { const M = 60000, day = n => { const d = new Date(Date.now() - n * 864e5); d.setHours(20, 0, 0, 0); return +d };
    const rec = (start, min, v, more) => { const rows = []; for (let i = 0; i <= min * 2; i++) rows.push({ t: start + 30000 * (i + 1), v, vt: v, act: 5, c: 9, a: 8, ok: 6, l: 0, g: 0, coins: 0, j: 2, f: 0, sh: 0, ph: "question", phs: "question", r: i + 1, tour: 1, cat: "easy" });
      return Object.assign({ start, src: "tiktok", app: "math", ver: "test", rows, rounds: [{}, {}].map((x, i) => ({ t: start + 60000 * i, r: i + 1, tour: 1, cat: "easy", lv: 1, q: "1 + 1 = ?", a: 2, secs: 30, who: 3, ok: 3, bad: 0, v0: 1, v1: 1 })), ev: [], dbg: [] }, more) };
    const mid = new Date(Date.now() - 6 * 864e5); mid.setHours(23, 50, 0, 0);
    const L = { old: rec(+mid, 20, 60, { dbg: ["11:49:00 PM  conn: 23:50:05  Lector web conectado: leyendo los comentarios con tu sesión de TikTok", "12:05:30 AM  conn: 00:05:30  Tipo de mensaje no usado: WebcastPerceptionMessage (1328 bytes)"] }),
      part: rec(day(5), 20, 70, { reader: true, rdSw: [[day(5) + 5 * M, 0]] }), clean: rec(day(4), 30, 80, { reader: true, cfg0: { safe: true, hostLed: true, voz: "off" } }),
      short: rec(day(3), 3, 40, { rdSw: [[day(3) - 1000, 0]], cfg0: { safe: true, hostLed: false, voz: "mucho" }, ev: [{ t: day(3) + 2 * M, k: "settings", cfg: { safe: true, hostLed: true, voz: "mucho" } }] }), off: rec(day(2), 20, 90, { rdSw: [[day(2) - 1000, 0]], cfg0: { safe: true, hostLed: false, voz: "mucho" }, ev: [{ t: day(2) + 12 * M, k: "pause", why: "away" }, { t: day(2) + 17 * M, k: "resume", s: 300, by: "back" }] }) };
    L.on = rec(day(1), 9, 100, { reader: true, cfg0: { safe: true, hostLed: false, voz: "mucho" }, ev: [{ t: day(1) + 30000 + 8 * M, k: "warn", text: "Your LIVE is not eligible for recommendation" }] });
    localStorage.clear(); localStorage.setItem("math1", JSON.stringify(c)); localStorage.setItem("mlog_idx", JSON.stringify(Object.values(L).map(x => x.start)));
    for (const k in L) localStorage.setItem("mlog_" + L[k].start, JSON.stringify(L[k])) }, CFG7);
  await q7.reload(); await q7.waitForTimeout(800);
  const nl = () => q7.evaluate(() => { const g = id => document.getElementById(id); return { tot: [...g("nlT").children].map(e => e.textContent), rows: [...document.querySelectorAll("#nlL .nr")].map(e => ({ res: e.querySelector(".n1").children[1].textContent, info: e.querySelector(".n2").textContent, btn: [...e.querySelectorAll("button")].map(b => b.textContent) })), old: !document.getElementById("stOld") } });
  await q7.evaluate(() => { document.getElementById("gear").click(); document.querySelector('.tab[data-p="pStat"]').click() });
  let n1 = await nl();
  ok(n1.rows.length === 6 && /notice at minute 8/.test(n1.rows[0].res) && /9 min · 👥 100 · 2 questions · 🔑 👤 page \+ normal · questions by timer · 🤖 voice/.test(n1.rows[0].info) && /not known/.test(n1.rows[1].res) && /👤 normal only/.test(n1.rows[1].info) && n1.rows[1].btn.length === 2
    && /no notice came/.test(n1.rows[3].res) && /▶ you led · no voice/.test(n1.rows[3].info) && !n1.rows[3].btn.length && /\(the page for part of it\)/.test(n1.rows[4].info) && n1.rows[4].btn.length === 2 && /notice at minute 15/.test(n1.rows[5].res),
    "every live of the last 14 days, newest first: length, viewers, reader, who led, voice, and the notice's minute (also from the log of the lives before 25 Dec, past midnight); buttons only where the app cannot know", n1.rows);
  ok(/^🔑 My page only: no live yet$/.test(n1.tot[0]) && /^🔑 👤 My page and the normal connection: notice in 2 of 3 lives · one every 27 min of live · 1 live for you to answer below/.test(n1.tot[1]) && /^👤 Normal connection only: not known yet · 1 live for you to answer below/.test(n1.tot[2]) && /^🚫 No connection: no live yet$/.test(n1.tot[3]), "a total for each of the four ways to read the live (a live of 3 minutes is not counted)", n1.tot);
  ok(n1.tot.length === 6 && /^▶ You started the questions: notice in 0 of 1 live · 30 min of live in all$/.test(n1.tot[4]) && /^⏱ Questions by the timer: notice in 1 of 1 live · one every 8 min of live · 1 live for you to answer below$/.test(n1.tot[5]) && /▶ you led part of it/.test(n1.rows[2].info),
    "two more totals: the questions started by the host and by the timer (changed in the middle of a live: neither)", { tot: n1.tot.slice(4), short: n1.rows[2].info });
  const press = async (row, k) => { await q7.locator("#nlL .nr").nth(row).locator("button").nth(k).click(); return nl() };
  n1 = await press(1, 1); const sawA = await q7.evaluate(() => JSON.parse(localStorage.getItem("mlog_idx")).map(t => JSON.parse(localStorage.getItem("mlog_" + t)).saw));
  ok(/no notice \(you said so\)/.test(n1.rows[1].res) && n1.rows[1].btn.length === 1 && /^👤 Normal connection only: notice in 0 of 1 live · 15 min of live in all$/.test(n1.tot[2]) && JSON.stringify(sawA) === "[null,null,null,null,0,null]", "«No»: kept in that live's record, the total of that way says 0 of 1 (its 5 minutes off screen are not counted)", { res: n1.rows[1].res, tot: n1.tot[2], sawA });
  n1 = await press(1, 0);
  const ex7 = await q7.evaluate(() => { const L = __t.livesWithData(), csv = __t.csvOf(L), S = L.filter(x => x.saw === 1)[0]; return { csv: csv.slice(csv.indexOf("live,minutes,peak_viewers")).split("\n").map(x => x.replace(/^"[^"]*",/, "")), sum: S ? __t.stSummary(S).split("\n").filter(l => /TikTok's notice in this live/.test(l)) : [] } });
  ok(/notice \(you said so\)/.test(n1.rows[1].res) && /⚠️/.test(n1.rows[1].res) && /^👤 Normal connection only: notice in 1 of 1 live · one every 15 min of live$/.test(n1.tot[2]), "the other button changes the answer", { res: n1.rows[1].res, tot: n1.tot[2] });
  ok(ex7.csv[0] === "live,minutes,peak_viewers,questions,web_reader,questions_led_by,announcer,tiktok_notice,notice_minute,normal_connection,notice_minutes_after_it" && ex7.csv.includes("15.0,90,2,off,auto,on,yes (the host said),,on,") && ex7.csv.includes("9.0,100,2,on,auto,on,yes,8.0,on,") && ex7.csv.includes("30.0,80,2,on,host,off,no,,on,") && ex7.csv.includes("20.0,70,2,part,?,?,not known,,on,") && ex7.sum.length === 1 && /shown \(the host said so/.test(ex7.sum[0]),
    "the sheet has the same list, the summary says what the host said", ex7);
  /* the live being played, with the reader off */
  const now7 = await q7.evaluate(() => { const t = __t, S = __SES; t.appLog("20:00:01  Lectura con tu sesión apagada (interruptor en Ajustes); tu sesión sigue guardada en el teléfono"); t.appLog("20:00:01  Conexión normal encendida"); t.appLog("20:00:03  Conectado a la sala 777");
    t.onEvent({ type: "viewers", count: 30, total: 40 }); __stRow(); __stRow(); t.paintStats(); const r = document.querySelector("#nlL .nr"), a = { txt: r.innerText }; r.querySelector('button[data-v="0"]').click();
    a.saw = S.saw; a.kept = (JSON.parse(localStorage.getItem("mlog_" + S.start)) || {}).saw; a.txt2 = document.querySelector("#nlL .nr").innerText; return a });
  ok(/this live/.test(now7.txt) && /normal only/.test(now7.txt) && now7.saw === 0 && now7.kept === 0 && /you said so/.test(now7.txt2), "the live being played can be answered too, and it is saved at once", now7);

  const yt7 = await b.newPage({ viewport: { width: 361, height: 781 } }); yt7.on("pageerror", e => errs7.push("yt: " + e.message));
  await yt7.addInitScript(() => { window.BusApp = { getSource: () => "youtube", getUser: () => "", getKey: () => "", ready() {}, connect() {} } }); await yt7.goto(URL); await yt7.waitForTimeout(600);
  const y7 = await yt7.evaluate(() => { __SES.rows.length = 0; __t.onEvent({ type: "viewers", count: 9, total: 9 }); __stRow(); __stRow(); __t.paintStats(); const g = id => document.getElementById(id); return { h: g("nlH").textContent, hid: g("nlN").hidden && g("nlT").hidden, row: g("nlL").innerText || g("nlL").textContent, csv: /tiktok_notice/.test(__csv()) } });
  ok(y7.h === "Previous lives" && y7.hid && !/reader|notice|TikTok/.test(y7.row) && /👥 9/.test(y7.row) && !y7.csv, "the YouTube edition: only the list of lives, nothing about TikTok", y7); await yt7.close();

  /* 32. build 289 · the snow in a thread of its own; where the phone cannot do it, on the game's thread as in build 288 */
  const snowOn = async (url, init) => { const p7 = await b.newPage({ viewport: { width: 361, height: 781 } }); p7.on("pageerror", e => errs7.push("snow: " + e.message)); await p7.addInitScript(c => { localStorage.setItem("math1", JSON.stringify(c)) }, CFG7); if (init) await p7.addInitScript(init); await p7.goto(url); return p7 };
  const LIT = () => { const cv = document.getElementById("wSnow"), c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; const g = c.getContext("2d"); g.drawImage(cv, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n };
  const FILE7 = "file://" + require("path").resolve(__dirname, "../../app/src/main/assets/math.html"), state = () => ({ mode: __snow.mode, run: __snow.run, frames: __snow.frames, why: __SES.dbg.filter(l => /Snow drawn/.test(l)).map(l => l.replace(/^.*?Snow/, "Snow")), one: document.querySelectorAll("#wSnow").length, w: document.getElementById("wSnow").width });
  const kinds = { http: [URL], file: [FILE7], noOffscreen: [URL, () => { delete window.OffscreenCanvas }], refused: [URL, () => { window.Worker = function () { throw new Error("blocked") } }],
    broken: [URL, () => { const W = window.Worker; window.Worker = function () { return new W(window.URL.createObjectURL(new Blob(["throw new Error('boom')"]))) } }],
    silent: [URL, () => { const W = window.Worker; window.Worker = function () { return new W(window.URL.createObjectURL(new Blob(["onmessage=function(){}"]))) } }] }, sn7 = {};
  await Promise.all(Object.keys(kinds).map(async k => { const p7 = await snowOn(kinds[k][0], kinds[k][1]); await p7.waitForFunction(page => __snow.frames >= 30 && (!page || __snow.mode === "page"), k !== "http" && k !== "file", { timeout: 25000, polling: 100 }).catch(() => {}); const a = await p7.evaluate(state); if (k !== "file") a.lit = await p7.evaluate(LIT);
    if (k === "http") { await p7.setViewportSize({ width: 412, height: 860 }); await p7.waitForFunction(() => document.getElementById("wSnow").width === 412, null, { timeout: 10000, polling: 100 }).catch(() => {}); a.size = (await p7.evaluate(state)).w; a.own = await p7.evaluate(() => __t.own().filter(o => o[2] === "snow").length);
      a.sum = await p7.evaluate(() => { const t = Date.now(); [2, 1, 0].forEach(i => __SES.rows.push({ t: t - i * 30000, v: 10, vt: 10, act: 1, c: 1, a: 1, ok: 1, l: 0, g: 0, coins: 0, j: 0, f: 0, sh: 0, ph: "question", phs: "question", r: 1, tour: 1, cat: "easy" })); return __sum().split("\n").filter(l => /^Snow:/.test(l))[0] || "" }) }
    sn7[k] = a; await p7.close() }));
  ok(sn7.http.mode === "worker" && sn7.http.frames >= 30 && sn7.http.lit > 100 && !sn7.http.own && sn7.http.size === 412 && sn7.file.mode === "worker" && sn7.file.frames >= 30 && !sn7.http.why.length,
    "the snow is drawn in a worker (also when the page is opened as a file, as on the phone), nothing of it on the game's thread, and it follows the size of the screen", { http: sn7.http, file: sn7.file });
  ok(/^Snow: [\d,]+ drawings, [\d.]+ ms each \(the longest [\d.]+ ms\), in a thread of its own, not the game's$/.test(sn7.http.sum), "the summary says where the snow is drawn and what a drawing takes", sn7.http.sum);
  ok(["noOffscreen", "refused", "broken", "silent"].every(k => sn7[k].mode === "page" && sn7[k].run && sn7[k].frames >= 15 && sn7[k].lit > 100 && sn7[k].one === 1 && sn7[k].why.length === 1), "no OffscreenCanvas, a refused worker, one that fails, one that draws nothing for 6 s: the snow goes on, drawn on the game's thread, and the log says why", { noOffscreen: sn7.noOffscreen, refused: sn7.refused, broken: sn7.broken, silent: sn7.silent });
  ok(!errs7.length, "no errors in the pages of build 289", errs7.slice(0, 3));
  }
  if (PART === "f") {
  /* 33. build 291 · the new look */
  const errs8 = [], CFG8 = { v6: 1, v7: 1, v8: 1, v9: 1, v10: 1, v11: 1, safe: true, hostLed: false, voz: "off", vozReg: "en-US", diff: "easyp", time: 30, wait: -1, tour: 10, brk: 5, gcard: true, gthx: true, vote: false, sup: false, autoPause: false, mus: 0, vol: 0 };
  const open8 = async (o = {}) => { const p8 = await b.newPage({ viewport: { width: o.w || 361, height: o.h || 781 } }); p8.on("pageerror", e => errs8.push(e.message)); p8.on("response", r => { if (r.status() >= 400 && /127\.0\.0\.1/.test(r.url())) errs8.push(r.status() + " " + r.url()) });
    await p8.addInitScript(c => { localStorage.clear(); localStorage.setItem("math1", JSON.stringify(c)) }, Object.assign({}, CFG8, o.cfg)); if (o.yt) await p8.addInitScript(() => { window.BusApp = { getSource: () => "youtube", getUser: () => "", getKey: () => "", ready() {}, connect() {} } });
    await p8.goto(o.url || URL); await p8.waitForTimeout(700); return p8 };
  const FILE8 = "file://" + require("path").resolve(__dirname, "../../app/src/main/assets/math.html");

  /* the pictures and the icons: all there, read as pictures, and the signs of the game really drawn with the icon font */
  const ART = async () => { const css = [...document.querySelectorAll("style")].map(s => s.textContent).join(""), urls = [...new Set((css.match(/url\(art\/[^)]+\)/g) || []).map(u => u.slice(4, -1)))], bad = [];
    await Promise.all(urls.filter(u => !/ttf$/.test(u)).map(u => new Promise(r => { const i = new Image; i.onload = () => { if (i.naturalWidth < 40) bad.push(u); r() }; i.onerror = () => { bad.push(u); r() }; i.src = u })));
    const loaded = (await document.fonts.load("40px MIcons", "🏆").catch(() => [])).length, g = document.createElement("canvas").getContext("2d"); g.font = "40px MIcons"; const odd = [..."⭐🏆👑🥇🥈🥉✅❌🔥⚡💡👥✍✏🔁🏁💬🎁❤💖🙏🎓🧮🌎🌍"].filter(c => Math.abs(g.measureText(c).width - 48.8) > .3);
    const cs = e => getComputedStyle(e), v = (e, n) => cs(e).getPropertyValue(n);
    return { n: urls.length, bad, font: loaded, odd, stage: /MIcons/.test(cs(document.getElementById("round")).fontFamily), sheet: [document.getElementById("sheet"), ...document.querySelectorAll("#sheet *")].filter(e => /MIcons/.test(cs(e).fontFamily)).length } };
  const [ah, af] = await Promise.all([URL, FILE8].map(async u => { const p8 = await open8({ url: u }), r = await p8.evaluate(ART); await p8.close(); return r }));
  ok([ah, af].every(a => a.n >= 30 && !a.bad.length), "every picture of the look is there and is a picture, over http and when the page is opened as a file (as on the phone)", { http: ah, file: af });
  ok([ah, af].every(a => a.font === 1 && !a.odd.length && a.stage && a.sheet === 0), "the signs (star, cup, medals, tick, cross, flame…) are drawn with the game's own icon font; every part of the settings keeps the phone's signs (build 291 mixed both there)", { http: ah, file: af });

  /* the country call: once on the screen, and never in front of the pause card or of a message */
  const pc = await open8(); await pc.waitForFunction(() => !document.getElementById("qCall").hidden, null, { timeout: 8000, polling: 50 }).catch(() => {});
  const c1 = await pc.evaluate(() => { const g = id => document.getElementById(id), a = {}, seen = () => (document.getElementById("stage").innerText.match(/Write your country!/g) || []).length; a.call = !g("qCall").hidden; a.times = seen(); a.board = g("rankEmpty").innerText.replace(/\s+/g, " ").trim();
    __t.pause(); const bx = g("pause").firstElementChild.getBoundingClientRect(), at = (x, y) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest("#pause")) }; a.pause = [[.5, .2], [.2, .5], [.8, .8]].every(k => at(bx.left + bx.width * k[0], bx.top + bx.height * k[1])) && at(180, 200); a.oneLine = g("pause").firstElementChild.firstChild.nodeType === 3 ? (() => { const r = document.createRange(); r.selectNode(g("pause").firstElementChild.firstChild); return r.getClientRects().length })() : 0; __t.resume();
    const z = id => +getComputedStyle(g(id)).zIndex; a.z = [z("qCall"), z("toast"), z("pause")]; return a });
  await pc.waitForFunction(() => document.getElementById("qCall").hidden, null, { timeout: 9000, polling: 100 }).catch(() => {});
  const c2 = await pc.evaluate(() => ({ call: !document.getElementById("qCall").hidden, board: document.getElementById("rankEmpty").innerText.replace(/\s+/g, " ").trim() }));
  ok(c1.call && c1.times === 1 && /^🏆 First right answer shows up here/.test(c1.board) && !c2.call && /Write your country!/.test(c2.board), "the country call stands on the question card first and on the empty leaderboard after it, never on both at once", { c1, c2 });
  ok(c1.pause && c1.z[0] < c1.z[1] && c1.z[1] < c1.z[2] && c1.oneLine === 1, "«Break · Pausa» stands in front of the country call, on one line; the short messages too", c1);

  /* a long message is written smaller, not cut, and stays inside the screen */
  const ts = await pc.evaluate(() => { __t.TOUR.end = Date.now() + 5000; __t.startRound(); const e = document.getElementById("toast"), at = () => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(innerWidth - r.right)] }; return { final: !!__R.final, txt: e.textContent, cut: e.scrollWidth > e.clientWidth, at: at() } });
  ok(ts.final && /Final question/.test(ts.txt) && !ts.cut && ts.at.every(x => x >= 6) && Math.abs(ts.at[0] - ts.at[1]) <= 1, "the longest message («Final question · ×3 points · …») is whole, in the middle from its first moment on, and does not touch the edges", ts); await pc.close();

  /* the question: as large as the card allows, and nothing of the card's text over its edges, on three sizes of screen */
  const TX = ["7 + ? = 10", "9 × 4 = ?", "10 − 3 + 7 = ?", "88 − 10 = ?", "100 − 45 + 38 = ?", "12 + 34 + 56 + 78 = ?", "2, 4, 8, 16, 32, ?", "🍎 + 🍎 = 10\n🍎 + 🍌 = 8\n🍌 = ?"];
  const big = await Promise.all([[361, 781], [320, 640], [412, 915]].map(async ([w, h]) => { const p8 = await open8({ w, h, cfg: { teams: false } }); const r = await p8.evaluate(async TX => { await document.fonts.ready; return TX.map(t => { __R.prev = null; __R.q = { t, a: 1, lv: 1, k: "z" + t }; __t.paintQ(); const c = document.getElementById("qcard").getBoundingClientRect(), q = document.getElementById("qTxt"), rg = document.createRange(); rg.selectNodeContents(q); const x = rg.getBoundingClientRect(), top = document.getElementById("qLab").getBoundingClientRect().top, bot = document.getElementById("qAsk").getBoundingClientRect().bottom;
      return { t: t.split("\n")[0], w: +(x.width / c.width).toFixed(2), px: Math.round(parseFloat(q.style.fontSize)), inside: x.left >= c.left + 4 && x.right <= c.right - 4 && top >= c.top + 6 && bot <= c.bottom - 6 } }) }, TX); await p8.close(); return { s: w + "×" + h, r } }));
  ok(big.every(s => s.r.every(x => x.inside) && s.r.slice(0, 4).every(x => x.w >= .84)), "a short question takes at least 84 in 100 of the card's width («7 + ? = 10» took 60), a long one stays whole; label, question and «write your answer» inside the card, on three sizes of screen", big);

  /* the lines in two languages: on one line with a dot between, or one language on each line; never a dot at the end or the
     beginning of a line, never a break inside a phrase */
  const two = await Promise.all([361, 320, 600].map(async w => { const p8 = await open8({ w, h: w === 320 ? 640 : 781 }); await p8.waitForFunction(() => document.getElementById("qCall").hidden, null, { timeout: 9000, polling: 100 }).catch(() => {});
    const r = await p8.evaluate(async () => { await document.fonts.ready; const o = [], see = id => { const e = document.getElementById(id), s = e.querySelector("s"); if (!s) return; const fs = parseFloat(getComputedStyle(e).fontSize), side = n => { const g = document.createRange(); if (n) g.setStart(e, 0), g.setEndBefore(s); else g.setStartAfter(s), g.setEnd(e, e.childNodes.length); const b = g.getBoundingClientRect(); return { y: b.top, Y: b.bottom, one: b.height < 1.9 * fs } }, a = side(1), b = side(0), l2 = e.classList.contains("l2");
        o.push({ id, t: e.textContent.slice(0, 26), l2, ok: a.one && b.one && (l2 ? s.getBoundingClientRect().height === 0 && b.Y > a.Y + .5 * fs : Math.abs(a.Y - b.Y) < .5 * fs) }) };
      for (const q of [{ t: "7 + 3 = ?", a: 10, lv: 1 }, { t: "9 + 3 = ?", a: 12, lv: 6 }, { t: "9 + 4 = ?", a: 13, lv: 5 }, { t: "9 + 5 = ?", a: 14, lv: 7, lab: "🔺 How many triangles? · ¿Cuántos triángulos?" }]) { __makers.tst = [() => Object.assign({ k: q.t }, q)]; __R.forceKind = "tst"; __t.startRound(); see("qLab"); see("qAsk") }
      const at = async ms => { __R.t0 = performance.now() - ms; __R.end = performance.now() + 12000; await new Promise(r => setTimeout(r, 400)) }; await at(5100); see("qAsk"); await at(10100); see("qAsk"); await at(17000); see("qHint"); __t.onEvent({ type: "chat", user: "u1", nick: "Camila", text: String(__R.q.a) }); see("qAsk"); return o }); await p8.close(); return { w, bad: r.filter(x => !x.ok), n: r.length, two: r.filter(x => x.l2).length } }));
  ok(two.every(x => x.n >= 12 && !x.bad.length) && two[0].two > 3 && two[2].two < two[0].two, "the lines in two languages break between the languages or not at all: label, hint, «write your answer», «add your country», «champion's star in …», «still open» on three widths", two);

  /* the call in the empty leaderboard is whole, with no country yet and with twelve; every count beside its own flag */
  const calls = await Promise.all([{}, { yt: true, cfg: { safe: undefined } }, { w: 320, h: 640 }].map(async o => { const p8 = await open8(o); await p8.waitForFunction(() => document.getElementById("qCall").hidden, null, { timeout: 9000, polling: 100 }).catch(() => {});
    const m = () => p8.evaluate(() => { const c = document.getElementById("rank").getBoundingClientRect(), e = document.getElementById("rankEmpty"), r = e.getBoundingClientRect(), h = document.querySelector("#rank h4"), q = h.getBoundingClientRect(), k = [...e.querySelectorAll(".cj div")].map(d => { const i = d.querySelector("i").getBoundingClientRect(), b = d.getBoundingClientRect(); return i.top >= b.top - 2 && i.bottom <= b.bottom + 2 && i.right <= b.right + 1 }), t = e.querySelector("b").getBoundingClientRect(), g = e.querySelector(".cg").getBoundingClientRect(), mid = (Math.min(t.left, g.left) + Math.max(t.right, g.right)) / 2;
      return { low: Math.round(c.bottom - r.bottom), high: Math.round(r.top - q.bottom), flags: k.length, own: k.every(Boolean), px: Math.round(t.height), mid: Math.round(mid - (c.left + c.right) / 2), clock: Math.round(c.right - document.getElementById("rkT").getBoundingClientRect().right) } });
    const a = await m(); await p8.evaluate(() => ["Mexico", "España", "Argentina", "Colombia", "مصر", "Morocco", "Peru", "Chile", "Germany", "USA", "France", "Brazil"].forEach((t, i) => __t.onEvent({ type: "chat", user: "c" + i, nick: "N" + i, text: t }))); await p8.waitForTimeout(150); const z = await m(); await p8.close(); return [a, z] }));
  ok(calls.every(c => c.every(x => x.low >= 2 && x.high >= 0 && x.own && Math.abs(x.mid) <= 2 && x.px >= 16 && x.clock >= 4) && c[0].flags === 0 && c[1].flags === 10), "«Write your country!» in the empty leaderboard is whole and in the middle, alone and with ten flags, in both layouts and on a small phone; each count beside its own flag", calls);

  /* two countries, all the points on one side: the swords stay on the rope, not on the other side's number */
  { const p8 = await open8(); await p8.waitForFunction(() => document.getElementById("qCall").hidden, null, { timeout: 9000, polling: 100 }).catch(() => {}); const sw = await p8.evaluate(async () => { [["u0", "Mexico"], ["u1", "España"]].forEach(([u, t]) => __t.onEvent({ type: "chat", user: u, nick: u, text: t })); __t.onEvent({ type: "chat", user: "u0", nick: "u0", text: String(__R.q.a) }); __t.reveal(); await new Promise(r => setTimeout(r, 1200)); const b = e => document.querySelector("#tbat " + e).getBoundingClientRect(); return { shown: !document.getElementById("tbat").hidden, pts: [...document.querySelectorAll("#tbat .f b")].map(e => e.textContent), over: Math.round(b(".rope s").right - b(".rope").right) } });
    ok(sw.shown && +sw.pts[0] > 0 && sw.pts[1] === "0" && sw.over <= 0, "all the points on one side: the swords stay on the rope", sw); await p8.close() }

  /* the view covers the screen whatever its shape */
  const cov = []; for (const [w, h] of [[361, 781], [412, 915], [360, 840], [320, 640], [800, 1280]]) { const p8 = await open8({ w, h }); cov.push(Object.assign({ s: w + "×" + h }, await p8.evaluate(() => { const r = document.querySelector("#wSky .sc").getBoundingClientRect(), a = document.querySelector("#wSky .aur").getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), over: [Math.round(r.right - innerWidth), Math.round(r.bottom - innerHeight)], ratio: +(r.width / r.height).toFixed(3), sky: Math.abs(a.width - r.width) < 1 && Math.abs(a.top - r.top) < 1 } }))); await p8.close() }
  ok(cov.every(x => x.l <= 0 && x.t === 0 && x.over.every(v => v >= 0) && Math.abs(x.ratio - 722 / 1562) < .002 && x.sky), "the picture of the lake covers the whole screen on five shapes of screen, never stretched, and the northern lights lie on it exactly", cov);

  /* a short card (the YouTube layout, a small phone) with the working and the common mistake: every name on the winners' board readable */
  const board8 = await Promise.all([{ yt: true, cfg: { safe: undefined, teams: false } }, { w: 320, h: 640, cfg: { teams: false } }, { cfg: { teams: false } }].map(async o => { const p8 = await open8(o); await p8.evaluate(() => { __R.prev = null; __R.q = { t: "10 − 2 + 2 = ?", a: 10, lv: 1, k: "why" }; __t.paintQ(); for (let i = 0; i < 3; i++) __t.onEvent({ type: "chat", user: "w" + i, nick: "W" + i, text: "6" });
      ["Camila", "Mateo", "Valentina", "Diego", "Omar", "Lucía", "Sofía", "Hamza"].forEach((n, i) => __t.onEvent({ type: "chat", user: "u" + i, nick: n, text: "10" })); __t.reveal() }); await p8.waitForTimeout(2300);
    const r = await p8.evaluate(() => { const w = document.getElementById("rWin").getBoundingClientRect(), box = e => e.getBoundingClientRect(), nm = [...document.querySelectorAll("#rWin .nm")].map(e => ({ t: e.textContent.replace(/[^\p{L}]/gu, ""), h: Math.round(box(e).height), y: box(e).top, Y: box(e).bottom })), k = [...document.querySelectorAll("#rWin .wk")].map(box);
      let over = 0; k.forEach((a, i) => k.slice(i + 1).forEach(c => { if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) over++ }));
      return { n: nm.length, low: Math.min(...nm.map(x => x.h)), rows: Math.round(Math.min(...k.map(x => x.height))), inside: nm.every(x => x.y >= w.top - 1 && x.Y <= w.bottom + 1), over, why: document.getElementById("rWhy").innerText.replace(/\s+/g, " "), trap: !document.getElementById("rTrap").hidden, card: Math.round(box(document.getElementById("qcard")).height) } }); await p8.close(); return r }));
  ok(board8.every(r => r.n === 8 && r.low >= 11 && r.rows >= 15 && r.inside && !r.over && r.trap && /10 − 2 \+ 2 = 8 \+ 2 = 10/.test(r.why)) && !/left/.test(board8[0].why) && /left → right/.test(board8[2].why),
    "eight winners with the working and the common mistake: every name at least 11 px high and none over another, also on a short card (until build 290 names 6 px high there, cut through)", board8);

  /* the joy after a right answer: powder snow off the ledge of the question card, never over the question, the answer or the names;
     with ❄️ off the paper confetti as before */
  const joy = async winter => { const p8 = await open8({ cfg: { teams: false, winter } }); const r = await p8.evaluate(async () => { const a = __R.q.a; __t.onEvent({ type: "chat", user: "u1", nick: "Camila", text: String(a) }); __t.reveal(); const fx = document.getElementById("fx"), g = fx.getContext("2d"), top = Math.round(document.getElementById("qcard").getBoundingClientRect().top), o = { above: 0, below: 0, n: 0 }, t0 = performance.now();
      while (performance.now() - t0 < 2200) { await new Promise(r => requestAnimationFrame(r)); if (!fx.width || o.n++ % 4) continue; const d = g.getImageData(0, 0, fx.width, fx.height).data, cut = (top + 7) * fx.width * 4; let u = 0, v = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) i < cut ? u++ : v++; o.above = Math.max(o.above, u); o.below = Math.max(o.below, v) } return o }); await p8.close(); return r };
  const [jw, jp] = await Promise.all([joy(true), joy(false)]);
  ok(jw.above > 150 && jw.below === 0 && jp.below > 150, "after a right answer the powder snow stays above the question card (0 points of it over the writing); with ❄️ off the confetti falls as before", { winter: jw, off: jp });

  /* one view of the lake and one colour of light per tournament; the next view is up within 2.5 s */
  const pv = await open8({ cfg: { teams: false } }); const view = () => { const cs = getComputedStyle(document.querySelector("#wSky .sc")), m = /art\/([abc])\.webp/.exec(cs.backgroundImage); return { v: m && m[1], o: +cs.opacity, gl: getComputedStyle(document.getElementById("stage")).getPropertyValue("--gl").trim() } }; const views = [await pv.evaluate(view)];
  for (let i = 0; i < 3; i++) { await pv.evaluate(() => { __endTour(); __t.reveal(); __R.next = 0 }); await pv.waitForFunction(() => __R.st === "break", null, { timeout: 9000, polling: 50 }).catch(() => {}); await pv.evaluate(() => { __R.next = 0 }); await pv.waitForFunction(() => __R.st === "ask", null, { timeout: 9000, polling: 50 }).catch(() => {}); await pv.waitForTimeout(2500); views.push(await pv.evaluate(view)) } await pv.close();
  ok(views.map(x => x.v).join("") === "abca" && views.every(x => x.o === 1) && new Set(views.map(x => x.gl)).size === 4, "each tournament has its own light in the ice, and the view over the lake changes with it (three nights in turn)", views);

  ok(!errs8.length, "no errors and no missing file in the pages of build 291", errs8.slice(0, 5));

  /* 34. build 292 · the state of the connection in words (on 1 Jan 2027 TikTok stopped finding the host's account, and the
     screen only said «No se encontró la sala … (web: … | api: API 19881007 user_not_found | euler: …)») */
  const errs9 = [], D9 = Date.parse("2026-12-31T23:53:40Z"), NO = "Sin conexión: TikTok no encuentra la cuenta @someone (user_not_found)";
  const open9 = async (o = {}) => { const p9 = await b.newPage({ viewport: { width: o.w || 361, height: 781 } }); p9.on("pageerror", e => errs9.push(e.message));
    await p9.addInitScript(([c, d, o]) => { localStorage.clear(); localStorage.setItem("math1", JSON.stringify(c)); const row = (s, v) => ({ t: d + s * 1000, v, vt: 20, act: 1, c: 2, a: 1, ok: 1, l: 0, g: 0, coins: 0, j: 0, f: 0, sh: 0, ph: "question", phs: "question", r: 1, tour: 1, cat: "easy" });
      const put = (at, rows) => localStorage.setItem("mlog_" + at, JSON.stringify({ start: at, src: "tiktok", ver: "x", rows, rounds: [], ev: [], dbg: [] }));
      if (o.lives) { put(d - 9e6, [row(-9e3, 50), row(-8e3, 40)]); put(d, [row(10, 0), row(30, 12), row(60, 9), row(390, 3), row(420, 0)]); put(d + 1e7, [row(1e4 + 10, 0)]); localStorage.setItem("mlog_idx", JSON.stringify([d - 9e6, d, d + 1e7])) }
      window.BusApp = { getSource: () => o.yt ? "youtube" : "tiktok", getUser: () => "someone", getKey: () => "", ready() {}, connect() {}, tiktokSession: () => true, connMode: () => "both", setConnMode() {}, readerOff: () => false } }, [CFG8, D9, o]);
    await p9.goto(URL); await p9.waitForTimeout(600); await p9.evaluate(() => { document.getElementById("gear").click(); [...document.querySelectorAll(".tab")].filter(t => t.dataset.p && /connection/i.test(t.textContent))[0].click() }); return p9 };
  const say = (p9, code, text, yes = false) => p9.evaluate(([code, text, ok]) => { const g = id => document.getElementById(id) || { hidden: true, className: "", innerText: "" }, one = x => x.replace(/\s+/g, " ").trim(); g("toast").hidden = true; window.__bus(Object.assign({ type: "status", ok, text }, code ? { code } : {}));
    return { st: one(g("st").innerText), cls: g("st").className, why: g("stWhy").hidden ? "" : one(g("stWhy").innerText), big: g("stWhy").className, dot: g("dot").className, toast: g("toast").hidden ? "" : g("toast").textContent } }, [code, text, yes]);
  { const [pn, p0, ps] = await Promise.all([open9({ lives: true }), open9(), open9({ w: 320, lives: true })]);
    const n0 = await say(pn, "search", "Buscando el directo de @someone"), n1 = await say(pn, "nouser", NO), n2 = await say(pn, "search", "Buscando el directo de @someone"), n3 = await say(pn, "nouser", NO), want = await pn.evaluate(d => { const h = t => new Date(t).toTimeString().slice(0, 5); return new Date(d + 30000).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) + ", " + h(d + 30000) + " – " + h(d + 390000) }, D9);
    const lay = await Promise.all([pn, ps].map(p9 => say(p9, "nouser", NO).then(() => p9.evaluate(() => { const w = document.getElementById("stWhy") || document.createElement("p"), k = [...w.querySelectorAll("bdi")]; return { li: w.querySelectorAll("li").length, ar: w.querySelectorAll('[dir="rtl"] li').length, over: w.scrollWidth - w.clientWidth, sheet: document.getElementById("sheet").scrollWidth - document.getElementById("sheet").clientWidth, cut: k.filter(e => e.getClientRects().length !== 1).length, k: k.length } }))));
    ok(n1.st === "TikTok does not find @someone تيك توك لا يجد هذا الحساب" && n1.cls === "bad" && n1.big === "big" && /TikTok's own answer about the account, not a fault of the app/.test(n1.why) && /هذا جواب تيك توك نفسه عن الحساب/.test(n1.why) && !/captcha|euler|Sin conexi/.test(n1.st + n1.why) && lay.every(x => x.li === 8 && x.ar === 4 && x.over <= 0 && x.sheet <= 0 && x.k === 4 && !x.cut),
      "TikTok does not find the account: the settings say what that means and what to check, four steps in Arabic and in English, whole on two widths", { n1, lay });
    ok(n1.why.includes("Last live the app read: " + want + ".") && (n1.why.match(/\d\d:\d\d – \d\d:\d\d/g) || []).length === 2 && !/Last live|آخر بث/.test((await say(p0, "nouser", NO)).why), "it names the last live with viewers this phone read (not an older one, nor a later record without viewers); none yet: no such line", { want, why: n1.why.slice(-620, -380) });
    ok(!n0.why && n0.cls === "bad calm" && n1.toast.includes("TikTok does not find this account") && n2.why === n1.why && !n2.toast && n3.why === n1.why && !n3.toast, "a message on the screen the first time, not at every new try; what was explained stays while the app looks again", { n0, toast: n1.toast, n2: n2.why.length, n3: n3.toast });
    const n4 = await say(pn, "live", "Conectado al directo de @someone", true), n5 = await say(pn, "nouser", NO), ev = await pn.evaluate(() => __SES.ev.filter(e => e.k === "status").map(e => e.code + (e.ok ? "+" : "-")).join(" "));
    ok(n4.st === "Connected to the live of @someone متصل بالبث" && n4.cls === "ok" && n4.dot === "ok" && !n4.why && n5.why && n5.toast && !n5.dot && /^search- nouser- search- nouser- nouser- live\+ nouser-$/.test(ev), "found again: connected, the explanation goes; lost once more: said once more; the live's record keeps each state's code", { n4, n5: n5.toast, ev });
    const oth = {}; for (const c of ["offline", "ended", "drop", "nonet", "noanswer", "busy"]) oth[c] = await say(p0, c, "Sin conexión: x"); const rdr = await say(p0, "reader", "Conectado al directo de @someone con tu sesión (lector web)", true), own = await say(p0, "", "Sin conexión: algo"), odd = await say(p0, "toString", "Sin conexión: otra cosa"), ytp = await open9({ yt: true }), yt9 = await say(ytp, "nouser", "Sin conexión: el canal"); await ytp.close();
    ok(Object.entries(oth).every(([c, x]) => /[A-Za-z]{3}/.test(x.st) && /[\u0600-\u06ff]{3}/.test(x.st) && !/Sin conexi/.test(x.st) && !x.big && /calm/.test(x.cls) === ["offline", "ended", "drop"].includes(c) && !!x.why === ["noanswer", "busy"].includes(c)) && own.st === "Sin conexión: algo" && own.cls === "bad" && !own.why && odd.st === "Sin conexión: otra cosa" && yt9.st === "Sin conexión: el canal" && !yt9.why,
      "not live, live over, cut, no internet, no answer, too many connections: each in English and Arabic, in yellow when nothing is wrong; a state without a code, and YouTube, as before", { oth, own, odd, yt9 });
    ok(rdr.st === "Connected through your TikTok login متصل بالبث عبر حسابك" && rdr.cls === "ok" && rdr.dot === "ok" && !rdr.toast && /did not answer the normal connection; it keeps trying\. Until then comments, gifts and taps come through the web reader, with your login/.test(rdr.why) && /تصل التعليقات والهدايا والضغطات عبر القارئ بحسابك/.test(rdr.why) && /close the app completely .* and open it again/.test(oth.noanswer.why) && /أغلق التطبيق تمامًا/.test(oth.noanswer.why),
      "build 293: no answer for the normal connection while the host's own login brings the live: connected, in green, with the reason; when nothing brings it, what to do if it stays", { rdr, no: oth.noanswer });
    const rows = await pn.evaluate(() => { const n = () => __SES.rows.length; window.__busLog("12:00:00  Conectado a la sala 7000000000000000001"); __t.onEvent({ type: "viewers", count: 150, total: 600 }); __t.onEvent({ type: "chat", user: "u1", nick: "Ana", text: "5" }); __stRow(); const a = n(); window.__busLog("12:00:30  TikTok no encuentra la cuenta @someone (user_not_found) (web: x | api: API 19881007 user_not_found | euler: y) · reintento en 15 s"); __stRow(); __stRow(); const c = n(); __t.onEvent({ type: "chat", user: "u1", nick: "Ana", text: "6" }); __stRow(); return [a, c - a, n() - c] });
    ok(rows[0] >= 1 && rows[1] === 0 && rows[2] === 1, "once TikTok no longer finds the account and nothing comes, the last viewer count is not repeated in the record; a comment that still comes is kept", rows);
    await Promise.all([pn, p0, ps].map(p9 => p9.close())) }
  ok(!errs9.length, "no errors in the pages of builds 292 and 293", errs9.slice(0, 5));
  }

  if (PART === "g") {
  /* 35. build 294 · the commentator: a sentence made at the moment it is said, out of what just happened (its words are
     tested in commentator.test.js; here: the page feeds it the right things, at the right moment, to the right voice) */
  const errs10 = [], open10 = async (o = {}) => { const g = await b.newPage({ viewport: { width: 361, height: 781 } }); g.on("pageerror", e => errs10.push(e.message)); await g.clock.install({ time: new Date("2027-01-02T20:00:00Z") });
    await g.addInitScript(o => { localStorage.clear(); localStorage.setItem("math1", JSON.stringify(Object.assign({ v6: 1, v7: 1, v8: 1, v9: 1, v10: 1, v11: 1, safe: true, hostLed: false, voz: "mucho", vozReg: "en-US", vozVol: 100, diff: "easyp", time: 20, wait: -1, tour: 10, brk: 5, teams: false, vote: false, autoPause: false, mus: 0, vol: 0 }, o.cfg))); window.__vzLog = [];
      const A = window.__app = { phone: [], nat: [], prep: [], hush: 0, get: [], load: [], clip: [] }; window.BusApp = { getSource: () => "tiktok", getUser: () => "someone", getKey: () => "", ready() {}, connect() {}, announce: (t, l) => A.phone.push([t, l]), clip: f => A.clip.push(f), clips: f => A.clip.push(f), hush: () => { A.hush++ } };
      if (o.nat) Object.assign(window.BusApp, { natState: () => JSON.stringify({ st: o.nat, n: 0, msg: "" }), natGet: (l, v) => A.get.push([l, v]), natLoad: (l, v) => A.load.push([l, v]), natDel() {}, natSay: (id, t, l, v, s, vol) => A.nat.push([id, t, l, v, s, vol]), natPrep: (t, l, v) => A.prep.push([t, l, v]) }) }, o);
    await g.goto(URL); await g.clock.runFor(3000); return g };
  /* n questions: people answer at 3, 4, 5… s; the one named `first` is right first */
  const play = async (g, n, first) => { const as = []; for (let i = 0; i < n; i++) { for (let k = 0; k < 80 && await g.evaluate(() => __R.st !== "ask"); k++) await g.clock.runFor(500); as.push(await g.evaluate(() => __R.q.a)); await g.clock.runFor(3000); await g.evaluate(([f, i]) => { const c = (u, n, t) => __t.onEvent({ type: "chat", user: u, nick: n, text: String(t) }), a = __R.q.a; c(f || "p" + i % 3, f || ["Omar", "Lucia", "Yuki"][i % 3], a); c("q1", "Mateo", a + 1); c("q2", "Sara", a + 1); c("q3", "Diego", a) }, [first, i]); await g.clock.runFor(17500) } return as };
  const [pa, ps, pr] = await Promise.all([open10(), open10({ cfg: { vozReg: "es-US" } }), open10({ cfg: { vozReg: "en-ryan" } })]);
  { const [as, es] = await Promise.all([play(pa, 9), play(ps, 5), play(pr, 3)]), st = g => g.evaluate(() => ({ log: window.__vzLog.slice(), app: window.__app, err: __com.err, vz: __SES.vz })), [A, E, Y] = [await st(pa), await st(ps), await st(pr)], R = A.log.filter(l => l.startsWith("result: ")), words = await pa.evaluate(a => a.map(x => Commentary.en(x)), as);
    const W = R.filter(l => words.some(w => new RegExp("(^|[^a-z-])" + w + "([^a-z-]|$)", "i").test(l))); ok(R.length >= 7 && W.length >= R.length - 2, "the answer is said with the card, in words (a line after " + R.length + " of 9 questions; now and then only the news of the question)", { R, as });
    ok(A.log.filter(l => l.startsWith("first: ")).length >= 4 && /Omar|Lucia|Yuki/.test(A.log.filter(l => l.startsWith("first: ")).join()), "who was right first is told, by name", A.log.filter(l => l.startsWith("first: ")));
    const long = A.log.map(l => l.replace(/^\w+: /, "")).filter(l => l.split(" ").length >= 5); ok(new Set(long).size === long.length && new Set(A.log.map(l => l.split(": ")[0])).size >= 4, "no sentence twice, and it speaks of different moments", A.log);
    ok(A.app.phone.length === A.log.length && A.app.phone.every(x => x[1] === "en-US" && !/[0-9+×÷|]/.test(x[0])) && E.app.phone.length > 5 && E.app.phone.every(x => x[1] === "es-US") && /[áéíóúñ¿¡]/.test(E.app.phone.map(x => x[0]).join()), "said by the phone's voice in the language chosen, numbers and signs as words", { en: A.app.phone.slice(0, 4), es: E.app.phone.slice(0, 4) });
    ok(!Object.keys(A.err).length && !Object.keys(E.err).length && A.vz && A.vz.n === A.log.length && A.vz.by === "phone", "the live's record says how many lines and by which voice; no error inside the commentator", { a: A.vz, e: A.err });
    ok(Y.app.clip.length > 2 && !Y.app.phone.length && !(await pr.evaluate(() => __com.on())), "the recorded voice still has its own recordings", { clips: Y.app.clip.length, phone: Y.app.phone.length }); }
  /* who may speak when */
  { const r = await pa.evaluate(() => { const A = window.__app, n = () => A.phone.length, o = {}, V = __t.VZ; V.busy = 0; const t0 = n(); for (let i = 0; i < 30 && n() === t0; i++) { V.busy = 0; if (i < 15) __com.say("welcome", null, 2); else __com.say("first", { left: 9, mult: 1 }, 2) } o.speaks = n() > t0; const a = n(); for (let i = 0; i < 10; i++) __com.say("welcome", null, 1); o.small = n() - a; V.pend = null; document.getElementById("bVoz").click(); const b = n(); __com.say("welcome", null, 2); o.waits = n() - b === 0 && !!V.pend; for (let i = 0; i < 40 && n() === b; i++) __com.say("first", { left: 9, mult: 1 }, 4); V.pend = null;
      document.getElementById("talk").click(); const c = n(); V.busy = 0; for (let i = 0; i < 20; i++) __com.say("welcome", null, 4); o.talk = n() - c; o.hush = A.hush; document.getElementById("talk").click(); __t.pause("test"); for (let i = 0; i < 20; i++) __com.say("welcome", null, 4); o.paused = n() - c; __t.resume(); __t.cfg().voz = "off"; for (let i = 0; i < 20; i++) __com.say("welcome", null, 4); o.off = n() - c; return o });
    ok(r.speaks && r.small === 0 && r.waits && r.talk === 0 && r.hush === 1 && r.paused === 0 && r.off === 0, "one line at a time: small talk waits for nobody, a fuller line waits its turn; silent while the host talks, paused, or off", r); }
  await Promise.all([pa, ps, pr].map(g => g.close()));
  /* 36. the natural voice in the page (the engine itself: voice/VoiceCoreTest.java, voice/live.js, VoiceDeviceTest.java) */
  { const [n0, no, old] = await Promise.all([open10({ nat: "none", cfg: { vozReg: "nat-en", nvo: "F3" } }), open10({ nat: "no" }), open10()]), opt = g => g.evaluate(() => [...document.querySelectorAll("#oVozReg option")].map(o => o.value).filter(v => /^nat/.test(v)).join()), row = () => n0.evaluate(() => { document.getElementById("gear").click(); const v = id => { const e = document.getElementById(id); return e.hidden ? "" : e.textContent }, r = { row: !document.getElementById("natRow").hidden, st: v("natSt"), get: v("natGet"), who: document.getElementById("oNvo").value, n: document.getElementById("oNvo").options.length }; document.getElementById("close").click(); return r });
    ok(await opt(n0) === "nat-en,nat-es" && await opt(no) === "" && await opt(old) === "", "✨ the natural voice is offered only where the app has it"); await no.close(); await old.close();
    const s0 = await row(), a0 = await n0.evaluate(() => { __app.phone.length = 0; document.getElementById("bVoz").click(); return { phone: __app.phone.length, nat: __app.nat.length, get: __app.get.length, load: __app.load.length } });
    ok(s0.row && /Not on this phone yet/.test(s0.st) && /125 MB/.test(s0.get) && s0.who === "F3" && s0.n === 10 && a0.phone === 1 && !a0.nat && !a0.get && !a0.load, "not downloaded: the phone's voice speaks, and nothing is downloaded before the button is pressed", { s0, a0 });
    const nat = o => n0.evaluate(o => window.__nat(o), o); await n0.evaluate(() => document.getElementById("natGet").click()); await nat({ ev: "st", st: "get", n: 42, msg: "" }); const s1 = await row(); await nat({ ev: "st", st: "err", n: 0, msg: "the download was cut" }); const s2 = await row(); await nat({ ev: "st", st: "load", n: 0, msg: "" }); const s3 = await row(); await nat({ ev: "st", st: "ready", n: 0, msg: "0.31 s of work for 1 s of speech" }); const s4 = await row();
    ok((await n0.evaluate(() => JSON.stringify(__app.get))) === '[["en","F3"]]' && /42 %/.test(s1.st) && !s1.get && /the download was cut/.test(s2.st) && s2.get && /Getting ready/.test(s3.st) && /Ready/.test(s4.st) && !s4.get, "the button downloads it, the row says how far it is, an error says why and can be tried again", { s1, s2, s3, s4 });
    const q = await n0.evaluate(() => { __t.VZ.busy = 0; __t.VZ.pend = null; const p0 = __app.phone.length; document.getElementById("bVoz").click(); const [id, t, l, v, sp, vol] = __app.nat[__app.nat.length - 1]; window.__nat({ ev: "on", id, ms: 2000, wait: 300 }); const busy = __t.VZ.busy - performance.now(), lab = !document.getElementById("aiV").hidden; window.__nat({ ev: "end", id, whole: true, rt: .3 }); return { t, l, v, sp, vol, busy, lab, free: __t.VZ.busy - performance.now(), phone: __app.phone.length - p0, lat: __com.nat.lat.length, vz: __SES.vz } });
    ok(q.l === "en" && q.v === "F3" && q.sp >= 1 && q.sp <= 1.2 && q.vol === 1 && q.lab && q.busy > 1500 && q.busy < 3000 && q.free < 300 && q.phone === 0 && q.lat === 1, "ready: it says the line with the voice chosen, «🤖 AI voice» shows, and the next line waits until it ends", q);
    await n0.evaluate(() => { setInterval(() => { const x = __app.nat[__app.nat.length - 1]; if (x && !x.done) { x.done = 1; setTimeout(() => { window.__nat({ ev: "on", id: x[0], ms: x[1].length * 60, wait: 400 }); setTimeout(() => window.__nat({ ev: "end", id: x[0], whole: true, rt: window.__slowRt || .3 }), x[1].length * 60) }, 400) } }, 50) });
    await n0.evaluate(() => { __app.nat.length = 0; __app.prep.length = 0; window.__vzLog.length = 0 }); await play(n0, 5); const z = await n0.evaluate(() => ({ nat: __app.nat.map(x => x[1]), prep: __app.prep.map(x => x[0]), log: window.__vzLog.filter(l => /^result/.test(l)), phone: __app.phone.length, vz: __SES.vz }));
    const ahead = z.nat.filter(t => z.prep.some(p => t === p || t.startsWith(p + "|"))); ok(z.prep.length >= 4 && ahead.length >= 3 && z.log.every(l => !l.includes("|")) && z.vz.by === "nat" && z.vz.lat >= 350 && z.vz.rt === .3, "the answer is made ready before the time is up and comes first in the line; the record says how long the first sound takes", { prep: z.prep, ahead, vz: z.vz });
    /* build 297: a phone that needs 2.1 s of work for a second of speech (1 January) gets the answer's line at half time, and is asked again before the end */
    const early = await n0.evaluate(() => { __com.nat.rt = window.__slowRt = 2.1; __app.prep.length = 0; __t.startRound(); window.__R.prev = null; return window.__R.dur }); await n0.clock.runFor(early * 500 - 1200); const e1 = await n0.evaluate(() => __app.prep.length); await n0.clock.runFor(6000); const e2 = await n0.evaluate(() => __app.prep.map(x => x[0])); await n0.clock.runFor(early * 500 - 5600); const e3 = await n0.evaluate(() => ({ p: __app.prep.map(x => x[0]), st: window.__R.st })); await n0.evaluate(() => { __com.nat.rt = .3; window.__slowRt = 0 });
    ok(e1 === 0 && e2.length === 1 && e3.p.length === 2 && e3.p[0] === e3.p[1], "a slow phone makes the answer's line from half time on, not only in the last 2 seconds", { early, e1, e2, e3 });
    const f = await n0.evaluate(() => { const o = {}, go = () => { __t.VZ.busy = 0; document.getElementById("bVoz").click(); const x = __app.nat[__app.nat.length - 1]; if (x) { x.done = 1; window.__nat({ ev: "err", id: x[0], msg: "no sound" }) } }; __app.nat.length = 0; __app.phone.length = 0; go(); go(); o.two = [__app.nat.length, __app.phone.length]; go(); o.three = [__app.nat.length, __app.phone.length, __com.nat.bad]; __app.nat.length = 0; __t.VZ.busy = 0; document.getElementById("bVoz").click(); o.then = [__app.nat.length, __app.phone.length, __app.phone[0] && __app.phone[0][1]]; window.__nat({ ev: "st", st: "err", n: 0, msg: "its process stopped" }); window.__nat({ ev: "st", st: "ready", n: 0, msg: "" }); __t.VZ.busy = 0; document.getElementById("bVoz").click(); o.back = __app.nat.length; return o });
    ok(f.two.join() === "2,0" && f.three.join() === "3,0,true" && f.then.join() === "0,1,en-US" && f.back === 1, "three lines without sound: the phone's voice goes on; started again, the natural one is back", f);
    /* heard too late: build 296 */
    const w = await n0.evaluate(() => { const o = {}, say = ms => { __t.VZ.busy = 0; __t.VZ.pend = null; const n = __app.nat.length; document.getElementById("bVoz").click(); if (__app.nat.length === n) return false; const x = __app.nat[n]; x.done = 1; __com.nat.cur.at -= ms; window.__nat({ ev: "on", id: x[0], ms: 1500, wait: ms }); window.__nat({ ev: "end", id: x[0], whole: true, rt: 1.3 }); return true }, run = L => L.map(ms => say(ms)).filter(Boolean).length, st = () => [__com.nat.bad, document.getElementById("natSt").textContent];
      o.fine = [run([1800, 2400, 10, 2500, 3900, 2200, 1900, 2400, 4000, 2300, 10, 2400]), ...st()]; window.__nat({ ev: "st", st: "err", n: 0, msg: "" }); window.__nat({ ev: "st", st: "ready", n: 0, msg: "" }); o.late = [run([3100, 10, 3300, 3000, 10, 2900, 3500, 3200, 3000, 3100, 3000]), ...st()]; __app.phone.length = 0; __t.VZ.busy = 0; document.getElementById("bVoz").click(); o.phone = __app.phone.length; document.getElementById("natGet").click(); o.again = [run([900, 800]), ...st()]; o.ev = __SES.ev.filter(e => e.k === "nat" && e.st === "slow").length; return o });
    ok(w.fine[0] === 12 && !w.fine[1] && w.late[0] === 9 && w.late[1] && /Too slow on this phone now \(heard after 3\.\d s\)/.test(w.late[2]) && w.phone === 1 && w.again[0] === 2 && !w.again[1] && w.ev === 1, "a voice heard too late (the middle one of 9 lines after more than 2.6 s) gives way to the phone's own; the button tries again", w);
    await n0.close(); }
  ok(!errs10.length, "no errors in the pages of build 294", errs10.slice(0, 5));
  }
  if (PART === "h") {
  /* 37. build 295 · what is asked, the special rounds, the goal everybody shares */
  const errs11 = [], open11 = async (o = {}) => { const g = await b.newPage({ viewport: { width: o.w || 361, height: o.h || 781 } }); g.on("pageerror", e => errs11.push(e.message)); await g.clock.install({ time: new Date("2027-01-03T20:00:00Z") });
    await g.addInitScript(o => { if (window.top !== window || sessionStorage.in) return; sessionStorage.in = 1; localStorage.clear(); localStorage.setItem("math1", JSON.stringify(Object.assign({ v6: 1, v7: 1, v8: 1, v9: 1, v10: 1, v11: 1, safe: true, hostLed: false, voz: "off", vozReg: "en-US", diff: "easyp", time: 30, wait: -1, tour: 10, brk: 5, teams: false, vote: false, autoPause: false, sup: false, mus: 0, vol: 0 }, o.cfg))); if (o.yt) window.BusApp = { getSource: () => "youtube", getUser: () => "x", getKey: () => "", ready() {}, connect() {}, announce() {}, clip() {}, clips() {}, hush() {} } }, o);
    await g.goto(URL); await g.clock.runFor(1500); return g };
  const val = t => Function('"use strict";return (' + t.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-") + ")")();
  const say = (g, L) => g.evaluate(L => L.forEach(([n, t]) => __t.onEvent({ type: "chat", user: "u" + n, nick: n, text: String(t) })), L), $t = (g, id) => g.evaluate(id => { const e = document.getElementById(id); return e.hidden ? "" : e.textContent.replace(/\s+/g, " ").trim() }, id);
  /* rounds in a row without waiting: what was asked in each */
  const rounds = (g, n) => g.evaluate(n => { const L = []; for (let i = 0; i < n; i++) { const was = __R.q.a, s = __t.startRound && (__t.startRound(), __R); L.push({ n: s.q && +(document.getElementById("round").textContent.match(/\d+/) || [0])[0], t: s.q.t, a: s.q.a, sp: s.q.sp || "", ch: s.q.ch || 0, boss: s.boss, final: !!s.final, k: s.q.k, lv: s.q.lv, lab: document.getElementById("qLab").textContent, was, cls: document.getElementById("qcard").className, fl: s.q.fl, hi: s.q.g && s.q.g.hi0 }); __t.reveal() } return L }, n);
  const has = await (async () => { const g = await open11(), r = await g.evaluate(() => !!window.Rounds && !!window.__sp); await g.close(); return r })();
  ok(has, "the page has the new questions (rounds.js)");
  if (has) {
  /* what is asked, and when */
  { const [g, gm, off, gh] = await Promise.all([open11({ cfg: { tour: 0 } }), open11({ cfg: { diff: "mix", tour: 0 } }), open11({ cfg: { spec: false, tour: 0 } }), open11({ cfg: { diff: "hard", tour: 0 } })]), [A, M, O, D] = await Promise.all([rounds(g, 400), rounds(gm, 400), rounds(off, 120), rounds(gh, 60)]);
    A.forEach((x, i) => x.n = i + 2); M.forEach((x, i) => x.n = i + 2); const at = (L, w) => { const c = {}; L.forEach(x => { if (x.sp && x.ch < 2) c[x.n % w] = (c[x.n % w] || 0) + 1 }); return Object.keys(c).join() }, kinds = L => { const c = {}; L.forEach(x => { if (x.sp && x.ch < 2) c[x.sp] = (c[x.sp] || 0) + 1 }); return c }, kA = kinds(A), kM = kinds(M);
    ok(at(A, 10) === "3,7" && at(M, 12) === "3,7" && Object.keys(kA).length === 4 && Object.keys(kM).length === 4 && Math.max(...Object.values(kA)) - Math.min(...Object.values(kA)) <= 3 && A.filter(x => x.boss).every(x => !x.sp && x.n % 10 === 0), "a special round at the 3rd and the 7th question of every wave, each kind as often as the others, never the boss", { kA, kM });
    const ch = A.filter(x => x.sp === "chain"), i1 = A.findIndex(x => x.ch === 1); ok(ch.length % 3 === 0 && ch.every((x, i) => x.ch === i % 3 + 1 && x.t.startsWith(x.was + " ") && x.lab.includes("🔗 " + x.ch + "/3")) && A.slice(i1, i1 + 3).every((x, i) => x.ch === i + 1), "the chain: three questions in a row, each starts with the answer just given", A.slice(i1, i1 + 3).map(x => x.t + " " + x.a));
    ok(O.every(x => !x.sp) && A.filter(x => x.sp).every(x => /\bsp\b/.test(x.cls) && x.lv === 9) && A.filter(x => !x.sp).every(x => !/\bsp\b/.test(x.cls)) && D.filter(x => x.sp === "flash").every(x => x.fl.length === 4) && A.filter(x => x.sp === "flash").every(x => x.fl.length === 3), "switched off in the settings: none; the card has its own colour only then; four flash numbers in the hard mode");
    const plain = A.filter(x => !x.sp), bad = plain.filter(x => { const [l, r] = x.t.split(" = "); return val(l.replace("?", x.a)) !== val(r.replace("?", x.a)) }); ok(!bad.length && plain.every(x => /^[\d +−×÷?=]+$/.test(x.t)) && A.filter(x => x.boss).every(x => /[×÷]/.test(x.t) && /\+|−/.test(x.t)), "the easy mode asks only plain sums, and the boss a sum of two steps", bad.slice(0, 3));
    const again = L => { const last = new Map(); let n = 0, near = 1e9; L.forEach((x, i) => { if (x.ch > 1 || x.sp === "guess") return; if (last.has(x.t)) { n++; near = Math.min(near, i - last.get(x.t)) } last.set(x.t, i) }); return { n, near } }, rA = again(A); ok(rA.n <= 4, "400 questions in a row: hardly any is asked twice (of the forms that kept the viewers, with few numbers)", rA);
    const same = A.filter((x, i) => i && x.a === A[i - 1].a).length; ok(!same, "never the same answer twice running, special rounds and chains included");
    const dec = M.filter(x => !x.boss && !x.sp && /[^\d\s+−×÷?=()]/.test(x.t)).length / M.length; ok(dec < .12, "Mix: the questions to decode first (sequences, fruit, figures, dice) are rare now", { part: +dec.toFixed(3), e: M.filter(x => /[^\d\s+−×÷?=()]/.test(x.t)).slice(0, 5).map(x => x.t) });
    await Promise.all([g, gm, off, gh].map(x => x.close())) }
  /* not among the first two of a tournament, no chain without time for it, none in the final */
  { const g = await open11(), r = await g.evaluate(() => { const o = { first: 0, late: 0, fin: 0, chain: 0 }; for (let k = 0; k < 12; k++) { __endTour(); __sp.tour(); let q = 0; for (let i = 0; i < 9; i++) { if (i) __t.startRound(); if (__R.q.sp && i < 2) o.first++; if (__R.q.sp) q++; __t.reveal() } } __t.TOUR.end = Date.now() + 90000; for (let i = 0; i < 200; i++) { __t.startRound(); if (__R.q.ch) o.chain++; if (__R.q.sp) o.late++; __t.reveal() } __t.TOUR.end = Date.now() + 20000; for (let i = 0; i < 30; i++) { __sp.SPC.ch = i % 2; __t.startRound(); if (!__R.final || __R.q.sp) o.fin++; __t.reveal() } return o });
    ok(r.first === 0 && r.late > 20 && r.chain === 0 && r.fin === 0, "no special round among the first two questions of a tournament, no chain that the final would cut, none in the final", r); await g.close(); }
  /* 🔎 guess the number */
  { const g = await open11({ cfg: { teams: false } }); await g.evaluate(() => { const c = (n, t) => __t.onEvent({ type: "chat", user: "u" + n, nick: n, text: String(t) }); for (let i = 0; i < 4; i++) { __t.startRound(); c("Ana", __R.q.a); __t.reveal() } __t.startRound(); c("Bo", __R.q.a + 1); __t.reveal(); __R.q.a = 77; __sp.force("guess"); __t.startRound(); __R.q.a = 13; __R.q.g.hi = __R.q.g.hi0 = 50; __R.q.t = "1 < ? < 50"; __R.q.g.ts = []; __t.paintQ() });
    const look = () => g.evaluate(() => ({ lo: document.getElementById("gLo").textContent, hi: document.getElementById("gHi").textContent, bar: [document.getElementById("gBar").style.left, document.getElementById("gBar").style.right], stat: document.getElementById("qStat").textContent.replace(/\s/g, ""), ask: document.getElementById("qAsk").textContent, feed: document.getElementById("feed").textContent, bad: __R.bad, who: __R.who.size, st: __R.st, left: Math.round((__R.end - performance.now()) / 1000) }));
    await g.clock.runFor(250); const a0 = await look(); await g.clock.runFor(750); await say(g, [["Leo", 77], ["Ana", 77], ["Bo", 77]]); await g.clock.runFor(300); const a1 = await look(); await g.clock.runFor(6000); await say(g, [["Leo", 40], ["Bo", 5], ["Cy", 77]]); await g.clock.runFor(400); const a2 = await look();
    await say(g, [["Leo", 20], ["Cy", 9], ["Di", 45]]); await g.clock.runFor(8000); const a3 = await look(); await say(g, [["Leo", 13], ["Leo", 14]]); await g.clock.runFor(400); const a4 = await look(), pad = await $t(g, "pVal"); await say(g, [["Cy", 13], ["Di", 11]]); await g.clock.runFor(300); const a5 = await look();
    ok(a0.lo === "1" && a0.hi === "50" && /^✍️ Write a number between 1 and 50 · Un número entre 1 y 50$/.test(a0.ask) && a0.left === 30, "🔎 the card shows the limits, the line below says them in words in both languages; 30 s", a0);
    ok(a1.bad === 0 && a1.who === 0 && a1.lo === "1" && a1.hi === "50" && (a1.feed.match(/•• ✅/g) || []).length === 3, "…the answer to the question before, still on its way, is no guess in the first 6 s", a1);
    ok(a2.lo === "5" && a2.hi === "40" && a2.bad === 0 && a2.who === 3 && a2.stat === "👥3·🔎3·✅0" && a2.feed.includes("40") && a3.lo === "9" && a3.hi === "20" && a3.stat === "👥4·🔎6·✅0" && a3.bar[0] === "16.3%" && a3.bar[1] === "61.2%" && /between 9 and 20 · Un número entre 9 y 20/.test(a3.ask), "…every guess closes the limits in for everybody (one outside them changes nothing), and nobody has a wrong answer", { a2, a3 });
    ok(a4.st === "catch" && a4.stat === "👥4·🔎7·✅1" && a4.left >= 10 && a4.left <= 15 && !/\b13\b/.test(a4.feed + pad) && a4.hi === "20" && a5.stat === "👥4·🔎9·✅2" && a5.lo === "11", "…found: the round goes on to its end for the others, the number hidden, and who has found it cannot give it away", { a4, pad, a5 });
    await g.evaluate(() => __t.reveal()); await g.clock.runFor(300); const why = await $t(g, "rWhy"), run = await g.evaluate(() => { const o = { ans: document.getElementById("rA").textContent, trap: document.getElementById("rTrap").hidden, rec: __sp.rec().s }; __sp.force(""); __t.startRound(); const c = (n, t) => __t.onEvent({ type: "chat", user: "u" + n, nick: n, text: String(t) }), q = __R.q.a; c("Di", q === 31 ? 32 : 31); o.late = [__R.bad, __R.who.size]; c("Ana", q); __t.reveal(); o.run = __t.ranked ? 0 : 0; return o });
    const cat = await g.evaluate(() => { __t.onEvent({ type: "viewers", count: 40, total: 90 }); for (let i = 0; i < 4; i++) __stRow(); const r = __SES.rounds.find(r => r.cat === "guess"), c = __t.csvOf([__SES]).split("\n"), h = c.findIndex(l => l.includes("guesses")); return { r: { q: r.q, g: r.g, who: r.who, ok: r.ok, bad: r.bad }, sum: __t.stSummary().split("\n").filter(l => /Guess the number/.test(l)).join() } });
    ok(why === "🔎 7 guesses · 7 intentos" && run.ans === "13" && run.trap && run.late.join() === "0,0", "…at the end: how many guesses it took; a guess that arrives in the next question's first 6 s is no wrong answer", { why, run });
    ok(cat.r.q === "1 < ? < 50" && cat.r.g === 9 && cat.r.who === 4 && cat.r.ok === 2 && cat.r.bad === 0 && /1 times · found 1 · 9 guesses each · by 50% of those who played · \d+% of the guesses outside the limits shown/.test(cat.sum), "…and the record of the live keeps it", cat);
    const ana = await g.evaluate(() => { const r = [...document.querySelectorAll("#podium>*,#rows>*")].map(e => e.textContent).filter(t => /Ana/.test(t)).join("|"); return r }); ok(/5|🔥/.test(ana), "…nobody's run of right answers ends with a secret number", ana); await g.close(); }
  /* build 297: the limits close in by themselves until only the number is left between them */
  { const g = await open11({ cfg: { teams: false, voz: "normal" } }); await g.evaluate(() => { window.__vzLog = []; for (let i = 0; i < 2; i++) { __t.startRound(); __t.reveal() } __sp.crowd.length = 0; for (let i = 0; i < 4; i++) __sp.crowd.push(70); __sp.force("guess"); __t.startRound() }); const L = [], a = await g.evaluate(() => __R.q.a);
    for (let i = 0; i < 29; i++) { L.push(await g.evaluate(() => ({ s: Math.round((performance.now() - __R.t0) / 1000), lo: +document.getElementById("gLo").textContent, hi: +document.getElementById("gHi").textContent, bare: !!document.querySelector("#qTxt .gl.bare"), ask: document.getElementById("qAsk").textContent, st: __R.st }))); if (i === 21) await say(g, [["Leo", a]]); await g.clock.runFor(1000) }
    const mv = L.filter((x, i) => i && (x.lo !== L[i - 1].lo || x.hi !== L[i - 1].hi)).map(x => x.s), z = L[20], e = L[28]; await g.clock.runFor(3000); const end = await g.evaluate(() => ({ st: __R.st, ok: __R.hits.length, r: __SES.rounds.length, said: window.__vzLog.filter(x => /^bare/.test(x)) }));
    ok(L[0].hi === 50 && mv.length >= 4 && mv.length <= 5 && mv[0] >= 5 && mv[0] <= 6 && mv[mv.length - 1] <= 18 && z.lo === a - 1 && z.hi === a + 1 && z.bare && !L[3].bare && /One number left: write it! · Queda un número: ¡escríbelo!/.test(z.ask) && z.st === "ask", "🔎 nobody guesses: the limits come closer by themselves from the 5th second on; after 17 s only the number is left, and the line says so", { mv, z, a });
    ok(e.st === "catch" && /One number left/.test(e.ask) && end.st === "reveal" && end.ok === 1 && end.said.length === 1, "…the others have until the end of the 30 s, whoever finds it first; the voice says it once", { e, end }); await g.close(); }
  /* a whole guessing round with nobody right; a crowd of 300 in one second */
  { const g = await open11(); await g.evaluate(() => { __sp.CR = 0; __sp.crowd.length = 0; for (let i = 0; i < 4; i++) __sp.crowd.push(300); __sp.force("guess"); __t.startRound() }); const hi = await g.evaluate(() => __R.q.g.hi0), t = await g.evaluate(() => { const a = __R.q.a; __R.t0 -= 7000; for (let i = 0; i < 300; i++) { let x = 2 + (i * 37) % (__R.q.g.hi0 - 2); if (x === a) x++; __t.onEvent({ type: "chat", user: "w" + i, nick: "N" + i, text: String(x) }) } return __R.q.g.n }); await g.clock.runFor(300); const s = await $t(g, "qStat"); await g.clock.runFor(45000); const z = await g.evaluate(() => ({ st: __R.st, txt: document.getElementById("rNone").hidden }));
    ok(hi === 200 && t === 300 && /300/.test(s), "🔎 300 players: the secret number is between 1 and 200, and every guess counts", { hi, s, z }); await g.close(); }
  /* ⚡ flash sum */
  { const g = await open11(); await g.evaluate(() => { __R.q.a = 999; __sp.force("flash"); __t.startRound() }); const q = await g.evaluate(() => ({ fl: __R.q.fl, a: __R.q.a })), fr = () => g.evaluate(() => [document.getElementById("fV").textContent.trim(), [...document.getElementById("fD").children].map(e => e.className ? 1 : 0).join("")].join(" ")), L = [await fr()]; for (let i = 0; i < 3; i++) { await g.clock.runFor(970); L.push(await fr()) } await g.clock.runFor(1520); L.push(await fr()); await g.clock.runFor(970); L.push(await fr());
    ok(L.join("|") === [q.fl[0] + " 100", "+ " + q.fl[1] + " 010", "+ " + q.fl[2] + " 001", "= ? 111", q.fl[0] + " 100", "+ " + q.fl[1] + " 010"].join("|"), "⚡ the numbers come one by one, then «= ?», then again; the dots count them", L);
    await g.evaluate(() => __t.pause("test")); const p0 = await fr(); await g.clock.runFor(4000); const p1 = await fr(); await g.evaluate(() => __t.resume()); await g.clock.runFor(1500); const p2 = await fr(); ok(p0 === p1 && p2 !== p1, "…and wait while the game waits", { p0, p1, p2 });
    await say(g, [["Ana", q.a], ["Bo", q.a + 1], ["Cy", q.a + 1]]); await g.clock.runFor(300); await g.evaluate(() => __t.reveal()); await g.clock.runFor(3000); const w = await $t(g, "rWhy"), t = await g.evaluate(() => document.getElementById("qTxt").textContent); ok(w.startsWith("🧮 " + q.fl.join(" + ") + " =") && w.endsWith("= " + q.a) && t.startsWith(q.fl.join(" + ")), "…the whole sum with the answer", { w, t });
    await g.evaluate(() => { __sp.force(""); __t.startRound() }); await g.clock.runFor(3000); ok(!(await g.evaluate(() => !!document.getElementById("fV") && __R.q.sp !== "flash")), "…and nothing of it in the next question"); await g.close(); }
  /* ⚖️ balance */
  { const g = await open11(); await g.evaluate(() => { __R.q.a = 999; __sp.force("bal"); __t.startRound() }); const q = await g.evaluate(() => ({ t: __R.q.t, a: __R.q.a, s: __R.q.bal.s })); await say(g, [["Ana", q.a], ["Bo", q.s], ["Cy", q.s]]); await g.clock.runFor(300); await g.evaluate(() => __t.reveal()); const w = (await $t(g, "rWhy")).replace("🧮 ", "").split(" = "); ok(w.length === 3 && w.every(x => val(x) === q.s) && w[2].includes(String(q.a)) && /2 said/.test(await $t(g, "rTrap")), "⚖️ both sides worked out: " + w.join(" = "), q); await g.close(); }
  /* 🎯 the goal everybody shares */
  { const g = await open11(), st = () => g.evaluate(() => ({ lvl: document.getElementById("lvl").textContent, goal: document.getElementById("lvl").classList.contains("goal"), p: document.getElementById("lvl").style.getPropertyValue("--p"), k: __sp.goal.k, j: __sp.goal.j, due: __sp.goal.due, round: document.getElementById("round").textContent, toast: document.getElementById("toast").hidden ? "" : document.getElementById("toast").textContent }));
    /* eight people right in every question, 33 s each */
    const turn = async (k = 8) => { await g.evaluate(k => { const a = __R.q.a; for (let i = 0; i < k; i++) __t.onEvent({ type: "chat", user: "p" + i, nick: "P" + i, text: String(a) }) }, k); await g.evaluate(() => { __R.end = performance.now() }); await g.clock.runFor(1700) }, wait = () => g.evaluate(() => { __R.s0 -= 25000; __t.TOUR.end -= 25000 }), next = async () => { for (let i = 0; i < 40 && await g.evaluate(() => __R.st !== "ask"); i++) await g.clock.runFor(500); await wait() };
    await wait(); await turn(); const s1 = await st(); await next(); await turn(); await next(); await turn(); const s3 = await st(); await g.clock.runFor(1500); const s3b = await st();
    ok(!s1.goal && /^⭐/.test(s1.lvl) && s3.k >= 60 && s3.k <= 130 && s3.j === 24 && s3.goal && s3.lvl === "🎯 24/" + s3.k && /Together: \d+ right answers/.test(s3b.toast), "🎯 after the third question the goal is set from how many get it right; it takes the place of the star", { s1, s3, t: s3b.toast });
    /* reached: the next plain question counts double */
    let n = 3, got = null; for (; n < 20 && !got; n++) { await next(); await turn(); const s = await st(); if (!s.k && s.due) got = { ...s, n } } const at = got ? (await g.evaluate(() => (600000 - (__t.TOUR.end - Date.now())) / 60000)) : 0;
    ok(got && got.j >= s3.k && /right answers together! ×2 is coming/.test(got.toast) && got.lvl === "🎯 ×2" && at > 3 && at < 9.4, "…reached: everybody is told; the minute of the tournament", { got, min: +at.toFixed(1), k: s3.k });
    let bon = null; for (let i = 0; i < 4 && !bon; i++) { await next(); const s = await g.evaluate(() => ({ b: __R.bonus, r: document.getElementById("round").textContent, lab: document.getElementById("qLab").textContent, boss: __R.boss, c: document.getElementById("qcard").className, due: __sp.goal.due })); if (s.b) bon = s; else await turn() }
    const p0 = await g.evaluate(() => __pts("p0")); await turn(1); const p1 = await g.evaluate(() => __pts("p0")), cat = await g.evaluate(() => __SES.rounds[__SES.rounds.length - 1].cat); ok(bon && bon.r === "🎯 BONUS ×2" && /You earned it/.test(bon.lab) && /\bbonus\b/.test(bon.c) && !bon.due && p1 - p0 >= 20 && p1 - p0 <= 25 && cat === "bonus", "…and then the ×2 question comes: the first one right gets 20", { bon, gain: p1 - p0, cat });
    await g.close(); }
  { const g = await open11(), gf = await open11({ cfg: { together: false } }), play = (g, n, k) => g.evaluate(([n, k]) => { const L = []; for (let i = 0; i < n; i++) { const a = __R.q.a; for (let j = 0; j < k; j++) __t.onEvent({ type: "chat", user: "p" + j, nick: "P" + j, text: String(a) }); __t.reveal(); L.push([__sp.goal.k, __R.bonus]); if (i < n - 1) __t.startRound() } return L }, [n, k]);
    /* the time runs out with the ×2 question still to come: the next tournament has it */
    await play(g, 4, 6); const c = await g.evaluate(() => { const o = {}; __sp.goal.k = 25; __t.TOUR.end = Date.now() + 1000; __t.startRound(); o.fin = __R.final; const a = __R.q.a; for (let j = 0; j < 9; j++) __t.onEvent({ type: "chat", user: "p" + j, nick: "P" + j, text: String(a) }); __t.reveal(); o.due = __sp.goal.due; __endTour(); __sp.tour(); o.first = __R.bonus; o.j = __sp.goal.j; __t.reveal(); __t.startRound(); o.second = __R.bonus; o.txt = document.getElementById("round").textContent; __t.reveal(); __t.startRound(); o.third = __R.bonus; return o });
    ok(c.fin && c.due && !c.first && c.second && /BONUS/.test(c.txt) && !c.third && c.j === 0, "…no question left for it: the promise holds, the second question of the next tournament is the ×2", c);
    const F = await play(gf, 12, 9); ok(F.every(x => !x[0] && !x[1]), "…switched off: no goal, no bonus"); const few = await open11(), W = await play(few, 12, 1); ok(W.every(x => !x[0]), "…with one person right per question no goal is set"); await Promise.all([g, gf, few].map(x => x.close())); }
  /* the mark of the digital voice and the message, with the goal on the plate */
  for (const teams of [false, true]) { const g = await open11({ cfg: { voz: "mucho", teams } }); await g.evaluate(() => { __t.cfg().voz = "off" }); await g.clock.runFor(9000); const r = await g.evaluate(() => { __t.cfg().voz = "off"; const o = {}, box = id => { const e = document.getElementById(id), r = e.getBoundingClientRect(); return e.hidden || !r.width ? null : { x: r.left, y: r.top, r: r.right, b: r.bottom, w: Math.round(r.width) } }; __sp.goal.k = 80; __sp.goal.j = 40; __t.startRound(); __sp.step(); const w0 = box("round").w, b0 = box("round"); __t.cfg().voz = "mucho"; __t.VZ.busy = 0; for (let i = 0; i < 30 && document.getElementById("aiV").hidden; i++) { __t.VZ.busy = 0; __com.say("welcome", null, 4) } o.mark = box("aiV"); o.round = box("round"); o.lvl = box("lvl"); o.w0 = w0; o.up = [Math.abs(o.mark.y - b0.y), Math.abs(o.mark.b - b0.b)]; o.cut = document.getElementById("aiV").scrollWidth > document.getElementById("aiV").clientWidth + 1; return o }); await g.clock.runFor(9000); const r2 = await g.evaluate(() => ({ round: !document.getElementById("round").hidden, mark: !document.getElementById("aiV").hidden }));
    ok(r.mark && !r.round && r.lvl && Math.abs(r.mark.w - r.w0) <= 2 && Math.max(...r.up) <= 1 && r.mark.r <= r.lvl.x && !r.cut && r2.round && !r2.mark, "«🤖 AI voice» stands in the place of the round's number (as wide, as high) while the goal keeps its plate, and goes when the voice stops", { r, r2 });
    const t = await g.evaluate(() => { const c = (n, t) => __t.onEvent({ type: "chat", user: "u" + n, nick: n, text: String(t) }); __sp.goal.k = 41; if (__t.cfg().teams) { __t.onEvent({ type: "chat", user: "uAna", nick: "Ana", text: "México" }); __t.onEvent({ type: "chat", user: "uBo", nick: "Bo", text: "España" }) } c("Ana", __R.q.a); __t.reveal(); return 1 }); await g.clock.runFor(1600); const o = await g.evaluate(() => { const r = id => document.getElementById(id).getBoundingClientRect(), a = r("toast"), b = r("rA"), c = r("qcard"); return { h: document.getElementById("toast").hidden, top: a.top, ans: b.bottom, card: c.bottom, txt: document.getElementById("toast").textContent, l: a.left, rr: a.right } });
    ok(!o.h && o.top > o.card - 2 && /41/.test(o.txt) && o.l >= 0 && o.rr <= 361, "a message during the answer is below the card (it covered the answer), " + (teams ? "with" : "without") + " the countries' bar", o); await g.close(); }
  /* two countries close to each other: the bar between them beats, but not over their numbers (it grew sideways too) */
  { const g = await open11({ cfg: { teams: true } }), r = await g.evaluate(() => { const c = (n, t) => __t.onEvent({ type: "chat", user: "u" + n, nick: n, text: String(t) }); c("Ana", "México"); c("Bo", "España"); for (let i = 0; i < 6; i++) { const L = i % 2 ? ["Ana", "Bo"] : ["Bo", "Ana"]; L.forEach(x => c(x, __R.q.a)); __t.reveal(); __t.startRound() } const bar = document.querySelector("#tbat .rope"), b = [...document.querySelectorAll("#tbat .f b")].slice(0, 2), A = bar.getAnimations(); document.getElementById("tbat").getAnimations().forEach(a => a.cancel()); A.forEach(a => { a.pause(); a.currentTime = 500 }); const R = e => { const x = e.getBoundingClientRect(); return [Math.round(x.left * 10) / 10, Math.round(x.right * 10) / 10] }; return { hot: document.getElementById("tbat").className, n: A.length, bar: R(bar), nums: b.map(e => [e.textContent, ...R(e)]) } });
    ok(/hot/.test(r.hot) && r.n && r.nums[0][2] <= r.bar[0] && r.nums[1][1] >= r.bar[1], "two countries close to each other: the bar beats, never over their points", r); await g.close(); }
  /* the line under the question, the record, the quick way */
  { const g = await open11(), r = await g.evaluate(() => { const o = { rec: [] }, c = (n, t) => __t.onEvent({ type: "chat", user: "u" + n, nick: n, text: String(t) }), rd = (n, s) => { __t.startRound(); __R.t0 = performance.now() - s * 1000; c(n, __R.q.a); __t.reveal() }; __sp.force(""); __t.cfg().spec = false; for (const [n, s] of [["Ana", 6], ["Ana", 5], ["Ana", 7], ["Ana", 4.2], ["Ana", 9], ["Bo", .3]]) { rd(n, s); o.rec.push([__sp.rec().nick, +__sp.rec().s.toFixed(1)]) } o.x = []; for (let i = 0; i < 3; i++) { __t.startRound(); o.x.push(__sp.extra().replace(/<[^>]*>/g, "")); __t.reveal() } return o });
    ok(r.rec[0].join() === "Ana,6" && r.rec[1].join() === "Ana,5" && r.rec[3].join() === "Ana,4.2" && r.rec[5].join() === "Ana,4.2" && r.x.some(x => /Record: Ana 4\.2 s/.test(x)), "⚡ the fastest right answer is the record (not one sent before anybody could read the question)", r);
    const tips = await g.evaluate(() => { const L = []; for (let i = 0; i < 3000; i++) { const q = Rounds.stay(), t = __sp.tip(q); if (t) L.push([q.t, q.a, t]) } for (let i = 0; i < 600; i++) { for (const q of [Rounds.balance(), Rounds.flash(3)]) { const t = __sp.tip(q); if (t) L.push([q.t, q.a, t]) } } return L }), wrong = tips.filter(([t, a, w]) => { const p = (w.includes(": ") ? w.split(": ")[1] : w).split(" = "); return p.length < 2 || !p.every(x => val(x) === val(p[0])) || !(w.match(/\d+/g) || []).includes(String(a)) });
    ok(tips.length > 300 && !wrong.length, "💡 the quick way shown with the answer is right, " + tips.length + " of them", { e: [...new Set(tips.map(x => x[0] + " → " + x[2]))].filter((x, i) => i % 97 === 0).slice(0, 6), wrong: wrong.slice(0, 4) }); await g.close(); }
  /* 🛑 a special round that loses viewers */
  { const g = await open11({ cfg: { tour: 0 } }), r = await g.evaluate(() => { const o = {}, v = x => __t.onEvent({ type: "viewers", count: x, total: 999 }); let n = 0; const one = (k, lose) => { __sp.force(k); __t.startRound(); __R.v0 = 100; __R.s0 = performance.now() - 30000; __sp.ST.v = 100 - lose; __t.reveal(); n++ }; __t.cfg().spec = false; for (let i = 0; i < 8; i++) one("", 10 + i % 3); for (let i = 0; i < 40 && !(__sp.stats().flash || {}).off; i++) { one("flash", 22 + i % 5); one("", 10 + i % 3); one("bal", 9 + i % 4); one("", 11) } __t.cfg().spec = true; __sp.force(""); v(100); for (let i = 0; i < 4; i++) __stRow(); o.s = JSON.parse(localStorage.math_spec); o.ev = __SES.ev.filter(e => e.k === "spec_off"); o.sum = __t.stSummary().split("\n").filter(l => /switched off/.test(l)); const c = {}; for (let i = 0; i < 60; i++) { __R.pz = 1; __t.startRound(); if (__R.q.sp) c[__R.q.sp] = 1; __t.reveal() } o.after = Object.keys(c).sort().join(); return o });
    ok(r.s.flash.off && r.s.flash.n >= 12 && r.s.flash.n <= 16 && r.s.flash.m > 15 && !r.s.bal.off && r.s.bal.m < 3 && r.ev.length === 1 && /Flash sum switched off/.test(r.sum.join()) && r.after === "bal,chain,guess", "🛑 a kind that loses 25 more viewers in 100 per minute is switched off by itself after 12 showings; the others stay", r);
    await g.evaluate(() => { document.getElementById("gear").click(); [...document.querySelectorAll(".tab")].find(t => t.dataset.p === "pStat").click() }); const row = () => g.evaluate(() => [...document.querySelectorAll("#spL .nr")].map(e => e.textContent.replace(/\s+/g, " "))), a = await row(); await g.evaluate(() => document.querySelector('#spL button[data-k="flash"]').click()); const b1 = await row(), s1 = await g.evaluate(() => JSON.parse(localStorage.math_spec)); await g.evaluate(() => document.querySelector('#spL button[data-k="guess"]').click()); const c1 = await row(); await g.evaluate(() => document.getElementById("spZ").click()); const z = await row();
    ok(a.length === 4 && /Flash sum⏸ off \(by itself\)/.test(a[1]) && /\+3\d\.\d ± /.test(a[1]) && /▶ Turn on/.test(a[1]) && /Flash sumonnot measured yet/.test(b1[1]) && !s1.flash.off && /Guess the number⏸ off/.test(c1[0]) && !/by itself/.test(c1[0]) && z.every(x => /not measured yet/.test(x) && !/off/.test(x.replace("Turn off", ""))), "⚙️ › Stats shows what each round did to the viewers and turns it on or off; on again, it is measured from zero", { a, b1: b1[1], c1: c1[0] }); await g.close(); }
  { const g = await open11({ cfg: { tour: 0 } }), r = await g.evaluate(() => { const o = {}, seen = k => (__sp.stats()[k] || {}).n || 0; __t.cfg().spec = false; const one = (k, v, s, pz) => { __sp.force(k); __t.startRound(); __R.v0 = v; __R.s0 = performance.now() - s * 1000; if (pz) __R.pz = 1; __sp.ST.v = v - 5; __t.reveal() }; for (let i = 0; i < 7; i++) one("", 60, 30); one("flash", 12, 30); one("", 60, 30); o.few = seen("flash"); one("flash", 60, 30, 1); one("", 60, 30); o.paused = seen("flash"); one("flash", 60, 120); one("", 60, 30); o.long = seen("flash"); one("flash", 60, 30); one("", 60, 30); o.yes = seen("flash"); return o }); ok(r.few === 0 && r.paused === 0 && r.long === 0 && r.yes === 1, "…not measured with few viewers, after a pause, or when it took very long", r); await g.close(); }
  /* nothing cut, on the sizes the game runs at */
  { const sizes = [[361, 781], [360, 640], [412, 915], [320, 568], [390, 844], [781, 361]], L = await Promise.all(sizes.slice(0, 3).map(s => open11({ w: s[0], h: s[1] })).concat(sizes.slice(3).map(s => open11({ w: s[0], h: s[1] })), [open11({ yt: true }), open11({ cfg: { winter: false } })]));
    const R = await Promise.all(L.map(g => g.evaluate(() => { const bad = [], card = document.getElementById("qcard"), c = () => card.getBoundingClientRect(), chk = what => { const C = c(); for (const id of ["qLab", "qTxt", "qStat", "qAsk"]) { const e = document.getElementById(id), g = document.createRange(); if (e.hidden || !e.textContent) continue; g.selectNodeContents(e); const r = g.getBoundingClientRect(); if (r.left < C.left - 1 || r.right > C.right + 1 || r.top < C.top - 1 || r.bottom > C.bottom + 1) bad.push(what + " " + id + " " + [r.left - C.left, C.right - r.right, r.top - C.top, C.bottom - r.bottom].map(Math.round)) } const q = document.getElementById("qTxt").getBoundingClientRect(), a = document.getElementById("qAsk").getBoundingClientRect(), s = document.getElementById("qStat").getBoundingClientRect(); if (q.bottom > a.top + 2 || s.height && document.getElementById("qStat").textContent && q.bottom > s.top + 3) bad.push(what + " on top of each other " + [q.bottom, s.top, a.top].map(Math.round)) };
        const say = (n, t) => __t.onEvent({ type: "chat", user: n, nick: n, text: String(t) });
        for (const k of ["guess", "flash", "bal", "chain"]) { __R.q.a = 17; __sp.force(k); __t.startRound(); if (k === "guess") { __R.q.a = 2222; __R.q.g.hi = __R.q.g.hi0 = 5000; __R.q.g.ts = []; __t.paintQ(); chk("guess 5000"); say("a", 1111); say("b", 4444); return_ = 0 } say("c", __R.q.a + 1); say("d", __R.q.a); for (const id of ["qStat"]) { } window.__t.paintStat && __t.paintStat(); chk(k); if (k === "flash") { const v = document.getElementById("fV"); v.textContent = "+ 8"; chk("flash + 8") } __t.reveal() }
        __sp.goal.due = true; __sp.SPC.ch = 0; __sp.force(""); __t.cfg().spec = false; __t.TOUR.q = 3; for (let i = 0; i < 3 && !__R.bonus; i++) { __t.startRound(); if (__R.bonus) chk("bonus"); else __t.reveal() } if (!__R.bonus) bad.push("no bonus"); return bad; var return_ })));
    ok(R.every(x => !x.length), "the new cards fit at " + sizes.map(s => s.join("×")).join(", ") + ", in the YouTube layout and without winter: nothing cut, nothing on top of anything", R); await Promise.all(L.map(g => g.close())); }
  }
  ok(!errs11.length, "no errors in the pages of build 295", errs11.slice(0, 5));
  }
  await b.close();
  console.log(fails ? "\n" + fails + " FAILED" : "\nALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2) });
