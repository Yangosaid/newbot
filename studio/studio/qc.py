"""Stage 4 — second-pass review of every rendered file. Measures the OUTPUT (not the plan) and returns
PASS / WARN / FAIL with reasons, plus a contact sheet for a visual check."""
import json, os, re, subprocess
import numpy as np
import cv2
from .util import probe


def _stderr(cmd):
    return subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True).stderr


def loudness(path):
    err = _stderr(["ffmpeg", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"])
    i = re.findall(r"I:\s+(-?[\d.]+) LUFS", err)
    tp = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", err)
    return (float(i[-1]) if i else None), (float(tp[-1]) if tp else None)


def detect(path, filt, key):
    flag = "-af" if filt.startswith("silencedetect") else "-vf"
    err = _stderr(["ffmpeg", "-nostats", "-i", path, flag, filt, "-f", "null", "-"])
    return re.findall(key, err)


def faststart(path):
    with open(path, "rb") as f:
        head = f.read(4 << 20)
    m, d = head.find(b"moov"), head.find(b"mdat")
    return m != -1 and (d == -1 or m < d)


def contact_sheet(path, out, n=8):
    cap = cv2.VideoCapture(path)
    tot = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 1
    tiles, sharp = [], []
    for k in range(n):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int((k + .5) * tot / n))
        ok, fr = cap.read()
        if not ok:
            continue
        g = cv2.cvtColor(fr, cv2.COLOR_BGR2GRAY)
        sharp.append(float(cv2.Laplacian(g, cv2.CV_64F).var()))
        tiles.append(cv2.resize(fr, (270, 480)))
    cap.release()
    if tiles:
        while len(tiles) % 4:
            tiles.append(np.zeros_like(tiles[0]))
        rows = [np.hstack(tiles[i:i + 4]) for i in range(0, len(tiles), 4)]
        cv2.imwrite(out, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 85])
    return float(np.median(sharp)) if sharp else 0.0


def review(final_mp4, outdir, profile, words_out, decision, framing=None, platform_max=180):
    checks, verdict = [], "PASS"

    def add(name, ok, detail, level="FAIL"):
        nonlocal verdict
        st = "ok" if ok else level
        checks.append({"check": name, "status": st, "detail": detail})
        if not ok:
            if level == "FAIL":
                verdict = "FAIL"
            elif verdict == "PASS":
                verdict = "WARN"

    info = probe(final_mp4)
    add("resolution 1080x1920", info.get("width") == 1080 and info.get("height") == 1920, f"{info.get('width')}x{info.get('height')}")
    add("H.264 video", info.get("vcodec") == "h264", info.get("vcodec"))
    add("AAC audio", info.get("acodec") == "aac", info.get("acodec"))
    add("frame rate 30", abs(info.get("fps", 0) - 30) < .5, round(info.get("fps", 0), 2))
    d = info["duration"]
    add("duration fits Shorts/Reels/TikTok", 5 <= d <= platform_max, f"{d:.1f}s (limit {platform_max}s)")
    add("matches edit plan", abs(d - decision["duration"]) < .6, f"plan {decision['duration']:.1f}s vs file {d:.1f}s", "WARN")
    add("web-optimised (faststart)", faststart(final_mp4), "moov before mdat", "WARN")
    I, TP = loudness(final_mp4)
    tgt = profile["audio"]["lufs"]
    add("loudness", I is not None and abs(I - tgt) <= 1.5, f"{I} LUFS (target {tgt})", "WARN")
    add("true peak", TP is not None and TP <= -0.5, f"{TP} dBTP", "WARN")
    black = detect(final_mp4, "blackdetect=d=0.4:pix_th=0.08", r"black_duration:([\d.]+)")
    add("no black gaps", not black, f"{len(black)} black segment(s)")
    frozen = detect(final_mp4, "freezedetect=n=0.002:d=2.5", r"freeze_duration: ([\d.]+)")
    add("no frozen picture", not frozen, f"{len(frozen)} freeze(s) ≥2.5s", "WARN")
    sil = detect(final_mp4, "silencedetect=n=-45dB:d=1.2", r"silence_duration: ([\d.]+)")
    add("no dead air (>1.2 s)", not sil, f"{len(sil)} silence(s)", "WARN")
    if words_out:
        first = words_out[0]["s"]
        add("hook: speech starts immediately", first <= 1.0, f"first word at {first:.2f}s", "WARN")
        last = words_out[-1]
        add("ending: last word not cut", last["e"] <= d + .05, f"last word ends {last['e']:.2f}s / {d:.2f}s")
        add("ending: complete thought", bool(re.search(r"[.!?…]['\")»]*$", last["w"])), f"last word '{last['w']}'", "WARN")
        # caption sync, measured on the RENDERED file: cross-correlate "a caption word is showing" with the
        # speech-band energy envelope and find the time shift that matches best. In sync ⇒ best lag ≈ 0.
        y = _rms_track(final_mp4)
        act = np.zeros(len(y))
        for w in words_out:
            act[int(w["s"] / .05):int(w["e"] / .05) + 1] = 1
        env = (y - y.mean()) / (y.std() + 1e-6)
        a_ = (act - act.mean()) / (act.std() + 1e-6)
        lags = range(-20, 21)                                    # ±1 s in 50 ms steps
        cors = [float(np.mean(a_[max(0, -l):len(a_) - max(0, l)] * env[max(0, l):len(env) - max(0, -l)])) for l in lags]
        best = list(lags)[int(np.argmax(cors))] * .05
        add("caption sync (audio cross-correlation)", abs(best) <= .15, f"best match at {best:+.2f}s offset (corr {max(cors):.2f})", "WARN")
        cov = sum(w["e"] - w["s"] for w in words_out) / max(1e-6, d)
        add("captions present", len(words_out) > 0, f"{len(words_out)} words, {cov:.0%} of runtime spoken")
    if framing and framing.get("face_samples"):
        r = framing["face_inside_frame"]
        add("framing: face inside the 9:16 frame", r >= .9, f"{r:.0%} of face samples", "WARN")
    sheet = os.path.join(outdir, "qc_contact_sheet.jpg")
    med = contact_sheet(final_mp4, sheet)
    add("picture detail", med > 30, f"median sharpness {med:.0f}", "WARN")
    rep = {"file": final_mp4, "verdict": verdict, "checks": checks, "contact_sheet": sheet,
           "measured": {"lufs": I, "true_peak": TP, "duration": d, "size_mb": round(info["size"] / 1e6, 2)}}
    json.dump(rep, open(os.path.join(outdir, "qc_report.json"), "w"), indent=1, ensure_ascii=False)
    return rep


def _rms_track(path, hop=.05):
    import soundfile as sf
    tmp = path + ".qc.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", "16000", tmp], check=True)
    y, sr = sf.read(tmp, dtype="float32"); os.remove(tmp)
    h = int(hop * sr)
    n = max(1, len(y) // h)
    return np.array([20 * np.log10(np.sqrt(np.mean(y[i * h:(i + 1) * h] ** 2) + 1e-12)) for i in range(n)])
