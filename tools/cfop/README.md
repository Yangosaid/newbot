# Human-like CFOP solver
Builds `app/src/main/assets/lib/cfop.js`, the solver the cube game uses for 3×3 solves.

    npm install
    npm run build    # -> tools/out/cfop.js (copy it to app/src/main/assets/lib/cfop.js)
    npm test         # 200 random scrambles, every solution is checked on a cube model

How a solve is made (`cfop-human.js`):
- [rubiks-cube-solver](https://www.npmjs.com/package/rubiks-cube-solver) (MIT) gives the Fridrich steps: cross, F2L, OLL, PLL.
- [cubejs](https://www.npmjs.com/package/cubejs) (MIT) is the cube model used to check and replay every move.
- The cross is replaced by an optimal one (search over the 4 cross edges, average 5.8 moves, never more than 7), done on the bottom after an x2/z2 in inspection, as cubers do.
- Before each F2L pair, OLL and PLL the cube is turned (y, y', y2) to the side where the algorithm uses the cheapest moves (R and U first, B, D and S last), and repeated moves are merged.
- Every move gets a fingertrick (right/left wrist, index flick, push, pull, regrip) and a duration; there are pauses to look for the next pair, the OLL and the PLL.

Result: about 60 turns and 4 cube rotations per solve. `window.CFOP.solve(facelets)` takes the 54-letter state (URFDLB order) and returns the moves with phase, fingertrick, time and pause.
Licences: `app/src/main/assets/lib/LICENSE-rubiks-cube-solver.txt`, `LICENSE-cubejs.txt`.
