/* 🧩 Big cubes (4×4 … 7×7) solved for real, by a method people use: the Cage method. No step looks at the scramble.
   1. inspection: the whole cube is turned so that the corner at (−,−,−) sits home and upright
   2. odd cubes: the inner 3×3 (corners, middle edges, fixed centres) is solved with CFOP, the 3×3 solver of this app;
      a wide move there is the outer layer and the inner layers up to the middle. Of the ways to hold the cube, one is
      kept whose solution leaves the photo's centre straight. Even cubes: the corners, with the 2×2 solver
   3. edges: every orbit of edge pieces ("wings"); if its pieces are an odd permutation, one quarter turn of one of its
      inner slices first; then 3-cycles
   4. centres: 3-cycles; on the plain faces any centre of the right colour will do, on the photo face every piece goes
      back to its own place, so the photo is whole again
   A 3-cycle is a commutator [A,B] = A B A' B' (A an inner slice, B a short turn sequence) that moves exactly three
   pieces and nothing else; a setup S (one or two turns) moves the three wanted places under it: S [A,B] S'. Each base
   commutator is checked on the engine before it is used, and the whole solution is checked at the end.
   The work is done in small slices (planAsync, prepare) so a live stream never stutters while it is planned.
   UMD like cube-engine.js: window.BigSolver in the app, require() in Node for tools/cube-tests/bigsolver.test.js. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./cube-engine.js"));
  else root.BigSolver = factory(root.CubeEngine);
})(typeof self !== "undefined" ? self : this, function (E) {
  "use strict";
  var Mx = E._m, AXI = { x: 0, y: 1, z: 2 }, GEO = {}, BASES = 64;
  var now = typeof performance !== "undefined" && performance.now ? function () { return performance.now() } : Date.now;
  function key(v) { return v[0] + "," + v[1] + "," + v[2] }

  /* ── running the work: all at once (tests) or in slices of a few milliseconds between frames (the app) ── */
  function runSync(gen) { for (;;) { var r = gen.next(); if (r.done) return r.value } }
  function runSliced(gen, budget) {
    return new Promise(function (ok, fail) {
      (function step() {
        var t = now();
        try { for (;;) { var r = gen.next(); if (r.done) return ok(r.value); if (now() - t > budget) break } } catch (e) { return fail(e) }
        setTimeout(step, 0);
      })();
    });
  }

  /* ── an N-cube's slots (piece homes), each single-layer move as a permutation of slots, and the orbits ── */
  function base(N) {
    var o = N - 1, H = E.create(N).P.map(function (q) { return q.h }), S = H.length, idx = {}, i, j;
    H.forEach(function (h, k) { idx[key(h)] = k });
    /* move j: axis j/(3N), layer (j/3)%N, kind j%3 (0: d=−1, 1: d=+1, 2: half turn) */
    var MV = [], PERM = [];
    ["x", "y", "z"].forEach(function (a) {
      for (var l = 0; l < N; l++) [[-1, false], [1, false], [1, true]].forEach(function (k) {
        var mv = { a: a, l: l, d: k[0], h: k[1] }, R = Mx.rotOf(mv), ax = AXI[a], c = 2 * l - o, p = new Int16Array(S);
        for (var s = 0; s < S; s++) p[s] = H[s][ax] === c ? idx[key(Mx.app(R, H[s]))] : s;
        MV.push(mv); PERM.push(p);
      });
    });
    /* orbits: the slots one piece can visit */
    var par = new Int16Array(S); for (i = 0; i < S; i++) par[i] = i;
    var find = function (x) { while (par[x] !== x) x = par[x] = par[par[x]]; return x };
    for (j = 0; j < MV.length; j += 3) for (i = 0; i < S; i++) { var a = find(i), b = find(PERM[j][i]); if (a !== b) par[a] = b }
    var type = H.map(function (h) {
      var n = (Math.abs(h[0]) === o) + (Math.abs(h[1]) === o) + (Math.abs(h[2]) === o), z = (h[0] === 0) + (h[1] === 0) + (h[2] === 0);
      return n === 3 ? "corner" : n === 2 ? (z ? "midge" : "wing") : z === 2 ? "fixed" : "centre";
    });
    var orb = {}; for (i = 0; i < S; i++) { var r = find(i); (orb[r] = orb[r] || []).push(i) }
    var depth = function (b) { var h = H[b.slots[0]]; return Math.abs(h[0]) + Math.abs(h[1]) + Math.abs(h[2]) };
    var ORB = Object.keys(orb).map(function (k) { return { slots: orb[k], type: type[orb[k][0]] } })
      .filter(function (b) { return b.type === "wing" || b.type === "centre" })
      .sort(function (a, b) { return (a.type === b.type ? 0 : a.type === "wing" ? -1 : 1) || depth(a) - depth(b) });
    var orbOf = new Int16Array(S).fill(-1); ORB.forEach(function (b, k) { b.slots.forEach(function (s) { orbOf[s] = k }) });
    return { N: N, o: o, H: H, S: S, idx: idx, MV: MV, PERM: PERM, type: type, ORB: ORB, orbOf: orbOf,
      inv: function (m) { var k = m % 3; return k === 2 ? m : m - k + (1 - k) } };
  }
  function effect(g, seq) { var e = new Int16Array(g.S); for (var i = 0; i < g.S; i++) e[i] = i; for (var k = 0; k < seq.length; k++) { var P = g.PERM[seq[k]]; for (i = 0; i < g.S; i++) e[i] = P[e[i]] } return e }
  function invSeq(g, seq) { return seq.slice().reverse().map(g.inv) }
  function ckey(a, b, c, S) { return a < b && a < c ? (a * S + b) * S + c : b < c ? (b * S + c) * S + a : (c * S + a) * S + b }

  /* ── the 3-cycle tables of an N-cube, built once ── */
  function* buildGen(N) {
    var g = base(N), A = [], B = [], a, l, k, x, S = g.S;
    var axisOf = function (m) { return Math.floor(m / (3 * N)) }, layerOf = function (m) { return Math.floor(m / 3) % N };
    /* base commutators [A,B]: A an inner-slice quarter turn; B one outer turn, or F X F' (F an outer quarter turn) */
    for (a = 0; a < 3; a++) for (l = 1; l < N - 1; l++) for (k = 0; k < 2; k++) A.push(a * 3 * N + l * 3 + k);
    var OUT = []; for (a = 0; a < 3; a++) [0, N - 1].forEach(function (L) { for (var kk = 0; kk < 3; kk++) OUT.push(a * 3 * N + L * 3 + kk) });
    OUT.forEach(function (m) { B.push([m]) });
    OUT.forEach(function (F) { if (F % 3 === 2) return; for (x = 0; x < g.MV.length; x++) { if (axisOf(x) === axisOf(F) || x % 3 === 2) continue; B.push([F, x, g.inv(F)]) } });
    var eB = B.map(function (b) { return effect(g, b) }), eBi = B.map(function (b) { return effect(g, invSeq(g, b)) });
    var found = g.ORB.map(function () { return new Map() }), e = new Int16Array(S), mv = [0, 0, 0];
    for (var ia = 0; ia < A.length; ia++) {
      var PA = g.PERM[A[ia]], PAi = g.PERM[g.inv(A[ia])];
      for (var ib = 0; ib < B.length; ib++) {
        var PB = eB[ib], PBi = eBi[ib], n = 0, i;
        for (i = 0; i < S; i++) { var p = PBi[PAi[PB[PA[i]]]]; e[i] = p; if (p !== i) { if (++n > 3) break; mv[n - 1] = i } }
        if (n !== 3) continue;
        var ob = g.orbOf[mv[0]]; if (ob < 0 || g.orbOf[mv[1]] !== ob || g.orbOf[mv[2]] !== ob) continue;
        var c1 = mv[0], c2 = e[c1], c3 = e[c2], ck = ckey(c1, c2, c3, S), seq = [A[ia]].concat(B[ib], [g.inv(A[ia])], invSeq(g, B[ib]));
        var old = found[ob].get(ck); if (!old || old.seq.length > seq.length) found[ob].set(ck, { seq: seq, cyc: [c1, c2, c3] });
      }
      yield;
    }
    /* the shortest of them, spread over the list; each checked on the engine: nothing may turn in place (corners,
       middle edges and fixed centres can twist without moving) */
    var SU = [[]], m, q;
    for (m = 0; m < g.MV.length; m++) SU.push([m]);
    for (m = 0; m < g.MV.length; m++) for (q = 0; q < g.MV.length; q++) if (axisOf(m) !== axisOf(q)) SU.push([m, q]);
    var cost = function (seq) { var c = 0; for (var i = 0; i < seq.length; i++) { var L = layerOf(seq[i]); c += (L === 0 || L === N - 1) ? 1 : 1.15 } return c };
    for (k = 0; k < g.ORB.length; k++) {
      var b = g.ORB[k], all = Array.from(found[k].values()).sort(function (u, v) { return u.seq.length - v.seq.length });
      b.base = [];
      for (var t = 0; t < all.length && b.base.length < BASES; t += Math.max(1, Math.floor(all.length / BASES / 2))) if (pure(g, all[t].seq, all[t].cyc)) b.base.push(all[t]);
      if (!b.base.length) throw new Error("no 3-cycle for an orbit of the " + N + "×" + N);
      /* every 3-cycle reachable as S·base·S⁻¹ (S: 0…2 turns of different axes): the cheapest way to each, kept in
         typed arrays (about 60 kB an orbit): the cycle, its cost, which setup, which base (×2, +1 if inverted) */
      var T = new Map(), CY = [], CO = [], SI = [], BX = [], c;
      var put = function (q0, q1, q2, si0, bx) {
        var kk = ckey(q0, q1, q2, S), j = T.get(kk);
        if (j === undefined) { T.set(kk, CO.length); CY.push(q0, q1, q2); CO.push(c); SI.push(si0); BX.push(bx) }
        else if (CO[j] > c) { CY[3 * j] = q0; CY[3 * j + 1] = q1; CY[3 * j + 2] = q2; CO[j] = c; SI[j] = si0; BX[j] = bx }
      };
      for (var bi = 0; bi < b.base.length; bi++) {
        var bs = b.base[bi], cb = cost(bs.seq);
        for (var si0 = 0; si0 < SU.length; si0++) {
          var s = SU[si0], cq = bs.cyc.map(function (x) { for (var z = s.length - 1; z >= 0; z--) x = g.PERM[g.inv(s[z])][x]; return x });
          c = cb + 2 * cost(s);
          put(cq[0], cq[1], cq[2], si0, 2 * bi); put(cq[0], cq[2], cq[1], si0, 2 * bi + 1);
          if (si0 % 400 === 399) yield;
        }
      }
      b.n = CO.length; b.cy = Int16Array.from(CY); b.co = Float32Array.from(CO); b.su = Int32Array.from(SI); b.bx = Int16Array.from(BX); b.algs = new Map();
      yield;
    }
    g.SU = SU;
    GEO[N] = g;
    return g;
  }
  function pure(g, seq, cyc) {
    var st = E.run(E.create(g.N), seq.map(function (m) { return g.MV[m] })), moved = 0;
    for (var i = 0; i < st.P.length; i++) { var q = st.P[i]; if (key(q.p) !== key(q.h) || !Mx.eq(q.m, Mx.I)) { moved++; if (cyc.indexOf(i) < 0) return false } }
    return moved === 3;
  }
  function geometry(N) { return GEO[N] || runSync(buildGen(N)) }
  /* build the tables ahead of time, a few milliseconds at a time (call it while nothing else is planned) */
  /* one build per size, shared: a plan asked for while the tables are still being built waits for that build */
  var BUILD = {};
  function prepare(N, budget) {
    if (GEO[N]) return Promise.resolve(GEO[N]);
    if (!BUILD[N]) BUILD[N] = runSliced(buildGen(N), budget || 6).then(function (g) { delete BUILD[N]; return g }, function (e) { delete BUILD[N]; throw e });
    return BUILD[N];
  }
  /* the turns of table entry j: setup, commutator, setup undone, with what cancels between them taken out */
  function algOf(g, b, j) {
    var a = b.algs.get(j); if (a) return a;
    var s = g.SU[b.su[j]], bs = b.base[b.bx[j] >> 1].seq, core = b.bx[j] & 1 ? invSeq(g, bs) : bs;
    a = E.simplify(s.concat(core, invSeq(g, s)).map(function (m) { return g.MV[m] }));
    b.algs.set(j, a); return a;
  }

  /* ── what each slot needs, with G the turn of the whole cube (read from the corner at (−,−,−)) ── */
  function slotsOf(g, st) { var at = new Int16Array(g.S); st.P.forEach(function (q, i) { at[g.idx[key(q.p)]] = i }); return at }
  function normal(h, o) { return [h[0] === o ? 1 : h[0] === -o ? -1 : 0, h[1] === o ? 1 : h[1] === -o ? -1 : 0, h[2] === o ? 1 : h[2] === -o ? -1 : 0] }
  function refCorner(st) { var o = st.N - 1; for (var i = 0; i < st.P.length; i++) { var h = st.P[i].h; if (h[0] === -o && h[1] === -o && h[2] === -o) return st.P[i] } }
  function needs(g, st) {
    var o = g.o, G = refCorner(st).m, Gt = [G[0], G[3], G[6], G[1], G[4], G[7], G[2], G[5], G[8]], tgt = new Int16Array(st.P.length), col = [], photo = [], exact = [], want = [];
    st.P.forEach(function (q, i) { tgt[i] = g.idx[key(Mx.app(G, q.h))]; col[i] = key(Mx.app(G, normal(q.h, o))); photo[i] = q.h[2] === o });
    for (var s = 0; s < g.S; s++) {
      var hs = Mx.app(Gt, g.H[s]);
      exact[s] = g.type[s] !== "centre" || hs[2] === o;   /* wings and the photo's centres: their own piece; plain centres: a colour */
      want[s] = key(Mx.app(G, normal(hs, o)));
    }
    return { tgt: tgt, col: col, photo: photo, exact: exact, want: want };
  }
  function fits(nd, pi, s) { return nd.exact[s] ? nd.tgt[pi] === s : !nd.photo[pi] && nd.col[pi] === nd.want[s] }
  /* the wing orbit's pieces as a permutation of its slots: odd? */
  function oddWings(g, st, b) {
    var nd = needs(g, st), at = slotsOf(g, st), seen = {}, odd = 0;
    b.slots.forEach(function (s) { if (seen[s]) return; var len = 0, x = s; while (!seen[x]) { seen[x] = 1; x = nd.tgt[at[x]]; len++ } if (len % 2 === 0) odd ^= 1 });
    return !!odd;
  }
  /* 3-cycles until every slot of the orbit holds what it needs; each step takes the one that fixes the most pieces */
  function* solveOrbit(g, st, b, out, rnd) {
    for (var it = 0; it < 400; it++) {
      var nd = needs(g, st), at = slotsOf(g, st), bad = 0, k, p0, p1, p2;
      b.slots.forEach(function (s) { if (!fits(nd, at[s], s)) bad++ });
      if (!bad) return true;
      var best = -1, bg = 0, bc = 1e9, cy = b.cy, q0, q1, q2;
      for (k = 0; k < b.n; k++) {
        q0 = cy[3 * k]; q1 = cy[3 * k + 1]; q2 = cy[3 * k + 2]; p0 = at[q0]; p1 = at[q1]; p2 = at[q2];
        var gain = fits(nd, p0, q1) + fits(nd, p1, q2) + fits(nd, p2, q0) - fits(nd, p0, q0) - fits(nd, p1, q1) - fits(nd, p2, q2);
        if (gain < bg || gain <= 0) continue;
        var c = b.co[k] + rnd() * .5;   /* among equals, not always the same one: people vary too */
        if (gain > bg || c < bc) { best = k; bg = gain; bc = c }
      }
      if (best < 0) {
        /* no 3-cycle fixes a piece: two photo pieces swapped, every other piece right (an odd permutation, and 3-cycles
           are even). Plain centres of one colour are interchangeable, so one of them lends its place: a 3-cycle puts a
           photo piece home and the other one on a plain place; the next one then puts three pieces right */
        /* also for the few wing 3-cycles no setup of two turns reaches: one that puts a piece home and moves a right
           one changes which pieces are left, and a 3-cycle that fixes them is then found */
        var even = [], lend = [];
        for (k = 0; k < b.n; k++) {
          q0 = cy[3 * k]; q1 = cy[3 * k + 1]; q2 = cy[3 * k + 2]; p0 = at[q0]; p1 = at[q1]; p2 = at[q2];
          var f0 = fits(nd, p2, q0), f1 = fits(nd, p0, q1), f2 = fits(nd, p1, q2), w0 = fits(nd, p0, q0), w1 = fits(nd, p1, q1), w2 = fits(nd, p2, q2);
          if (f0 + f1 + f2 < w0 + w1 + w2 || !(f0 && !w0 || f1 && !w1 || f2 && !w2)) continue;
          even.push(k);
          if (!(nd.exact[q0] && nd.exact[q1] && nd.exact[q2])) lend.push(k);
        }
        if (lend.length) even = lend;
        if (!even.length) return false;
        best = even[Math.floor(rnd() * even.length)];
      }
      var mvs = algOf(g, b, best);
      E.run(st, mvs); out.push(mvs);
      yield;
    }
    return false;
  }

  /* ── odd cubes: the inner 3×3 with CFOP ── */
  var PRE = ["y", "y'", "y2", "x", "x y", "x y'", "x y2", "x'", "x' y", "x' y'", "x' y2", "x2", "x2 y", "x2 y'", "x2 y2", "z", "z y", "z y'", "z y2", "z'", "z' y", "z' y'", "z' y2"];
  var FIX = ["U", "U'", "U2", "D", "D'", "D2", "R", "R'", "L", "L'"];
  function sub3(st) {
    var o = st.N - 1, s3 = E.create(3), by = {}, sg = function (v) { return v.map(function (x) { return x > 0 ? 2 : x < 0 ? -2 : 0 }) };
    s3.P.forEach(function (q) { by[key(q.h)] = q });
    st.P.forEach(function (q) {
      if (!q.h.every(function (x) { return x === 0 || Math.abs(x) === o })) return;
      var t = by[key(sg(q.h))]; if (t) { t.p = sg(q.p); t.m = q.m.slice() }
    });
    return s3;
  }
  function relabel(s) { var m = {}; for (var i = 0; i < 6; i++) m[s[i * 9 + 4]] = "URFDLB"[i]; return s.replace(/./g, function (ch) { return m[ch] || ch }) }
  /* a 3×3 token as layer moves of the N-cube: a wide move takes the outer layer and every inner layer up to the middle */
  function bigTok(t, N) {
    var c = t[0], rot = "xyz".indexOf(c) >= 0, wide = !rot && c !== c.toUpperCase() || /w/.test(t), tok = wide ? c.toUpperCase() + t.replace(/^[a-zA-Z]w?/, "") : t;
    var out = E.tokens(tok, N).map(function (m) { var r = { a: m.a, l: m.l, d: m.d, h: !!m.h }; if (rot) r.whole = true; return r });
    if (!wide) return out;
    var m0 = out[0], mid = (N - 1) / 2;
    for (var l = Math.min(m0.l, mid); l <= Math.max(m0.l, mid); l++) if (l !== m0.l) out.push({ a: m0.a, l: l, d: m0.d, h: m0.h });
    return out;
  }
  function* inner3(st, CFOP, rnd) {
    var s3 = sub3(st), fc = E.facelets3(s3);
    if (!fc || fc.indexOf("?") >= 0) return null;
    var order = PRE.slice().sort(function () { return rnd() - .5 }), best = null, good = 0, i;
    var tryOne = function (pre, fix) {
      try {
        var cc = CFOP.Cube.fromString(fc), seq = (pre + " " + (fix || "")).trim(); if (seq) cc.move(seq);
        var sl = CFOP.solve(relabel(cc.asString()), { tps: 11 }); if (!sl.stats.solved) return;
        var all = (pre ? pre.split(" ").map(function (t) { return { t: t, phase: "inspect", ms: 300, pause: 150, rot: true } }) : [])
          .concat(fix ? [{ t: fix, phase: "cross", ms: 110, pause: 0 }] : []).concat(sl.moves);
        var t3 = E.copy(s3); all.forEach(function (m) { E.run(t3, E.tokens(m.t, 3)) });
        if (!E.pictureSolved(t3)) return;   /* the photo's centre would end up turned */
        good++; if (!best || all.length < best.length) best = all;
      } catch (e) { }
    };
    /* the cube as it is held first, then other ways of holding it; after the first good one, three more, the shortest wins */
    tryOne(""); yield;
    for (i = 0; i < order.length && !(best && good > 3); i++) { tryOne(order[i]); yield }
    /* rarely no way of holding it leaves the photo's centre straight: one extra turn at the start changes everything */
    for (i = 0; i < 60 && !best; i++) { tryOne(order[i % order.length], FIX[i % FIX.length]); yield }
    return best;
  }

  /* ── holding it like a person: before a 3-cycle the whole cube is turned when the work is easier from another side
     (back and bottom layers and front-to-back slices are awkward for the fingers); every later turn is then the same
     turn seen from the new grip: about axis W·e, layer mirrored if that points the other way ── */
  var GRIPS = [null, ["y", 1], ["y", -1], ["y", 2], ["x", 1], ["x", -1], ["x", 2]];
  function remap(mv, W, N) {
    var e = [0, 0, 0]; e[AXI[mv.a]] = 1; var v = Mx.app(W, e), c = v[0] ? 0 : v[1] ? 1 : 2, sg = v[c];
    return { a: "xyz"[c], l: sg > 0 ? mv.l : N - 1 - mv.l, d: mv.d * sg, h: mv.h };
  }
  /* +x right, +y up, +z toward the camera (the photo side, where the thumbs are) */
  function awkward(mv, N) {
    var side = mv.l === N - 1 ? 1 : mv.l === 0 ? -1 : 0, c;
    if (side) c = mv.a === "x" ? (side > 0 ? 0 : .15) : mv.a === "y" ? (side > 0 ? 0 : .6) : (side > 0 ? .35 : 1);
    else c = mv.a === "x" ? .2 : mv.a === "y" ? .55 : 1;
    return c * (mv.h ? 1.25 : 1);
  }
  function rotTurns(r, N) { var L = []; for (var l = 0; l < N; l++) L.push({ a: r[0], l: l, d: r[1] === 2 ? 1 : r[1], h: r[1] === 2, whole: true }); return L }

  /* ── the plan: [{L: layer moves turned together, phase, ms, pause, rot?}], the turn counts, and the check ── */
  function* planGen(st0, opts) {
    var st = E.copy(st0);   /* first: the cube may be turned while the tables are still being built */
    opts = opts || {};
    var N = st0.N, rnd = opts.random || Math.random, tps = opts.tps || { 4: 9.5, 5: 9, 6: 8.5, 7: 8 }[N] || 8, CFOP = opts.CFOP;
    if (N < 4) throw new Error("BigSolver is for 4×4 and bigger");
    var g = GEO[N] || (yield* buildGen(N)), P = [], W = Mx.I, counts = { inspect: 0, inner: 0, corners: 0, parity: 0, edges: 0, centres: 0, regrips: 0 };
    /* a turn's time: inner slices are a little slower to grip than outer layers */
    var ms = function (mv) { return 1000 / tps * (.75 + rnd() * .5) * (mv.h ? 1.5 : 1) * (mv.l === 0 || mv.l === N - 1 || mv.whole ? 1 : 1.1) };
    /* rec: write turns into the plan as the hands do them (seen from the grip W; the state has them already);
       add: turn them on the state too */
    var rec = function (L, phase, pause, rot) {
      var X = W === Mx.I ? L : L.map(function (m) { var r = remap(m, W, N); if (m.whole) r.whole = true; return r });
      var e = { L: X, phase: phase, ms: ms(X[0]), pause: pause || 0 }; if (rot) e.rot = true; P.push(e); counts[phase]++; return e;
    };
    var add = function (L, phase, pause, rot) { var e = rec(L, phase, pause, rot); E.run(st, L.map(function (m) { return { a: m.a, l: m.l, d: m.d, h: m.h } })); return e };
    /* before a 3-cycle: from which side is it easiest? Returns what is left of the pause after turning the cube */
    var grip = function (mvs, phase, pause) {
      var best = null, bc = 1e9;
      for (var i = 0; i < GRIPS.length; i++) {
        var r = GRIPS[i], Wn = r ? Mx.mul(Mx.rotOf({ a: r[0], l: 0, d: r[1] === 2 ? 1 : r[1], h: r[1] === 2 }), W) : W, c = r ? (r[1] === 2 ? 1.7 : 1.1) : 0;
        for (var k = 0; k < mvs.length; k++) c += awkward(remap(mvs[k], Wn, N), N);
        c += rnd() * .35;
        if (c < bc) { bc = c; best = { r: r, W: Wn } }
      }
      if (!best.r) return pause;
      P.push({ L: rotTurns(best.r, N), phase: phase, ms: (260 + rnd() * 100) * (best.r[1] === 2 ? 1.4 : 1), pause: pause, rot: true });
      W = best.W; counts.regrips++;
      return 90 + rnd() * 130;
    };
    if (N % 2) {
      if (!CFOP) throw new Error("odd cubes need the CFOP solver");
      var c3 = yield* inner3(st, CFOP, rnd); if (!c3) return null;
      var started = false;
      c3.forEach(function (m) {
        /* inspection: the whole-cube turns before the first layer turn (after it, they are part of the solve) */
        var insp = m.rot && m.phase === "inspect" && !started; if (!insp && !m.rot) started = true;
        var e = add(bigTok(m.t, N), insp ? "inspect" : "inner", m.pause || 0, m.rot);
        if (m.rot && !insp) counts.inner--;   /* turns of the whole cube are not layer turns */
        e.ms = m.rot ? m.ms : Math.max(e.ms * .8, m.ms * 1.35);   /* a big cube turns slower than a 3×3 */
      });
    } else {
      (E.orient(st) || []).forEach(function (r) { add(rotTurns(r, N), "inspect", 150, true).ms = 300 });
      var s2 = E.create(2), byh = {}; s2.P.forEach(function (q) { byh[key(q.h)] = q });
      st.P.forEach(function (q) { if (q.n !== 3) return; var t = byh[key(q.h.map(Math.sign))]; t.p = q.p.map(Math.sign); t.m = q.m.slice() });
      var r2 = E.solve2(s2);
      if (r2.pre.length) throw new Error("the corner at (−,−,−) should be home after inspection");
      r2.moves.forEach(function (m, i) { add([{ a: m.a, l: m.l ? N - 1 : 0, d: m.d, h: !!m.h }], "corners", i ? 0 : 250) });
    }
    yield;
    var first = true, k, segs;
    /* each 3-cycle: a look for the pieces (a pause), maybe a turn of the whole cube, then its turns without a stop */
    var write = function (phase) {
      segs.forEach(function (mvs) {
        var pause = grip(mvs, phase, first ? 650 : phase === "edges" ? 160 + rnd() * 380 : 200 + rnd() * 420); first = false;
        mvs.forEach(function (mv, i) { rec([mv], phase, i ? 0 : pause) });
      });
    };
    /* edges: an odd orbit first gets one quarter turn of one of its inner slices, then 3-cycles */
    for (k = 0; k < g.ORB.length; k++) {
      var b = g.ORB[k]; if (b.type !== "wing") continue;
      if (oddWings(g, st, b)) {
        var h = g.H[b.slots[0]], ax = Math.abs(h[0]) === g.o ? (Math.abs(h[1]) === g.o ? 2 : 1) : 0;
        var pm = { a: "xyz"[ax], l: (h[ax] + g.o) / 2, d: rnd() < .5 ? 1 : -1, h: false };
        add([pm], "parity", grip([pm], "parity", first ? 650 : 300)); first = false;
      }
      segs = []; if (!(yield* solveOrbit(g, st, b, segs, rnd))) throw new Error("edges: no 3-cycle left on the " + N + "×" + N);
      write("edges");
    }
    first = true;
    for (k = 0; k < g.ORB.length; k++) {
      if (g.ORB[k].type !== "centre") continue;
      segs = []; if (!(yield* solveOrbit(g, st, g.ORB[k], segs, rnd))) throw new Error("centres: no 3-cycle left on the " + N + "×" + N);
      write("centres");
    }
    return { moves: P, counts: counts, turns: P.filter(function (m) { return !m.rot }).length, solved: E.pictureSolved(st) };
  }
  function plan(st, opts) { return runSync(planGen(st, opts)) }
  function planAsync(st, opts, budget) { var c = E.copy(st); return prepare(c.N, budget).then(function () { return runSliced(planGen(c, opts), budget || 6) }) }

  return { plan: plan, planAsync: planAsync, prepare: prepare, geometry: geometry, bigTok: bigTok, _sub3: sub3, _bases: function (n) { BASES = n; GEO = {}; BUILD = {} },
    /* for the tests: table entry j of orbit k as its three places and its turns */
    _entry: function (N, k, j) { var g = geometry(N), b = g.ORB[k]; return { cyc: [b.cy[3 * j], b.cy[3 * j + 1], b.cy[3 * j + 2]], moves: algOf(g, b, j) } } };
});
