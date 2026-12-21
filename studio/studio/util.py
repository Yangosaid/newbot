"""Shared helpers: shell, probing, job folders, checkpoints, progress, original-file protection."""
import hashlib, json, os, shutil, subprocess, time
from pathlib import Path

BIN = Path(os.environ.get("STUDIO_BIN", "/opt/studio-bin"))
MODELS = BIN / "models"
JOBS = Path(os.environ.get("STUDIO_JOBS", "/home/user/studio-jobs"))
REPO = Path(__file__).resolve().parents[1]
FONT_DIR = "/usr/share/fonts/truetype/studio"


def sh(cmd, check=True, capture=False, quiet=True):
    """Run a command list. Returns stdout text when capture=True."""
    kw = {}
    if capture:
        kw.update(stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    elif quiet:
        kw.update(stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    r = subprocess.run([str(c) for c in cmd], **kw)
    if check and r.returncode != 0:
        raise RuntimeError(f"command failed ({r.returncode}): {' '.join(map(str, cmd))[:300]}\n{(r.stderr or '')[-1500:]}")
    return r.stdout if capture else r


def probe(path):
    out = sh(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", path], capture=True)
    d = json.loads(out)
    v = next((s for s in d["streams"] if s["codec_type"] == "video"), None)
    a = next((s for s in d["streams"] if s["codec_type"] == "audio"), None)
    info = {"duration": float(d["format"].get("duration", 0)), "size": int(d["format"].get("size", 0)),
            "has_audio": a is not None, "has_video": v is not None}
    if v:
        num, den = (v.get("avg_frame_rate") or v.get("r_frame_rate") or "30/1").split("/")
        fps = float(num) / float(den) if float(den) else 30.0
        rot = 0
        for sd in v.get("side_data_list", []) or []:
            if "rotation" in sd:
                rot = int(sd["rotation"])
        w, h = int(v["width"]), int(v["height"])
        if abs(rot) in (90, 270):
            w, h = h, w
        info.update(width=w, height=h, fps=fps if 1 < fps < 121 else 30.0, vcodec=v.get("codec_name"), rotation=rot)
    if a:
        info.update(acodec=a.get("codec_name"), sample_rate=int(a.get("sample_rate", 48000)), channels=int(a.get("channels", 2)))
    return info


def sha256(path, block=1 << 20):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(block), b""):
            h.update(chunk)
    return h.hexdigest()


class Job:
    """A job folder: original (read-only), checkpoints per stage, outputs, progress.json."""

    def __init__(self, root):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.state_path = self.root / "state.json"
        self.state = json.loads(self.state_path.read_text()) if self.state_path.exists() else {"stages": {}, "created": time.time()}

    @classmethod
    def create(cls, source, name=None):
        source = Path(source).resolve()
        digest = sha256(source)
        stem = (name or source.stem)[:40].replace(" ", "_")
        job = cls(JOBS / f"{stem}-{digest[:8]}")
        orig = job.root / "original" / source.name
        if not orig.exists():
            orig.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, orig)          # never move or modify the user's file
            os.chmod(orig, 0o444)
        job.state.update(source=str(source), original=str(orig), sha256=digest)
        job.save()
        return job

    @property
    def original(self):
        return Path(self.state["original"])

    def save(self):
        tmp = self.state_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.state, indent=1, ensure_ascii=False))
        tmp.replace(self.state_path)

    def done(self, stage):
        return self.state["stages"].get(stage, {}).get("status") == "done"

    def mark(self, stage, status="done", **extra):
        self.state["stages"][stage] = {"status": status, "time": time.time(), **extra}
        self.save()

    def progress(self, stage, pct, msg=""):
        p = {"stage": stage, "pct": round(pct, 1), "msg": msg, "time": time.time()}
        (self.root / "progress.json").write_text(json.dumps(p, ensure_ascii=False))
        print(f"[{stage} {pct:5.1f}%] {msg}", flush=True)

    def path(self, *parts):
        p = self.root.joinpath(*parts)
        p.parent.mkdir(parents=True, exist_ok=True)
        return p

    def write_json(self, name, obj):
        p = self.path(name)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps(obj, indent=1, ensure_ascii=False))
        tmp.replace(p)
        return p

    def read_json(self, name, default=None):
        p = self.root / name
        return json.loads(p.read_text()) if p.exists() else default


def load_profile(name="shorts"):
    """Profile = defaults (profiles/<name>.json) overlaid with the user's learned preferences."""
    base = json.loads((REPO / "profiles" / f"{name}.json").read_text())
    pref = REPO / "profiles" / "preferences.json"
    if pref.exists():
        deep_update(base, json.loads(pref.read_text()).get(name, {}))
    return base


def deep_update(dst, src):
    for k, v in src.items():
        if isinstance(v, dict) and isinstance(dst.get(k), dict):
            deep_update(dst[k], v)
        else:
            dst[k] = v
    return dst
