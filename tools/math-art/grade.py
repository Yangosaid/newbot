# scene-linear render -> picture: haze by distance, the sharp sky with stars behind the mountains, filmic curve
import numpy as np, subprocess, sys
from PIL import Image
pre, seed, gain, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4]; EXPO = float(sys.argv[5]) if len(sys.argv) > 5 else 9.0
rgb = np.load(pre + "_rgb.npy"); z = np.load(pre + "_z.npy"); H, W = z.shape; f = 425 * W / 361; hor = float(__import__("os").environ.get("HOR",".22")) * H
SH = int(round(hor)) + 4; subprocess.run(["./aurora", out + "_s.raw", str(W), str(SH), "p", seed, str(f), str(W / 2), str(hor)], check=True, stdout=subprocess.DEVNULL)
a = np.fromfile(out + "_s.raw", dtype=np.float32).reshape(SH, W, 3) * gain
yy, xx = np.mgrid[0:SH, 0:W]; dz = (hor - yy - .5) / f; dx = (xx + .5 - W / 2) / f; el = np.arctan(dz / np.hypot(1, dx))
k = np.exp(-np.clip(el, 0, None) / .16)[..., None]; BS = float(__import__("os").environ.get("BS", ".35")); base = BS * (np.array([.0045, .0125, .034]) * (1 - k) + np.array([.022, .046, .082]) * k)
sky = base + a
rng = np.random.default_rng(int(seed) + 5); n = int(520 * (W / 361) ** 0)     # stars: many faint, few bright (each magnitude has about 3 times more)
sx = rng.random(n) * W; sy = rng.random(n) * SH; mag = -np.log(1 - rng.random(n) * .9995) / np.log(3.0); fl = 10 ** (-.4 * (6 - mag)) ; fl = fl / fl.max(); T = rng.random(n)
for x, y, q, t in zip(sx, sy, fl, T):
    s = (.26 + .20 * q ** .5) * W / 361; r = int(3 * s + 2); x0, y0 = int(x), int(y); gy, gx = np.mgrid[max(0, y0 - r):min(SH, y0 + r + 1), max(0, x0 - r):min(W, x0 + r + 1)]
    ext = np.exp(-.12 / (max(.02, (hor - y) / f) + .03)); g = np.exp(-((gx + .5 - x) ** 2 + (gy + .5 - y) ** 2) / (2 * s * s)) * (.10 + 1.5 * q ** .7) * .55 * ext
    c = np.array([1, .93, .82]) * (1 - t) + np.array([.78, .88, 1]) * t; sky[gy, gx] += g[..., None] * c * .6
al = (z < 9e4).astype(np.float32); img = rgb.copy()
beta = 1 / 42000.0; T_ = np.exp(-beta * np.clip(z, 0, 9e4))[..., None]; air = BS * np.array([.020, .042, .076]); img = np.where(al[..., None] > 0, img * T_ + air * (1 - T_), img)
img[:SH][al[:SH] == 0] = sky[al[:SH] == 0]
if W > 500:                                                # soften the hard edge between the range and the sky by one pixel
    e = al.copy(); m = (np.abs(np.diff(e, axis=0, prepend=e[:1])) + np.abs(np.diff(e, axis=1, prepend=e[:, :1]))) > 0; m[SH - 6:] = False; b = (np.roll(img, 1, 0) + np.roll(img, -1, 0) + np.roll(img, 1, 1) + np.roll(img, -1, 1) + 2 * img) / 6; img[m] = b[m]
np.save(out + "_lin.npy", img.astype(np.float32))
x = img * EXPO; x = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); x = np.clip(x, 0, 1) ** (1 / 2.2)      # ACES-like curve
Image.fromarray((x * 255 + .5).astype(np.uint8)).save(out + ".png")
