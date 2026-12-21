# GitHub research — what was evaluated, what was installed, and why

Data: GitHub search API, collected 2026-12-21 for 40 named repositories plus 287 repositories linked from the five
curated lists (274 resolved). Stars/forks/issues/last push/license are as reported by GitHub that day.
"Functional" notes come from each project's documentation and known architecture; only the rows marked
**installed** were actually installed and tested here (see `ACCEPTANCE.md`).

Selection rules: it must run unattended on a CPU-only Linux container; no paid API in the loop; licence must allow
normal use of the output; one tool per job unless a second one adds clear quality; popularity is not quality.

## Named repositories

| Project | ★ | Last push | Licence (code) | What it is | Decision |
|---|---|---|---|---|---|
| FFmpeg/FFmpeg | 70k | 2026-12 | LGPL/GPL (Ubuntu build is GPL) | decode/encode/filters, libass captions, EBU R128, RNNoise | **installed** (6.1.1, system) — the render backbone |
| SYSTRAN/faster-whisper | 27.7k | 2026-12 | MIT (Whisper weights MIT) | Whisper on CTranslate2, word timestamps, VAD | **installed** 1.2.1, model `small` int8 |
| m-bain/whisperX | 27k | 2026-11 | BSD-2 | better word alignment (wav2vec2) + diarization | not installed: diarization needs gated pyannote models + HF token; alignment is a candidate upgrade if QC shows sync problems |
| Breakthrough/PySceneDetect | 5.9k | 2026-12 | BSD-3 | shot-cut detection | **installed** 0.7.4 |
| Rikorose/DeepFilterNet | 5.3k | 2026-11 | MIT OR Apache-2.0 (dual) | neural speech denoise at 48 kHz | **installed** (deepFilter CLI); last tagged release 2023 |
| facebookresearch/demucs | 10.5k | 2024-04, **archived** | MIT (code) | voice/music separation | **installed** (optional `--music duck`). Archived = no fixes. Pretrained models were trained partly on MUSDB18-HQ: check terms before commercial use of separated stems |
| xinntao/Real-ESRGAN (+ ncnn-vulkan) | 38.3k / 2.3k | 2024 | BSD-3 (weights BSD-3) | super-resolution | **installed** ncnn binary, runs on CPU through Mesa llvmpipe Vulkan — correct but slow; used only for low-res sources on request |
| WyattBlue/auto-editor | 6.5k | 2026-12 | Unlicense | silence/motion-based cutting | not installed — duplicate: the engine trims dead air from word timings (more precise than loudness) |
| remotion-dev/remotion | 80.7k | 2026-12 | Remotion licence: free for individuals/≤3-person companies, paid company licence otherwise | React-based programmatic video | not installed — duplicate of libass captions; heavy Node/Chromium stack; licence varies by company size |
| ClipsAI/clipsai | 884 | 2024-01 (stale) | MIT | transcript-based clipping + face resizing | not installed — unmaintained, needs whisperX + pyannote token; same ideas implemented in `director.py`/`reframe.py` |
| Anil-matcha/AI-Youtube-Shorts-Generator | 6.9k | 2026-12 | MIT | Whisper + GPT highlight picking + crop | not installed — highlight selection depends on a paid LLM API |
| Huanshere/VideoLingo | 19.7k | 2026-12 | Apache-2.0 | subtitle split/translate/dub | not installed — needs an LLM API key; translation is done by Claude in the loop instead |
| jianchang512/pyvideotrans | 20.2k | 2026-12 | GPL-3.0 | translation + dubbing GUI | not installed — GUI-centred, online translation/TTS services |
| WEIFENG2333/VideoCaptioner | 16.8k | 2026-09 | GPL-3.0 | LLM caption correction/translation GUI | not installed — desktop GUI, LLM API |
| osbytes/reelsaw | 36 | 2026-12 | AGPL-3.0 | shorts tool | not installed — very new/small, AGPL |
| druvemedia/clipforge | 4 | 2026-11 | MIT | shorts tool | not installed — too immature to rely on |
| eas4ai/openmontage → OpenMontageInc/OpenMontage | 90k | 2026-12 | AGPL-3.0 | agent-driven video editor | not installed — duplicate of this agent pipeline; AGPL |

## Notable discoveries from the curated lists

| Project | ★ | Licence | Relevance | Decision |
|---|---|---|---|---|
| opencv/opencv_zoo — YuNet | 1.2k | Apache-2.0 (YuNet model MIT) | fast CPU face detector | **installed** (2023mar ONNX) via OpenCV 5.1 `FaceDetectorYN` |
| google-ai-edge/mediapipe | 38.3k | Apache-2.0 | face/pose/object tracking | not installed — Python 3.13 wheels not guaranteed; YuNet + motion saliency covers reframing. Candidate for body/object tracking |
| ultralytics/ultralytics (YOLO) | 64.4k | **AGPL-3.0** | object detection/tracking | rejected — AGPL would apply to the pipeline; motion-saliency fallback used for non-face subjects |
| facebookresearch/sam2 | 20.4k | Apache-2.0 | segmentation/tracking | not installed — too slow on CPU for routine use |
| ggml-org/whisper.cpp | 56.3k | MIT | Whisper in C++ | duplicate of faster-whisper |
| k4yt3x/video2x | 23.2k | AGPL-3.0 | upscaling/interpolation wrapper | duplicate of Real-ESRGAN; GPU-oriented |
| nihui/rife-ncnn-vulkan, hzwer/Practical-RIFE | 1.2k / 1.1k | MIT | frame interpolation | not installed — Shorts are rendered at a constant 30 fps; FFmpeg `minterpolate` exists for rare cases |
| browser-use/video-use, kajisho5/ffmpeg-skill, jub0t/Concat (MCP) | 32.6k / 18.3k / 28.9k | MIT / MIT / AGPL | agent wrappers around FFmpeg | not installed — duplicates of this engine + skill; no MCP server needed because Claude Code drives the CLI directly |
| heygen-com/hyperframes | 111k | Apache-2.0 | HTML-based AI video editor | not installed — generative/editor platform, not an unattended shorts cutter |
| harry0703/MoneyPrinterTurbo | 150k | MIT | topic → stock-footage video | different job (makes videos from text), LLM API needed |
| deezer/spleeter | 28.6k | MIT | music separation | duplicate of Demucs (Demucs quality is higher) |
| coqui-ai/TTS | 46.4k | MPL-2.0; XTTS weights CPML (non-commercial) | TTS/dubbing | rejected for dubbing — non-commercial weights, project discontinued |
| resemble-ai/chatterbox | 29.1k | MIT | TTS | candidate for future offline dubbing (CPU-slow) |
| rany2/edge-tts | 12.9k | LGPL-3 (code) | Microsoft online neural voices | available for optional dubbing tests; it calls a Microsoft online service, so treat it as an external service |
| argosopentech/argos-translate | 6.7k | MIT | offline machine translation | not installed — Claude translates captions with better quality |
| libass/libass | 1.2k | ISC | ASS subtitle renderer | **used** through FFmpeg for animated captions |
| Fonts: Poppins, Anton (google/fonts) | — | SIL OFL-1.1 | caption/thumbnail typography | **installed** |

## Resulting architecture
FFmpeg + libass (render, captions, loudness) · OpenCV + YuNet (faces, motion, colour) · faster-whisper (speech,
language, word timing) · PySceneDetect (shots) · DeepFilterNet / RNNoise (dialogue) · Demucs (optional music duck)
· Real-ESRGAN ncnn (optional upscale). Editorial judgement (titles, context check, translation) is done by Claude
Code reading the engine's decision files — no paid API.
