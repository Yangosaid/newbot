// Downloads CC0 assets from Poly Haven (polyhaven.com, public domain) into tools/cache/polyhaven/<id>/.
// Usage: node fetch-polyhaven.mjs <asset_id> [resolution=1k]   e.g. node fetch-polyhaven.mjs studio_small_09 1k
// Never writes into the app; copy what you need into app/src/main/assets by hand.
import fs from "node:fs"; import path from "node:path";
const id = process.argv[2] || "studio_small_09", res = process.argv[3] || "1k";
const info = await (await fetch(`https://api.polyhaven.com/info/${id}`)).json();
const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
const dir = path.join(path.dirname(new URL(import.meta.url).pathname), "cache", "polyhaven", id); fs.mkdirSync(dir, { recursive: true });
const want = [];
if (files.hdri) { want.push(files.hdri[res].hdr.url); if (files.tonemapped) want.push(files.tonemapped.url); }
for (const k of ["Diffuse", "nor_gl", "Rough", "AO"]) if (files[k]?.[res]?.jpg) want.push(files[k][res].jpg.url);
for (const u of want) { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); fs.writeFileSync(path.join(dir, decodeURIComponent(path.basename(u))), Buffer.from(await r.arrayBuffer())); console.log("saved", path.basename(u)); }
fs.writeFileSync(path.join(dir, "LICENSE.txt"), `${info.name} by ${Object.keys(info.authors || {}).join(", ")}\nPoly Haven, CC0 (public domain): https://polyhaven.com/a/${id}\n`);
