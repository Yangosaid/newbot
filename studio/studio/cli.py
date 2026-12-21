"""studio — autonomous Shorts factory.

  python -m studio shorts VIDEO [--max N] [--lang xx] [--music duck] [--all-versions]
  python -m studio edit   VIDEO            (whole-video clean edit, 16:9 kept, plus a 9:16 version)
  python -m studio resume JOB_DIR          (continue after an interruption; finished stages are skipped)
  python -m studio status JOB_DIR
  python -m studio retitle JOB_DIR SHORT_ID --title T [--description D]   (re-draws the thumbnail)
  python -m studio subs   JOB_DIR SHORT_ID --srt translated.srt --lang ar  (burn a translated caption track)
  python -m studio fix    JOB_DIR "Fejo=Feijóo" ...                       (correct misheard words, re-render)
  python -m studio rerender JOB_DIR                                         (re-render after profile changes)
  python -m studio feedback "text" [--set key=value ...]                   (persistent preferences)
  python -m studio check                                                    (verify installed components)
"""
import argparse, json, os, shutil, sys, time
from pathlib import Path
from .util import Job, JOBS, REPO, deep_update, load_profile, probe


def style_profile(base, style):
    p = json.loads(json.dumps(base))
    deep_update(p, base.get("styles", {}).get(style, {}))
    return p


def run_shorts(source=None, job_dir=None, max_shorts=None, lang=None, music="auto", all_versions=False):
    from . import analyze as AN, director as DR, render as RD, qc as QC
    from .reframe import Camera
    job = Job(job_dir) if job_dir else Job.create(source)
    job.state["mode"] = "shorts"; job.save()
    base = load_profile("shorts")
    if max_shorts:
        base["shorts"]["max_shorts"] = max_shorts
    # 1 analysis (checkpointed inside)
    if not job.done("analyze"):
        job.mark("analyze", "running")
        AN.analyze(job, language=lang)
        job.mark("analyze")
    a = job.read_json("analysis.json")
    # 2 direction
    if not job.done("direct"):
        style = DR.classify_style(a, DR.Signals(a))["style"]
        prof = style_profile(base, style)
        plan = DR.plan_shorts(a, prof)
        plan["profile_used"] = {k: prof[k] for k in ("shorts", "captions", "motion", "color", "audio", "sfx")}
        job.write_json("decisions.json", plan)
        job.mark("direct", style=style, n=len(plan["shorts"]))
    plan = job.read_json("decisions.json")
    prof = style_profile(base, plan["style"]["style"])
    job.progress("direct", 100, f"style={plan['style']['style']}, {len(plan['shorts'])} short(s) selected")
    cam = Camera(a).attach_faces(a)
    results = []
    n = len(plan["shorts"])
    for k, sh in enumerate(plan["shorts"]):
        mp = job.root / "shorts" / sh["id"] / "meta.json"
        if mp.exists():                       # keep reviewed titles across re-renders
            m = json.loads(mp.read_text())
            if not m.get("title_is_draft", True):
                sh["title_final"] = m["title"]
        for v in sh["versions"]:          # B (hook-first) only exists for clips with a clearly stronger inner line
            key = f"render:{sh['id']}:{v['name']}"
            outdir = str(job.path("shorts", sh["id"], v["name"], ".keep").parent)
            if not job.done(key):
                job.mark(key, "running")
                prog = lambda p, m="", k=k: job.progress("render", 100 * (k + p / 100) / n, f"{sh['id']} {v['name']}: {m}")
                mp4, dec = RD.render_version(job, a, sh, v, prof, cam, outdir, prog, music_mode=music)
                words = json.load(open(os.path.join(outdir, "_work", "words_out.json")))
                fr = None if dec.get("layout") == "fit" else cam.framing_report([(p["src_in"], p["src_out"]) for p in dec["pieces"]])
                rep = QC.review(mp4, outdir, prof, words, dec, fr, prof["shorts"]["platform_max"])
                job.mark(key, verdict=rep["verdict"])
                shutil.rmtree(os.path.join(outdir, "_work", "demucs"), ignore_errors=True)
            rep = json.load(open(os.path.join(outdir, "qc_report.json")))
            results.append({"short": sh["id"], "version": v["name"], "dir": outdir, "verdict": rep["verdict"],
                            "duration": rep["measured"]["duration"], "recommended": v["name"] == sh["recommended"]})
        write_meta(job, sh, plan)
    job.write_json("results.json", results)
    job.progress("done", 100, f"{len(results)} file(s) rendered")
    job.mark("complete")
    return job, results


def write_meta(job, sh, plan):
    d = job.path("shorts", sh["id"], "meta.json")
    old = json.loads(d.read_text()) if d.exists() else {}
    tags = ["#shorts"] + [f"#{k}" for k in sh["keywords"][:4]]
    meta = {"title": old.get("title") or sh["title_draft"], "description": old.get("description") or
            (sh["text"][:220] + ("…" if len(sh["text"]) > 220 else "") + "\n\n" + " ".join(tags)),
            "hook": sh["hook_text"], "recommended_version": sh["recommended"], "why_selected": sh["reasons"],
            "score_note": sh["confidence_note"], "source_range": [sh["src_in"], sh["src_out"]],
            "broll_ideas": broll_ideas(sh), "title_is_draft": "title" not in old}
    d.write_text(json.dumps(meta, indent=1, ensure_ascii=False))


def broll_ideas(sh):
    """Shot suggestions tied to the clip's own keywords (for optional cutaways; never inserted without a source)."""
    return [{"keyword": k, "idea": f"close-up or cutaway illustrating '{k}'"} for k in sh["keywords"][:3]]


def run_edit(source):
    from . import analyze as AN, director as DR, render as RD, qc as QC
    from .reframe import Camera
    job = Job.create(source)
    job.state["mode"] = "edit"; job.save()
    base = load_profile("shorts")
    if not job.done("analyze"):
        AN.analyze(job); job.mark("analyze")
    a = job.read_json("analysis.json")
    plan = DR.plan_full_edit(a, base)
    job.write_json("decisions.json", plan)
    prof = style_profile(base, plan["style"]["style"])
    prof["shorts"]["platform_max"] = 10 ** 6
    prof["captions"]["keyword_cards"] = False
    cam = Camera(a).attach_faces(a)
    sh = {"id": "full", "title_draft": "", "versions": plan["versions"], "recommended": "full"}
    outdir = str(job.path("edit", "vertical", ".keep").parent)
    mp4, dec = RD.render_version(job, a, sh, plan["versions"][0], prof, cam, outdir,
                                 lambda p, m="": job.progress("render", p, m))
    words = json.load(open(os.path.join(outdir, "_work", "words_out.json")))
    rep = QC.review(mp4, outdir, prof, words, dec, None, 10 ** 6)
    job.mark("complete")
    return job, rep


def cmd_status(job_dir):
    job = Job(job_dir)
    pr = (job.root / "progress.json")
    print(json.dumps({"stages": job.state["stages"], "progress": json.loads(pr.read_text()) if pr.exists() else None}, indent=1))


def cmd_feedback(text, sets):
    prefs = json.loads((REPO / "profiles" / "preferences.json").read_text())
    for kv in sets or []:
        k, v = kv.split("=", 1)
        try:
            v = json.loads(v)
        except Exception:
            pass
        cur = prefs.setdefault("shorts", {})
        parts = k.split(".")
        for p in parts[:-1]:
            cur = cur.setdefault(p, {})
        cur[parts[-1]] = v
    (REPO / "profiles" / "preferences.json").write_text(json.dumps(prefs, indent=1, ensure_ascii=False))
    with open(REPO / "profiles" / "feedback.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps({"time": time.strftime("%Y-%m-%d %H:%M"), "text": text, "set": sets or []}, ensure_ascii=False) + "\n")
    print("preferences now:", json.dumps(prefs, ensure_ascii=False))


def cmd_retitle(job_dir, sid, title, desc):
    job = Job(job_dir)
    m = job.root / "shorts" / sid / "meta.json"
    meta = json.loads(m.read_text())
    meta["title"] = title; meta["title_is_draft"] = False
    if desc:
        meta["description"] = desc
    m.write_text(json.dumps(meta, indent=1, ensure_ascii=False))
    from . import render as RD
    from .reframe import Camera
    a = job.read_json("analysis.json")
    cam = Camera(a).attach_faces(a)
    prof = style_profile(load_profile("shorts"), job.read_json("decisions.json")["style"]["style"])
    for vdir in (job.root / "shorts" / sid).iterdir():
        dec = vdir / "edit_decisions.json"
        if dec.exists():
            d = json.loads(dec.read_text())
            pieces = [(p["src_in"], p["src_out"], p["out_at"], p["kind"]) for p in d["pieces"]]
            g = RD.grade_params(str(job.original), [(p[0], p[1]) for p in pieces], prof["color"]["strength"])
            RD.make_thumbnail(str(job.original), a["media"], pieces, cam, g, title, a, str(vdir / "thumbnail.jpg"),
                             d.get("layout", "crop"))
    print("updated", m)


def cmd_subs(job_dir, sid, srt, lang, version=None):
    """Re-render a short with a translated caption track → final.<lang>.mp4 (the original render stays)."""
    from . import subtitles as S, render as RD
    from .reframe import Camera
    job = Job(job_dir)
    plan = job.read_json("decisions.json")
    sh = next(x for x in plan["shorts"] if x["id"] == sid)
    v = next(x for x in sh["versions"] if x["name"] == (version or sh["recommended"]))
    a = job.read_json("analysis.json")
    prof = style_profile(load_profile("shorts"), plan["style"]["style"])
    prof["captions"]["keyword_cards"] = False
    outdir = str(job.root / "shorts" / sid / v["name"])
    words = S.words_from_lines(S.parse_srt(Path(srt).read_text(encoding="utf-8")))
    shutil.copy(srt, os.path.join(outdir, f"captions.{lang}.srt"))
    cam = Camera(a).attach_faces(a)
    mp4, _ = RD.render_version(job, a, sh, v, prof, cam, outdir, lambda p, m="": job.progress("subs", p, m),
                               words_override=words, lang_override=lang, out_name=f"final.{lang}.mp4")
    print("wrote", mp4)


def cmd_fix(job_dir, pairs, rerender=True):
    """Correct misheard words (names, terms) for a job, then re-render its shorts."""
    job = Job(job_dir)
    corr = job.read_json("corrections.json", {}) or {}
    for p in pairs:
        bad, good = p.split("=", 1)
        corr[bad.strip()] = good.strip()
    job.write_json("corrections.json", corr)
    print("corrections:", corr)
    if rerender:
        clear_renders(job)
        run_shorts(job_dir=job_dir)


def cmd_trim(job_dir, sid, start=None, end=None):
    """Editorial trim of one short (e.g. to start on a complete idea). Logged in decisions.json; reversible."""
    from . import director as DR
    job = Job(job_dir)
    plan = job.read_json("decisions.json")
    a = job.read_json("analysis.json")
    sh = next(x for x in plan["shorts"] if x["id"] == sid)
    old = [sh["src_in"], sh["src_out"]]
    s0, e0 = start if start is not None else sh["src_in"], end if end is not None else sh["src_out"]
    segs = DR.keep_segments(a["transcript"]["words"], s0, e0, load_profile("shorts")["shorts"]["gap_max"])
    sh.update(src_in=s0, src_out=e0, duration_est=round(sum(b - a_ for a_, b in segs), 2))
    for v in sh["versions"]:
        v["segments"] = segs
        if v.get("teaser") and not (s0 <= v["teaser"][0] < e0):
            v["teaser"] = None
    sh["versions"] = [v for v in sh["versions"] if v["name"] == "A_chronological" or v.get("teaser")]
    if sh["recommended"] not in [v["name"] for v in sh["versions"]]:
        sh["recommended"] = "A_chronological"
    plan.setdefault("editorial_log", []).append({"short": sid, "action": "trim", "from": old, "to": [s0, e0]})
    job.write_json("decisions.json", plan)
    for k in list(job.state["stages"]):
        if k.startswith(f"render:{sid}:") or k == "complete":
            del job.state["stages"][k]
    job.save()
    shutil.rmtree(job.root / "shorts" / sid, ignore_errors=True)
    print(f"{sid}: {old} -> {[s0, e0]}; run `resume` to render it")


def cmd_drop(job_dir, sid, reason):
    """Remove a short from delivery (kept in the log, files moved to _dropped)."""
    job = Job(job_dir)
    plan = job.read_json("decisions.json")
    sh = next(x for x in plan["shorts"] if x["id"] == sid)
    plan["shorts"] = [x for x in plan["shorts"] if x["id"] != sid]
    plan.setdefault("dropped", []).append({**sh, "drop_reason": reason})
    plan.setdefault("editorial_log", []).append({"short": sid, "action": "drop", "reason": reason})
    job.write_json("decisions.json", plan)
    src = job.root / "shorts" / sid
    if src.exists():
        dst = job.root / "_dropped" / sid
        dst.parent.mkdir(exist_ok=True)
        shutil.rmtree(dst, ignore_errors=True)
        shutil.move(str(src), str(dst))
    print(f"dropped {sid}: {reason}")


def clear_renders(job):
    for k in list(job.state["stages"]):
        if k.startswith("render:") or k == "complete":
            del job.state["stages"][k]
    job.save()


def cmd_check():
    import importlib, subprocess
    rows = []
    def chk(name, fn):
        try:
            rows.append((name, "OK", fn()))
        except Exception as e:
            rows.append((name, "MISSING", str(e)[:80]))
    chk("ffmpeg", lambda: subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True).stdout.split("\n")[0])
    chk("libass (subtitles filter)", lambda: "yes" if "subtitles" in subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True).stdout else 1 / 0)
    for mod in ["cv2", "faster_whisper", "scenedetect", "numpy", "soundfile", "PIL", "torch"]:
        chk(mod, lambda m=mod: getattr(importlib.import_module(m), "__version__", "present"))
    from .util import MODELS, BIN
    chk("YuNet face model", lambda: str((MODELS / "face_yunet.onnx").stat().st_size) + " bytes")
    chk("RNNoise model", lambda: str((MODELS / "dialog.rnnn").stat().st_size) + " bytes")
    chk("whisper model cache", lambda: str(sum(1 for _ in (MODELS / "whisper").rglob("*.bin"))) + " model file(s)")
    def dfn():
        from .audio import has_deepfilter
        return "DeepFilterNet3 loads (Python API)" if has_deepfilter() else 1 / 0
    chk("DeepFilterNet3", dfn)
    chk("demucs", lambda: shutil.which("demucs") or 1 / 0)
    chk("realesrgan-ncnn-vulkan", lambda: str((BIN / "realesrgan" / "realesrgan-ncnn-vulkan").stat().st_size) + " bytes")
    chk("fonts", lambda: ", ".join(sorted(p.name for p in Path("/usr/share/fonts/truetype/studio").glob("*.ttf"))))
    for n, s, d in rows:
        print(f"{s:8} {n:28} {d}")
    return rows


def main(argv=None):
    ap = argparse.ArgumentParser(prog="studio")
    sp = ap.add_subparsers(dest="cmd", required=True)
    p = sp.add_parser("shorts"); p.add_argument("video"); p.add_argument("--max", type=int); p.add_argument("--lang")
    p.add_argument("--music", default="auto", choices=["auto", "duck"]); p.add_argument("--all-versions", action="store_true")
    p = sp.add_parser("edit"); p.add_argument("video")
    p = sp.add_parser("resume"); p.add_argument("job")
    p = sp.add_parser("status"); p.add_argument("job")
    p = sp.add_parser("retitle"); p.add_argument("job"); p.add_argument("short"); p.add_argument("--title", required=True); p.add_argument("--description")
    p = sp.add_parser("subs"); p.add_argument("job"); p.add_argument("short"); p.add_argument("--srt", required=True); p.add_argument("--lang", required=True); p.add_argument("--version")
    p = sp.add_parser("fix"); p.add_argument("job"); p.add_argument("pairs", nargs="+", help='e.g. "Fejo=Feijóo"')
    p = sp.add_parser("rerender"); p.add_argument("job")
    p = sp.add_parser("trim"); p.add_argument("job"); p.add_argument("short"); p.add_argument("--start", type=float); p.add_argument("--end", type=float)
    p = sp.add_parser("drop"); p.add_argument("job"); p.add_argument("short"); p.add_argument("--reason", required=True)
    p = sp.add_parser("feedback"); p.add_argument("text"); p.add_argument("--set", action="append")
    sp.add_parser("check")
    a = ap.parse_args(argv)
    if a.cmd == "shorts":
        job, res = run_shorts(a.video, max_shorts=a.max, lang=a.lang, music=a.music, all_versions=a.all_versions)
        print(json.dumps({"job": str(job.root), "results": res}, indent=1, ensure_ascii=False))
    elif a.cmd == "resume":
        job, res = run_shorts(job_dir=a.job)
        print(json.dumps({"job": str(job.root), "results": res}, indent=1, ensure_ascii=False))
    elif a.cmd == "edit":
        job, rep = run_edit(a.video); print(json.dumps({"job": str(job.root), "qc": rep["verdict"]}))
    elif a.cmd == "status":
        cmd_status(a.job)
    elif a.cmd == "retitle":
        cmd_retitle(a.job, a.short, a.title, a.description)
    elif a.cmd == "subs":
        cmd_subs(a.job, a.short, a.srt, a.lang, a.version)
    elif a.cmd == "feedback":
        cmd_feedback(a.text, a.set)
    elif a.cmd == "fix":
        cmd_fix(a.job, a.pairs)
    elif a.cmd == "trim":
        cmd_trim(a.job, a.short, a.start, a.end)
    elif a.cmd == "drop":
        cmd_drop(a.job, a.short, a.reason)
    elif a.cmd == "rerender":
        job = Job(a.job); clear_renders(job); run_shorts(job_dir=a.job)
    elif a.cmd == "check":
        cmd_check()


if __name__ == "__main__":
    main()
