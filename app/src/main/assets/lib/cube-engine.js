/* 🧮 The cube's mathematics, separate from the drawing: every piece of an N×N×N cube (N = 2…7) with its home, its place
   and its orientation (an exact integer rotation). Every layer turn drawn on screen is applied here too, and the two are
   compared (agreement test), so the solver, the physical state and the picture always say the same thing.

   Coordinates are doubled and centred: a layer index l (0…N-1) is the coordinate 2l-(N-1). A move is the same object the
   renderer uses: {a:"x"|"y"|"z", l:layer, d:±1 (quarter turn, right-hand rule about +a), h:true for a half turn}.
   "Picture-solved": every piece that shows part of the supporter's photo (home on the +z face), every corner and every
   edge piece is back home and upright under one common rotation G (the whole cube may face any way); centres of the
   plain faces only need the right colour (their twist cannot be seen).

   UMD: window.CubeEngine in the app, require() in Node for tools/cube-tests/engine.test.js. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CubeEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  var Q = { x: [1, 0, 0, 0, 0, -1, 0, 1, 0], y: [0, 0, 1, 0, 1, 0, -1, 0, 0], z: [0, -1, 0, 1, 0, 0, 0, 0, 1] };
  var AX = { x: 0, y: 1, z: 2 };
  function mul(A, B) { var C = new Array(9); for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return C }
  function tr(A) { return [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]] }
  function app(M, v) { return [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]] }
  function eq(A, B) { for (var i = 0; i < 9; i++) if (A[i] !== B[i]) return false; return true }
  function rotOf(mv) { var q = Q[mv.a]; return mv.h ? mul(q, q) : mv.d > 0 ? q : tr(q) }

  function validMove(N, mv) {
    return !!mv && (mv.a === "x" || mv.a === "y" || mv.a === "z") && mv.l === (mv.l | 0) && mv.l >= 0 && mv.l < N && (mv.d === 1 || mv.d === -1) && (mv.h === undefined || mv.h === true || mv.h === false);
  }
  function create(N) {
    if (!(N >= 2 && N <= 9)) throw new Error("N must be 2…9");
    var o = N - 1, P = [];
    for (var i = 0; i < N; i++) for (var j = 0; j < N; j++) for (var k = 0; k < N; k++) {
      if (i && j && k && i < o && j < o && k < o) continue;
      var h = [2 * i - o, 2 * j - o, 2 * k - o];
      P.push({ h: h, p: h.slice(), m: I.slice(), n: (Math.abs(h[0]) === o) + (Math.abs(h[1]) === o) + (Math.abs(h[2]) === o) });   /* n: stickers (1 centre, 2 edge, 3 corner) */
    }
    return { N: N, P: P, moves: 0 };
  }
  function copy(st) { return { N: st.N, moves: st.moves, P: st.P.map(function (q) { return { h: q.h, p: q.p.slice(), m: q.m.slice(), n: q.n } }) } }
  /* one layer turn; throws on an impossible move (the renderer never draws one the engine refused) */
  function move(st, mv) {
    if (!validMove(st.N, mv)) throw new Error("invalid move " + JSON.stringify(mv));
    var ax = AX[mv.a], c = 2 * mv.l - (st.N - 1), R = rotOf(mv), P = st.P;
    for (var i = 0; i < P.length; i++) { var q = P[i]; if (q.p[ax] === c) { q.p = app(R, q.p); q.m = mul(R, q.m) } }
    st.moves++;
    return st;
  }
  function run(st, seq) { for (var i = 0; i < seq.length; i++) move(st, seq[i]); return st }
  function inverse(seq) { return seq.slice().reverse().map(function (m) { return { a: m.a, l: m.l, d: m.h ? m.d : -m.d, h: !!m.h } }) }
  /* the solution optimizer: turns of the same axis commute, so a run of them is summed per layer (mod 4) and cancelled */
  function simplify(seq) {
    var cur = seq.slice();
    for (;;) {
      var out = [], i = 0;
      while (i < cur.length) {
        var a = cur[i].a, acc = {}, order = [];
        while (i < cur.length && cur[i].a === a) { var m = cur[i]; if (!(m.l in acc)) { acc[m.l] = 0; order.push(m.l) } acc[m.l] += m.h ? 2 : m.d; i++ }
        order.sort(function (x, y) { return x - y }).forEach(function (l) { var q = ((acc[l] % 4) + 4) % 4; if (q === 1) out.push({ a: a, l: l, d: 1, h: false }); else if (q === 3) out.push({ a: a, l: l, d: -1, h: false }); else if (q === 2) out.push({ a: a, l: l, d: 1, h: true }) });
      }
      if (out.length === cur.length) return out;   /* nothing cancelled: no new neighbours on the same axis, done */
      cur = out;
    }
  }
  function qtm(seq) { return seq.reduce(function (s, m) { return s + (m.h ? 2 : 1) }, 0) }
  function refCorner(st) { var o = st.N - 1; for (var i = 0; i < st.P.length; i++) { var h = st.P[i].h; if (h[0] === -o && h[1] === -o && h[2] === -o) return st.P[i] } }
  function homeNormal(q, o) { return [q.h[0] === o ? 1 : q.h[0] === -o ? -1 : 0, q.h[1] === o ? 1 : q.h[1] === -o ? -1 : 0, q.h[2] === o ? 1 : q.h[2] === -o ? -1 : 0] }
  /* which pieces are wrong for the picture (photo on the +z face); [] means picture-solved */
  function wrongPieces(st, photo) {
    var o = st.N - 1, G = refCorner(st).m, bad = [];
    for (var i = 0; i < st.P.length; i++) {
      var q = st.P[i], strict = q.n > 1 || (photo !== false && q.h[2] === o);
      if (strict) { if (!eq(q.m, G)) bad.push(i) }
      else { var nh = homeNormal(q, o), a = app(q.m, nh), b = app(G, nh); if (a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2]) bad.push(i) }
    }
    return bad;
  }
  function pictureSolved(st) { return wrongPieces(st, true).length === 0 }
  function colourSolved(st) { return wrongPieces(st, false).length === 0 }
  /* how mixed the photo looks: the share of photo pieces still in their own place the right way up (relative to the frame) */
  function photoIntact(st) { var o = st.N - 1, n = 0, ok = 0; st.P.forEach(function (q) { if (q.h[2] !== o) return; n++; if (eq(q.m, I)) ok++ }); return ok / n }

  function scramble(N, len, rnd) {
    rnd = rnd || Math.random;
    var ri = function (a, b) { return a + Math.floor(rnd() * (b - a + 1)) }, AXS = ["x", "y", "z"];
    for (var tries = 0; tries < 12; tries++) {
      var M = [], la = null;
      while (M.length < len) { var a = AXS[ri(0, 2)]; if (a === la) continue; la = a; var l = N <= 3 ? (rnd() < .5 ? 0 : N - 1) : ri(0, N - 1); if (N === 3 && rnd() < .08) l = 1; M.push({ a: a, l: l, d: rnd() < .5 ? 1 : -1, h: rnd() < .18 }) }
      var st = run(create(N), M);
      /* a scramble only counts if the photo is really broken up: at most a quarter of its pieces untouched (2×2: 1 of 4) */
      if (!pictureSolved(st) && photoIntact(st) <= .25) return M;
    }
    return M;
  }

  /* facelets of a 3×3 in the URFDLB order of the CFOP solver (the same reading as the renderer's faceletsOf) */
  function facelets3(st) {
    if (st.N !== 3) return null;
    var at = {};
    st.P.forEach(function (q) {
      var o = 2;[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(function (nh) {
        if (nh[0] && q.h[0] !== nh[0] * o || nh[1] && q.h[1] !== nh[1] * o || nh[2] && q.h[2] !== nh[2] * o) return;
        var n = app(q.m, nh), p = q.p;
        at[[p[0] / 2, p[1] / 2, p[2] / 2, n[0], n[1], n[2]].join()] = nh.join();
      });
    });
    var cen = { U: "0,1,0,0,1,0", R: "1,0,0,1,0,0", F: "0,0,1,0,0,1", D: "0,-1,0,0,-1,0", L: "-1,0,0,-1,0,0", B: "0,0,-1,0,0,-1" }, L = {}, s = "", x, y, z;
    for (var k in cen) L[at[cen[k]]] = k;
    var g = function (a) { s += L[at[a.join()]] || "?" };
    for (z = -1; z <= 1; z++) for (x = -1; x <= 1; x++) g([x, 1, z, 0, 1, 0]); for (y = 1; y >= -1; y--) for (z = 1; z >= -1; z--) g([1, y, z, 1, 0, 0]); for (y = 1; y >= -1; y--) for (x = -1; x <= 1; x++) g([x, y, 1, 0, 0, 1]);
    for (z = 1; z >= -1; z--) for (x = -1; x <= 1; x++) g([x, -1, z, 0, -1, 0]); for (y = 1; y >= -1; y--) for (z = -1; z <= 1; z++) g([-1, y, z, -1, 0, 0]); for (y = 1; y >= -1; y--) for (x = 1; x >= -1; x--) g([x, y, -1, 0, 0, -1]);
    return s;
  }
  /* cuber notation → layer moves for any N: R U F (outer), r u f (two layers), M E S (middle, odd N), x y z (whole cube) */
  var TOK = { R: ["x", 1, -1], L: ["x", 0, 1], U: ["y", 1, -1], D: ["y", 0, 1], F: ["z", 1, -1], B: ["z", 0, 1] };
  function tok(t, N) {
    var c = t[0], sx = t.slice(1), h = sx === "2", iv = sx === "'", o = N - 1, out = [];
    if ("xyz".indexOf(c) >= 0) { for (var l = 0; l < N; l++) out.push({ a: c, l: l, d: iv ? 1 : -1, h: h }); return out }
    if ("MES".indexOf(c) >= 0) { if (N % 2 === 0) throw new Error(c + " needs an odd cube"); var b = { M: ["x", 1], E: ["y", 1], S: ["z", -1] }[c]; out.push({ a: b[0], l: o / 2, d: iv ? -b[1] : b[1], h: h }); return out }
    var U = c.toUpperCase(), q = TOK[U]; if (!q) throw new Error("unknown token " + t);
    var d = iv ? -q[2] : q[2], outer = q[1] ? o : 0;
    out.push({ a: q[0], l: outer, d: d, h: h });
    if (c !== U) out.push({ a: q[0], l: q[1] ? o - 1 : 1, d: d, h: h });
    return out;
  }
  function tokens(str, N) { var out = []; String(str).trim().split(/\s+/).filter(Boolean).forEach(function (t) { tok(t, N).forEach(function (m) { out.push(m) }) }); return out }

  /* ── 2×2: an optimal solver (IDA*, at most 11 turns) on the corners, the corner at (−,−,−) kept still; R U F only ── */
  var C2 = null;
  function c2tables() {
    if (C2) return C2;
    /* slots: index = (x>0)*4+(y>0)*2+(z>0); a move permutes slots and turns the "axis the piece's up/down sticker points along" */
    var pos = []; for (var s = 0; s < 8; s++) pos.push([(s & 4) ? 1 : -1, (s & 2) ? 1 : -1, (s & 1) ? 1 : -1]);
    var slotOf = function (p) { return (p[0] > 0 ? 4 : 0) + (p[1] > 0 ? 2 : 0) + (p[2] > 0 ? 1 : 0) };
    var MV = [];   /* 9 moves: R R2 R' U U2 U' F F2 F' */
    ["x", "y", "z"].forEach(function (a) { [{ d: -1, h: false }, { d: 1, h: true }, { d: 1, h: false }].forEach(function (k) {
      var mv = { a: a, l: 1, d: k.d, h: k.h }, R = rotOf(mv), ax = AX[a], perm = [], ori = [];
      for (var s = 0; s < 8; s++) { if (pos[s][ax] > 0) perm[s] = slotOf(app(R, pos[s])); else perm[s] = s }
      for (var c = 0; c < 3; c++) { var e = [0, 0, 0]; e[c] = 1; var r = app(R, e); ori[c] = r[0] ? 0 : r[1] ? 1 : 2 }
      MV.push({ mv: mv, perm: perm, ori: ori, ax: ax });
    }) });
    var FACT = [1, 1, 2, 6, 24, 120, 720, 5040];
    function permIdx(P) { var idx = 0; for (var i = 1; i < 8; i++) { var c = 0; for (var j = i + 1; j < 8; j++) if (P[j] < P[i]) c++; idx += c * FACT[7 - i] } return idx }
    function oriIdx(O) { var idx = 0; for (var i = 1; i < 8; i++) idx = idx * 3 + O[i]; return idx }
    function apply(st, m) { var P = new Array(8), O = new Array(8); for (var s = 0; s < 8; s++) { var t = m.perm[s]; P[t] = st.P[s]; O[t] = pos[s][m.ax] > 0 ? m.ori[st.O[s]] : st.O[s] } return { P: P, O: O } }
    function bfs(idxf, start) { var D = new Int8Array(idxf === permIdx ? 5040 : 2187).fill(-1), q = [start]; D[idxf(idxf === permIdx ? start.P : start.O)] = 0;
      for (var h = 0; h < q.length; h++) { var cur = q[h], dc = D[idxf(idxf === permIdx ? cur.P : cur.O)]; for (var k = 0; k < 9; k++) { var nx = apply(cur, MV[k]), ix = idxf(idxf === permIdx ? nx.P : nx.O); if (D[ix] < 0) { D[ix] = dc + 1; q.push(nx) } } } return D }
    var solved = { P: [0, 1, 2, 3, 4, 5, 6, 7], O: [1, 1, 1, 1, 1, 1, 1, 1] };
    C2 = { pos: pos, slotOf: slotOf, MV: MV, apply: apply, permIdx: permIdx, oriIdx: oriIdx, DP: bfs(permIdx, solved), DO: bfs(oriIdx, solved) };
    return C2;
  }
  /* the whole-cube turn (≤2 rotations) that brings the corner (−,−,−) home and upright: cubers do it during inspection */
  var ROT1 = [];["x", "y", "z"].forEach(function (a) { [1, -1, 2].forEach(function (k) { ROT1.push([a, k]) }) });
  function rotMoves(r, N) { var out = []; for (var l = 0; l < N; l++) out.push({ a: r[0], l: l, d: r[1] === 2 ? 1 : r[1], h: r[1] === 2 }); return out }
  function orient(st) {
    var G = refCorner(st).m; if (eq(G, I)) return [];
    var cands = [[]]; ROT1.forEach(function (r) { cands.push([r]) }); ROT1.forEach(function (r) { ROT1.forEach(function (s) { if (r[0] !== s[0]) cands.push([r, s]) }) });
    for (var i = 0; i < cands.length; i++) { var T = I; cands[i].forEach(function (r) { T = mul(rotOf({ a: r[0], d: r[1] === 2 ? 1 : r[1], h: r[1] === 2 }), T) }); if (eq(mul(T, G), I)) return cands[i] }
    return null;
  }
  function solve2(st0) {
    if (st0.N !== 2) throw new Error("solve2 is for 2×2");
    var T = c2tables(), st = copy(st0), pre = [], rots = orient(st);
    rots.forEach(function (r) { var m = rotMoves(r, 2); run(st, m); pre = pre.concat(m) });
    var P = new Array(8), O = new Array(8);
    st.P.forEach(function (q) { var s = T.slotOf(q.p), id = T.slotOf(q.h), sgn = q.h[1] > 0 ? 1 : -1, d = app(q.m, [0, sgn, 0]); P[s] = id; O[s] = d[0] ? 0 : d[1] ? 1 : 2 });
    var cur = { P: P, O: O }, path = [], h = function (c) { return Math.max(T.DP[T.permIdx(c.P)], T.DO[T.oriIdx(c.O)]) };
    function dfs(c, g, bound, lastAx) { var f = g + h(c); if (f > bound) return f; if (h(c) === 0) return -1; var min = 99;
      for (var k = 0; k < 9; k++) { var m = T.MV[k]; if (m.ax === lastAx) continue; path.push(m.mv); var r = dfs(T.apply(c, m), g + 1, bound, m.ax); if (r === -1) return -1; if (r < min) min = r; path.pop() } return min }
    for (var bound = h(cur); bound <= 14; bound++) { path.length = 0; var r = dfs(cur, 0, bound, -1); if (r === -1) break; bound = r - 1 }
    return { pre: pre, moves: path.slice() };
  }

  /* the drawn cube against the engine: same piece in the same place, turned the same way? (renderer passes a reader) */
  function agreement(st, read) {
    var bad = 0;
    for (var i = 0; i < st.P.length; i++) { var q = st.P[i], r = read(q.h); if (!r) { bad++; continue } var p = r.p, m = r.m; if (p[0] !== q.p[0] || p[1] !== q.p[1] || p[2] !== q.p[2] || !eq(m, q.m)) bad++ }
    return bad;
  }

  return { create: create, copy: copy, move: move, run: run, validMove: validMove, inverse: inverse, simplify: simplify, qtm: qtm, scramble: scramble,
    pictureSolved: pictureSolved, colourSolved: colourSolved, wrongPieces: wrongPieces, photoIntact: photoIntact, facelets3: facelets3, tokens: tokens,
    solve2: solve2, orient: orient, agreement: agreement, _m: { mul: mul, app: app, rotOf: rotOf, I: I, eq: eq } };
});
