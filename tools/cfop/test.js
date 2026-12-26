// Solves 200 random scrambles with the built bundle and checks every solution really solves the cube.
global.window = {}; require("../out/cfop.js"); const C = window.CFOP;
let ok = 0, turns = 0, rot = 0, ms = 0; const N = 200;
for (let i = 0; i < N; i++) {
  const c = new C.Cube(); c.move(C.scramble(22)); const r = C.solve(c.asString());
  r.moves.forEach(m => c.move(m.t)); if (c.isSolved()) ok++; turns += r.stats.turns; rot += r.stats.rotations; ms += r.stats.ms;
}
console.log(`solved ${ok}/${N}, average ${(turns / N).toFixed(1)} turns + ${(rot / N).toFixed(1)} rotations, ${(ms / N / 1000).toFixed(1)} s at the default speed`);
process.exit(ok === N ? 0 : 1);
