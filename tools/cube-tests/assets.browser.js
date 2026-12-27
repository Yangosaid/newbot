/* 📦 The cube APK keeps only the files in app/cube-assets.txt. This test serves exactly those files (nothing else) and
   plays the game with the announcer's voice on: gifts for a 3x3 and a 4x4, taps for a 2x2, a full solve and its close-up.
   It fails if the page asks for any file that is not there, if a voice category the page plays is not in the list, or
   if app/cube-assets.txt is out of date.     node tools/cube-tests/assets.browser.js   (about 1 to 2 minutes)
   APK_ASSETS=<folder> runs the game from another folder instead, e.g. the assets/ unpacked from a built cube APK. */
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const ROOT = path.join(__dirname, "../.."), A = path.join(ROOT, "app/src/main/assets");

const chk = spawnSync(process.execPath, [path.join(ROOT, "tools/cube-assets.js"), "--check"], { encoding: "utf8" });
if (chk.status !== 0) { console.error(chk.stderr || chk.stdout); process.exit(1); }
const list = fs.readFileSync(path.join(ROOT, "app/cube-assets.txt"), "utf8").split("\n").filter(l => l && !l.startsWith("#"));

const own = !process.env.APK_ASSETS, dir = own ? fs.mkdtempSync(path.join(os.tmpdir(), "cube-apk-")) : path.resolve(process.env.APK_ASSETS);
if (own) for (const p of list) { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.copyFileSync(path.join(A, p), path.join(dir, p)); }
const MIME = { html: "text/html", js: "text/javascript", json: "application/json", jpg: "image/jpeg", png: "image/png", glb: "model/gltf-binary",
  hdr: "application/octet-stream", wav: "audio/wav", mp3: "audio/mpeg", ttf: "font/ttf", woff2: "font/woff2", txt: "text/plain", md: "text/markdown" };
const asked = new Set(), missing = [];
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split("?")[0]).replace(/^\/+/, ""), f = path.join(dir, p);
  if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { missing.push(p); r.writeHead(404); r.end(); return; }
  asked.add(p); r.writeHead(200, { "Content-Type": MIME[p.split(".").pop()] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
});

(async () => {
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  const port = server.address().port, base = "http://127.0.0.1:" + port + "/";
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
  const p = await b.newPage({ viewport: { width: 361, height: 781 } });
  const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  p.on("requestfailed", q => { if (q.url().startsWith(base)) errs.push("request failed: " + q.url().slice(base.length)); });
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem("cube1", JSON.stringify({ voice: true, vol: 80 })); });
  await p.goto(base + "cube.html");
  await p.waitForFunction(() => window.ARMS && window.CFOP, null, { timeout: 90000 });
  // which announcer categories the page plays, to compare with the list
  await p.evaluate(() => { const o = window.ryan; window.__cats = []; window.ryan = function (c) { window.__cats.push(c); return o.apply(this, arguments); }; });
  await p.evaluate(() => {
    __bus({ type: "gift", user: "u1", nick: "Sara", coins: 1, count: 1, gift: "Rose" });
    __bus({ type: "gift", user: "u2", nick: "Mateo", coins: 10, count: 1, gift: "Finger Heart" });
    for (let i = 0; i < 16; i++) __bus({ type: "like", user: "u3", nick: "Lina", count: 1 });
    __bus({ type: "comment", user: "u4", nick: "Omar", text: "hola" });
  });
  // wait for the first solve to end (its close-up and thanks), then for the 4x4 to start
  const t0 = Date.now();
  await p.waitForFunction(() => window.__cats.length > 0, null, { timeout: 240000 }).catch(() => errs.push("no solve ended within 4 minutes"));
  await p.waitForTimeout(8000);
  const cats = await p.evaluate(() => window.__cats);
  await b.close(); server.close();

  const src = fs.readFileSync(path.join(A, "voice/ryan/lines.js"), "utf8"), VLR = JSON.parse(src.match(/window\.VLR=(\{.*?\});/s)[1]),
    VRF = JSON.parse(src.match(/window\.VRF=(\{.*?\});/s)[1]);
  for (const c of new Set(cats)) for (const l of VLR[c] || []) if (!list.includes("voice/ryan/" + VRF[l][0])) errs.push("voice category " + c + " is not in the list");
  if (own) fs.rmSync(dir, { recursive: true, force: true });

  console.log("files in the list:", list.length, "| asked for by the page:", asked.size, "| solve ended after", ((Date.now() - t0) / 1000).toFixed(0), "s");
  console.log("voice categories played:", [...new Set(cats)].join(", ") || "none");
  console.log("sounds and voice files asked for:", [...asked].filter(x => /^(sfx|voice)\//.test(x)).join(", "));
  if (missing.length) errs.push("not in the list but asked for: " + [...new Set(missing)].join(", "));
  if (errs.length) { console.log("❌", errs.join("\n❌ ")); process.exit(1); }
  console.log("✅ the cube runs from " + (own ? "the files in app/cube-assets.txt alone" : dir));
})();
