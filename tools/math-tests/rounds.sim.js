/* 🔎 Guess the number: how many of a crowd find it, and when? node tools/math-tests/rounds.sim.js
   Everybody sees the limits LAT seconds late (the live's delay). A share of the people guesses between the limits they see, the others
   send any number of the whole range, as in the lives of 1 January 2027 (43 guesses of 32 people in 21 s, 103 of 52 in 35 s: about 1.5
   to 2 each); some guess again and again. Once only the number is left between the limits, whoever sees it in time can write it.
   own: false plays the round as it was until build 296 (only the guesses move the limits, 40 s, 12 s more after the first right one).
   Questions and limits from app/src/main/assets/rounds.js. Used by rounds.test.js */
"use strict";
const path = require("path"), RD = require(path.join(__dirname, "../../app/src/main/assets/rounds.js"));
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const OLD = [[8, 20], [15, 30], [30, 50], [70, 100], [150, 200], [400, 500], [1000, 999], [Infinity, 5000]];
function one(N, o, rnd) {
  const q = RD.guess(N), g = q.g, lat = o.lat; if (!o.own) { const hi = OLD.find(x => N < x[0])[1]; q.a = Math.ceil(hi * .1) + Math.floor(rnd() * (hi * .8)); g.hi = g.hi0 = hi; }
  const H = [[0, g.lo, g.hi]], secs = o.own ? 30 : 40, at = o.own ? RD.steps(secs) : [], right = new Set(); let first = 99, end = secs, ev = at.map((t, i) => [t, -1, at.length - i]);
  for (let i = 0; i < N; i++) { let t = lat + 1.5 + Math.pow(rnd(), 1.4) * 14; while (t < secs) { ev.push([t, i]); if (rnd() > .45) break; t += 4 + rnd() * 8; }
    /* most of those who took part see it when only one number is left: 2 to 9 s to notice and write it */
    if (at.length && rnd() < .85) ev.push([at[at.length - 1] + lat + 1.5 + Math.pow(rnd(), 1.5) * 8, i, 0]); }
  ev.sort((x, y) => x[0] - y[0]);
  for (const [t, who, left] of ev) { if (t > end + 2) break; if (who < 0) { if (RD.closeIn(q, left)) H.push([t, g.lo, g.hi]); continue; } if (right.has(who)) continue;
    let k = 0; while (k + 1 < H.length && H[k + 1][0] <= t - lat) k++; const L = H[k][1], U = H[k][2]; let x;
    if (U - L === 2) x = L + 1; else if (left === 0) continue; else if (who % 100 < 100 * o.look) { x = rnd() < .35 ? Math.round((L + U) / 2 + (rnd() - .5) * (U - L) * .3) : L + 1 + Math.floor(rnd() * Math.max(1, U - L - 1)); if (rnd() < .25 && U - L > 20) x = Math.round(x / 5) * 5; } else x = 1 + Math.floor(rnd() * g.hi0);
    if (x === q.a) { right.add(who); if (first > 90) { first = t; if (!o.own) end = Math.min(secs, t + 12); } g.n++; } else { RD.narrow(q, x); if (g.moved) H.push([t, g.lo, g.hi]); } }
  return { first, n: g.n, hi: g.hi0, share: right.size / N };
}
function crowd(N, o) { o = Object.assign({ lat: 5, look: .5, own: true, times: 800 }, o); const rnd = rng(o.seed || N), R = []; RD.random(rnd); for (let i = 0; i < o.times; i++) R.push(one(N, o, rnd)); RD.random(null);
  const t = R.map(r => r.first).sort((x, y) => x - y), sh = R.map(r => r.share).sort((x, y) => x - y), at = (L, f) => L[Math.floor(L.length * f)];
  return { players: N, "1 to": R[0].hi, "first right after, half the time": at(t, .5), "one in ten before": at(t, .1), "nobody found it": R.filter(r => !r.share).length / R.length, "found it, of all": sh.reduce((a, x) => a + x, 0) / R.length, "a bad round": at(sh, .1), "guesses each": R.reduce((a, r) => a + r.n, 0) / R.length / N };
}
module.exports = { crowd, rng };
if (require.main === module) for (const own of [false, true]) for (const look of [0, .5, 1]) { console.log(`${own ? "build 297" : "until build 296"} · ${Math.round(look * 100)} in 100 look at the limits`); console.table([5, 12, 32, 52, 100, 300, 1000].map(N => { const c = crowd(N, { own, look, times: N > 200 ? 120 : 500 }), o = {}; for (const k in c) o[k] = /nobody|of all|bad round/.test(k) ? Math.round(100 * c[k]) + " %" : +c[k].toFixed(1); return o; })); }
