// Optimises every .glb in app/src/main/assets/models into tools/out/ (dedupe, weld, prune, quantize; no compression
// that needs an extra decoder). The originals are never touched; compare and copy over by hand.
import { NodeIO } from "@gltf-transform/core"; import { ALL_EXTENSIONS } from "@gltf-transform/extensions"; import { dedup, prune, weld, quantize } from "@gltf-transform/functions";
import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname), src = path.join(here, "../app/src/main/assets/models"), out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true }); const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of fs.readdirSync(src).filter((f) => f.endsWith(".glb"))) {
  const doc = await io.read(path.join(src, f)); await doc.transform(dedup(), weld(), prune(), quantize());
  await io.write(path.join(out, f), doc); console.log(f, fs.statSync(path.join(src, f)).size, "→", fs.statSync(path.join(out, f)).size, "bytes");
}
