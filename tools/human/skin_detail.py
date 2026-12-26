"""Tileable skin micro-detail normal map for the cube game's arms.

Writes app/src/main/assets/textures/human/skin_detail_n.jpg (512x512, tangent-space normal map).
It is laid over the MPFB skin with a repeat (see loadArms in cube.html), so it only has to hold
what a skin texture at 2048 px cannot: pores and the fine network of furrows on the back of hands.

Everything is built on a torus (wrapped Voronoi cells, wrapped pore stamps, FFT filtering), so the tile has no seams.
Deterministic: the same seed gives the same bytes.

    python3 skin_detail.py [output.jpg]
"""
import sys
import numpy as np
from PIL import Image

N = 512
rng = np.random.default_rng(20261226)
fx = np.fft.fftfreq(N)[:, None]
fy = np.fft.fftfreq(N)[None, :]


def filtered_noise(sigma_px):
    """White noise blurred by a Gaussian, periodic."""
    w = rng.standard_normal((N, N))
    g = np.exp(-2 * (np.pi * sigma_px) ** 2 * (fx ** 2 + fy ** 2))
    out = np.real(np.fft.ifft2(np.fft.fft2(w) * g))
    return out / (out.std() + 1e-9)


def furrows(G, width, stretch=1.35):
    """Network of shallow grooves on the edges of jittered-grid Voronoi cells (wrapped), cells stretched across the hand."""
    cs = N / G
    jit = rng.uniform(0.1, 0.9, (G, G, 2))
    py, px = np.mgrid[0:N, 0:N] + 0.5
    cy, cx = (py // cs).astype(int), (px // cs).astype(int)
    f1 = np.full((N, N), np.inf)
    f2 = np.full((N, N), np.inf)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            gy, gx = (cy + dy) % G, (cx + dx) % G
            sy = (cy + dy + jit[gy, gx, 0]) * cs
            sx = (cx + dx + jit[gy, gx, 1]) * cs
            d = np.hypot(py - sy, (px - sx) / stretch)
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d))
            f1 = np.where(closer, d, f1)
    return -np.exp(-((f2 - f1) / width) ** 2)


# 1) the skin's furrow network: wide cells with clear grooves, small cells with faint ones
lines = furrows(26, 1.25) + 0.5 * furrows(52, 0.9)

# 2) pores: small round dips, wrapped around the tile
pores = np.zeros((N, N))
count = 1900
ys, xs = rng.uniform(0, N, count), rng.uniform(0, N, count)
rad = rng.uniform(1.1, 2.3, count)
depth = rng.uniform(0.6, 1.0, count)
yy, xx = np.mgrid[-6:7, -6:7]
for y, x, r, d in zip(ys, xs, rad, depth):
    iy, ix = int(y), int(x)
    k = d * np.exp(-((yy + iy - y) ** 2 + (xx + ix - x) ** 2) / (2 * (r / 1.6) ** 2))
    rows = (np.arange(iy - 6, iy + 7) % N)[:, None]
    cols = (np.arange(ix - 6, ix + 7) % N)[None, :]
    pores[rows, cols] -= k

# 3) soft unevenness
bumps = filtered_noise(18.0)

height = 0.75 * lines + 0.6 * pores + 0.3 * bumps

# height -> tangent-space normal (wrapped central differences)
strength = 1.6
dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
nx, ny, nz = -dx, dy, np.ones_like(dx)
ln = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
rgb = np.stack([nx / ln, ny / ln, nz / ln], axis=-1) * 0.5 + 0.5
img = Image.fromarray(np.clip(rgb * 255 + 0.5, 0, 255).astype(np.uint8), "RGB")

out = sys.argv[1] if len(sys.argv) > 1 else "skin_detail_n.jpg"
img.save(out, quality=92, optimize=True)
print(out, img.size)
