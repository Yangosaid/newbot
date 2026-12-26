// Checks that every tool of the pipeline really works, and says which are missing. Exit code 1 if a required one fails.
import { execSync } from "node:child_process"; import fs from "node:fs";
const sh = (c) => { try { return execSync(c, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return null; } };
const net = async (u) => { try { return (await fetch(u, { method: "HEAD" })).status < 500; } catch { return false; } };
const rows = [
  ["node", true, sh("node --version")],
  ["gltf-transform", true, sh("npx --no-install gltf-transform --version")],
  ["playwright (browser tests)", false, sh("node -e \"require('playwright');console.log('ok')\"")],
  ["blender (headless)", false, sh("blender --version | head -1")],
  ["java / gradle build (CI builds the APKs)", false, sh("java -version 2>&1 | grep -i version | head -1")],
  ["Poly Haven API", false, (await net("https://api.polyhaven.com/types")) ? "reachable" : null],
  ["three.js bundle", true, fs.existsSync(new URL("../app/src/main/assets/lib/three-bundle.js", import.meta.url)) ? "present" : null],
];
let bad = 0; for (const [n, req, v] of rows) { console.log(`${v ? "✔" : req ? "✘" : "–"} ${n}${v ? ": " + v : req ? ": MISSING" : ": not available here"}`); if (req && !v) bad++; }
process.exit(bad ? 1 : 0);
