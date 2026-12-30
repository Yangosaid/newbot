# what is seen through a block: the lake behind it, in neutral night blue (one block serves all three nights), fainter in
# the middle where the writing is. python3 backdrop.py SCENE_lin.npy X0 X1 Y0 Y1 W_CSS H_CSS MID EDGE OUT
import numpy as np, sys
a = np.load(sys.argv[1]); x0, x1, y0, y1, w, h, mid, edge = [float(v) for v in sys.argv[2:10]]; H, W = a.shape[:2]; m = .075; dx, dy = (x1 - x0) * m, (y1 - y0) * m
nx, ny = int(w * 1.6), int(h * 1.6); ix = np.clip(np.linspace((x0 - dx) * W, (x1 + dx) * W, nx).astype(int), 0, W - 1); iy = np.clip(np.linspace((y0 - dy) * H, (y1 + dy) * H, ny).astype(int), 0, H - 1); c = a[iy][:, ix] * 14
l = c @ np.array([.25, .55, .20]); l = l / (1 + l * 1.2); u, v = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(-1, 1, ny)); r = np.clip(1 - np.maximum(np.abs(u) * 1.0, np.abs(v) * 1.02), 0, 1) * min(w, h) / 2 ; k = np.clip(r / 46, 0, 1); k = k * k * (3 - 2 * k); g = edge * (1 - k) + mid * k
np.save(sys.argv[10], (l[..., None] * np.array([.62, .92, 1.18]) * g[..., None]).astype(np.float32))
