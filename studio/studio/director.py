"""Stage 2 — creative direction. Turns analysis.json into reversible edit decisions (decisions.json).

Every decision points back at source timestamps; nothing touches the original. Scores are heuristic
measurements (speech content, vocal energy, reactions, faces, motion, completeness) — they rank moments
inside THIS video and say nothing about how many views a clip will get.
"""
import re
import numpy as np

TERMINAL = re.compile(r"[.!?…。！？]['\")»]*$")
CONNECTIVES = {  # a clip that opens on one of these probably lacks context
    "and", "but", "so", "because", "then", "also", "which", "that", "or",
    "y", "pero", "entonces", "porque", "pues", "que", "o", "además", "también",
    "e", "mas", "então", "et", "mais", "donc", "und", "aber",
    "و", "لكن", "ثم", "لأن", "فـ", "أو",
}
EMPHASIS = {
    "never", "always", "secret", "truth", "important", "best", "worst", "mistake", "why", "how", "nobody", "everyone",
    "incredible", "amazing", "crazy", "wrong", "real", "problem", "money", "first", "last", "only", "must", "stop",
    "nunca", "siempre", "secreto", "verdad", "importante", "mejor", "peor", "error", "por qué", "cómo", "nadie", "todos",
    "increíble", "loco", "problema", "dinero", "primero", "único", "jamás", "imposible", "peligro", "cuidado",
    "أبدا", "دائما", "سر", "الحقيقة", "مهم", "أفضل", "أسوأ", "خطأ", "لماذا", "كيف", "لا أحد", "الجميع", "مشكلة", "مال",
}


def _norm_word(w):
    return re.sub(r"[^\w\u0600-\u06FF']+", "", w.lower())


def sentences(words, gap=0.8):
    out, cur = [], []
    for i, w in enumerate(words):
        if cur and (w["s"] - cur[-1]["e"] > gap):
            out.append(cur)
            cur = []
        cur.append(w)
        if TERMINAL.search(w["w"]) and len(cur) >= 2:
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    res = []
    for ws in out:
        text = " ".join(w["w"] for w in ws)
        res.append({"s": ws[0]["s"], "e": ws[-1]["e"], "text": text, "words": ws,
                    "complete": bool(TERMINAL.search(ws[-1]["w"]))})
    return res


class Signals:
    """Time-indexed lookups over analysis features."""

    def __init__(self, a):
        au, vi = a.get("audio", {}), a.get("visual", {})
        self.hop = au.get("hop", .25)
        db = np.array(au.get("db") or [0.0])
        self.db_z = (db - np.median(db)) / (db.std() + 1e-6)
        self.flux = np.array(au.get("flux") or [0.0])
        self.vstep = vi.get("step", .25)
        self.motion = np.array(vi.get("motion") or [0.0])
        self.faces = vi.get("faces") or [[]]
        self.sharp = np.array(vi.get("sharp") or [100.0])
        self.luma = np.array(vi.get("luma") or [.5])
        self.dur = a["media"]["duration"]

    def _w(self, arr, s, e, step):
        i0, i1 = int(max(0, s) / step), int(max(s + step, e) / step) + 1
        seg = arr[i0:min(len(arr), i1)]
        return seg if len(seg) else arr[-1:]

    def arousal(self, s, e):
        z = self._w(self.db_z, s, e, self.hop)
        f = self._w(self.flux, s, e, self.hop)
        return float(np.clip(.5 + .25 * z.mean() + .15 * np.percentile(z, 90) + .2 * (np.percentile(f, 90) - .5), 0, 1.5))

    def face_ratio(self, s, e):
        i0, i1 = int(s / self.vstep), int(e / self.vstep) + 1
        fs = self.faces[i0:i1] or [[]]
        return sum(1 for f in fs if f) / len(fs)

    def motion_level(self, s, e):
        return float(np.clip(self._w(self.motion, s, e, self.vstep).mean() * 25, 0, 1))

    def quality(self, s, e):
        sh = self._w(self.sharp, s, e, self.vstep)
        lu = self._w(self.luma, s, e, self.vstep)
        blur = float(np.mean(sh < 25))
        dark = float(np.mean(lu < .08))
        return float(np.clip(1 - .7 * blur - .7 * dark, 0, 1))


def sentence_importance(sen, sig):
    words = [_norm_word(w["w"]) for w in sen["words"]]
    text = sen["text"].lower()
    emph = sum(1 for w in words if w in EMPHASIS) + sum(1 for k in EMPHASIS if " " in k and k in text)
    nums = sum(1 for w in sen["words"] if re.search(r"\d", w["w"]))
    q = text.rstrip().endswith("?") or text.lstrip().startswith("¿")
    ex = "!" in text or "¡" in text
    conf = np.mean([w["p"] for w in sen["words"]]) if sen["words"] else 0
    dur = max(.3, sen["e"] - sen["s"])
    rate = len(words) / dur
    score = (.25 * min(emph, 3) + .15 * min(nums, 2) + .25 * q + .2 * ex + .35 * sig.arousal(sen["s"], sen["e"])
             + .1 * min(1, rate / 3.5) + .15 * sen["complete"] - .4 * (conf < .5))
    reasons = []
    if emph: reasons.append("strong wording")
    if nums: reasons.append("specific numbers")
    if q: reasons.append("question")
    if ex: reasons.append("exclamation")
    if sig.arousal(sen["s"], sen["e"]) > .75: reasons.append("raised vocal energy")
    return float(score), reasons


def classify_style(a, sig):
    """Pick an editing style from what the footage actually contains."""
    dur = max(1.0, a["media"]["duration"])
    words = a["transcript"]["words"]
    speech = sum(w["e"] - w["s"] for w in words) / dur
    faces = sig.face_ratio(0, dur)
    multi = np.mean([len(f) >= 2 for f in sig.faces]) if sig.faces else 0
    motion = sig.motion_level(0, dur)
    cuts = len(a.get("scenes", [])) / (dur / 60)
    if speech > .35 and multi > .3:
        style = "interview"
    elif speech > .35 and faces > .45:
        style = "talking_head"
    elif speech > .3:
        style = "tutorial" if faces < .2 else "vlog"
    elif motion > .35 or cuts > 12:
        style = "action"
    else:
        style = "ambient"
    return {"style": style, "speech_ratio": round(speech, 3), "face_ratio": round(faces, 3), "multi_face": round(float(multi), 3),
            "motion": round(motion, 3), "cuts_per_min": round(cuts, 2)}


def keep_segments(words, s, e, gap_max=.45, pad=.12, lead=.15, tail=.35):
    """Inside [s, e]: keep speech, shrink dead air longer than gap_max (jump cuts)."""
    ws = [w for w in words if w["s"] >= s - .05 and w["e"] <= e + .05]
    if not ws:
        return [[s, e]]
    segs = [[max(s, ws[0]["s"] - lead), ws[0]["e"]]]
    for w in ws[1:]:
        if w["s"] - segs[-1][1] > gap_max:
            segs[-1][1] = segs[-1][1] + pad
            segs.append([w["s"] - pad, w["e"]])
        else:
            segs[-1][1] = w["e"]
    segs[-1][1] = min(e + tail, segs[-1][1] + tail)
    return [[round(a, 3), round(b, 3)] for a, b in segs if b - a > .2]


def _jaccard(a, b):
    A, B = set(map(_norm_word, a.split())), set(map(_norm_word, b.split()))
    return len(A & B) / max(1, len(A | B))


def _overlap(a, b):
    inter = max(0, min(a[1], b[1]) - max(a[0], b[0]))
    return inter / max(1e-6, min(a[1] - a[0], b[1] - b[0]))


def plan_shorts(a, profile):
    sig = Signals(a)
    style = classify_style(a, sig)
    P = profile["shorts"]
    words = a["transcript"]["words"]
    sens = sentences(words)
    for sn in sens:
        sn["imp"], sn["why"] = sentence_importance(sn, sig)
    cands = []
    if len(sens) >= 2 and style["speech_ratio"] > .12:
        for i in range(len(sens)):
            if _norm_word(sens[i]["words"][0]["w"]) in CONNECTIVES:
                continue                       # would start mid-thought: missing context
            for j in range(i, len(sens)):
                d = sens[j]["e"] - sens[i]["s"]
                if d > P["max_len"]:
                    break
                if d < P["min_len"]:
                    continue
                block = sens[i:j + 1]
                imps = np.array([b["imp"] for b in block])
                speech_t = sum(b["e"] - b["s"] for b in block)
                hook_i = int(np.argmax(imps[:min(len(imps), 6)]))
                ends_ok = block[-1]["complete"]
                content = float(np.mean(sorted(imps)[-3:]))
                score = (.32 * content + .2 * sig.arousal(block[0]["s"], block[-1]["e"])
                         + .16 * max(block[0]["imp"], .7 * imps[hook_i]) + .08 * sig.face_ratio(block[0]["s"], block[-1]["e"])
                         + .06 * sig.motion_level(block[0]["s"], block[-1]["e"]) + .08 * min(1, speech_t / d)
                         + .1 * ends_ok + .1 * sig.quality(block[0]["s"], block[-1]["e"])
                         - .015 * abs(d - P["target_len"]))
                cands.append({"i": i, "j": j, "s": block[0]["s"], "e": block[-1]["e"], "score": float(score),
                              "hook_i": hook_i, "text": " ".join(b["text"] for b in block)})
    elif a["media"]["duration"] <= P["max_len"]:   # the source is already short-length: keep its whole story
        dur = a["media"]["duration"]
        cands.append({"i": None, "j": None, "s": 0.0, "e": float(dur), "score": 1.0, "hook_i": 0, "text": ""})
    else:  # little or no speech: pick around audio/visual peaks, aligned to scene cuts
        dur = a["media"]["duration"]
        step = 2.0
        L = min(P["target_len"], max(P["min_len"], dur * .5))
        for s0 in np.arange(0, max(0.01, dur - L), step):
            sc = .5 * sig.arousal(s0, s0 + L) + .3 * sig.motion_level(s0, s0 + L) + .2 * sig.quality(s0, s0 + L)
            cands.append({"i": None, "j": None, "s": float(s0), "e": float(s0 + L), "score": float(sc), "hook_i": 0, "text": ""})
    cands.sort(key=lambda c: -c["score"])
    picked = []
    for c in cands:
        if any(_overlap((c["s"], c["e"]), (p["s"], p["e"])) > P["max_overlap"] for p in picked):
            continue
        if c["text"] and any(_jaccard(c["text"], p["text"]) > .5 for p in picked):
            continue                           # near-identical content: avoid duplicates
        if c["i"] is not None and any(p["i"] is not None and min(c["j"], p["j"]) - max(c["i"], p["i"]) + 1 >= 2 for p in picked):
            continue                           # shares two or more whole sentences with a picked clip
        if picked and c["score"] < picked[0]["score"] * P["min_rel_score"]:
            break
        picked.append(c)
        if len(picked) >= P["max_shorts"]:
            break
    # layout: follow a face with a 9:16 crop, or show the whole frame over a blurred backdrop
    # (surveillance/action footage where the event spans the frame, or sources too small to crop into)
    m = a["media"]
    small = min(m["width"], m["height"]) < 480 and m["width"] / max(1, m["height"]) > .62
    layout = "fit" if ((style["style"] in ("action", "ambient") and style["face_ratio"] < .3) or small) else "crop"
    shorts = []
    allsc = np.array([c["score"] for c in cands]) if cands else np.array([0])
    for k, c in enumerate(picked):
        pct = float((allsc < c["score"]).mean())
        block = sens[c["i"]:c["j"] + 1] if c["i"] is not None else []
        segs = keep_segments(words, c["s"], c["e"], P["gap_max"]) if block else [[round(c["s"], 3), round(c["e"], 3)]]
        reasons = sorted({r for b in block for r in b["why"]}) or ["visual/audio activity peak"]
        versions = [{"name": "A_chronological", "segments": segs, "teaser": None}]
        if block and c["hook_i"] > 0:
            h = block[c["hook_i"]]
            first = block[0]
            if h["imp"] > first["imp"] * 1.25 and h["e"] - h["s"] <= P["teaser_max"]:
                versions.append({"name": "B_hook_first", "segments": segs,
                                 "teaser": [round(h["s"] - .08, 3), round(h["e"] + .25, 3)],
                                 "note": "the strongest line from inside this clip plays first, then the clip runs in order"})
        rec = versions[-1]["name"] if len(versions) > 1 and pct > .5 else versions[0]["name"]
        hook_text = (block[c["hook_i"]]["text"] if block else "")
        shorts.append({
            "id": f"short_{k + 1:02d}", "rank": k + 1, "layout": layout, "src_in": c["s"], "src_out": c["e"],
            "duration_est": round(sum(b - a for a, b in segs), 2), "heuristic_score": round(c["score"], 3),
            "percentile_in_this_video": round(pct, 3), "reasons": reasons,
            "confidence_note": "heuristic ranking within this video only; not a prediction of views",
            "context_check": "starts on a full sentence" if block else "non-speech segment",
            "hook_text": hook_text, "text": c["text"], "versions": versions, "recommended": rec,
            "title_draft": _title(hook_text or c["text"]), "keywords": _keywords(c["text"]),
        })
    return {"mode": "shorts", "style": style, "sentences": len(sens), "candidates": len(cands), "shorts": shorts}


def plan_full_edit(a, profile):
    """Whole-video edit: chronological, dead air and unusable footage removed."""
    sig = Signals(a)
    style = classify_style(a, sig)
    words = a["transcript"]["words"]
    dur = a["media"]["duration"]
    if style["speech_ratio"] > .12:
        segs = keep_segments(words, 0, dur, profile["edit"]["gap_max"], lead=.3, tail=.5)
    else:
        segs, cur = [], None
        for t in np.arange(0, dur, 1.0):
            good = sig.quality(t, t + 1) > .5
            if good and cur is None:
                cur = [float(t), float(t + 1)]
            elif good:
                cur[1] = float(min(dur, t + 1))
            elif cur:
                segs.append(cur); cur = None
        if cur: segs.append(cur)
    return {"mode": "edit", "style": style,
            "versions": [{"name": "full", "segments": [[round(x, 3), round(y, 3)] for x, y in segs], "teaser": None}]}


def _title(text, n=60):
    t = re.sub(r"\s+", " ", text).strip().strip('"')
    if len(t) <= n:
        return t
    cut = t[:n].rsplit(" ", 1)[0]
    return cut + "…"


def _keywords(text, k=6):
    ws = [_norm_word(w) for w in text.split()]
    ws = [w for w in ws if len(w) > 4 and w not in CONNECTIVES]
    from collections import Counter
    return [w for w, _ in Counter(ws).most_common(k)]
