#!/usr/bin/env bash
# Idempotent installer for the Shorts Studio engine (Ubuntu 24.04 cloud container, CPU only).
# Safe to run repeatedly; each step is skipped when already done.
set -u
BIN=/opt/studio-bin
MODELS=$BIN/models
FONTS=/usr/share/fonts/truetype/studio
mkdir -p "$MODELS" "$FONTS" /home/user/studio-jobs /home/user/studio-inbox
log() { echo "[studio-setup] $*"; }

# 1. system packages: ffmpeg (with libass), software Vulkan for Real-ESRGAN on CPU
need=""
command -v ffmpeg >/dev/null || need="$need ffmpeg"
command -v vulkaninfo >/dev/null || need="$need mesa-vulkan-drivers vulkan-tools libvulkan1"
command -v unzip >/dev/null || need="$need unzip"
if [ -n "$need" ]; then log "apt:$need"; apt-get update -qq && apt-get install -y -qq $need >/dev/null; fi

# 2. python packages (CPU builds). torch CPU wheel comes from download.pytorch.org.
py_ok() { python3 -c "import $1" 2>/dev/null; }
PIP="pip install --break-system-packages -q"
py_ok cv2 && py_ok faster_whisper && py_ok scenedetect && py_ok soundfile && py_ok PIL || \
  { log "pip core"; $PIP opencv-python-headless "scenedetect[opencv-headless]" faster-whisper soundfile pillow numpy; }
py_ok torch && py_ok torchaudio || { log "pip torch+torchaudio (cpu)"; $PIP torch torchaudio --index-url https://download.pytorch.org/whl/cpu || log "torch: CPU index unreachable (optional components will be skipped)"; }
if py_ok torch; then
  command -v demucs >/dev/null || { log "pip demucs"; $PIP demucs || log "demucs failed (optional)"; }
  command -v deepFilter >/dev/null || { log "pip deepfilternet"; $PIP deepfilternet || log "deepfilternet failed (optional)"; }
fi

# 3. models and binaries
[ -s "$MODELS/face_yunet.onnx" ] && [ "$(stat -c%s "$MODELS/face_yunet.onnx")" -gt 100000 ] || \
  { log "YuNet face model"; curl -fsSL -o "$MODELS/face_yunet.onnx" https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx; }
if [ ! -f "$MODELS/dfn/DeepFilterNet3/config.ini" ]; then
  log "DeepFilterNet3 weights"; mkdir -p "$MODELS/dfn"
  curl -fsSL -o "$BIN/dfn3.zip" https://raw.githubusercontent.com/Rikorose/DeepFilterNet/main/models/DeepFilterNet3.zip \
    && unzip -q -o "$BIN/dfn3.zip" -d "$MODELS/dfn" && rm -f "$BIN/dfn3.zip"
fi
[ -s "$MODELS/dialog.rnnn" ] || { log "RNNoise model"; curl -fsSL -o "$MODELS/dialog.rnnn" https://raw.githubusercontent.com/richardpl/arnndn-models/master/std.rnnn; }
if [ ! -x "$BIN/realesrgan/realesrgan-ncnn-vulkan" ]; then
  log "Real-ESRGAN ncnn"; mkdir -p "$BIN/dl"
  curl -fsSL -o "$BIN/dl/resr.zip" https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-ubuntu.zip \
    && unzip -q -o "$BIN/dl/resr.zip" -d "$BIN/realesrgan" && chmod +x "$BIN/realesrgan/realesrgan-ncnn-vulkan" && rm -f "$BIN/dl/resr.zip"
fi
for f in poppins/Poppins-ExtraBold.ttf poppins/Poppins-Black.ttf poppins/Poppins-SemiBold.ttf anton/Anton-Regular.ttf; do
  [ -s "$FONTS/$(basename $f)" ] || curl -fsSL -o "$FONTS/$(basename $f)" "https://raw.githubusercontent.com/google/fonts/main/ofl/$f"
done
fc-cache -f >/dev/null 2>&1 || true

# 4. speech model (downloaded once into the model cache)
if ! ls "$MODELS"/whisper/*/snapshots/*/model.bin >/dev/null 2>&1; then
  log "faster-whisper small"
  HF_HUB_DISABLE_XET=1 python3 -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8', download_root='$MODELS/whisper')" || log "whisper model download failed"
fi

cd "$(dirname "$0")" && python3 -m studio check
