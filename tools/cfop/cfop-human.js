/* CFOP for a simulated human cuber.
   - rubiks-cube-solver (MIT) gives a Fridrich solution (cross on U, last layer on D, no cube rotations)
   - this file turns it into what a person actually does: flip the cube so the cross is on the bottom,
     rotate the cube (y) before each pair / last-layer step so the algorithm is done from the front with
     right-hand moves, cancel moves that undo each other, and label every move with the fingertrick a
     speedcuber would use and a human timing (look-ahead pauses, recognition pauses, tps variation).
   cubejs (MIT) keeps the cube state. */
const solveLib = require("rubiks-cube-solver");
const Cube = require("cubejs");

const FACES = "URFDLB";
/* where a face goes when the whole cube turns (physical position -> new physical position) */
const ROT = {
  x: { F: "U", U: "B", B: "D", D: "F", R: "R", L: "L" },
  y: { F: "L", L: "B", B: "R", R: "F", U: "U", D: "D" },
  z: { U: "R", R: "D", D: "L", L: "U", F: "F", B: "B" },
};
function rotMap(map, rot) { // rot like "y", "y'", "y2"
  const ax = rot[0], n = rot[1] === "2" ? 2 : rot[1] === "'" ? 3 : 1, out = {};
  for (const k in map) { let p = map[k]; for (let i = 0; i < n; i++) p = ROT[ax][p]; out[k] = p; }
  return out;
}
const SLICE_REF = { M: "L", E: "D", S: "F" };
const LIKE_SLICE = { L: ["M", ""], R: ["M", "'"], D: ["E", ""], U: ["E", "'"], F: ["S", ""], B: ["S", "'"] };
const ROT_REF = { x: "R", y: "U", z: "F" };
const LIKE_ROT = { R: ["x", ""], L: ["x", "'"], U: ["y", ""], D: ["y", "'"], F: ["z", ""], B: ["z", "'"] };
const inv = (s) => (s === "'" ? "" : s === "" ? "'" : s);

function parse(str) {
  return [].concat(str).join(" ").replace(/PRIME|prime/g, "'").replace(/'2|2'/g, "2").trim().split(/\s+/).filter(Boolean);
}

/* ── optimal cross (the four edges around the U centre), planned "in inspection" like an expert:
   breadth-first search over the 4 edges' positions and flips (24^4 states), then walk down the distance table */
const MOVES18 = []; "URFDLB".split("").forEach((f) => ["", "2", "'"].forEach((s) => MOVES18.push(f + s)));
let ET = null, DIST = null;
function crossTables() {
  if (DIST) return;
  ET = MOVES18.map((m) => { const c = new Cube(); c.move(m); const t = new Int8Array(24);
    for (let i = 0; i < 12; i++) { const p = c.ep[i]; for (let o = 0; o < 2; o++) t[p * 2 + o] = i * 2 + (o ^ c.eo[i]); } return t; });
  DIST = new Int8Array(331776).fill(-1);
  const start = enc([0, 2, 4, 6]); DIST[start] = 0; let fr = [start], d = 0;
  while (fr.length) { const nx = []; d++;
    for (const s of fr) { const e = dec(s); for (let m = 0; m < 18; m++) { const n = enc(e.map((x) => ET[m][x])); if (DIST[n] < 0) { DIST[n] = d; nx.push(n); } } }
    fr = nx; }
}
function enc(e) { return ((e[0] * 24 + e[1]) * 24 + e[2]) * 24 + e[3]; }
function dec(s) { return [Math.floor(s / 13824), Math.floor(s / 576) % 24, Math.floor(s / 24) % 24, s % 24]; }
/* edges UR UF UL UB of a cubejs cube -> their (position*2+flip) */
function crossOf(c) { const e = [0, 0, 0, 0]; for (let i = 0; i < 12; i++) if (c.ep[i] < 4) e[c.ep[i]] = i * 2 + c.eo[i]; return e; }
const CROSS_COST = { U: 1, R: 1, F: 1, L: 1.1, D: 1.3, B: 1.6 };
function optimalCross(c) {
  crossTables();
  let e = crossOf(c), out = [];
  while (DIST[enc(e)] > 0) {
    const d = DIST[enc(e)]; let best = null;
    for (let m = 0; m < 18; m++) {
      const last = out[out.length - 1]; if (last && last[0] === MOVES18[m][0]) continue;
      const n = e.map((x) => ET[m][x]);
      if (DIST[enc(n)] === d - 1) { const k = CROSS_COST[MOVES18[m][0]] + Math.random() * 0.6; if (!best || k < best.k) best = { k, m, n }; }
    }
    out.push(MOVES18[best.m]); e = best.n;
  }
  return out;
}
function split(t) { return [t[0], t.slice(1)]; }

/* logical token -> physical token under map (logical face -> physical face) */
function toPhys(tok, map) {
  const [c, s] = split(tok);
  if (FACES.includes(c)) return map[c] + s;
  if (FACES.toLowerCase().includes(c)) return map[c.toUpperCase()].toLowerCase() + s;
  if (SLICE_REF[c]) { const [sl, pr] = LIKE_SLICE[map[SLICE_REF[c]]]; return sl + (pr ? inv(s) : s); }
  if (ROT_REF[c]) { const [r, pr] = LIKE_ROT[map[ROT_REF[c]]]; return r + (pr ? inv(s) : s); }
  throw new Error("bad token " + tok);
}
/* physical token -> logical token (inverse map) */
function toLogic(tok, map) {
  const back = {}; for (const k in map) back[map[k]] = k;
  return toPhys(tok, back);
}

/* how awkward a move is for the hands (R U r are easy; B, S, E, D and wide back moves are not) */
const COST = { R: 1, U: 1, r: 1.15, F: 1.5, L: 1.35, M: 1.5, D: 2.2, l: 1.9, f: 2.4, B: 3.2, u: 2.2, d: 2.6, b: 3.6, S: 3.4, E: 3.4 };
function segCost(toks) { let c = 0; for (const t of toks) { const [f, s] = split(t); c += (COST[f] || 3) * (s === "2" ? 1.25 : 1); } return c; }

/* merge moves on the same layer(s) that follow each other (U U -> U2, R R' -> nothing) */
function amount(s) { return s === "2" ? 2 : s === "'" ? 3 : 1; }
function suffix(n) { return n === 1 ? "" : n === 2 ? "2" : n === 3 ? "'" : null; }
function cancel(list) { // list of {t, ...}
  const out = [];
  for (const m of list) {
    const last = out[out.length - 1];
    if (last && last.t[0] === m.t[0] && last.phase === m.phase) {
      const n = (amount(last.t.slice(1)) + amount(m.t.slice(1))) % 4;
      if (n === 0) { out.pop(); continue; }
      last.t = last.t[0] + suffix(n); continue;
    }
    out.push(Object.assign({}, m));
  }
  return out;
}

/* fingertrick for a physical move, as a speedcuber holds the cube (thumbs on the front, fingers on the back) */
function trick(t) {
  const [f, s] = split(t), d = s === "2" ? 2 : 1, ccw = s === "'";
  switch (f) {
    case "R": case "r": return { hand: "R", kind: "wrist", dir: ccw ? -1 : 1, n: d };
    case "L": case "l": return { hand: "L", kind: "wrist", dir: ccw ? -1 : 1, n: d };
    case "U": return d === 2 ? { hand: "R", kind: "flick2", finger: "index" } : ccw ? { hand: "L", kind: "flick", finger: "index" } : { hand: "R", kind: "flick", finger: "index" };
    case "u": return { hand: ccw ? "L" : "R", kind: "flick", finger: "index", n: d };
    case "F": return ccw ? { hand: "L", kind: "push", finger: "thumb", n: d } : { hand: "R", kind: "push", finger: "thumb", n: d };
    case "f": return { hand: ccw ? "L" : "R", kind: "push", finger: "thumb", n: d };
    case "D": case "d": return ccw ? { hand: "R", kind: "pull", finger: "ring", n: d } : { hand: "L", kind: "pull", finger: "ring", n: d };
    case "B": case "b": return ccw ? { hand: "R", kind: "pull", finger: "ring", n: d, back: true } : { hand: "L", kind: "pull", finger: "ring", n: d, back: true };
    case "M": return { hand: "R", kind: "flick", finger: "ring", n: d, slice: true };
    case "S": case "E": return { hand: "R", kind: "flick", finger: "middle", n: d, slice: true };
    case "x": case "y": case "z": return { hand: "both", kind: "regrip" };
  }
  return { hand: "R", kind: "flick", finger: "index" };
}

const rnd = (a, b) => a + Math.random() * (b - a);

/* facelets (cubejs order U R F D L B) -> library order (front right up down left back), lowercase */
function libState(fc) {
  const face = (i) => fc.slice(i * 9, i * 9 + 9);
  return [face(2), face(1), face(0), face(3), face(4), face(5)].join("").toLowerCase();
}

/* solve a cube given as cubejs facelets. Returns {moves:[{t, logic, phase, trick, ms, pause}], stats} */
function solve(facelets, opt) {
  opt = opt || {};
  const tps = opt.tps || 10.5; // turns per second while executing algorithms
  /* the cross first (optimal, as planned during inspection), then the library does F2L, OLL and PLL */
  const pre = Cube.fromString(facelets), cross = optimalCross(pre);
  if (cross.length) pre.move(cross.join(" "));
  const r = solveLib(libState(pre.asString()), { partitioned: true });
  const segs = [{ phase: "cross", i: 0, toks: cross }];
  r.cross.forEach((s, i) => { const t = parse(s); if (t.length) segs.push({ phase: "cross", i: i + 1, toks: t }); });
  r.f2l.forEach((s, i) => segs.push({ phase: "f2l", i, toks: parse(s) }));
  segs.push({ phase: "oll", i: 0, toks: parse(r.oll) });
  segs.push({ phase: "pll", i: 0, toks: parse(r.pll) });

  let map = { U: "U", R: "R", F: "F", D: "D", L: "L", B: "B" };
  const seq = [];
  /* inspection: turn the cube over so the cross ends up on the bottom */
  const flip = Math.random() < 0.5 ? "x2" : "z2";
  map = rotMap(map, flip);
  seq.push({ t: flip, phase: "inspect", rot: true });
  for (const sg of segs) {
    if (!sg.toks.length) continue;
    let best = null;
    const opts = sg.phase === "cross" ? [""] : ["", "y", "y'", "y2"];
    for (const ro of opts) {
      const m2 = ro ? rotMap(map, ro) : map;
      const phys = sg.toks.map((t) => toPhys(t, m2));
      const c = segCost(phys) + (ro === "y2" ? 2.4 : ro ? 1.6 : 0);
      if (!best || c < best.c) best = { c, ro, m2, phys };
    }
    if (best.ro) seq.push({ t: best.ro, phase: sg.phase, seg: sg.i, rot: true });
    map = best.m2;
    sg.toks.forEach((t, k) => seq.push({ t: best.phys[k], phase: sg.phase, seg: sg.i, first: k === 0 }));
  }
  /* merge rotations that follow each other and moves that cancel */
  let moves = cancel(seq.map((m) => Object.assign({}, m)));
  /* re-derive logical tokens by replaying the physical sequence (so the engine can turn the right layer) */
  map = { U: "U", R: "R", F: "F", D: "D", L: "L", B: "B" };
  let prevPhase = null, prevSeg = null;
  for (const m of moves) {
    const [c] = split(m.t);
    m.trick = trick(m.t);
    if ("xyz".includes(c)) { m.logic = null; map = rotMap(map, m.t); m.map = Object.assign({}, map); }
    else m.logic = toLogic(m.t, map);
    /* human timing: a pause to find the next piece, then a burst at about tps */
    m.pause = 0;
    if (m.phase !== prevPhase || m.seg !== prevSeg) {
      if (m.phase === "f2l") m.pause = rnd(140, 420) * (prevPhase === "cross" ? 0.6 : 1);
      else if (m.phase === "oll") m.pause = rnd(260, 460);
      else if (m.phase === "pll") m.pause = rnd(280, 520);
      else if (m.phase === "cross") m.pause = 0;
    }
    prevPhase = m.phase; prevSeg = m.seg;
    const base = 1000 / tps;
    if (m.rot) m.ms = m.t.endsWith("2") ? rnd(300, 380) : rnd(180, 250);
    else m.ms = base * (m.t.endsWith("2") ? 1.45 : 1) * rnd(0.82, 1.2) * (m.phase === "cross" ? 1.12 : 1);
  }
  /* check: replaying the logical moves must solve the cube */
  const chk = Cube.fromString(facelets);
  chk.move(moves.filter((m) => m.logic).map((m) => m.logic).join(" "));
  const stats = {
    turns: moves.filter((m) => !m.rot).length,
    rotations: moves.filter((m) => m.rot).length,
    ms: Math.round(moves.reduce((a, m) => a + m.ms + m.pause, 0)),
    solved: chk.isSolved(),
  };
  return { moves, stats, flip };
}

/* a random-move scramble in WCA style notation (no same axis twice in a row) */
function scramble(n) {
  const AX = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 }, F = "URFDLB", S = ["", "'", "2"], out = [];
  let la = -1, lf = "";
  while (out.length < (n || 22)) {
    const f = F[Math.floor(Math.random() * 6)];
    if (f === lf || (AX[f] === la && out.length && AX[out[out.length - 1][0]] === AX[f] && out.length > 1 && AX[out[out.length - 2][0]] === AX[f])) continue;
    if (f === lf) continue;
    out.push(f + S[Math.floor(Math.random() * 3)]); la = AX[f]; lf = f;
  }
  return out.join(" ");
}

module.exports = { optimalCross, solve, scramble, Cube, toPhys, toLogic, rotMap, trick, parse };
if (typeof window !== "undefined") window.CFOP = module.exports;
