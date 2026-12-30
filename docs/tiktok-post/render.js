/* Saves the 4 photos of post.html as 1080×1920 JPEG files (TikTok photo post), next to this file:
     node docs/tiktok-post/render.js
   Needs Playwright with Chromium (as the browser tests do). It stops with an error if the font did not load, or if
   any text spills out of its box or into the areas TikTok covers with its own buttons and caption */
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const dir = __dirname;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
  await p.goto("file://" + path.join(dir, "post.html"));
  await p.evaluate(() => document.fonts.ready);
  const font = await p.evaluate(() => document.fonts.check('700 40px "Barlow Condensed"'));
  if (!font) throw new Error("the font did not load");
  const ids = ["p1", "p2", "p3", "p4"];
  // nothing may spill out of its card or past the area kept clear of TikTok's buttons and caption
  const over = await p.evaluate(() => [...document.querySelectorAll(".s")].map(s => {
    const S = s.getBoundingClientRect(), bad = [];
    s.querySelectorAll(".in *").forEach(e => {
      const r = e.getBoundingClientRect();
      if (r.width && (r.bottom - S.top > 960 * 0.72 + 1 || r.right - S.left > 540 * 0.845 + 1)) bad.push(e.className || e.tagName);
      if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) bad.push("spills out: " + (e.className || e.tagName));
    });
    return { id: s.id, bad };
  }));
  over.forEach(o => console.log(o.id, o.bad.length ? "OUTSIDE: " + o.bad.join(", ") : "inside the clear area"));
  for (let i = 0; i < ids.length; i++) {
    const out = path.join(dir, "photo" + (i + 1) + ".jpg");
    await p.locator("#" + ids[i]).screenshot({ path: out, type: "jpeg", quality: 92 });
    console.log("saved", path.basename(out));
  }
  await b.close();
  if (over.some(o => o.bad.length)) process.exit(1);
})();
