# Shorts Studio — autonomous short-form editing from a phone

Upload one video → get finished vertical shorts (1080×1920 H.264/AAC MP4), each in its own folder with
captions (ASS/SRT/VTT), a cover image, a suggested title and description, the edit decisions, and a QC report.

## How the user works (Android)
1. **Upload**: attach the video in the Claude chat (any size the app accepts), or use the control panel page
   (uploads up to 32 MB), or put it in a GitHub release of this repo (note: this repo is **public**, so releases
   are public too).
2. **Ask**: "منتج هذا الفيديو / make shorts". The `shorts-studio` skill runs everything.
3. **Receive**: the finished MP4s, covers and SRTs arrive in the chat; the control panel shows progress, previews,
   titles, descriptions and QC results.

## Pipeline
| Stage | Module | What it does |
|---|---|---|
| protect | `util.Job` | copies the source into `original/` read-only + SHA-256; checkpoints every stage in `state.json` |
| analyze | `analyze.py` | faster-whisper (batched, word timestamps) with multi-window language choice; PySceneDetect shots; loudness + spectral-flux arousal; YuNet faces + mouth-movement (active speaker); motion saliency; per-frame picture area (black borders) |
| direct | `director.py` | picks the editing style from the footage; ranks complete-sentence windows (content, vocal energy, faces, completeness, quality); rejects context-less openings, duplicates and overlaps; builds A (chronological) and, for strong inner lines, B (hook-first) versions; trims dead air |
| reframe | `reframe.py` | virtual 9:16 camera: follows the talking face with persistence (switches only when someone else clearly talks for 1 s), frames two people together when they fit, falls back to the moving subject, dead-zone easing, cuts instead of whip-pans, stays inside the real picture |
| audio | `audio.py` | DeepFilterNet3 (fallback RNNoise) → high-pass → de-esser → compressor → two-pass EBU R128 to −14 LUFS / −1.5 dBTP; optional Demucs music ducking; subtle synthetic whoosh on hook transitions |
| captions | `subtitles.py` | word-by-word animated ASS (pop-in, active-word highlight, key words in accent colour, keyword cards), SRT, VTT; translated SRT → re-burned captions |
| render | `render.py` | one pass from the original: crop/zoom/push-in, colour grade (grey-world WB, levels, gamma, S-curve, saturation, vignette), white-flash transition after the teaser, libass captions, x264 CRF 18 High@4.2, faststart; cover image with title |
| QC | `qc.py` | measures the output: resolution/codec/fps/duration, loudness/true peak, black/frozen frames, dead air, hook timing, complete ending, caption sync by audio cross-correlation, face-in-frame ratio, sharpness, contact sheet |

## Commands (run in `studio/`)
```
python3 -m studio check                       # verify every component
python3 -m studio shorts VIDEO [--max N] [--lang es] [--music duck]
python3 -m studio resume JOB                  # continue after interruption
python3 -m studio fix JOB "Fejo=Feijóo"       # correct misheard words, re-render
python3 -m studio trim JOB short_03 --start 222.5   # editorial trim (logged, reversible)
python3 -m studio drop JOB short_02 --reason "duplicate"
python3 -m studio retitle JOB short_01 --title "…" --description "…"
python3 -m studio subs JOB short_01 --srt translated.srt --lang ar
python3 -m studio feedback "captions smaller" --set captions.size=72
python3 -m studio edit VIDEO                  # whole-video clean edit (vertical)
```
Jobs live in `/home/user/studio-jobs/<name>-<hash>/`; inputs in `/home/user/studio-inbox/`.
Cloud containers are temporary: deliver results before the session ends; `setup.sh` rebuilds the tools.

See `docs/RESEARCH.md` (what was evaluated and why) and `docs/ACCEPTANCE.md` (test results and limits).
