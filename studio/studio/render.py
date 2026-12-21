"""Stage 3 — rendering. One pass per version: frames are read from the ORIGINAL, reframed by the virtual
camera, zoomed, colour-graded, piped into FFmpeg together with the processed audio and the animated
ASS captions, and encoded to H.264 High / AAC in an MP4 with faststart."""
import json, os, subprocess
import numpy as np
import cv2
from .util import FONT_DIR, sh
from . import audio as A, subtitles as S

OUT_W, OUT_H, OUT_FPS = 1080, 1920, 30


def timeline(version):
    """[(src_s, src_e, out_s, kind)] in output order."""
    pieces, t = [], 0.0
    if version.get("teaser"):
        s, e = version["teaser"]
        pieces.append((s, e, t, "teaser")); t += e - s
    for s, e in version["segments"]:
        pieces.append((s, e, t, "body")); t += e - s
    return pieces, t


def apply_corrections(words, corr):
    """corr: {"Fejo": "Feijóo"} — whole-word, case-insensitive, punctuation kept."""
    if not corr:
        return words
    import re as _re
    out = []
    for w in words:
        t = w["w"]
        for bad, good in corr.items():
            t = _re.sub(rf"(?<![\w]){_re.escape(bad)}(?![\w])", good, t, flags=_re.IGNORECASE)
        out.append({**w, "w": t})
    return out


def map_words(words, pieces):
    out = []
    for s, e, o, kind in pieces:
        for w in words:
            if w["s"] >= s - .03 and w["e"] <= e + .08:
                out.append({**w, "s": round(o + w["s"] - s, 3), "e": round(o + min(w["e"], e) - s, 3)})
    return out


# ---------------- colour ----------------
def grade_params(src, ranges, strength=.6):
    """Measure the footage once and derive a gentle, consistent correction."""
    cap = cv2.VideoCapture(src)
    samples = []
    for s, e in ranges:
        for t in np.linspace(s, e, 4):
            cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
            ok, fr = cap.read()
            if ok:
                samples.append(cv2.resize(fr, (320, int(320 * fr.shape[0] / fr.shape[1]))))
    cap.release()
    if not samples:
        return None
    px = np.concatenate([s.reshape(-1, 3) for s in samples]).astype(np.float32)
    means = px.mean(0)
    gray = means.mean()
    wb = 1 + (gray / (means + 1e-6) - 1) * .5 * strength          # half-strength grey-world white balance
    luma = px @ np.array([.114, .587, .299], np.float32)
    lo, hi = np.percentile(luma, 1), np.percentile(luma, 99)
    lo = min(lo, 30) * strength
    hi = max(hi, 200) + (255 - max(hi, 200)) * (1 - strength)
    mid = np.median(luma)
    gamma = float(np.clip(np.log(.5) / np.log(max(.05, min(.95, (mid - lo) / max(1, hi - lo)))), .75, 1.35))
    gamma = 1 + (gamma - 1) * strength
    x = np.arange(256, dtype=np.float32)
    luts = []
    for c in range(3):
        y = np.clip((x * wb[c] - lo) / max(1, hi - lo), 0, 1) ** (1 / gamma)
        y = y + .3 * strength * (y * y * (3 - 2 * y) - y)                  # soft S-curve (blend toward smoothstep)
        luts.append(np.clip(y * 255, 0, 255).astype(np.uint8))
    return {"lut": np.stack(luts, 1).reshape(256, 1, 3), "sat": 1 + .12 * strength,
            "info": {"wb_gain_bgr": np.round(wb, 3).tolist(), "black": round(float(lo), 1), "white": round(float(hi), 1), "gamma": round(gamma, 3)}}


def apply_grade(img, g, vignette):
    if g is None:
        return img
    img = cv2.LUT(img, g["lut"])
    if abs(g["sat"] - 1) > .01:
        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV).astype(np.float32)
        hsv[..., 1] = np.clip(hsv[..., 1] * g["sat"], 0, 255)
        img = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)
    if vignette is not None:
        img = (img.astype(np.float32) * vignette).astype(np.uint8)
    return img


def make_vignette(w, h, amount=.18):
    y, x = np.ogrid[:h, :w]
    r = np.sqrt(((x - w / 2) / (w / 2)) ** 2 + ((y - h / 2) / (h / 2)) ** 2) / np.sqrt(2)
    return (1 - amount * np.clip(r - .35, 0, 1) ** 1.6 / .65 ** 1.6)[..., None].astype(np.float32)


# ---------------- video ----------------
def zoom_plan(pieces, style_p):
    """Alternate framing on jump cuts, push-in on the teaser, slow drift inside each piece."""
    plan, alt = [], 0
    for k, (s, e, o, kind) in enumerate(pieces):
        if kind == "teaser":
            z0, z1 = style_p["teaser_zoom"], style_p["teaser_zoom"] + .04
        else:
            base = 1.0 if alt % 2 == 0 else style_p["cut_zoom"]
            z0, z1 = base, base + style_p["drift"]
            alt += 1
        plan.append((z0, z1))
    return plan


FIT_CENTER_Y = .585    # where the framed picture sits in the 9:16 canvas (room for a headline above)
FIT_MAX_H = 1440


def fit_compose(frame, z, area=None):
    """Whole picture (optionally a slow push-in) over a blurred, darkened copy of itself."""
    if area:
        x, y, w, h = area
        frame = frame[y:y + h, x:x + w]
    H0, W0 = frame.shape[:2]
    cw, ch = W0 / z, H0 / z
    x0, y0 = (W0 - cw) / 2, (H0 - ch) / 2
    crop = frame[int(y0):int(y0 + ch), int(x0):int(x0 + cw)]
    fw = OUT_W; fh = int(round(fw * crop.shape[0] / crop.shape[1]))
    if fh > FIT_MAX_H:
        fh = FIT_MAX_H; fw = int(round(fh * crop.shape[1] / crop.shape[0]))
    fg = cv2.resize(crop, (fw, fh), interpolation=cv2.INTER_LANCZOS4)
    if fw / crop.shape[1] > 1.2:
        b = cv2.GaussianBlur(fg, (0, 0), 1.4)
        fg = cv2.addWeighted(fg, 1.45, b, -.45, 0)
    sc = max(OUT_W / W0, OUT_H / H0) / 8
    small = cv2.resize(frame, (max(1, int(W0 * sc)), max(1, int(H0 * sc))), interpolation=cv2.INTER_AREA)
    sy, sx = (small.shape[0] - OUT_H // 8) // 2, (small.shape[1] - OUT_W // 8) // 2
    small = small[max(0, sy):max(0, sy) + OUT_H // 8, max(0, sx):max(0, sx) + OUT_W // 8]
    bg = cv2.resize(cv2.GaussianBlur(small, (0, 0), 3), (OUT_W, OUT_H), interpolation=cv2.INTER_CUBIC)
    bg = (bg * .42).astype(np.uint8)
    top = int(np.clip(OUT_H * FIT_CENTER_Y - fh / 2, 0, OUT_H - fh)); left = (OUT_W - fw) // 2
    bg[top:top + fh, left:left + fw] = fg
    return bg


def render_video_frames(src, info, pieces, cam, zplan, grade, ff_stdin, progress, sharpen=True, flash_after_teaser=True,
                        layout="crop"):
    area = info.get("active")
    cap = cv2.VideoCapture(src)
    sfps = info["fps"]
    vign = make_vignette(OUT_W, OUT_H) if grade is not None else None
    total = sum(e - s for s, e, _, _ in pieces)
    done = 0.0
    for idx, ((s, e, o, kind), (z0, z1)) in enumerate(zip(pieces, zplan)):
        n_out = max(1, int(round((e - s) * OUT_FPS)))
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(round(s * sfps)))
        cur_idx = int(round(s * sfps)) - 1
        frame = None
        for k in range(n_out):
            t = s + k / OUT_FPS
            want = int(round(t * sfps))
            while cur_idx < want:
                ok, fr = cap.read()
                if not ok:
                    break
                frame, cur_idx = fr, cur_idx + 1
            if frame is None:
                continue
            if frame.shape[1] != info["width"] or frame.shape[0] != info["height"]:
                frame = cv2.resize(frame, (info["width"], info["height"]))
            q = k / max(1, n_out - 1)
            z = z0 + (z1 - z0) * (q * q * (3 - 2 * q))
            if layout == "fit":
                img = apply_grade(fit_compose(frame, z, area), grade, vign)
                ff_stdin.write(img.tobytes())
                if k % 30 == 0:
                    progress(100 * (done + k / OUT_FPS) / max(1e-6, total))
                continue
            x0, y0, cw, ch = cam.window(t, z)
            crop = frame[int(y0):int(y0 + ch), int(x0):int(x0 + cw)]
            scale = OUT_W / max(1, crop.shape[1])
            img = cv2.resize(crop, (OUT_W, OUT_H), interpolation=cv2.INTER_LANCZOS4 if scale > 1 else cv2.INTER_AREA)
            if sharpen and scale > 1.2:
                blur = cv2.GaussianBlur(img, (0, 0), 1.2)
                img = cv2.addWeighted(img, 1.35, blur, -.35, 0)
            img = apply_grade(img, grade, vign)
            if flash_after_teaser and kind == "teaser" and k >= n_out - 3:
                a = (k - (n_out - 3) + 1) / 3
                img = cv2.addWeighted(img, 1 - .8 * a, np.full_like(img, 255), .8 * a, 0)
            if idx > 0 and pieces[idx - 1][3] == "teaser" and k < 4:
                a = 1 - k / 4
                img = cv2.addWeighted(img, 1 - .8 * a, np.full_like(img, 255), .8 * a, 0)
            ff_stdin.write(img.tobytes())
            if k % 30 == 0:
                progress(100 * (done + k / OUT_FPS) / max(1e-6, total))
        done += e - s
    cap.release()


def render_version(job, analysis, short, version, profile, cam, outdir, progress=lambda p, m="": None, music_mode="auto",
                   words_override=None, lang_override=None, out_name="final.mp4"):
    src = str(job.original)
    info = analysis["media"]
    os.makedirs(outdir, exist_ok=True)
    work = os.path.join(outdir, "_work"); os.makedirs(work, exist_ok=True)
    pieces, dur = timeline(version)
    P = profile
    # ---- audio ----
    rep = {}
    final_audio = os.path.join(work, "final_audio.wav")
    if info.get("has_audio"):
        raw = os.path.join(work, "raw.wav")
        A.extract_pieces(src, [(s, e) for s, e, _, _ in pieces], raw)
        dialog, rep = A.process_dialogue(raw, work, P, music_mode, speech=bool(analysis["transcript"]["words"]))
        ev = []
        if P["sfx"]["enabled"]:
            for k, (s, e, o, kind) in enumerate(pieces):
                if k > 0 and pieces[k - 1][3] == "teaser":
                    ev.append((o, "whoosh"))
        A.add_sfx(dialog, final_audio, ev, P["sfx"]["level_db"])
        rep["sfx"] = [f"{n}@{t:.2f}s" for t, n in ev]
    else:
        sh(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"anullsrc=r=48000:cl=stereo", "-t", f"{dur:.3f}", final_audio])
        rep["note"] = "source has no audio; silent track"
    # ---- captions ----
    corr = job.read_json("corrections.json", {}) or {}
    words = words_override if words_override is not None else apply_corrections(map_words(analysis["transcript"]["words"], pieces), corr)
    lang = lang_override or analysis["transcript"].get("language") or "und"
    ass_path = os.path.join(outdir, f"captions.{lang}.ass")
    layout = short.get("layout", "crop")
    # no speech to caption: the title becomes an on-screen headline so the short still reads with sound off
    headline = (short.get("title_final") or short.get("headline")) if (layout == "fit" and not words) else None
    kw_cards = []
    if P["captions"].get("keyword_cards"):
        from .director import EMPHASIS, _norm_word
        last = -10
        for w in words:
            if _norm_word(w["w"]) in EMPHASIS and w["s"] - last > 6:
                kw_cards.append({"s": w["s"], "e": w["s"] + 1.1, "text": w["w"].strip(".,!?¿¡")}); last = w["s"]
    with open(ass_path, "w", encoding="utf-8") as f:
        f.write(S.build_ass(words, P["captions"], keywords_overlay=kw_cards, headline=headline, duration=dur))
    if words_override is None:
        srt = S.build_srt(words)
        open(os.path.join(outdir, f"captions.{lang}.srt"), "w", encoding="utf-8").write(srt)
        open(os.path.join(outdir, f"captions.{lang}.vtt"), "w", encoding="utf-8").write(S.srt_to_vtt(srt))
        json.dump(words, open(os.path.join(work, "words_out.json"), "w"), ensure_ascii=False)
    # ---- video ----
    grade = grade_params(src, [(s, e) for s, e, _, _ in pieces], P["color"]["strength"]) if P["color"]["enabled"] else None
    out_mp4 = os.path.join(outdir, out_name)
    esc = ass_path.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
    vf = f"subtitles='{esc}':fontsdir='{FONT_DIR}'" if (words or headline) else "null"
    cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{OUT_W}x{OUT_H}", "-r", str(OUT_FPS),
           "-i", "-", "-i", final_audio, "-vf", vf + ",format=yuv420p", "-c:v", "libx264", "-preset", P["encode"]["preset"],
           "-crf", str(P["encode"]["crf"]), "-profile:v", "high", "-level", "4.2", "-r", str(OUT_FPS), "-g", str(OUT_FPS * 2),
           "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out_mp4]
    ff = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    zplan = zoom_plan(pieces, P["motion"])
    try:
        render_video_frames(src, info, pieces, cam, zplan, grade, ff.stdin, lambda p: progress(p, "rendering frames"),
                            layout=layout)
    finally:
        ff.stdin.close()
        err = ff.stderr.read().decode(errors="replace")
        ff.wait()
    if ff.returncode != 0:
        raise RuntimeError("encode failed: " + err[-800:])
    thumb = make_thumbnail(src, info, pieces, cam, grade, short.get("title_final") or short.get("title_draft", ""), analysis,
                           os.path.join(outdir, "thumbnail.jpg"), layout)
    decision = {"version": version["name"], "pieces": [{"src_in": s, "src_out": e, "out_at": round(o, 3), "kind": k} for s, e, o, k in pieces],
                "zoom": zplan, "audio": rep, "grade": grade["info"] if grade else None, "duration": round(dur, 3),
                "captions": {"language": lang, "words": len(words), "keyword_cards": len(kw_cards), "headline": headline},
                "layout": layout, "thumbnail": thumb}
    if words_override is None:
        json.dump(decision, open(os.path.join(outdir, "edit_decisions.json"), "w"), indent=1, ensure_ascii=False)
    return out_mp4, decision


def make_thumbnail(src, info, pieces, cam, grade, title, analysis, out_path, layout="crop"):
    """Cover: the sharpest frame with the biggest face inside the clip (or, for whole-frame shorts, the moment of
    peak motion — the event itself), 9:16, with the title."""
    vi = analysis["visual"]
    best, bt = -1, pieces[0][0]
    for s, e, _, _ in pieces:
        for t in np.arange(s, e, .25 if layout == "fit" else .5):
            i = int(t / vi["step"])
            if i >= len(vi["faces"]):
                continue
            if layout == "fit":
                mo = vi["motion"][max(0, i - 2):i + 3]
                sc = float(np.mean(mo)) if len(mo) else 0
            else:
                f = max(vi["faces"][i], key=lambda g: g[2] * g[3], default=None)
                sc = (f[2] * f[3] * 10 if f else 0) + min(1, vi["sharp"][i] / 300)
            if sc > best:
                best, bt = sc, t
    cap = cv2.VideoCapture(src)
    cap.set(cv2.CAP_PROP_POS_MSEC, bt * 1000)
    ok, fr = cap.read(); cap.release()
    if not ok:
        return None
    fr = cv2.resize(fr, (info["width"], info["height"]))
    if layout == "fit":
        img = fit_compose(fr, 1.0, info.get("active"))
    else:
        x0, y0, cw, ch = cam.window(bt, 1.05)
        img = cv2.resize(fr[int(y0):int(y0 + ch), int(x0):int(x0 + cw)], (OUT_W, OUT_H), interpolation=cv2.INTER_LANCZOS4)
    img = apply_grade(img, grade, make_vignette(OUT_W, OUT_H, .3))
    if title:
        from PIL import Image, ImageDraw, ImageFont
        im = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
        d = ImageDraw.Draw(im)
        font = ImageFont.truetype(os.path.join(FONT_DIR, "Anton-Regular.ttf"), 118)
        words, lines, cur = title.upper().split(), [], ""
        for w in words:
            if d.textlength((cur + " " + w).strip(), font=font) > OUT_W - 140:
                lines.append(cur); cur = w
            else:
                cur = (cur + " " + w).strip()
        lines.append(cur)
        lines = lines[:4]
        # title in the lower part (faces sit in the upper half after reframing), over a soft dark gradient;
        # whole-frame shorts already have a dark band above the picture: the title goes there
        y = 90 if layout == "fit" else OUT_H - 330 - 140 * len(lines)
        grad = Image.new("L", (1, OUT_H), 0)
        for yy in range(OUT_H):
            grad.putpixel((0, yy), int(max(0, min(1, (yy - (y - 160)) / 420)) * 190))
        shade = Image.new("RGB", (OUT_W, OUT_H), (0, 0, 0))
        if layout != "fit":
            im = Image.composite(shade, im, grad.resize((OUT_W, OUT_H)))
        d = ImageDraw.Draw(im)
        for ln in lines:
            tw = d.textlength(ln, font=font)
            d.text(((OUT_W - tw) / 2, y), ln, font=font, fill=(255, 222, 40) if ln is lines[0] else (255, 255, 255),
                   stroke_width=9, stroke_fill=(0, 0, 0))
            y += 140
        img = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)
    cv2.imwrite(out_path, img, [cv2.IMWRITE_JPEG_QUALITY, 92])
    return out_path
