"""Stage 1 — analysis. Everything is measured, cached in the job folder, and reused by later stages.

Outputs analysis.json with:
  media      : probe info
  transcript : language + segments + words [{w, s, e, p}] (faster-whisper, word timestamps)
  scenes     : [[start, end], ...] (PySceneDetect ContentDetector)
  audio      : per-0.25 s loudness (dB) and onset strength (spectral flux) — arousal proxies
  visual     : per-sample (4/s) luma, contrast, sharpness, motion, faces [[cx, cy, w, h, score], ...], saliency centroid
"""
import json, os
from pathlib import Path
import numpy as np
from .util import MODELS, probe, sh

HOP = 0.25          # audio feature step (s)
VSTEP = 0.25        # visual sample step (s)


def active_area(src, duration, W, H):
    """Detect letterbox/pillarbox/frame borders (cropdetect at 5 points). Returns [x, y, w, h]."""
    import re as _re, subprocess, collections
    votes = collections.Counter()
    for k in range(5):
        t = duration * (k + .5) / 5
        r = subprocess.run(["ffmpeg", "-ss", f"{t:.2f}", "-i", src, "-t", "2", "-vf", "cropdetect=24:2:0", "-f", "null", "-"],
                           stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        for m in _re.findall(r"crop=(\d+):(\d+):(\d+):(\d+)", r.stderr)[-10:]:
            votes[tuple(map(int, m))] += 1
    if not votes:
        return [0, 0, W, H]
    w, h, x, y = votes.most_common(1)[0][0]
    if w * h < .6 * W * H or (w >= W - 8 and h >= H - 8):   # implausible or no border: keep full frame
        return [0, 0, W, H]
    return [x, y, w, h]


def merge_tokens(words):
    """Join tokens Whisper splits off (".000", "%", ",5") onto the previous word: "750 .000" -> "750.000"."""
    out = []
    for w in words:
        t = w["w"]
        if out and (_re_punct.match(t) or (t[:1] in ".,%" and len(t) > 1 and t[1:2].isdigit())):
            out[-1] = {**out[-1], "w": out[-1]["w"] + t, "e": max(out[-1]["e"], w["e"])}
        else:
            out.append(w)
    return out


import re as __re
_re_punct = __re.compile(r"^[%.,;:!?…)»]+$")


def extract_audio(src, wav, sr=16000):
    sh(["ffmpeg", "-y", "-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", str(sr), "-c:a", "pcm_s16le", wav])


def detect_language(m, audio, sr=16000):
    """Vote over 6 windows spread through the file, then settle close candidates (es/ca/gl/pt…)
    by real transcription confidence — Whisper-small's language ID alone confuses related languages."""
    import numpy as np
    L = len(audio)
    short = L < 90 * sr                      # short clip: one look at the whole thing is enough
    votes = {}
    for k in ([0] if short else range(6)):
        st = 0 if short else max(0, int((k + .5) / 6 * L) - 15 * sr)
        _, _, allp = m.detect_language(audio[st:st + 30 * sr])
        for l, p in allp[:5]:
            votes[l] = votes.get(l, 0) + p
    ranked = sorted(votes, key=lambda l: -votes[l])[:3]
    scores = {}
    for lg in ranked:
        lp = []
        for k in ((None,) if short else (1, 3, 5)):
            st = 0 if short else max(0, int(k / 6 * L) - 10 * sr)
            # one greedy pass, no temperature fallback / context: music or noise must not make it loop
            ss, _ = m.transcribe(audio[st:st + 30 * sr], language=lg, beam_size=1, vad_filter=True,
                                 temperature=0.0, condition_on_previous_text=False)
            lp += [s.avg_logprob for s in ss]
        scores[lg] = float(np.mean(lp)) if lp else -9
    best = max(scores, key=scores.get)
    # the language Whisper itself votes for finds no speech at all -> the "speech" is noise/music
    if scores.get(ranked[0], -9) <= -9:
        best = None
    return best, {"votes": {k: round(v, 3) for k, v in votes.items() if k in ranked}, "confidence_logprob": {k: round(v, 3) for k, v in scores.items()}}


def _hallucinated(seg):
    """Whisper invents text over music/noise: long runs of one token, or near-certain 'no speech'."""
    toks = seg.text.split()
    if len(toks) >= 6 and len(set(toks)) / len(toks) < .3:
        return True
    return seg.no_speech_prob > .7 and seg.avg_logprob < -.8


def transcribe(wav, model_size="small", language=None):
    from faster_whisper import WhisperModel, BatchedInferencePipeline
    import soundfile as sf
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
    import glob
    # model already complete on disk -> don't let a Hub metadata request stall the job behind the proxy
    if any(glob.glob(str(p)) for p in (MODELS / "whisper" / f"models--Systran--faster-whisper-{model_size}" / "snapshots" / "*" / "model.bin",
                                        Path.home() / ".cache/huggingface/hub" / f"models--Systran--faster-whisper-{model_size}" / "snapshots" / "*" / "model.bin")):
        os.environ["HF_HUB_OFFLINE"] = "1"
    m = WhisperModel(model_size, device="cpu", compute_type="int8", download_root=str(MODELS / "whisper"),
                     cpu_threads=os.cpu_count() or 4)
    audio, sr = sf.read(wav, dtype="float32")          # decode ourselves: no dependency on PyAV versions
    if audio.ndim > 1:
        audio = audio.mean(1)
    lang_info = {"forced": bool(language)}
    if not language:
        language, det = detect_language(m, audio, sr)
        lang_info.update(det)
        if language is None:
            lang_info["no_speech"] = True
            return {"language": None, "language_detection": lang_info, "segments": [], "words": []}
    segs, info = BatchedInferencePipeline(m).transcribe(audio, language=language, word_timestamps=True,
                                                        batch_size=8, vad_filter=True)
    out, words = [], []
    for s in segs:
        if _hallucinated(s):
            continue
        ws = [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3), "p": round(w.probability, 3)}
              for w in (s.words or []) if w.word.strip()]
        out.append({"s": round(s.start, 3), "e": round(s.end, 3), "text": s.text.strip(), "words": ws,
                    "no_speech": round(s.no_speech_prob, 3)})
        words += ws
    words.sort(key=lambda w: w["s"])
    words = merge_tokens(words)
    return {"language": language, "language_detection": lang_info, "segments": out, "words": words}


def scenes(src):
    from scenedetect import ContentDetector, detect
    try:
        sl = detect(src, ContentDetector(threshold=27.0, min_scene_len=12), show_progress=False)
        return [[round(a.get_seconds(), 3), round(b.get_seconds(), 3)] for a, b in sl]
    except Exception as e:  # scene detection is optional information
        print("scene detection failed:", e)
        return []


def audio_features(wav):
    import soundfile as sf
    y, sr = sf.read(wav, dtype="float32")
    if y.ndim > 1:
        y = y.mean(1)
    hop = int(HOP * sr)
    n = max(1, len(y) // hop)
    db, flux = np.zeros(n), np.zeros(n)
    prev = None
    win = np.hanning(1024)
    for i in range(n):
        seg = y[i * hop:(i + 1) * hop]
        rms = np.sqrt(np.mean(seg ** 2) + 1e-12)
        db[i] = 20 * np.log10(rms + 1e-9)
        fr = seg[:1024] if len(seg) >= 1024 else np.pad(seg, (0, 1024 - len(seg)))
        mag = np.abs(np.fft.rfft(fr * win))
        if prev is not None:
            flux[i] = np.sum(np.maximum(0, mag - prev))
        prev = mag
    flux = flux / (np.percentile(flux, 95) + 1e-9)
    return {"hop": HOP, "db": np.round(db, 2).tolist(), "flux": np.round(np.clip(flux, 0, 3), 3).tolist()}


def visual_features(src, info, progress=None):
    import cv2
    cap = cv2.VideoCapture(src)
    W, H = info["width"], info["height"]
    sw = 480
    sh_ = int(round(H * sw / W / 2) * 2)
    det = cv2.FaceDetectorYN.create(str(MODELS / "face_yunet.onnx"), "", (sw, sh_), 0.7, 0.3, 50)
    dur = info["duration"]
    n = int(dur / VSTEP)
    out = {"step": VSTEP, "w": W, "h": H, "luma": [], "contrast": [], "sharp": [], "motion": [], "faces": [], "sal": [], "bbox": []}
    prev = None
    fps = info["fps"]
    fidx, i = 0, 0
    while i < n:
        target = int(round(i * VSTEP * fps))
        ok = True
        while fidx < target and ok:
            ok = cap.grab()
            fidx += 1
        if not ok:
            break
        ok, fr = cap.read()
        fidx += 1
        if not ok:
            break
        if fr.shape[1] != W or fr.shape[0] != H:   # rotated sources: honour display orientation
            fr = cv2.resize(fr, (W, H))
        small = cv2.resize(fr, (sw, sh_))
        g = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        out["luma"].append(round(float(g.mean()) / 255, 3))
        rows = np.where(g.max(1) > 28)[0]; cols = np.where(g.max(0) > 28)[0]     # picture area without black borders
        if len(rows) > sh_ * .5 and len(cols) > sw * .5:
            out["bbox"].append([round(cols[0] / sw, 4), round(rows[0] / sh_, 4), round((cols[-1] + 1) / sw, 4), round((rows[-1] + 1) / sh_, 4)])
        else:
            out["bbox"].append([0, 0, 1, 1])
        out["contrast"].append(round(float(g.std()) / 128, 3))
        out["sharp"].append(round(float(cv2.Laplacian(g, cv2.CV_64F).var()), 1))
        if prev is not None:
            diff = cv2.absdiff(g, prev)
            out["motion"].append(round(float(diff.mean()) / 255, 4))
            m = cv2.GaussianBlur(diff, (21, 21), 0).astype(np.float32)
            tot = m.sum()
            if tot > sw * sh_ * 2:
                ys, xs = np.mgrid[0:sh_, 0:sw]
                out["sal"].append([round(float((xs * m).sum() / tot / sw), 3), round(float((ys * m).sum() / tot / sh_), 3)])
            else:
                out["sal"].append(None)
        else:
            out["motion"].append(0.0)
            out["sal"].append(None)
        prev_g_for_talk = prev if prev is not None else g
        prev = g
        _, faces = det.detect(small)
        fl = []
        if faces is not None:
            for f in faces:
                x, y, w, h, sc = f[0], f[1], f[2], f[3], f[-1]
                talk = 0.0                         # mouth-region change between samples ≈ who is speaking
                mx0, mx1 = int(min(f[10], f[12]) - .1 * w), int(max(f[10], f[12]) + .1 * w)
                my0, my1 = int(min(f[11], f[13]) - .12 * h), int(max(f[11], f[13]) + .18 * h)
                if prev is not None and mx1 > mx0 + 2 and my1 > my0 + 2:
                    a_ = g[max(0, my0):my1, max(0, mx0):mx1].astype(np.float32)
                    b_ = prev_g_for_talk[max(0, my0):my1, max(0, mx0):mx1].astype(np.float32)
                    if a_.size and a_.shape == b_.shape:
                        talk = float(np.abs(a_ - b_).mean() / 255)
                fl.append([round(float((x + w / 2) / sw), 3), round(float((y + h / 2) / sh_), 3),
                           round(float(w / sw), 3), round(float(h / sh_), 3), round(float(sc), 2), round(talk, 4)])
        out["faces"].append(fl)
        if progress and i % 40 == 0:
            progress(100 * i / max(1, n))
        i += 1
    cap.release()
    return out


def analyze(job, model_size="small", language=None):
    src = str(job.original)
    info = probe(src)
    job.write_json("media.json", info)
    if not info.get("has_video"):
        raise RuntimeError("the file has no video stream")
    wav = str(job.path("work", "audio16k.wav"))
    res = job.read_json("analysis.json", {}) or {}
    res["media"] = info
    if "active" not in info:
        info["active"] = active_area(src, info["duration"], info["width"], info["height"])
    if "transcript" in res:
        res["transcript"]["words"] = merge_tokens(res["transcript"]["words"])
    if info.get("has_audio"):
        if "transcript" not in res:
            job.progress("analyze", 5, "extracting audio")
            extract_audio(src, wav)
            job.progress("analyze", 10, "transcribing speech (faster-whisper)")
            res["transcript"] = transcribe(wav, model_size, language)
            job.write_json("analysis.json", res)
        if "audio" not in res:
            if not os.path.exists(wav):
                extract_audio(src, wav)
            res["audio"] = audio_features(wav)
    else:
        res.setdefault("transcript", {"language": None, "segments": [], "words": []})
        res.setdefault("audio", {"hop": HOP, "db": [], "flux": []})
    if "scenes" not in res:
        job.progress("analyze", 45, "detecting scenes")
        res["scenes"] = scenes(src)
        job.write_json("analysis.json", res)
    if "visual" not in res:
        job.progress("analyze", 55, "faces, motion, exposure")
        res["visual"] = visual_features(src, info, lambda p: job.progress("analyze", 55 + p * .4, "faces, motion, exposure"))
    job.write_json("analysis.json", res)
    job.progress("analyze", 100, "analysis complete")
    return res
