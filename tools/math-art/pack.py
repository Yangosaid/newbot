# the renders (.npy, scene linear) -> the pictures the page uses. python3 pack.py OUT_DIR
import numpy as np, os, sys
from PIL import Image
out = sys.argv[1]; os.makedirs(out, exist_ok=True); H = "./"; tot = 0                                   # reads the renders in the work folder it is run in
def tone(x): return np.clip((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0, 1) ** (1 / 2.2)
def put(i, name, q=82, **k):
    global tot
    p = os.path.join(out, name + ".webp"); i.save(p, "WEBP", quality=q, method=6, **k); tot += os.path.getsize(p); print(f"{name} {i.size[0]}x{i.size[1]} {os.path.getsize(p)}", end=" | ")
def L(n): return np.load(H + n + ".npy") if os.path.exists(H + n + ".npy") else None
rng = np.random.default_rng(291)
def im(a): return Image.fromarray((np.clip(a * 255 + (rng.random(a.shape[:2] + (1,) * (a.ndim - 2)) + rng.random(a.shape[:2] + (1,) * (a.ndim - 2)) - 1) * .8 + .5, 0, 255)).astype(np.uint8))   # + a little noise, so that the dark, smooth ice shows no bands
def block(src, name, km=1.0, kg=1.0, q=88):
    m, g = L(src + "_moon"), L(src + "_glow")
    if m is None or g is None: return print("missing", src)
    put(im(tone(m * km)), name + "-m", q); put(im(tone(g.mean(2) * kg)), name + "-g", q)
def warm(src, name, km=1.0, q=88):                                  # the same block in warm light, for the champion and the red card
    m = L(src + "_moon")
    if m is not None: l = m @ np.array([.3, .5, .2]); put(im(tone(l[..., None] * np.array([1.10, .84, .60]) * km)), name + "-w", q)
def cut(src, name, k=1.0, q=86):
    a = L(src)
    if a is None: return print("missing", src)
    al = np.clip(a[..., 3:], 0, 1); put(im(np.dstack([tone(a[..., :3] / np.maximum(al, 1e-3) * k), al])), name, q, alpha_quality=92)
for s, d in (("A", "a"), ("B", "b"), ("C", "c")):
    if os.path.exists(H + f"G_{s}.png"): put(Image.open(H + f"G_{s}.png").convert("RGB"), d, 82)
    if os.path.exists(H + f"S_{s}-sky.png"): put(Image.open(H + f"S_{s}-sky.png"), d + "-sky", 78, alpha_quality=90)
KM, KG = float(os.environ.get("KM", .5)), float(os.environ.get("KG", .42))
block("qf", "q", KM, KG); warm("qf", "q", KM * .9); block("rf", "r", KM * 1.25, KG * .8); block("pf", "p", KM, KG * .62); [block(f"k{i}", f"k{i}", KM, KG) for i in (1, 2, 3)]; block("e1", "e", KM, KG)
[cut(f"pp{i}", f"pod{i}") for i in (1, 2, 3)]; [cut(f"ring{i}", f"ring{i}") for i in (1, 2, 3)]; cut("cup", "cup"); cut("globe", "globe"); cut("sc1", "snow1"); cut("sc2", "snow2"); print("\nall", tot)
