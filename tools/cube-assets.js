#!/usr/bin/env node
/* 📦 The files of the shared assets folder that the cube app (cube.html) uses.
   Every flavor of the app shares app/src/main/assets. cube.html never opens another game, so the cube APK keeps only
   the files listed in app/cube-assets.txt (app/build.gradle leaves the rest out). The other flavors keep every file.
     node tools/cube-assets.js           writes app/cube-assets.txt
     node tools/cube-assets.js --check   exits 1 if app/cube-assets.txt is out of date
   A path that cube.html builds at run time must be listed in DYNAMIC below, or this script stops: a file it cannot see
   would be missing from the APK. tools/cube-tests/assets.browser.js then runs the game from these files only. */
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), A = path.join(ROOT, "app/src/main/assets"), OUT = path.join(ROOT, "app/cube-assets.txt");

function build() {
  const html = fs.readFileSync(path.join(A, "cube.html"), "utf8");
  const all = [];
  (function walk(d) {
    for (const f of fs.readdirSync(path.join(A, d), { withFileTypes: true })) {
      const p = d ? d + "/" + f.name : f.name;
      if (f.isDirectory()) walk(p); else all.push(p);
    }
  })("");
  const exists = new Set(all), dirs = new Set(all.filter(p => p.includes("/")).map(p => p.split("/")[0]));
  // float.html: the Android side can show its floating overlay in any flavor
  const keep = new Set(["cube.html", "float.html"]);
  const need = p => { if (!exists.has(p)) throw new Error("cube.html uses " + p + ", which is not in the assets"); keep.add(p); };

  // 1. every quoted name of an existing file: <script src>, CSS url(), tx("textures/..."), "mocap/grip.json" ...
  for (const m of html.matchAll(/["'(]([\w./-]+\.[a-z0-9]{2,5})["')]/gi)) {
    const p = m[1].replace(/^\.\//, "");
    if (exists.has(p)) keep.add(p);
  }

  // 2. the announcer's recorded lines: only the categories cube.html asks for
  function voice() {
    const src = fs.readFileSync(path.join(A, "voice/ryan/lines.js"), "utf8");
    const VLR = JSON.parse(src.match(/window\.VLR=(\{.*?\});/s)[1]), VRF = JSON.parse(src.match(/window\.VRF=(\{.*?\});/s)[1]);
    const cats = new Set();
    for (const m of html.matchAll(/(?<!function )\bryan\(/g)) {
      const args = callArgs(html, m.index + m[0].length);
      // every call names its categories in quotes, e.g. ryan(r.best?"fast":"sup"); a call with none is unknown here
      const lits = [...args.matchAll(/"([a-z_]+)"/g)].map(x => x[1]);
      if (!lits.length) throw new Error("ryan(" + args + "): teach tools/cube-assets.js which categories this call can play");
      lits.forEach(c => { if (!VLR[c]) throw new Error("no voice category " + c); cats.add(c); });
    }
    for (const c of cats) for (const line of VLR[c]) { if (!VRF[line]) throw new Error("no file for: " + line); need("voice/ryan/" + VRF[line][0]); }
    need("voice/ryan/lines.js");
  }

  // 3. paths cube.html builds at run time. Each one must be known here.
  const DYNAMIC = {
    '"voice/ryan/"+f[0]': voice,
    '"sfx/"+n+".wav"': () => { for (const m of html.matchAll(/sfxPlay\("([a-z0-9_]+)"/g)) need("sfx/" + m[1] + ".wav"); },
    '"textures/dark_wood/dark_wood_"+n+"_512.jpg"': () => {
      for (const m of html.matchAll(/\bwood\("([a-z_]+)"/g)) need("textures/dark_wood/dark_wood_" + m[1] + "_512.jpg");
    },
    '"models/hand_"+(side==="L"?"left":"right")+".glb"': () => { need("models/hand_left.glb"); need("models/hand_right.glb"); },
    "ASSET+u": () => {}, // tx(u): its arguments are quoted paths, found in step 1
  };
  const found = new Set();
  // a quoted folder of the assets followed by "+": a path put together at run time
  for (const m of html.matchAll(/"([\w-]+)\/[^"]*"\+/g)) {
    if (!dirs.has(m[1])) continue;
    const expr = m[0].slice(0, -1) + "+" + callArgs(html, m.index + m[0].length, true);
    if (!DYNAMIC[expr]) throw new Error("cube.html builds a path at run time that tools/cube-assets.js does not know: " + expr);
    found.add(expr);
  }
  // every ASSET+...: a quoted path must exist; anything else must be known
  for (const m of html.matchAll(/ASSET\+/g)) {
    const expr = callArgs(html, m.index + 6, true);
    if (/^"[^"]*"$/.test(expr)) { need(expr.slice(1, -1)); continue; }
    if (/^"([\w-]+)\/[^"]*"\+/.test(expr)) continue; // a folder joined with a value: checked just above
    if (!DYNAMIC["ASSET+" + expr]) throw new Error("cube.html builds a path at run time that tools/cube-assets.js does not know: ASSET+" + expr);
    found.add("ASSET+" + expr);
  }
  for (const k of Object.keys(DYNAMIC)) { if (!found.has(k)) throw new Error("no longer in cube.html, remove it from DYNAMIC: " + k); DYNAMIC[k](); }

  // 4. the licence that sits next to every file we ship
  for (const p of [...keep]) {
    const d = path.posix.dirname(p);
    for (const q of all) if (path.posix.dirname(q) === d && /licen[cs]e|^ofl-/i.test(path.posix.basename(q))) keep.add(q);
  }
  return [...keep].sort();
}

/* the text of a call's arguments (or, with rest=true, of the rest of an expression) up to its closing ")" or the "," or
   ";" that ends it, skipping nested brackets and quoted strings */
function callArgs(s, i, rest) {
  let d = 0, j = i;
  for (; j < s.length; j++) {
    const c = s[j];
    if (c === '"' || c === "'") { const q = c; j++; while (s[j] !== q) { if (s[j] === "\\") j++; j++; } continue; }
    if (c === "(" || c === "[" || c === "{") d++;
    else if (c === ")" || c === "]" || c === "}") { if (d === 0) break; d--; }
    else if ((c === "," || c === ";") && d === 0) break;
  }
  return s.slice(i, j);
}

const list = build();
const text = "# Files of app/src/main/assets that go into the cube APK (made by tools/cube-assets.js; do not edit by hand)\n" + list.join("\n") + "\n";
if (process.argv.includes("--check")) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
  if (cur !== text) { console.error("app/cube-assets.txt is out of date: run node tools/cube-assets.js"); process.exit(1); }
  console.log("app/cube-assets.txt is up to date (" + list.length + " files)");
} else {
  fs.writeFileSync(OUT, text);
  console.log("wrote app/cube-assets.txt: " + list.length + " files");
}
module.exports = { build };
