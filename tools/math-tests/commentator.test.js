/* The live voice's text (app/src/main/assets/commentator.js) in Node: node tools/math-tests/commentator.test.js
   Made-up lives (commentator.sim.js) in both languages and the three settings: every line is well formed, nothing false about
   the sum, the answer is not given away, no gifts or likes asked for, and it does not repeat itself. */
"use strict";
const path = require("path"), C = require(path.join(__dirname, "../../app/src/main/assets/commentator.js")), { live } = require("./commentator.sim.js");
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log("✗ " + m); } else if (process.env.V) console.log("✓ " + m); };
/* 1 · numbers */
ok(C.en(0) === "zero" && C.en(21) === "twenty-one" && C.en(100) === "one hundred" && C.en(115) === "one hundred and fifteen" && C.en(1250) === "one thousand two hundred and fifty" && C.en(3007) === "three thousand and seven" && C.en(-4) === "minus four", "numbers in English");
ok(C.es(1) === "uno" && C.es(16) === "dieciséis" && C.es(31) === "treinta y uno" && C.es(100) === "cien" && C.es(115) === "ciento quince" && C.es(1000) === "mil" && C.es(2021) === "dos mil veintiuno" && C.es(500) === "quinientos", "numbers in Spanish");
ok(C.esN(21) === "veintiún" && C.esN(1) === "un" && C.esN(31) === "treinta y un" && C.esN(101) === "ciento un", "Spanish numbers before a noun");
ok(C.enO(1) === "first" && C.enO(2) === "second" && C.enO(12) === "twelfth" && C.enO(20) === "twentieth" && C.enO(23) === "twenty-third" && C.enO(41) === "forty-first", "ordinals");
{ const s = new Set(), e = new Set(); for (let i = 0; i < 3000; i++) { s.add(C.es(i)); e.add(C.en(i)); } ok(s.size === 3000 && e.size === 3000, "3000 numbers, 3000 different words in each language"); }
/* 2 · names */
const NM = { "𝓛𝓾𝓬𝓲𝓪": "Lucia", "ᴀɴɴᴀ": "Anna", "Иван": "Ivan", "محمد": "Mohamed", "أحمد علي": "Ahmed", "user8392013": "", "🔥🔥🔥": "", "12345": "", "xX_Leo_Xx": "Leo", "carlos.mx": "Carlos", "KEVIN": "Kevin", "María José 🌸": "María José", "Sooooofiaaaa": "Soofiaa", "puta": "", "xkrtzw": "", "The Real Pablo": "Real Pablo", "Ελένη": "Eleni", "łukasz": "Lukasz", "Jean-Pierre": "Jean Pierre", "AnaLuisa": "Ana Luisa", "": "", "abcdefghijklmnopqrstuvwxyz": "" };
for (const k in NM) ok(C.spokenName(k) === NM[k], `name ${JSON.stringify(k)} → ${JSON.stringify(C.spokenName(k))}, expected ${JSON.stringify(NM[k])}`);
ok(C.spokenName(null) === "" && C.spokenName(undefined) === "" && C.spokenName(42) === "", "no name at all");
/* 3 · comments in words: the kind only */
const CH = { "hola": "hi", "Hello from Chile": "hi", "hi guys": "hi", "السلام عليكم": "hi", "привет": "hi", "easy": "easy", "muy fácil": "easy", "too hard": "hard", "صعب": "hard", "is this AI?": "ai", "es un bot": "ai", "how to play": "how", "¿cómo se juega?": "how", "كيف العب": "how", "gracias": "thx", "wow": "wow", "adiós": "bye", "24": "", "hola 24": "", "hilary": "", "history": "", "said": "", "main": "", "viernes": "", "robotica avanzada es lo que estudio en la universidad": "", "": "" };
for (const k in CH) ok(C.chatKind(k) === CH[k], `comment "${k}" → "${C.chatKind(k)}", expected "${CH[k]}"`);
/* 4 · sums: what a mistake comes from, and the quick ways are right (worked out again here) */
const ev = t => { const r = Function('"use strict";return (' + t.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-") + ")")(); return r; };
{ let tips = 0, wrong = [], kinds = {}; const chk = (t, a) => { const q = C.parse(t), p = C.tip(q, a); if (!p) return; tips++; kinds[p.k] = 1; let good; if (p.k === "eleven") good = p.x * 100 + p.z * 10 + p.y === a; else if (p.k === "turn") good = ev(p.t.split(" = ")[0]) === +p.t.split(" = ")[1]; else if (p.k === "count") good = ev(p.t.split(" = ")[0]) === q.A && p.x + p.y === a && p.B + p.x === p.R; else good = Math.abs(ev(p.t) - a) < 1e-9; if (p.k === "tens" && p.x + p.y !== a || p.k === "split" && p.z + p.v !== a || p.k === "subup" && p.y + p.x !== a || p.k === "addup" && p.y - p.x !== a || p.k === "four" && 2 * p.y !== a || p.k === "five" && p.y / 2 !== a || p.k === "quarter" && p.y / 2 !== a || p.k === "fifth" && p.y / 10 !== a || p.k === "nine" && p.y - p.x !== a) good = false; if (!good) wrong.push(t + " → " + p.t); };
  for (let a = 1; a <= 120; a++) for (let b = 1; b <= 120; b++) { chk(`${a} + ${b} = ?`, a + b); if (a > b) chk(`${a} − ${b} = ?`, a - b); if (b <= 30) { chk(`${a} × ${b} = ?`, a * b); chk(`${a * b} ÷ ${b} = ?`, a); } }
  ok(!wrong.length && tips > 15000, `quick ways: ${tips} checked, ${Object.keys(kinds).length} kinds, wrong: ${wrong.slice(0, 3).join(" | ") || "none"}`); }
const MI = [["2 + 3 × 4 = ?", 20, 14, "order"], ["30 − 9 − 8 = ?", 29, 13, "right"], ["10 − 6 + 4 = ?", 0, 8, "right"], ["13 × 0 + 8 = ?", 104, 8, "order"], ["29 + 19 = ?", 38, 48, "carry"], ["6 × 7 = ?", 13, 42, "added"], ["6 × 7 = ?", 48, 42, "table"], ["55 − 23 = ?", 78, 32, "added"], ["90 − 42 = ?", 52, 48, "borrow"], ["7² = ?", 14, 49, "twice"], ["? − 3 = 5", 2, 8, "back"], ["41 + 7 = ?", 47, 48, "one"], ["24 + 11 = ?", 53, 35, "swap"], ["5 + 5 = ?", 10, 10, ""]];
MI.forEach(m => ok(C.mistake(C.parse(m[0]), m[1], m[2]) === m[3], `${m[0]} ${m[1]} → "${C.mistake(C.parse(m[0]), m[1], m[2])}", expected "${m[3]}"`));
for (const t of ["2 + 3 × 4 = ?", "30 − 9 − 8 = ?", "8 ÷ 2 + 6 = ?", "(2 + 3) × 4 = ?"]) { const s = C.steps(C.parse(t)); ok(s && s[1][3] === ev(t.replace(" = ?", "")), "steps of " + t); }
/* facts about numbers: the ones that can be worked out */
{ const P = x => { for (let i = 2; i * i <= x; i++) if (x % i === 0) return false; return x > 1; }; ok(P(97) && !P(91) && !P(51) && !P(57) && [98, 99, 100].every(x => !P(x)), "97 is the biggest prime under 100; 51, 57 and 91 are not prime"); }
for (const l of ["en", "es"]) for (const k in C.LX[l]) if (Array.isArray(C.LX[l][k])) { const a = C.LX[l][k]; ok(a.length && a.every(x => typeof x === "string" && (x.match(/\[/g) || []).length === (x.match(/\]/g) || []).length && (x.match(/\{/g) || []).length === (x.match(/\}/g) || []).length), `${l}.${k}: brackets`); }
ok(Object.keys(C.LX.en).sort().join() === Object.keys(C.LX.es).sort().join(), "both languages have the same subjects: " + Object.keys(C.LX.en).filter(k => !C.LX.es[k]).concat(Object.keys(C.LX.es).filter(k => !C.LX.en[k])));
/* 5 · whole lives */
const norm = t => t.toLowerCase().replace(/[^\p{L}' ]+/gu, " ").trim();
const ASKS = /\b(send|gifts?|like (the|this) (live|stream|video)|tap|follow me|share (this|the)|subscribe|roses?|coins?|envía(n|me)? |regal|dale like|compart|suscr|moneda|sígue)\b/i, HESHE = /\b(he|she|his|her|him|hers|él|ella)\b/i;
const res = {};
for (const lang of ["en", "es"]) for (const mode of ["mucho", "normal", "poco"]) {
  let lines = 0, rep = 0, longs = 0, ill = [], leak = [], talk = 0, T = 0, topics = {}, res4 = 0, g4 = 0, t0 = Date.now(), calls = 0, max = 0, memory = null, kinds = new Set(), fromLast = 0;
  const LIVES = mode === "mucho" ? 14 : 5, Q = 90;
  for (let sd = 1; sd <= LIVES; sd++) {
    const L = live({ questions: Q, viewers: sd % 3 === 0 ? 8 : sd % 3 === 1 ? 60 : 300, lang, mode, seed: sd * 77, memory }), log = L.log; T += Q * 40; const seen = [], last4 = []; const prev = new Set((memory || []).map(norm));
    log.forEach(x => {
      lines++; kinds.add(x.k); talk += x.ms; max = Math.max(max, x.t.length); topics[x.m + ":" + x.k] = (topics[x.m + ":" + x.k] || 0) + 1; const t = x.t, nt = norm(t), w = nt.split(" ");
      if (/undefined|null|NaN|[{}\[\]|<>\d+−×÷=*_#^\u0000]|\.\.|,,| ,|  |\?\.|!\./.test(t) || !/^[¡¿]?\p{Lu}/u.test(t) || !/[.!?]$/.test(t) || (HESHE.test(t)) || ASKS.test(t) || t.length > 190) ill.push(t);
      if (w.length >= 5) { longs++; if (seen.slice(-150).includes(nt)) rep++; if (prev.has(nt)) fromLast++; } seen.push(nt);
      for (let i = 0; i + 4 <= w.length; i++) { const g = w.slice(i, i + 4).join(" "); g4++; if (last4.includes(g)) res4++; last4.push(g); if (last4.length > 300) last4.shift(); }
    }); memory = L.com.memory();
  }
  const S = { lines: lines / LIVES, rep: rep / longs, prev: fromLast / longs, g4: res4 / g4, talk: talk / T / 1000, ms: (Date.now() - t0) / lines, kinds: kinds.size, max }; res[lang + " " + mode] = S;
  ok(!ill.length, `${lang} ${mode}: ${ill.length} badly formed: ${ill.slice(0, 5).join(" ¦ ")}`);
  ok(S.rep < .016, `${lang} ${mode}: sentences of 5+ words said again within 150 lines: ${(100 * S.rep).toFixed(1)} %`);
  ok(mode === "poco" ? S.talk < .2 : mode === "normal" ? S.talk > .12 && S.talk < .36 : S.talk > .2 && S.talk < .5, `${lang} ${mode}: talks ${(100 * S.talk).toFixed(0)} % of the time`);
  const R = Object.keys(topics).filter(k => k.startsWith("result:")), tot = R.reduce((a, k) => a + topics[k], 0), top = Math.max(...R.map(k => topics[k])); ok(top / tot < .24 && R.length > 12, `${lang} ${mode}: after the answer it speaks of ${R.length} subjects, the commonest ${(100 * top / tot).toFixed(0)} % of the time`);
}
console.table(Object.fromEntries(Object.entries(res).map(([k, s]) => [k, { "lines a live (90 q)": Math.round(s.lines), "said again %": +(100 * s.rep).toFixed(2), "as in the live before %": +(100 * s.prev).toFixed(1), "4 words again %": +(100 * s.g4).toFixed(1), "talking %": Math.round(100 * s.talk), subjects: s.kinds, "ms a line": +s.ms.toFixed(2), longest: s.max }])));
/* the answer is never given before the end: while a question is open the word for it may not be heard, unless it is in the question
   itself, a clock or a count (left out for the answer) */
{ let leaks = []; for (const lang of ["en", "es"]) for (let sd = 1; sd <= 12; sd++) { let q = null; const L = live({ questions: 60, viewers: 40, lang, mode: "mucho", seed: sd * 13, onQ: 1 }); L.log.forEach(x => { if (x.a === undefined || x.m === "result" || x.m === "champ" || x.m === "sum" || x.m === "tour") return; const w = lang === "es" ? C.es(x.a) : C.en(x.a); if (x.m === "wrong" && new RegExp("(^|[^\\p{L}-])" + w + "([^\\p{L}-]|$)", "iu").test(x.t)) leaks.push(x.q + " " + x.t); }); } ok(!leaks.length, "the answer is not given away with a wrong one: " + leaks.slice(0, 3).join(" ¦ ")); }
/* while a question is open a count says what it counts: a bare "twenty" could be taken for the answer */
{ const N = new Set(), U = /^(seconds?|more|points?|people|of|right|have|missed|answers?|segundos?|puntos|personas?|aciertos?|respuestas?|bien|mal|goes|is|just)$/, J = /^(and|y|point|coma)$/; for (let i = 2; i < 200; i++) [C.en(i), C.es(i), C.esN(i)].forEach(w => /\s/.test(w) || N.add(w)); let bare = [];
  for (const lang of ["en", "es"]) for (let sd = 1; sd <= 10; sd++) live({ questions: 60, viewers: 120, lang, mode: "mucho", seed: sd * 29 }).log.forEach(x => { if (!/^(count|half|ten|five)$/.test(x.m)) return; const w = x.t.toLowerCase().split(/[^\p{L}-]+/u).filter(Boolean); w.forEach((k, i) => { const nx = w[i + 1] || ""; if (!N.has(k) || N.has(nx) || J.test(nx) || U.test(nx) || x.m === "ten" && /^(ten|diez)$/.test(k) || x.m === "five" && /^(five|cinco)$/.test(k) || /^(number|número)$/.test(w[i - 1])) return; bare.push(x.m + ": " + x.t); }); }); ok(!bare.length, "counts say what they count: " + [...new Set(bare)].slice(0, 8).join(" ¦ ")); }
{ const c = new C.Commentator({ lang: "en", mode: "mucho", now: () => 0 }); ok(["en", "es"].every(l => [.1, .4, .97, 1, 1.02, 1.96, 2].every(x => !/(one seconds|uno? segundos|zero|cero)\b/.test(C.secs(x, l, false, Math.random))) ) && C.secs(.4, "en") === "under a second" && C.secs(.4, "es") === "menos de un segundo" && C.secs(1, "es", true) === "un segundo", "times of a second and less"); let fast = 0; for (let i = 0; i < 80; i++) { c.question({ n: i + 1, t: i + " + 2 = ?", a: i + 2, dur: 30, left: 4e5, bossIn: 5 }); c.right({ id: "Ana", nick: "Ana" }, .2); const x = c.say("first", { left: 29, mult: 1 }); if (x && /second/.test(x.t) && !/twenty-nine/i.test(x.t)) fast++; } ok(!fast, "an answer in no time (the clock was moved) is not called fast"); }
{ let n = 0, R = 0; for (let i = 0; i < 40; i++) { const c = new C.Commentator({ lang: "en", mode: "mucho", now: () => 1000 * i }); c.spoken(59000); c.question({ n: 3, t: "2 + 2 = ?", a: 4, dur: 15, left: 4e5, bossIn: 5 }); c.right({ id: "Ana", nick: "Ana" }, 4); c.result({ who: 5, board: [{ id: "Ana", nick: "Ana", pts: 10, run: 1, ok: 1 }], people: [] }); R++; if (c.say("result", {})) n++; } ok(n >= 34, `even when it has talked too much it gives the answer: ${n} of ${R}`); }
/* 6 · it knows what happened: small scripted scenes, each played 60 times from the start (how often the line comes) */
{ const mk = () => new C.Commentator({ lang: "en", mode: "mucho", now: () => 0 }), b = L => L.map(x => ({ id: x[0], nick: x[0], pts: x[1], run: x[2] || 0, ok: 1 })), Q = (c, n, t, a) => c.question({ n, t, a, dur: 30, left: 4e5, bossIn: 5 }), W = id => ({ id, nick: id });
  const scene = (what, min, re, play) => { let hit = 0, got = {}; for (let i = 0; i < 60; i++) { const x = play(mk()), t = x ? x.t : "(silence)"; if (re.test(t)) hit++; got[t] = 1; } ok(hit >= min * 60, `${what}: ${hit} of 60 · e.g. ${Object.keys(got).slice(0, 3).join(" ¦ ")}`); };
  const order = c => { Q(c, 6, "2 + 3 × 4 = ?", 14); for (let i = 0; i < 6; i++) c.wrong(W("W" + i), 20); return c; };
  scene("many say 20 to 2 + 3 × 4", .8, /twenty.*(order|signs|times comes before)/i, c => order(c).say("wrong", { min: 4 }));
  scene("…and the steps come with the answer", .15, /three times four is twelve\. two plus twelve is fourteen|plus before times|adding first/i, c => { order(c); c.right(W("Ana"), 5); c.result({ who: 7, board: b([["Ana", 10]]), people: [] }); return c.say("result", {}); });
  scene("a new leader is named", .4, /Leo/, c => { Q(c, 1, "2 + 2 = ?", 4); c.right(W("Ana"), 5); c.result({ who: 9, board: b([["Ana", 10], ["Leo", 6]]), people: [] }); Q(c, 2, "3 + 2 = ?", 5); c.right(W("Leo"), 3); c.result({ who: 9, board: b([["Leo", 16], ["Ana", 10]]), people: [] }); return c.say("result", {}); });
  const three = c => { for (let i = 1; i < 4; i++) { Q(c, i, `${i} + 2 = ?`, i + 2); c.right(W("Ana"), 5); c.result({ who: 9, board: b([["Ana", 10 * i, i]]), people: [] }); } Q(c, 4, "5 + 2 = ?", 7); return c; };
  scene("first three times in a row: who can be quicker?", .4, /Ana/, c => three(c).say("ask", {}));
  scene("…and the fourth time it says so", .6, /four|fourth/i, c => { three(c).right(W("Ana"), 6); return c.say("first", { left: 20, mult: 1 }); });
  scene("right after a wrong one: it remembers", .5, /missed the last|wrong to first|eight a minute ago/i, c => { Q(c, 7, "5 + 2 = ?", 7); c.wrong(W("Bo"), 8); c.result({ who: 3, board: [], people: [] }); Q(c, 8, "5 + 4 = ?", 9); c.right(W("Bo"), 7); return c.say("first", { left: 20, mult: 1 }); });
  scene("asked whether it is an AI, it says yes", .9, /A\.I\./, c => c.say("chat", { nick: "Ana", kind: "ai" }));
  scene("nobody was right: it says so", .5, /nobody|not one|all of you|no winners/i, c => { Q(c, 9, "5 + 4 = ?", 9); c.result({ who: 0, board: [], people: [] }); return c.say("result", {}); });
  const c = mk(); Q(c, 9, "5 + 4 = ?", 9); ok(c.say("first", { left: 10, mult: 1 }) === null, "nobody was right yet: silence"); ok(c.say("nothing", {}) === null, "an unknown moment: silence"); }
console.log(bad ? `${bad} of ${n} failed` : `all ${n} checks passed`); process.exit(bad ? 1 : 0);
