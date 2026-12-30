# icons.npy (one sheet) + globe.npy -> art/icons.ttf: a colour font with one picture per character, so the texts of the page
# stay plain text. python3 iconfont.py OUT.ttf [CELL]
import sys, io, os
import numpy as np
from PIL import Image
from fontTools.fontBuilder import FontBuilder
from fontTools.ttLib.tables._g_l_y_f import Glyph as G0
from fontTools.ttLib import newTable
from fontTools.ttLib.tables.sbixStrike import Strike
from fontTools.ttLib.tables.sbixGlyph import Glyph
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from iconlist import ICONS; here = "."     # reads the renders in the work folder it is run in
def tone(x): return np.clip((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0, 1) ** (1 / 2.2)
def rgba(f, k=1.0): q = np.load(os.path.join(here, f)); a = np.clip(q[..., 3:], 0, 1); return Image.fromarray((np.dstack([tone(q[..., :3] / np.maximum(a, 1e-3) * k), a]) * 255 + .5).astype(np.uint8), "RGBA")
def small(im, sz):                                                       # premultiplied, so no dark rim appears
    a = np.asarray(im, np.float32) / 255; p = np.dstack([a[..., :3] * a[..., 3:], a[..., 3:]]); ch = [np.asarray(Image.fromarray(p[..., k]).resize(sz, Image.LANCZOS)) for k in range(4)]; al = np.clip(ch[3], 0, 1); return Image.fromarray((np.dstack([np.clip(c / np.maximum(al, 1e-3), 0, 1) for c in ch[:3]] + [al]) * 255 + .5).astype(np.uint8), "RGBA")
out = sys.argv[1]; CELL = int(sys.argv[2]) if len(sys.argv) > 2 else 144; ADV, UPM = 1.22, 1000; PPEM = round(CELL / ADV); LOW = -.26
sheet = rgba("icons.npy"); COL = 8; px = sheet.width // COL; pics = []
for k, i in enumerate(ICONS): pics.append((i[0], ord(i[1]), small(sheet.crop((k % COL * px, k // COL * px, k % COL * px + px, k // COL * px + px)), (CELL, CELL))))
if os.path.exists(os.path.join(here, "globe.npy")):
    g = Image.new("RGBA", (CELL, CELL)); d = round(CELL * .84); g.paste(small(rgba("globe.npy"), (d, d)), ((CELL - d) // 2,) * 2); pics += [("globe", 0x1F30E, g), ("globe2", 0x1F30D, g)]
names = [".notdef", "vs16"] + [p[0] for p in pics]; CM = {0xFE0F: "vs16", **{p[1]: p[0] for p in pics}, 0x1F497: "heart2", 0x1F495: "heart2"};   # the other pink hearts are the same heart
fb = FontBuilder(UPM, isTTF=True); fb.setupGlyphOrder(names); fb.setupCharacterMap(CM); fb.setupGlyf({n: G0() for n in names}); w = round(ADV * UPM); fb.setupHorizontalMetrics({n: (0 if n == "vs16" else w, 0) for n in names}); fb.setupHorizontalHeader(ascent=950, descent=-250); fb.setupNameTable({"familyName": "MIcons", "styleName": "Regular"}); fb.setupOS2(sTypoAscender=950, sTypoDescender=-250, usWinAscent=950, usWinDescent=250); fb.setupPost()
sb = newTable("sbix"); sb.version = 1; sb.flags = 1; st = Strike(ppem=PPEM, resolution=72); n0 = 0
for n in names: st.glyphs[n] = Glyph(glyphName=n)
for n, c, im in pics:
    b = io.BytesIO(); im.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG).save(b, "PNG", optimize=True); n0 += b.tell(); st.glyphs[n] = Glyph(glyphName=n, graphicType="png ", imageData=b.getvalue(), originOffsetX=0, originOffsetY=round(LOW * PPEM))
sb.strikes = {PPEM: st}; fb.font["sbix"] = sb; fb.save(out); print(len(pics), "icons,", n0, "bytes of pictures, font", os.path.getsize(out)); print("unicode-range:" + ",".join("U+%X" % c for c in sorted(CM)))
