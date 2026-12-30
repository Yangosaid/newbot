# window frost for a block: fern-like ice (side branches at 60 degrees) growing in from the corners and edges, plus a thin rim.
# python3 frostmask.py W H SCALE SEED OUT.npy [top bottom]
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
W, H, SC, seed, out = float(sys.argv[1]), float(sys.argv[2]), float(sys.argv[3]), int(sys.argv[4]), sys.argv[5]; KT = float(sys.argv[6]) if len(sys.argv) > 6 else 1; KB = float(sys.argv[7]) if len(sys.argv) > 7 else .45
SS = 2; w, h = int(W * SC * SS), int(H * SC * SS); u = SC * SS; rng = random.Random(seed)
img = Image.new("L", (w, h), 0); d = ImageDraw.Draw(img)
def stem(x, y, ang, L, wd, depth, k):
    st = 1.5 * u; n = max(2, int(L / st)); bend = rng.uniform(-.008, .008)
    for i in range(n):
        ang += bend + rng.uniform(-.02, .02); nx, ny = x + math.cos(ang) * st, y + math.sin(ang) * st
        if not (-2 <= nx <= w + 2 and -2 <= ny <= h + 2): return
        v = k * (1 - .55 * i / n); c = int(255 * v); ox = max(1, round(wd * (1 - .6 * i / n)))
        d.line((x, y, nx, ny), fill=max(c, img.getpixel((min(w - 1, max(0, int(nx))), min(h - 1, max(0, int(ny)))))), width=ox); x, y = nx, ny
        if depth < 2 and i > 0:
            for sg in (-1, 1):
                if rng.random() < (.9 if depth == 0 else .55): stem(x, y, ang + sg * math.pi / 3 + rng.uniform(-.08, .08), L * (1 - i / n) * rng.uniform(.18, .42) + 1.5 * u, wd * .62, depth + 1, v * .82)
def corner(cx, cy, dx, dy, k):
    for i in range(int(13 * k) + 2):                       # along the horizontal edge, thinning out
        q = rng.random() ** 1.6; x = cx + dx * q * w * .42; L = (46 * (1 - q) ** 1.2 + 7) * u * k * rng.uniform(.55, 1.1); stem(x, cy, math.atan2(dy, dx * rng.uniform(-.25, .8)), L, 1.5 * u * .55, 0, .95)
    for i in range(int(10 * k) + 2):                       # down the vertical edge
        q = rng.random() ** 1.6; y = cy + dy * q * h * .5; L = (40 * (1 - q) ** 1.2 + 6) * u * k * rng.uniform(.55, 1.1); stem(cx, y, math.atan2(dy * rng.uniform(-.25, .8), dx), L, 1.5 * u * .55, 0, .9)
corner(0, 0, 1, 1, KT); corner(w, 0, -1, 1, KT * .92); corner(0, h, 1, -1, KB); corner(w, h, -1, -1, KB * 1.1)
img = img.filter(ImageFilter.GaussianBlur(.28 * u)).resize((w // SS, h // SS), Image.LANCZOS); A = np.asarray(img, np.float32) / 255; hh, ww = A.shape
yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32); e = np.minimum(np.minimum(xx, ww - 1 - xx), np.minimum(yy, hh - 1 - yy)) / SC
r2 = np.random.default_rng(seed); nz = sum(np.asarray(Image.fromarray((r2.random((int(H / q) + 2, int(W / q) + 2)) * 255).astype(np.uint8)).resize((ww, hh), Image.BICUBIC), np.float32) / 255 * k for q, k in ((26, .5), (9, .3), (3.2, .2)))
rim = np.clip(1 - e / (5 + 9 * nz), 0, 1) ** 1.5 * (.35 + .65 * nz)                    # a thin matt rim, uneven
yk = np.clip(1 - yy / hh, 0, 1); mist = np.exp(-e / 17) * .30 * (.25 + .75 * nz) * (.45 + .55 * yk)
A = np.clip(A * 1.05 + rim * .75 + mist, 0, 1); np.save(out, A.astype(np.float32)); Image.fromarray((A * 255).astype(np.uint8)).save(out.replace(".npy", ".png"))
