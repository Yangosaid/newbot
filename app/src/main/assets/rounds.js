/* Math Battle LIVE · what to ask (build 295). Only the questions: no screen, no sound. math.html shows them; the checks are in
   tools/math-tests/rounds.test.js, which works every answer out again on its own.

   1 · STAY: the plain questions, drawn by how well each form kept the viewers. Measured on 2,173 questions of 53 lives (21 Dec
   2026 – 1 Jan 2027): of 100 viewers, how many more (+) or fewer (−) left per minute than with a plain "a + b", while the
   question was open and, second number, during the question after it. * = clearly more than chance.
     a × b + c, a ÷ b + c   −4.0* −1.1     a − b − c      −2.9 −4.1*     a + ? = b     −2.7*  0.0     a + b        0     0
     a + b × c (order)      −2.5  −0.8     a + b + c      −2.7* −1.0     ? × a = b     −1.9  −3.1     a − b       +3.0* −0.5
     a − b + c              −1.3  −1.3     a + b − c      +1.4 −2.6      a × b         −1.5  +0.6     a − ? = b   +1.7  +2.7
                                                                         a ÷ b         −2.2  +2.0
   and everything that has to be decoded first (sequences, fruit equations, figures, dice, %, four numbers): +8.3* +5.1*.
   These are differences seen in past lives, not a proof: so the weights follow them only part of the way.

   2 · The special rounds, one in five questions: 🔎 higher or lower (the limits close in on a secret number),
   ⚡ flash sum, ⚖️ balance, 🔗 chain (three questions, each starting from the last answer). They are new, so nobody knows yet
   whether they keep viewers: brake() compares each kind with the other questions of the same lives and switches off a kind that
   clearly loses them. */
(function (root) {
"use strict";
var RND = Math.random;
function ri(a, b) { return a + Math.floor(RND() * (b - a + 1)); }
function pick(a) { return a[Math.floor(RND() * a.length)]; }
/* k: what "already asked" goes by. The text itself, so that a flash sum does not come back as a plain one soon after */
function q(t, a, k, lv) { return { t: t, a: a, lv: lv || 1, k: k || t, h: "" }; }

/* [weight, group, maker]. group: s = a quick one (after a hard question or a special round comes one of these),
   b = also for the boss (×2), f = also for the final (×3, no trap: it crowns the champion, so it asks for speed) */
var STAY = [
  /* two steps */
  [3, "bf", function () { var a = ri(2, 9), b = ri(2, 6), c = ri(1, 9); return q(a + " × " + b + " + " + c + " = ?", a * b + c); }],
  [1.5, "bf", function () { var a = ri(2, 9), b = ri(2, 6), c = ri(1, Math.min(9, a * b - 1)); return q(a + " × " + b + " − " + c + " = ?", a * b - c); }],
  [1.1, "bf", function () { var b = ri(2, 9), r = ri(2, 9), c = ri(1, 9); return q(b * r + " ÷ " + b + " + " + c + " = ?", r + c); }],
  [2, "", function () { var a = ri(20, 40), b = ri(2, 9), c = ri(2, 9); return q(a + " − " + b + " − " + c + " = ?", a - b - c); }],
  [2.5, "sf", function () { var a = ri(2, 9), b = ri(2, 9), c = ri(2, 9); return q(a + " + " + b + " + " + c + " = ?", a + b + c); }],
  [.7, "", function () { var a = ri(10, 20), b = ri(2, 9), c = ri(2, 9); return q(a + " − " + b + " + " + c + " = ?", a - b + c); }],
  [.8, "", function () { var a = ri(3, 9), b = ri(2, 9); return q("10 − " + a + " + " + b + " = ?", 10 - a + b); }],
  [.7, "", function () { var a = ri(5, 15), b = ri(5, 15), c = ri(2, 9); return q(a + " + " + b + " − " + c + " = ?", a + b - c); }],
  /* the order of the signs matters: many say (a + b) × c, and the chat argues */
  [1.3, "b", function () { var a = ri(2, 12), b = ri(2, 6), c = ri(2, 5); return q(a + " + " + b + " × " + c + " = ?", a + b * c); }],
  [.7, "b", function () { var b = ri(2, 6), c = ri(2, 5), a = ri(b * c + 1, 40); return q(a + " − " + b + " × " + c + " = ?", a - b * c); }],
  [.7, "b", function () { var a = ri(2, 9); return q(a + " + " + a + " × " + a + " = ?", a + a * a); }],
  [.5, "", function () { var a = ri(3, 30), b = ri(2, 9); return q(a + " × 0 + " + b + " = ?", b); }],
  /* the missing number */
  [2.2, "s", function () { var a = ri(3, 20), x = ri(3, 15); return q(a + " + ? = " + (a + x), x); }],
  [1.2, "s", function () { var a = ri(2, 15), x = ri(3, 18); return q("? + " + a + " = " + (a + x), x); }],
  [.8, "s", function () { var a = ri(2, 18) * 5; return q(a + " + ? = 100", 100 - a); }],
  [1.6, "s", function () { var a = ri(2, 5), x = ri(3, 12); return q("? × " + a + " = " + a * x, x); }],
  [.9, "s", function () { var a = ri(3, 9), x = ri(3, 9); return q(a + " × ? = " + a * x, x); }],
  [.3, "", function () { var a = ri(12, 30), x = ri(3, a - 3); return q(a + " − ? = " + (a - x), x); }],
  /* one step */
  [1.2, "s", function () { var a = ri(3, 9), b = ri(3, 9); return q(a + " × " + b + " = ?", a * b); }],
  [.5, "", function () { var a = ri(11, 25), b = pick([5, 11, 10, 4]); return q(a + " × " + b + " = ?", a * b); }],
  [1.3, "s", function () { var b = ri(2, 9), r = ri(3, 12); return q(b * r + " ÷ " + b + " = ?", r); }],
  [.9, "s", function () { var a = ri(5, 29), b = ri(5, 19); return q(a + " + " + b + " = ?", a + b); }],
  [.6, "", function () { var a = ri(15, 59), b = ri(11, 39); return q(a + " + " + b + " = ?", a + b); }],
  [.5, "", function () { var a = ri(20, 50), b = ri(5, 19); return q(a + " − " + b + " = ?", a - b); }]
];
/* o.soft: a quick one · o.boss · o.final */
function stay(o) {
  o = o || {}; var g = o.final ? "f" : o.boss ? "b" : o.soft ? "s" : "", L = STAY.filter(function (x) { return !g || x[1].indexOf(g) >= 0; }), s = 0, r;
  L.forEach(function (x) { s += x[0]; }); r = RND() * s; for (var i = 0; i < L.length; i++) { r -= L[i][0]; if (r < 0) return L[i][2](); } return L[L.length - 1][2]();
}

/* ---------- the special rounds ---------- */
/* ⚖️ 8 + 5 = ? + 4: the same on both sides. Many say 13, the left side alone */
function balance() {
  for (var i = 0; i < 99; i++) {
    var m = ri(0, 2), a, b, c, s;
    if (m < 2) { a = ri(3, 12); b = ri(3, 12); s = a + b; } else { a = ri(12, 25); b = ri(2, 9); s = a - b; }
    c = ri(2, 9); if (c === a || c === b || s - c < 2 || s - c === a || s - c === b || s - c === c) continue;
    var l = a + (m < 2 ? " + " : " − ") + b, r = q(l + " = " + (ri(0, 1) ? "? + " + c : c + " + ?"), s - c, "bal" + a + "," + b + "," + c + "," + m, 9);
    r.sp = "bal"; r.bal = { l: l, s: s, c: c }; r.lab = "⚖️ The same on both sides · Lo mismo en los dos lados"; return r;
  }
}
/* ⚡ the numbers come one after the other, again and again; n of them */
function flash(n) {
  var L = [], s = 0; while (L.length < n) { var x = ri(2, 9); if (x === L[L.length - 1]) continue; L.push(x); s += x; }
  var r = q(L.join(" + ") + " = ?", s, "", 9); r.sp = "flash"; r.fl = L; r.lab = "⚡ Add the numbers · Suma los números"; return r;
}
/* 🔗 from the last answer. i = which link, n = how many */
function chain(from, i, n) {
  for (var z = 0; z < 99; z++) {
    var m = pick(["+", "+", "−", "×", "×+", "÷", "++"]), b = ri(3, 12), c = ri(1, 9), t, a;
    if (m === "+") { t = from + " + " + b; a = from + b; }
    else if (m === "−") { b = ri(2, 9); t = from + " − " + b; a = from - b; }
    else if (m === "×") { b = ri(2, 5); t = from + " × " + b; a = from * b; }
    else if (m === "×+") { b = ri(2, 3); t = from + " × " + b + " + " + c; a = from * b + c; }
    else if (m === "÷") { b = pick([2, 3, 4, 5]); t = from + " ÷ " + b; a = from / b; if (a !== Math.round(a)) continue; }
    else { b = ri(2, 9); c = ri(2, 9); t = from + " + " + b + " + " + c; a = from + b + c; }
    if (a < 3 || a > 60 || a === from) continue;
    var r = q(t + " = ?", a, "", 9); r.sp = "chain"; r.ch = i; r.chN = n; r.lab = "🔗 " + i + "/" + n + " From the last answer · Sigue desde la última"; return r;
  }
  return null;
}
function canChain(a) { return a >= 3 && a <= 40 && a === Math.round(a); }
/* 🔎 a secret number between 1 and a limit that fits the crowd. Build 297: the limits also close in by themselves, in steps, until
   only the number is left between them, so nobody has to go without it; who finds it earlier has the first places. In the first
   two lives with this round (1 January 2027) only the guesses moved the limits: 4 of 32 people found the number within 21 s and
   1 of 52 within 35 s, and 24 guesses came during the next question. tools/math-tests/rounds.sim.js plays both ways */
var LIMIT = [[8, 20], [25, 30], [70, 50], [200, 100], [700, 200], [Infinity, 500]];
function limitFor(players) { for (var i = 0; i < LIMIT.length; i++) if ((players || 0) < LIMIT[i][0]) return LIMIT[i][1]; return 100; }
/* when the limits move by themselves, in seconds from the start of a question of `secs` seconds: the first after 5 s, the last 13 s
   before the end (the live is about 5 s late, and people need a moment to read and write) */
function steps(secs) { var z = Math.max(8, secs - 13), f = Math.min(5, z / 3), n = Math.max(2, Math.round((z - f) / 3)), L = []; for (var i = 0; i <= n; i++) L.push(+(f + (z - f) * i / n).toFixed(2)); return L; }
/* one step: the room on each side of the number shrinks by the same share every time, a little more or less (so the number is not
   always in the middle); left = the steps still to come, this one included; with the last one only the number is left */
function closeIn(r, left) {
  var g = r.g, lo = g.lo, hi = g.hi, d = function (x) { return left <= 1 ? 1 : Math.max(1, Math.min(x, Math.round(Math.pow(x, (left - 1) / left * (.88 + .24 * RND()))))); };
  g.lo = r.a - d(r.a - lo); g.hi = r.a + d(hi - r.a); g.moved = g.lo !== lo || g.hi !== hi; if (g.moved) r.t = g.lo + " < ? < " + g.hi; return g.moved;
}
function guess(players) {
  var hi = limitFor(players), a = ri(Math.ceil(hi * .1), Math.floor(hi * .9)), r = q("1 < ? < " + hi, a, "gs" + hi + "," + a, 9);
  r.sp = "guess"; r.g = { lo: 1, hi: hi, hi0: hi, n: 0, out: 0, k: 0, ts: [] }; r.lab = "🔎 Guess the number · Adivina el número"; return r;
}
/* a guess: closes the limits in. → "up" (the secret number is higher) or "dn" (lower); g.moved says whether the limits changed */
function narrow(r, x) {
  var g = r.g; g.n++; g.moved = false; if (x === r.a) return "hit"; if (x <= g.lo || x >= g.hi) g.out++;
  if (x < r.a) { if (x > g.lo) { g.lo = x; g.moved = true; } } else if (x < g.hi) { g.hi = x; g.moved = true; }
  if (g.moved) r.t = g.lo + " < ? < " + g.hi; return x < r.a ? "up" : "dn";
}

var SP = ["guess", "flash", "bal", "chain"];
/* which special comes next: each kind once before any comes again, in a new order every time, never the same twice running.
   off = the kinds switched off; st keeps the order (kept by the page). While the chain cannot start (the last answer is too big,
   the final is near) it keeps its turn and the others go on */
function nextSpecial(st, off, chainOK) {
  var ok = SP.filter(function (k) { return !off[k]; }), can = ok.filter(function (k) { return k !== "chain" || chainOK; }); if (!can.length) return "";
  st.bag = (st.bag || []).filter(function (k) { return !off[k]; });
  if (!st.bag.some(function (k) { return can.indexOf(k) >= 0; })) { var more = ok.filter(function (k) { return st.bag.indexOf(k) < 0; }); for (var i = more.length - 1; i > 0; i--) { var j = ri(0, i), x = more[i]; more[i] = more[j]; more[j] = x; } st.bag = st.bag.concat(more); }
  for (var t = 0; t < 2; t++) for (var n = 0; n < st.bag.length; n++) if (can.indexOf(st.bag[n]) >= 0 && (t || st.bag[n] !== st.last)) { st.last = st.bag.splice(n, 1)[0]; return st.last; }
}

/* ---------- does a kind keep the viewers? ---------- */
/* of 100 viewers, how many left per minute: joins says how many came in meanwhile */
function leaving(v0, v1, joins, ms) { var m = (v0 + v1) / 2, t = ms / 60000; return m > 0 && t > 0 ? Math.max(-60, Math.min(90, (joins - (v1 - v0)) / m / t * 100)) : null; }
/* one more showing: d = leaving during it minus leaving during the plain questions of the same live. s = {n, m (mean), q (sum of squares)} */
function note(s, d) { s = s || { n: 0, m: 0, q: 0 }; var n = s.n + 1, e = d - s.m, m = s.m + e / n; return { n: n, m: m, q: s.q + e * (d - m) }; }
function error(s) { return s && s.n > 1 ? Math.sqrt(s.q / (s.n - 1) / s.n) : Infinity; }
/* off when, over 12 showings or more, 5 more in 100 left per minute than with the plain questions, and that is no accident.
   In the 53 lives one question differed from the others around it by ±15 in 100: so a kind that really costs 10 more is
   stopped within 30 showings nine times in ten, and a kind that costs nothing is stopped by mistake about 5 times in 100
   (worked out in the test; ⚙️ › Stats turns it on again) */
function brake(s) { return !!s && s.n >= 12 && s.m >= 5 && s.m >= 2.5 * error(s); }

var api = { STAY: STAY, SP: SP, stay: stay, balance: balance, flash: flash, chain: chain, canChain: canChain, limitFor: limitFor, guess: guess, narrow: narrow, steps: steps, closeIn: closeIn, nextSpecial: nextSpecial, leaving: leaving, note: note, error: error, brake: brake, random: function (f) { RND = f || Math.random; } };
root.Rounds = api; if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
