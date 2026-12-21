"""Audio engineering: cut-accurate extraction, dialogue enhancement, loudness, subtle sound design.

Dialogue chain (in order): optional DeepFilterNet (neural noise removal) → otherwise RNNoise (arnndn)
→ high-pass 80 Hz → de-esser → gentle compressor → two-pass EBU R128 loudness to the platform target.
Optional Demucs pass separates voice from background music so the music can be ducked under speech."""
import json, os, shutil, subprocess
import numpy as np
import soundfile as sf
from .util import MODELS, sh

SR = 48000


def extract_pieces(src, pieces, out_wav):
    """pieces: [(src_start, src_end)] in output order. 6 ms fades at every join avoid clicks."""
    parts, labels = [], []
    for k, (s, e) in enumerate(pieces):
        d = e - s
        parts.append(f"[0:a]atrim={s:.3f}:{e:.3f},asetpts=PTS-STARTPTS,aresample={SR},"
                     f"afade=t=in:d=0.006,afade=t=out:st={max(0, d - .006):.3f}:d=0.006[a{k}]")
        labels.append(f"[a{k}]")
    fc = ";".join(parts) + f";{''.join(labels)}concat=n={len(pieces)}:v=0:a=1[out]"
    sh(["ffmpeg", "-y", "-v", "error", "-i", src, "-filter_complex", fc, "-map", "[out]", "-ac", "2", "-ar", SR, out_wav])


_DF = None


def _deepfilter():
    """Load DeepFilterNet3 once. Its file I/O imports a torchaudio module removed in torchaudio ≥2.9,
    so we stub that import and do our own audio I/O."""
    global _DF
    if _DF is None:
        import sys, types
        stub = types.ModuleType("torchaudio.backend.common"); stub.AudioMetaData = object
        sys.modules.setdefault("torchaudio.backend", types.ModuleType("torchaudio.backend"))
        sys.modules.setdefault("torchaudio.backend.common", stub)
        from df.enhance import enhance, init_df
        model, state, _ = init_df(model_base_dir=str(MODELS / "dfn" / "DeepFilterNet3"), log_level="ERROR")
        _DF = (enhance, model, state)
    return _DF


def has_deepfilter():
    try:
        return (MODELS / "dfn" / "DeepFilterNet3" / "config.ini").exists() and _deepfilter() is not None
    except Exception as e:
        print("DeepFilterNet unavailable:", e)
        return False


def denoise(in_wav, out_wav, method="auto"):
    if method in ("auto", "deepfilter") and has_deepfilter():
        import torch
        enhance, model, state = _deepfilter()
        y, sr = sf.read(in_wav, dtype="float32", always_2d=True)
        if sr != state.sr():
            raise RuntimeError("expected 48 kHz input for DeepFilterNet")
        out = []
        step = sr * 60                                  # 60 s blocks keep memory flat on long clips
        for ch in range(y.shape[1]):
            parts = [enhance(model, state, torch.from_numpy(np.ascontiguousarray(y[i:i + step, ch])[None, :]))[0].numpy()
                     for i in range(0, len(y), step)]
            out.append(np.concatenate(parts)[:len(y)])
        sf.write(out_wav, np.stack(out, 1), sr)
        return "deepfilternet3"
    model = MODELS / "dialog.rnnn"
    if model.exists():
        sh(["ffmpeg", "-y", "-v", "error", "-i", in_wav, "-af", f"arnndn=m={model}:mix=0.85", out_wav])
        return "rnnoise(arnndn)"
    sh(["ffmpeg", "-y", "-v", "error", "-i", in_wav, "-af", "afftdn=nr=12:nf=-30", out_wav])
    return "afftdn"


def separate_music(in_wav, out_dir):
    """Demucs two-stem split → (vocals.wav, no_vocals.wav) or None if unavailable."""
    if not shutil.which("demucs"):
        return None
    r = subprocess.run(["demucs", "--two-stems=vocals", "-n", "htdemucs", "-o", out_dir, in_wav],
                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    base = os.path.join(out_dir, "htdemucs", os.path.splitext(os.path.basename(in_wav))[0])
    v, m = os.path.join(base, "vocals.wav"), os.path.join(base, "no_vocals.wav")
    return (v, m) if r.returncode == 0 and os.path.exists(v) else None


def loudnorm(in_wav, out_wav, I=-14.0, TP=-1.5, LRA=9.0, pre=""):
    chain = (pre + "," if pre else "")
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", in_wav, "-af", f"{chain}loudnorm=I={I}:TP={TP}:LRA={LRA}:print_format=json",
                        "-f", "null", "-"], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    txt = r.stderr[r.stderr.rfind("{"):r.stderr.rfind("}") + 1]
    m = json.loads(txt)
    af = (f"{chain}loudnorm=I={I}:TP={TP}:LRA={LRA}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,"
          f"aresample={SR}")
    sh(["ffmpeg", "-y", "-v", "error", "-i", in_wav, "-af", af, "-ar", SR, out_wav])
    return m


DIALOG_CHAIN = ("highpass=f=80,lowpass=f=15000,deesser=i=0.35,"
                "acompressor=threshold=0.09:ratio=3:attack=8:release=120:makeup=1.5,alimiter=limit=0.95")


AMBIENT_CHAIN = "highpass=f=35,alimiter=limit=0.95"


def process_dialogue(raw_wav, work, profile, music_mode="auto", speech=True):
    """Return (final_wav, report)."""
    a = profile["audio"]
    rep = {}
    if not speech:     # nothing to clean up for: denoisers would erase the ambience/music that carries the clip
        out = os.path.join(work, "dialog.wav")
        m = loudnorm(raw_wav, out, I=a["lufs"], TP=a["true_peak"], pre=AMBIENT_CHAIN)
        rep.update(denoise="skipped (no speech)", chain=AMBIENT_CHAIN, loudness_target=a["lufs"], input_lufs=float(m["input_i"]))
        return out, rep
    clean_in = raw_wav
    music = None
    if music_mode == "duck":
        sep = separate_music(raw_wav, os.path.join(work, "demucs"))
        if sep:
            clean_in, music = sep
            rep["separation"] = "demucs htdemucs (vocals / music)"
    den = os.path.join(work, "dn.wav")
    rep["denoise"] = denoise(clean_in, den, a.get("denoise", "auto"))
    if music:
        voice = sf.read(den, dtype="float32")[0]
        mus = sf.read(music, dtype="float32")[0]
        n = min(len(voice), len(mus))
        mix = voice[:n] + mus[:n] * (10 ** (a.get("music_duck_db", -14) / 20))
        sf.write(den, mix, SR)
        rep["music"] = f"kept, ducked {a.get('music_duck_db', -14)} dB under speech"
    out = os.path.join(work, "dialog.wav")
    m = loudnorm(den, out, I=a["lufs"], TP=a["true_peak"], pre=DIALOG_CHAIN)
    rep.update(chain=DIALOG_CHAIN, loudness_target=a["lufs"], input_lufs=float(m["input_i"]))
    return out, rep


# ---- sound design: subtle synthetic effects (no samples to license) ----
def _whoosh(d=.35):
    n = int(SR * d); t = np.arange(n) / SR
    x = np.random.default_rng(3).normal(0, 1, n)
    k = np.linspace(.02, .3, n)
    y = np.zeros(n); acc = 0.0
    for i in range(n):              # sweeping one-pole low-pass = rising whoosh
        acc += k[i] * (x[i] - acc); y[i] = acc
    env = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 2
    return (y / (np.abs(y).max() + 1e-9) * env).astype(np.float32)


def _pop(d=.09):
    n = int(SR * d); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * (900 - 5000 * t) * t) * np.exp(-t * 45)).astype(np.float32)


def add_sfx(voice_wav, out_wav, events, level_db=-20):
    """events: [(time, 'whoosh'|'pop')]. Effects sit ~20 dB under the dialogue."""
    y, sr = sf.read(voice_wav, dtype="float32")
    if y.ndim == 1:
        y = np.stack([y, y], 1)
    lib = {"whoosh": _whoosh(), "pop": _pop()}
    g = 10 ** (level_db / 20)
    for t, name in events:
        s = lib[name] * g
        i0 = int(max(0, t - (.2 if name == "whoosh" else 0)) * sr)   # whoosh peaks on the cut
        i1 = min(len(y), i0 + len(s))
        if i1 > i0:
            y[i0:i1] += s[:i1 - i0, None]
    peak = np.abs(y).max()
    if peak > .98:
        y *= .98 / peak
    sf.write(out_wav, y, sr)
