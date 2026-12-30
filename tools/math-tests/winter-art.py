#!/usr/bin/env python3
"""The winter look of the math game (build 288): the pictures embedded in app/src/main/assets/math.html.

  frost-l / frost-r  window frost for the top corners of the cards: straight stems from the edges with fern-like side
                     branches at +-60 degrees (ice grows hexagonally), shorter towards the tip, and a light mist in
                     the corner. WebP with alpha, 256 x 192
  aurora             a curtain of northern lights: vertical rays, a sharp green lower edge fading up to teal and
                     violet, a second fainter curtain behind. WebP with alpha, 720 x 260
  cap                snow lying on the top edge of a card, thinning out at both ends, an uneven top, a few small
                     overhangs, lit from above and shaded underneath. SVG (vector, no filters), 300 x 16

Nature only: no holiday signs of any kind. Fixed seeds, so the output is the same every time.
Run: python3 tools/math-tests/winter-art.py OUT_DIR   (needs numpy and Pillow with WebP; for development only, the
app does not use this script). It writes OUT_DIR/assets.txt (FROSTL, FROSTR, AURORA: base64 WebP), OUT_DIR/cap.txt
(the SVG as a data URL) and two PNGs to look at; the page holds the same strings in its winter CSS.
"""
import sys, math, random, base64, io, urllib.parse
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]
rng = random.Random(288); nrng = np.random.default_rng(288)

def frost(W=256, H=192, S=4):
    # window frost: straight stems from the edges with fern-like side branches at +-60 degrees (ice grows hexagonally),
    # the side branches shorter towards the tip; a light mist in the corner
    w, h = W * S, H * S
    img = Image.new("L", (w, h), 0); d = ImageDraw.Draw(img)
    diag = math.hypot(w, h)
    def seg(x, y, nx, ny, wd, k):
        v = max(0.0, 1 - math.hypot(nx, ny) / (diag * 0.6)) * k
        d.line((x, y, nx, ny), fill=int(255 * min(1, v)), width=max(1, round(wd)))
    def stem(x, y, ang, L, wd, depth, k):
        step = 2.5 * S / 4; n = int(L / step); every = 2
        for i in range(n):
            ang += rng.uniform(-0.012, 0.012)
            nx, ny = x + math.cos(ang) * step, y + math.sin(ang) * step
            if nx < 0 or ny < 0 or nx > w or ny > h: return
            seg(x, y, nx, ny, wd, k); x, y = nx, ny
            if depth < 2 and i % every == 0 and i > 1:
                rem = 1 - i / n
                for sg in (-1, 1):
                    if rng.random() < 0.85:
                        stem(x, y, ang + sg * math.pi / 3, L * rem * rng.uniform(0.16, 0.27), wd * 0.6, depth + 1, k * 0.8)
    for i in range(24):   # stems from the top edge
        t = rng.random() ** 1.5
        stem(t * w * 0.7, 0, math.pi / 2 + rng.uniform(-0.55, 0.3), ((1 - t) * 175 + 34) * S / 4, 1.4 * S / 4, 0, 0.95)
    for i in range(18):   # from the left edge
        t = rng.random() ** 1.5
        stem(0, t * h * 0.7, rng.uniform(-0.3, 0.55), ((1 - t) * 150 + 34) * S / 4, 1.4 * S / 4, 0, 0.95)
    for i in range(4):    # from the corner
        stem(0, 0, math.pi / 4 + rng.uniform(-0.35, 0.35), rng.uniform(190, 250) * S / 4, 1.7 * S / 4, 0, 1.0)
    img = img.filter(ImageFilter.GaussianBlur(0.45 * S)).resize((W, H), Image.LANCZOS)
    lines = np.asarray(img, dtype=np.float32) / 255
    n = Image.fromarray((nrng.random((12, 16)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(6))
    n = np.asarray(n, dtype=np.float32) / 255
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.hypot(xx / W, yy / H)
    mist = np.clip(1 - r / 0.8, 0, 1) ** 2 * (0.6 + 0.4 * n) * 0.55
    a = np.clip(lines * 0.95 + mist, 0, 1) * np.clip(1 - r / 1.1, 0, 1) ** 0.6
    a = np.clip(a * 0.9, 0, 0.8)
    rgba = np.dstack([np.full((H, W), 236), np.full((H, W), 247), np.full((H, W), 255), a * 255]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")

def noise1d(n, octaves, base, rs):
    x = np.zeros(n, np.float32)
    for o in range(octaves):
        k = base * 2 ** o
        pts = rs.random(k + 3)
        xs = np.linspace(0, k, n)
        i = np.floor(xs).astype(int); f = xs - i; f = f * f * (3 - 2 * f)
        x += (pts[i] * (1 - f) + pts[i + 1] * f) / 2 ** o
    return (x - x.min()) / (x.max() - x.min() + 1e-6)

def aurora(W=720, H=260):
    yy = np.arange(H, dtype=np.float32)[:, None]
    img = np.zeros((H, W, 4), np.float32)
    for layer, (y0, amp, bright, seed) in enumerate([(150, 34, 1.0, 1), (112, 26, 0.55, 2)]):
        rs = np.random.default_rng(seed)
        xs = np.arange(W, dtype=np.float32)
        c = y0 + amp * np.sin(xs / W * 2 * math.pi * 1.1 + layer * 1.7) + 18 * (noise1d(W, 3, 3, rs) - 0.5)
        rays = 0.35 + 0.65 * noise1d(W, 5, 24, rs) ** 1.4          # vertical rays
        swell = 0.25 + 0.75 * noise1d(W, 2, 2, rs)                   # brighter and fainter stretches
        h_up = 70 + 40 * noise1d(W, 2, 3, rs)                        # how far the rays reach upwards
        dy = c[None, :] - yy                                         # > 0 above the lower edge
        below = np.exp(-(np.minimum(dy, 0) / (4.0 + 8 * layer)) ** 2)   # sharp lower edge (softer for the far curtain)
        above = np.exp(-np.maximum(dy, 0) / h_up[None, :])
        inten = np.where(dy < 0, below, above) * (rays * swell)[None, :] * bright
        t = np.clip(dy / h_up[None, :] / 1.6, 0, 1)                  # 0 at the lower edge, 1 high up
        col = np.stack([60 + 120 * t ** 1.5, 255 - 120 * t, 170 + 60 * t], -1)   # green, then teal, then violet
        a = np.clip(inten, 0, 1)[..., None]
        img[..., :3] += col * a * (1 - img[..., 3:])        # premultiplied: the fainter band shows only where the first is thin
        img[..., 3:] += a * (1 - img[..., 3:])
    edge = np.clip(np.minimum(np.arange(W) / 90, (W - 1 - np.arange(W)) / 90), 0, 1)[None, :]
    A = img[..., 3]
    rgb = img[..., :3] / np.maximum(A, 1e-4)[..., None]
    A = A * edge * 0.85
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.clip(A * 255, 0, 255)]).astype(np.uint8), "RGBA")

def b64(im, q=80, aq=70):
    buf = io.BytesIO(); im.save(buf, "WEBP", quality=q, alpha_quality=aq, method=6); data = buf.getvalue()
    return base64.b64encode(data).decode(), len(data)

fl = frost(); fr = fl.transpose(Image.FLIP_LEFT_RIGHT); au = aurora()
fl.save(out + "/frost-l.png"); au.save(out + "/aurora.png")  # to look at
res = {}
for k, im in (("FROSTL", fl), ("FROSTR", fr), ("AURORA", au)):
    s, n = b64(im); res[k] = s; print(k, im.size, n, "bytes")
open(out + "/assets.txt", "w").write("\n".join(k + " " + v for k, v in res.items()) + "\n")

# ---------- the snow strip
rng = random.Random(2881)  # its own generator, so the strip does not depend on the pictures above
W, H, EDGE = 300, 16, 11.0          # the card's edge is at y = 11 inside the 16 px tall strip
N = 64
def smooth(vals, k=3):
    out = []
    for i in range(len(vals)):
        a = vals[max(0, i - k):i + k + 1]; out.append(sum(a) / len(a))
    return out
bump = smooth([rng.uniform(0.6, 1.0) for _ in range(N + 1)], 2)
fine = smooth([rng.uniform(-0.5, 0.5) for _ in range(N + 1)], 1)
top, bot = [], []
for i in range(N + 1):
    x = W * i / N; t = i / N
    taper = math.sin(math.pi * t) ** 0.55
    th = 9.4 * taper * bump[i] + 0.5 * fine[i] * taper
    top.append((x, EDGE - max(0.0, th)))
drips = [(rng.uniform(0.12, 0.88), rng.uniform(1.2, 2.6), rng.uniform(4, 9)) for _ in range(7)]
for i in range(N + 1):
    x = W * i / N; t = i / N
    taper = math.sin(math.pi * t) ** 0.8
    o = 0.9 * taper
    for c, dpt, wd in drips:
        o += dpt * taper * math.exp(-((x - c * W) / wd) ** 2)
    bot.append((x, EDGE + o))
f = lambda p: "%.1f %.1f" % p
d = "M" + " L".join(f(p) for p in top) + " L" + " L".join(f(p) for p in reversed(bot)) + "Z"
sh = "M" + " L".join(f((x, y)) for x, y in bot) + " L" + " L".join(f((x, y + 2.6 * math.sin(math.pi * x / W) ** 0.8)) for x, y in reversed(bot)) + "Z"
svg = ("<svg xmlns='http://www.w3.org/2000/svg' width='300' height='16' viewBox='0 0 300 16' preserveAspectRatio='none'>"
       "<defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#ffffff'/><stop offset='.55' stop-color='#f3f9ff'/>"
       "<stop offset='1' stop-color='#c9deef'/></linearGradient><linearGradient id='h' x1='0' y1='0' x2='0' y2='1'>"
       "<stop offset='0' stop-color='#02142e' stop-opacity='.38'/><stop offset='1' stop-color='#02142e' stop-opacity='0'/></linearGradient></defs>"
       "<path d='" + sh + "' fill='url(#h)'/><path d='" + d + "' fill='url(#s)'/></svg>")
url = "data:image/svg+xml," + urllib.parse.quote(svg, safe=" /:=,.'-")
open(out + "/cap.txt", "w").write(url)
print("CAP", len(url), "characters")
