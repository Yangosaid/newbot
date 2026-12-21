---
name: shorts-studio
description: >-
  Turn one uploaded video into finished vertical Shorts/Reels/TikToks (1080x1920 H.264, animated captions,
  face-tracked reframing, cleaned audio, colour grade, thumbnail, title, description, separate SRT/VTT),
  or a whole-video clean edit. Use whenever the user uploads or points to a video and asks to edit it,
  cut it, make shorts/reels/clips, "منتج", "قص", "شورتات", "عدّل الفيديو", or gives editing feedback.
---

# Shorts Studio

Engine: `studio/` in this repository (`python -m studio …`, run from `studio/`). The user works from an
Android phone: their only job is to upload a video and ask. Everything else happens here.

## 0. Make sure the engine is installed (new containers start empty)
```bash
cd "$(git rev-parse --show-toplevel)/studio" && python3 -m studio check || bash setup.sh
```
`setup.sh` is idempotent. If `check` still shows MISSING for a core part (ffmpeg, cv2, faster_whisper,
YuNet), stop and tell the user what is missing; never pretend it works.

## 1. Find the video (never modify or delete it)
In order: a file the user attached in the app (`ls -t /root/.claude/uploads/*/* | head`), a GitHub release
asset of this repo (`gh api repos/{owner}/{repo}/releases` → download with
`gh api -H "Accept: application/octet-stream" repos/{owner}/{repo}/releases/assets/<id> > /home/user/studio-inbox/<name>`),
or a direct URL the user gave. Put downloads in `/home/user/studio-inbox/`. The engine copies the source into
the job folder read-only and records its SHA-256; it never writes to the original.

## 2. Run the pipeline in the background
```bash
cd studio && python3 -m studio shorts /path/video.mp4 [--max 6] [--lang es] [--music duck]
```
Run it with `run_in_background: true` (long videos take a while on CPU) and tell the user it started.
Progress: `cat /home/user/studio-jobs/<job>/progress.json`. If the container restarted: `python3 -m studio resume <job>`
(finished stages are skipped — analysis, decisions and finished renders are checkpoints).
`--music duck` runs Demucs to keep background music under the voice (slower); default leaves music as is.
Editorial tools: `fix <job> "wrong=right"` (misheard words), `trim <job> <short> --start/--end`, `drop <job> <short> --reason`,
`rerender <job>`. All are logged in decisions.json and never touch the original.

## 3. Creative review (you, before delivering)
Read `<job>/decisions.json`: style chosen, each short's `text`, `hook_text`, `reasons`, `versions`.
- Context: read each short's full text. If a cut changes the meaning of what someone said, or a teaser line
  only makes sense with context that is missing, drop that short or that version. Never deliver a misleading cut.
- Titles/descriptions: write them yourself in the video's language from what is actually said (no clickbait
  that the clip does not deliver, no invented numbers). Apply with
  `python3 -m studio retitle <job> <short_id> --title "…" --description "…"` (also redraws the thumbnail).
- Scores are heuristic rankings inside this video. Never present them as view predictions or guarantees.

## 4. Quality control (every file)
Each render has `qc_report.json` (PASS/WARN/FAIL with measured values) and `qc_contact_sheet.jpg`.
Open the contact sheet with the Read tool and look at it: framing (faces not cut), captions readable and
inside the safe area, colour natural, no black frames. Fix FAIL items before delivering (adjust the profile
with `feedback --set …` and `resume`, or drop the short). Report WARNs honestly.

## 5. Deliver to the phone
For each short: send the recommended version's `final.mp4`, `thumbnail.jpg`, and the `.srt` with SendUserFile,
then give title + description (from `meta.json`, after your review) and a one-line QC summary. Mention when a
`B_hook_first` alternative exists. Files over ~100 MB: also upload to a GitHub release of this repo
(`gh release` is unavailable; use `gh api` uploads) and give the link.

## 5b. Control panel (phone)
Panel page: https://claude.ai/artifact/M89xtng7ZCqHd1ZftRUfui (db collections `uploads`, `jobs`; assets store).
- New upload from the panel: `ArtifactData list` on `uploads` → for a row with status `new`, fetch the file with
  `Artifact read` (url = panel, `path` = the row's `asset_id`, `out_dir` = /home/user/studio-inbox), then set the row's
  status to `queued`/`running`/`done` (pin `if_version`).
- Progress: write `jobs/<job-folder-name>` {title, source_name, status, pct, msg, style, lang, updated (ISO), shorts[]} at
  start, after analysis and at the end. For each short: make a 720x1280 CRF 27 preview (<15 MB), upload preview +
  thumbnail with `Artifact publish asset:true file_paths:[…]`, and put `preview_asset`/`thumb_asset` ids, title,
  description, verdict, duration, recommended and a one-line `qc` in the job document.

## 6. Translation and dubbing
Captions in another language: translate the short's SRT yourself (keep timings, faithful meaning — no
rewriting), save it, then `python3 -m studio subs <job> <short_id> --srt file.srt --lang ar` → `final.ar.mp4`.
Dubbing is not built into the engine yet: say so if asked.

## 7. Learning the user's taste
Turn feedback into persistent preferences, e.g. "captions too big" →
`python3 -m studio feedback "captions too big" --set captions.size=72`. Keys: `shorts.max_len`, `shorts.max_shorts`,
`captions.size|y|uppercase|active|key|keyword_cards`, `motion.cut_zoom|drift`, `color.strength`, `audio.lufs`,
`sfx.enabled|level_db`. Commit `studio/profiles/preferences.json` and `feedback.jsonl` and push so taste survives
new containers.

## Rules
- Originals are read-only; outputs go to the job folder.
- No paid APIs without the user's explicit approval. Everything here is local and free.
- Report what was verified, with numbers. If something failed, say so.
- Subagents in `.claude/agents/` (video-analyst, creative-director, audio-engineer, caption-translator, colorist,
  qc-reviewer) are optional: the pipeline already does their work. Use one only when a task really needs a
  focused second look (e.g. qc-reviewer for a long batch). They cost extra usage.
