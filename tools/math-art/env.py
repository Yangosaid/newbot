# the sky as light: the northern lights (all round) over a moonlit night sky; also the visible part, sharp, with stars
import numpy as np, subprocess, sys
seed, gain, out = sys.argv[1], float(sys.argv[2]), sys.argv[3]; BS = float(sys.argv[4])
def sky(el):   # moonlight scattered by the air: a dim blue, lighter and greyer towards the horizon
    k = np.exp(-np.clip(el, 0, None) / .16)[..., None]; z = np.array([.0045, .0125, .034]); h = np.array([.022, .046, .082]); return BS * (z * (1 - k) + h * k) * (el[..., None] > -.02)
W, H = 1024, 256; subprocess.run(["./aurora", out + ".raw", str(W), str(H), "e", seed], check=True, stdout=subprocess.DEVNULL)
a = np.fromfile(out + ".raw", dtype=np.float32).reshape(H, W, 3) * gain; el = ((1 - (np.arange(H) + .5) / H) * np.pi / 2)[:, None] * np.ones((1, W)); up = a + sky(el)
E = np.zeros((2 * H, W, 3), np.float32); E[:H] = up; E[H:] = .002; np.save(out, np.roll(E, -W // 4, axis=1).astype(np.float32))
