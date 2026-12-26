"""Hand motion capture from a video with MediaPipe Hand Landmarker (Apache-2.0).
Usage: python3 capture.py <video> <out.json> [--model hand_landmarker.task] [--fps 30]
Writes, per frame and per hand (L/R as seen by the camera owner), the bend of every finger joint in radians:
  thumb [cmc, mcp, ip], index/middle/ring/pinky [mcp, pip, dip], plus spread between neighbouring fingers.
The game plays these curves back on its own hand rig, so the fingers move like a real cuber's."""
import sys, json, math, argparse, cv2, numpy as np, mediapipe as mp
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision

ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("out"); ap.add_argument("--model", default="hand_landmarker.task"); ap.add_argument("--fps", type=float, default=30)
a = ap.parse_args()
CH = {"thumb": [1, 2, 3, 4], "index": [5, 6, 7, 8], "middle": [9, 10, 11, 12], "ring": [13, 14, 15, 16], "pinky": [17, 18, 19, 20]}

def ang(u, v):
    c = np.dot(u, v) / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9); return float(math.acos(max(-1, min(1, c))))

def bends(P):  # P: 21x3 world landmarks (metres)
    out = {}
    for f, ids in CH.items():
        pts = [P[0]] + [P[i] for i in ids]
        out[f] = [round(ang(pts[k] - pts[k - 1], pts[k + 1] - pts[k]), 3) for k in range(1, 4)]
    tips = [P[CH[f][0]] - P[0] for f in ("index", "middle", "ring", "pinky")]
    out["spread"] = round(float(np.mean([ang(tips[k], tips[k + 1]) for k in range(3)])), 3)
    return out

opts = vision.HandLandmarkerOptions(base_options=mpt.BaseOptions(model_asset_path=a.model), running_mode=vision.RunningMode.VIDEO, num_hands=2,
                                    min_hand_detection_confidence=.4, min_hand_presence_confidence=.4, min_tracking_confidence=.4)
cap = cv2.VideoCapture(a.video); src_fps = cap.get(cv2.CAP_PROP_FPS) or 30; step = max(1, round(src_fps / a.fps)); frames = []; n = 0; seen = 0
with vision.HandLandmarker.create_from_options(opts) as lm:
    while True:
        ok, img = cap.read()
        if not ok: break
        if n % step == 0:
            h, w = img.shape[:2]; s = 720 / max(h, w); small = cv2.resize(img, (int(w * s), int(h * s)))
            r = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(small, cv2.COLOR_BGR2RGB)), int(n / src_fps * 1000))
            fr = {}
            for hw, hd in zip(r.hand_world_landmarks, r.handedness):
                P = np.array([[p.x, p.y, p.z] for p in hw]); fr[hd[0].category_name[0]] = bends(P)
            if fr: seen += 1
            frames.append(fr)
        n += 1
json.dump({"fps": src_fps / step, "frames": frames}, open(a.out, "w"), separators=(",", ":"))
print(f"{a.video}: {len(frames)} frames, hands found in {seen} ({100 * seen / max(1, len(frames)):.0f}%)")
