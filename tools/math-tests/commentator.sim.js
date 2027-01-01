/* A made-up live for the commentator: viewers of different skill and speed answer questions of the kinds the game asks,
   points, special rounds (rounds.js) and the shared goal as in math.html. Used by commentator.test.js; run alone it prints what the voice would say:
   node tools/math-tests/commentator.sim.js [questions] [viewers] [en|es] [mucho|normal|poco] [seed] */
"use strict";
const path = require("path"), A = path.join(__dirname, "../../app/src/main/assets/"), C = require(A + "commentator.js"), RD = require(A + "rounds.js");
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const NAMES = ["Lucía", "omar_77", "𝓥𝓪𝓵𝓮𝓷𝓽𝓲𝓷𝓪", "Sara", "carlos.mx", "Camila 🌸", "Pablo", "Aisha", "محمد", "María José", "Mateo", "Diego", "Иван", "nguyen", "KEVIN", "xX_Leo_Xx", "ᴀɴɴᴀ", "user8392013", "🔥🔥🔥", "Thiago", "Bruna Silva", "Jean-Pierre", "Kwame", "Yuki", "Liam", "Noah", "Emma", "Zoé", "Ravi", "Chloe", "Hugo", "Inés", "Tomás", "Renata", "Gael", "Bruno", "Elif", "Olga", "Piotr", "Katya", "Santi", "Abril", "Dani", "Rafa", "Nico", "Julieta", "Ximena", "Andrés", "Felipe", "Iker"];
const CC = [["MX", "Mexico", "México"], ["ES", "Spain", "España"], ["AR", "Argentina", "Argentina"], ["CO", "Colombia", "Colombia"], ["PH", "the Philippines", "Filipinas"], ["EG", "Egypt", "Egipto"]];
function questions(r) {
  const ri = (a, b) => a + Math.floor(r() * (b - a + 1)), M = [
    () => { const a = ri(3, 49), b = ri(2, 39); return [`${a} + ${b} = ?`, a + b]; }, () => { const a = ri(20, 99), b = ri(3, a - 4); return [`${a} − ${b} = ?`, a - b]; },
    () => { const a = ri(2, 12), b = ri(2, 9); return [`${a} × ${b} = ?`, a * b]; }, () => { const b = ri(2, 9), c = ri(2, 12); return [`${b * c} ÷ ${b} = ?`, c]; },
    () => { const a = ri(2, 15), b = ri(3, 20); return [`? + ${a} = ${a + b}`, b]; }, () => { const a = ri(10, 40), x = ri(5, 30); return [`${a} + ? = ${a + x}`, x]; }, () => { const a = ri(3, 12); return [`? × 3 = ${3 * a}`, a]; },
    () => { const a = ri(10, 20), b = ri(2, 9), c = ri(2, 9); return [`${a} − ${b} + ${c} = ?`, a - b + c]; }, () => { const a = ri(2, 9), b = ri(2, 5), c = ri(1, 9); return [`${a} × ${b} + ${c} = ?`, a * b + c]; },
    () => { const a = ri(2, 9), b = ri(2, 5), c = ri(2, 6); return [`${a} + ${b} × ${c} = ?`, a + b * c]; }, () => { const a = ri(3, 12); return [`${a}² = ?`, a * a]; }, () => { const a = ri(20, 40), b = ri(2, 9), c = ri(2, 9); return [`${a} − ${b} − ${c} = ?`, a - b - c]; }];
  return () => M[ri(0, M.length - 1)]();
}
function live(o) {
  const r = rng(o.seed || 1), ri = (a, b) => a + Math.floor(r() * (b - a + 1)), makeQ = questions(r); let clock = 1.8e12;
  const com = new C.Commentator({ lang: o.lang || "en", mode: o.mode || "mucho", random: r, now: () => clock }); if (o.memory) com.remember(o.memory);
  const people = []; for (let i = 0; i < (o.viewers || 60); i++) people.push({ id: "p" + i, nick: NAMES[i % NAMES.length] + (i >= NAMES.length ? " " + String.fromCharCode(65 + i % 26) : ""), skill: .68 + .31 * r(), speed: Math.exp(1.55 + .55 * r() + (r() < .12 ? -.35 : 0)), on: r() < .6, pts: 0, ok: 0, run: 0, last: 0, tot: r() < .3 ? ri(1, 60) : 0, lives: r() < .2 ? ri(1, 9) : 0, cc: r() < .45 ? ri(0, CC.length - 1) : -1 });
  const log = []; let busy = 0, lastWin = "", tour = 1, tq = 0;
  /* the special rounds as the page asks them (3rd and 7th of every ten, the chain three in a row) and the goal everybody shares */
  RD.random(r); const bag = { bag: [], last: "" }, goal = { k: 0, j: 0, due: false }; let link = 0, was = 0;
  const next = (boss, fin, bonus) => { let c = null; if (boss || fin || bonus || o.plain) link = 0; else if (link) { c = RD.chain(was, link + 1, 3); link = c && link < 2 ? link + 1 : 0; }
    else if ((n % 10 === 3 || n % 10 === 7) && tq > 2) { const k = RD.nextSpecial(bag, {}, RD.canChain(was) && tq < 12); c = k === "guess" ? RD.guess(people.filter(p => p.on).length * .75) : k === "flash" ? RD.flash(3) : k === "bal" ? RD.balance() : k === "chain" ? RD.chain(was, 1, 3) : null; if (k === "chain" && c) link = 1; }
    if (c) return c; const [t, a] = makeQ(); return { t, a }; };
  const say = (m, c, at, must) => { const t = clock; clock += at * 1000; if (!must && clock < busy + 500) { clock = t; return; } const L = com.say(m, c); if (L) { const g = com.state.q && com.state.q.g; log.push({ q: n, at, m, t: L.t, k: L.k, ms: L.ms, a: com.state.q ? com.state.q.a : undefined, sp: com.state.q ? com.state.q.sp : "", over: !!(com.state.q && com.state.q.over), g: g && { lo: g.lo, hi: g.hi, n: g.n, at: g.at }, c }); com.spoken(L.ms); busy = clock + L.ms; } clock = t; };
  let n = 0; const ix = com.lang() === "es" ? 2 : 1;
  const teams = () => { const T = {}; people.forEach(p => { if (p.cc >= 0 && p.pts) { const k = CC[p.cc]; (T[k[0]] = T[k[0]] || { cc: k[0], name: k[ix], pts: 0, n: 0 }).pts += p.pts; } }); return Object.values(T).sort((a, b) => b.pts - a.pts); };
  say("call", {}, 0, true); clock += 6000;
  for (n = 1; n <= o.questions; n++) {
    tq++; const fin = tq === 15, boss = !fin && n % 10 === 0, bonus = goal.due && !fin && !boss && !link && tq > 1, mult = fin ? 3 : boss || bonus ? 2 : 1, Q0 = next(boss, fin, bonus), { t, a } = Q0, sp = Q0.sp || "", dur = 30 + (boss || sp === "guess" ? 10 : 0); if (bonus) goal.due = false; was = a;
    people.forEach(p => { if (r() < .06) p.on = !p.on; });
    com.viewers(Math.round(people.filter(p => p.on).length * 2.2)); com.question({ n, t, a, boss, final: fin, dur, left: (15 - tq) * 42000, bossIn: 10 - n % 10, viewers: 100, sp, chain: Q0.ch || 0, chainOf: Q0.chN || 0, hi: Q0.g ? Q0.g.hi : 0, parts: Q0.fl ? Q0.fl.length : 0, bonus, goal: goal.k ? { k: goal.k, j: goal.j } : null });
    say("ask", {}, .3);
    const q = C.parse(t), E = []; if (sp !== "guess") people.forEach(p => { if (!p.on || r() > .75) return; let at = p.speed * (.7 + .9 * r()) * (q.k === "order" || q.k === "two" ? 1.25 : 1); const good = r() < p.skill * (q.k === "order" ? .8 : 1);
      if (!good) { const st = C.steps(q); let w = a + ri(1, 9) * (r() < .5 ? -1 : 1); if (q.k === "two" && r() < .6) w = q.o === "−" || q.o === "+" ? (q.o === "−" ? q.A - (q.p === "+" ? q.B + q.C : q.B - q.C) : w) : w; if (q.k === "order" && r() < .7) w = (q.o === "+" ? q.A + q.B : q.A - q.B) * q.C; if (q.k === "add" && r() < .4) w = a - 10; E.push([at, p, w]); if (r() < .4) E.push([at + 4 + 4 * r(), p, a]); } else E.push([at, p, a]); });
    E.sort((x, y) => x[0] - y[0]); const hits = [], who = new Set(); let half = false, ten = false, five = false, wr = false;
    const beat = at => { if (!half && at > dur / 2) { half = true; say("half", { left: Math.round(dur / 2) }, dur / 2); } if (!ten && at > dur - 10) { ten = true; say("ten", {}, dur - 10); } if (!five && at > dur - 5) { five = true; say("five", {}, dur - 5); } };
    /* the secret number: everybody guesses between the limits seen 6 s ago, some again and again, until 12 s after the first right guess */
    let end = dur; if (sp === "guess") { people.forEach(p => { if (!p.on || r() > .75) return; let at = 7.5 + Math.pow(r(), 1.4) * 14; while (at < dur) { E.push([at, p, 0]); if (r() > .6) break; at += 4 + 8 * r(); } }); E.sort((x, y) => x[0] - y[0]); }
    const H = [[0, 1, Q0.g ? Q0.g.hi : 0]];
    for (let [at, p, x] of E) { if (at > end) break; beat(at); if (sp === "guess") { if (hits.some(h => h.p === p)) continue; let i = 0; while (i + 1 < H.length && H[i + 1][0] <= at - 6) i++; x = H[i][1] + 1 + Math.floor(r() * Math.max(1, H[i][2] - H[i][1] - 1)); who.add(p.id);
        if (x !== a) { RD.narrow(Q0, x); com.guess({ id: p.id, nick: p.nick }, x, Q0.g.lo, Q0.g.hi); if (Q0.g.moved) { H.push([at, Q0.g.lo, Q0.g.hi]); if (!hits.length) say("narrow", null, at); } continue; } if (!hits.length) end = at + 12; }
      who.add(p.id); if (x === a) { if (hits.some(h => h.p === p)) continue; com.right({ id: p.id, nick: p.nick }, at); hits.push({ p, at }); const left = Math.round(end - at); if (hits.length === 1) say("first", { left, mult, isNew: !p.tot, back: p.tot >= 5 && !p.ok, team: p.cc >= 0 ? CC[p.cc][ix] : "" }, at, true); else if ([5, 10, 20, 50].includes(hits.length)) say("count", { left, at }, at); }
      else { com.wrong({ id: p.id, nick: p.nick }, x); if (!wr && com.state.q.topN >= 4) { wr = true; say("wrong", { min: 4 }, at); } } }
    beat(dur + 1);
    const ansPart = r() < .8 ? com.answer() : "", extra = [];
    hits.forEach((h, i) => { const p = h.p, g = (i < 3 ? [10, 6, 4][i] : 2) * mult + (i === 0 && lastWin === p.id ? 2 * mult : 0); p.run = p.last === n - 1 ? p.run + 1 : 1; p.last = n; p.pts += g + (p.run >= 3 ? 1 : 0); p.ok++; const isNew = !p.tot, back = p.ok === 1 && p.tot >= 5; p.tot++; const L = [3, 11, 24, 42, 64, 90, 121, 156, 195].indexOf(p.tot) + 2; if (isNew || back || L > 1) extra.push({ id: p.id, isNew, back: back && p.lives < 3, lives: back && p.lives >= 3 ? p.lives : 0, level: L > 1 ? L : 0, rank: L === 5 || L === 10 }); });
    lastWin = hits.length ? hits[0].p.id : ""; com.teams(teams());
    com.result({ who: who.size, board: people.filter(p => p.pts > 0).sort((x, y) => y.pts - x.pts).map(p => ({ id: p.id, nick: p.nick, pts: p.pts, run: p.run, ok: p.ok })), people: extra, firstTeams: hits.slice(0, 5).map(h => h.p.cc >= 0 ? CC[h.p.cc][ix] : "") });
    say("result", { answer: ansPart }, dur, true);
    /* the goal: set after the third question of a tournament, from how many get it right, and reached by everybody together */
    goal.j += hits.length; if (goal.k && goal.j >= goal.k) { const k = goal.k; goal.k = 0; goal.due = true; say("goal", { k }, dur + 4, true); } else if (!goal.k && !goal.due && tq >= 3 && goal.j / tq >= 2 && tq < 10 && !o.plain) { goal.k = Math.max(goal.j + 5, Math.round((goal.j + goal.j / tq * (14 - tq) * .75) / 5) * 5); say("goal", { k: goal.k, set: 1 }, dur + 5); }
    clock += (dur + 10) * 1000;
    if (r() < .12) { const w = ["hola", "easy", "how to play", "too hard", "gracias", "wow", "is this ai?"][ri(0, 6)], k = C.chatKind(w); say("chat", { nick: NAMES[ri(0, NAMES.length - 1)], kind: k }, 0); }
    if (r() < .07) say("follow", { nick: NAMES[ri(0, NAMES.length - 1)] }, 0); if (r() < .05) say("gift", { nick: NAMES[ri(0, NAMES.length - 1)] }, 0, true);
    if (fin) { const B = people.filter(p => p.pts > 0).sort((x, y) => y.pts - x.pts), c = B[0]; say("champ", c ? { id: c.id, nick: c.nick, pts: c.pts, gap: B[1] ? c.pts - B[1].pts : 0, titles: c.titles = (c.titles || 0) + 1 } : {}, 1, true); clock += 8000; say("sum", { ten: true }, 0, true); clock += 12000; people.forEach(p => { p.pts = 0; p.run = 0; p.last = 0; }); tour++; tq = 0; goal.k = goal.j = 0; com.tournament(tour); say("tour", { n: tour, champ: c && c.nick }, 0, true); clock += 3000; }
  }
  return { log, com };
}
module.exports = { live, rng, NAMES };
if (require.main === module) { const a = process.argv.slice(2), L = live({ questions: +a[0] || 30, viewers: +a[1] || 60, lang: a[2] || "en", mode: a[3] || "mucho", seed: +a[4] || 7 }); let q = -1; L.log.forEach(x => { if (x.q !== q) { q = x.q; console.log("— " + q); } console.log("   " + (x.m + " ".repeat(8)).slice(0, 7) + (x.k + " ".repeat(9)).slice(0, 9) + x.t); }); }
