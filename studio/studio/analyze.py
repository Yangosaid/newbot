"""Stage 1 — analysis. Everything is measured, cached in the job folder, and reused by later stages.

Outputs analysis.json with:
  media      : probe info
  transcript : language + segments + words [{w, s, e, p}] (faster-whisper, word timestamps)
  scenes     : [[start, end], ...] (PySceneDetect ContentDetector)
  audio      : per-0.25 s loudness (dB) and onset strength (spectral flux) — arousal proxies
  visual     : per-sample (4/s) luma, contrast, sharpness, motion, faces [[cx, cy, w, h, score], ...], saliency centroid
"""
import json, os
import numpy as np
from .util import MODELS, probe, sh

HOP = 0.25          # audio feature step (s)
VSTEP = 0.25        # visual sample step (s)


def extract_audio(src, wav, sr=16000):
    sh(["ffmpeg", "-y", "-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", str(sr), "-c:a", "pcm_s16le", wav])


def transcribe(wav, model_size="small", language=None):
    from faster_whisper import WhisperModel
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
    m = WhisperModel(model_size, device="cpu", compute_type="int8", download_root=str(MODELS / "whisper"),
                     cpu_threads=os.cpu_count() or 4)
    import soundfile as sf
    audio, sr = sf.read(wav, dtype="float32")          # decode ourselves: no dependency on PyAV versions
    if audio.ndim > 1:
        audio = audio.mean(1)
    segs, info = m.transcribe(audio, language=language, word_timestamps=True, vad_filter=True,
                              vad_parameters={"min_silence_duration_ms": 400}, beam_size=5,
                              condition_on_previous_text=False)
    out, words = [], []
    for s in segs:
        ws = [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3), "p": round(w.probability, 3)}
              for w in (s.words or []) if w.word.strip()]
        out.append({"s": round(s.start, 3), "e": round(s.end, 3), "text": s.text.strip(), "words": ws,
                    "no_speech": round(s.no_speech_prob, 3)})
        words += ws
    return {"language": info.language, "language_prob": round(info.language_probability, 3),
            "segments": out, "words": words}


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
    out = {"step": VSTEP, "w": W, "h": H, "luma": [], "contrast": [], "sharp": [], "motion": [], "faces": [], "sal": []}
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
        prev = g
        _, faces = det.detect(small)
        fl = []
        if faces is not None:
            for f in faces:
                x, y, w, h, sc = f[0], f[1], f[2], f[3], f[-1]
                fl.append([round(float((x + w / 2) / sw), 3), round(float((y + h / 2) / sh_), 3),
                           round(float(w / sw), 3), round(float(h / sh_), 3), round(float(sc), 2)])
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
