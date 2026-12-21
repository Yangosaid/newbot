# Acceptance test — 2026-12-21

**Machine**: cloud container, Ubuntu 24.04, 4 vCPU (Xeon 2.3 GHz), 15 GB RAM, no GPU (Vulkan via Mesa llvmpipe), 60 GB disk.
**Input**: real broadcast footage — an 8-minute excerpt (lossless cut) of the public Sánchez–Feijóo debate
(1920×1080, 30 fps, H.264/AAC), two speakers, Spanish, broadcast graphics, split-screen and wide shots.

## Installed components (verified with `python3 -m studio check` and real runs)
| Component | Version | Licence | Role | Verified by |
|---|---|---|---|---|
| FFmpeg (Ubuntu) + libass | 6.1.1 | GPL build | decode/encode, captions, loudness, QC filters | every render |
| faster-whisper + CTranslate2 | 1.2.1 / 4.9.4 | MIT (Whisper weights MIT) | transcription, word timestamps | 1,458 words; ~5× real-time (batched, int8) |
| OpenCV + YuNet face model | 5.1.0 / 2023mar | Apache-2.0 / MIT | faces, mouth movement, motion, colour | 1,600 face samples |
| PySceneDetect | 0.7.4 | BSD-3 | shot detection | 44 shots |
| DeepFilterNet3 (via Python API) | 0.5.6 | MIT OR Apache-2.0 | dialogue noise removal | all 3 renders; 10 s audio in 1.7 s |
| RNNoise model (arnndn) | std.rnnn | see richardpl/arnndn-models | fallback denoiser | first run |
| Demucs htdemucs | 4.1.0 (repo archived) | MIT code; model trained partly on MUSDB18-HQ | optional music ducking (`--music duck`) | 10 s test: vocals/no_vocals at ~2× real-time |
| PyTorch / torchaudio | 2.16.0 / 2.11.1 | BSD | runtime for DeepFilterNet/Demucs | — |
| Real-ESRGAN ncnn-vulkan | 20220424 | BSD-3 (weights BSD-3) | optional upscaling | 220→440 px test image on CPU |
| Fonts Poppins, Anton | — | SIL OFL-1.1 | captions, covers | renders |

## Results (3 delivered shorts, all QC = PASS)
| Short | Length | Loudness / peak | Caption sync (measured) | Face in 9:16 frame | Size |
|---|---|---|---|---|---|
| short_01 | 39.0 s | −14.0 LUFS / −1.4 dBTP | +0.05 s | 100 % | 34.9 MB |
| short_03 | 31.0 s | −14.0 LUFS / −1.4 dBTP | +0.05 s | 99 % | 26.9 MB |
| short_04 | 39.0 s | −14.0 LUFS / −1.3 dBTP | +0.10 s | 99 % | 29.4 MB |

All: 1080×1920, H.264 High, AAC 48 kHz, 30 fps, faststart, hook speech at 0.00 s, ends on a complete sentence,
no black/frozen frames, no dead air >1.2 s. Each folder: `final.mp4`, `thumbnail.jpg`, `captions.es.{ass,srt,vtt}`,
`edit_decisions.json`, `qc_report.json`, `qc_contact_sheet.jpg`, plus `meta.json` (title, description, reasons).

**Timing on this CPU**: analysis ~4 min for 8 min of footage; rendering ~4–5 min per 40 s short.

## Problems the test found and fixed
- Language misdetected as Catalan → multi-window vote + confidence check now picks Spanish (−0.38 vs −0.73 logprob).
- PyAV incompatibility broke transcription → engine decodes audio itself.
- Black broadcast borders/transition wedges inside the crop → per-frame picture-area detection.
- Camera landing between two faces in split-screen shots → subject persistence (switch only after 1 s of clear speech by the other person) and cut-instead-of-pan. Framing 64 % → 99–100 %.
- Numbers split in captions ("750 .000") → token merge.
- Misheard names ("Fejo", "Fijo") → per-job corrections file (`studio fix`).
- Duplicate clip (shared sentences) → stricter de-duplication; editorial review dropped it.
- Clip opening on "¿Por qué **la** bloqueó…?" (missing antecedent) → trimmed to start on a complete idea (`studio trim`).
- Cover text over faces → title moved to the lower part over a gradient.
- DeepFilterNet's CLI is broken with current torchaudio → called through its Python API.

## Remaining limitations (honest)
- **CPU only**: long videos take time (a 2-hour video ≈ 60 min analysis + ~5 min per short). No GPU in this environment.
- **Very wide shots**: faces below ~15 px at analysis resolution aren't detected, so the camera can't zoom in on them.
- **Transcription errors** still happen on overlapping speech (e.g. "el sin impuesto"); single words can be corrected, phrases are fixed by trimming or re-review.
- **Active speaker** is estimated from mouth movement, not from audio-visual sync models; it can lag in fast exchanges.
- **Dubbing** is not built in. Caption **translation** is done by Claude in the loop (`studio subs`).
- **Upload from the control panel**: limited to 32 MB per file by the platform; larger videos go through the chat. The
  panel's own upload button was not exercised in this test (it needs a tap on the phone).
- **Storage**: cloud containers are temporary; results must be delivered (chat/panel) before the session ends.
- **This repository is public**: anything put in its GitHub releases is public.
- Scores rank moments *within* a video; they are not predictions of views.
