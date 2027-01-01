/* 🔎 Guess the number: how long until a crowd finds it? node tools/math-tests/rounds.sim.js
   Everybody sees the limits LAT seconds late (the live's delay) and guesses between what they see, some again and again; people
   like the middle and round numbers. Questions and limits from app/src/main/assets/rounds.js. Used by rounds.test.js */
"use strict";
const path = require("path"), RD = require(path.join(__dirname, "../../app/src/main/assets/rounds.js"));
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function one(N, lat, share, rnd) {
  const q = RD.guess(N), g = q.g, H = [[0, g.lo, g.hi]], ev = [];
  for (let i = 0; i < N; i++) { let t = lat + 1.5 + Math.pow(rnd(), 1.4) * 14; while (t < 60) { ev.push(t); if (rnd() > share) break; t += 4 + rnd() * 8; } }
  ev.sort((x, y) => x - y);
  for (const t of ev) { let k = 0; while (k + 1 < H.length && H[k + 1][0] <= t - lat) k++; const L = H[k][1], U = H[k][2];
    let x = rnd() < .35 ? Math.round((L + U) / 2 + (rnd() - .5) * (U - L) * .3) : L + 1 + Math.floor(rnd() * Math.max(1, U - L - 1)); if (rnd() < .25 && U - L > 20) x = Math.round(x / 5) * 5;
    if (RD.narrow(q, x) === "hit") return { t, n: g.n, hi: g.hi0, moves: H.length - 1 }; if (g.moved) H.push([t, g.lo, g.hi]); }
  return { t: 99, n: g.n, hi: g.hi0, moves: H.length - 1 };
}
function crowd(N, o) { o = o || {}; const rnd = rng(o.seed || N), R = []; RD.random(rnd); for (let i = 0; i < (o.times || 1500); i++) R.push(one(N, o.lat === undefined ? 6 : o.lat, .6, rnd)); RD.random(null);
  const t = R.map(r => r.t).sort((x, y) => x - y), at = f => t[Math.floor(t.length * f)];
  return { players: N, "1 to": R[0].hi, "10 %": at(.1), "half": at(.5), "90 %": at(.9), "over 40 s": R.filter(r => r.t > 40).length / R.length, "before 11 s": R.filter(r => r.t < 11).length / R.length, guesses: R.reduce((a, r) => a + r.n, 0) / R.length, moves: R.reduce((a, r) => a + r.moves, 0) / R.length }; }
module.exports = { crowd, rng };
if (require.main === module) console.table([5, 10, 20, 35, 56, 83, 150, 400, 2000].map(N => { const c = crowd(N), o = {}; for (const k in c) o[k] = k === "players" || k === "1 to" ? c[k] : / 40 s| 11 s/.test(k) ? Math.round(100 * c[k]) + " %" : +c[k].toFixed(1); return o; }));
