#!/bin/bash
# The natural voice's files for the maths game, made once by CI (.github/workflows/voice.yml) and kept in the release "voice":
# Supertonic 3 by Supertone Inc. in the 8-bit copy of the sherpa-onnx project, with its licence. Every file is checked against
# the SHA-256 that the app checks too (Neural.java).   usage: tools/voice/pack.sh supertonic3.zip [folder with the files]
set -euo pipefail
OUT=$(realpath -m "$1"); FROM=${2:-}
REPO=csukuangfj2/sherpa-onnx-supertonic-3-tts-int8-2026-05-11 REV=cca5a0e6c96e1d2c720986bf7e75fcc81dee3ae4
MODEL=Supertone/supertonic-3 MREV=3cadd1ee6394adea1bd021217a0e650ede09a323       # the original: its licence is the one that counts
D=$(mktemp -d); trap 'rm -rf "$D"' EXIT
cat > "$D/SHA256SUMS" <<'S'
c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db  duration_predictor.int8.onnx
c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff  text_encoder.int8.onnx
20cd86fa5c6effedfda0e7cffe5b0569ca401c440a0c3a1d72bf39286c0db3fd  vector_estimator.int8.onnx
e923d60f53f95eb1ce235f1dc33ec56d9c057823c96fa6f8acf98f32b0da6152  vocoder.int8.onnx
8402ca48e5189a8950138580b0fff64db6f072f24ac07cd54ba8b2fbb9883b30  unicode_indexer.bin
67d5209b0ee8ce6c74105ffbe12fe6a7628aea3b4ba2fcb308a4a67938a93ce8  voice.bin
0d944a9110fed9a9602d60e0423a272903e7bd21ab060490774efc77c2275e9f  LICENSE
S
for f in $(awk '{print $2}' "$D/SHA256SUMS"); do
  if [ -n "$FROM" ]; then cp "$FROM/$f" "$D/$f"
  elif [ "$f" = LICENSE ]; then curl -fsSL --retry 4 -o "$D/$f" "https://huggingface.co/$MODEL/resolve/$MREV/LICENSE"
  else curl -fsSL --retry 4 -o "$D/$f" "https://huggingface.co/$REPO/resolve/$REV/$f"; fi
done
(cd "$D" && sha256sum -c SHA256SUMS)
grep -q "Open RAIL-M" "$D/LICENSE"
cat > "$D/NOTICE.txt" <<N
Supertonic 3, a text-to-speech model by Supertone Inc. (https://huggingface.co/Supertone/supertonic-3),
under the BigScience Open RAIL-M licence: see LICENSE. Whoever receives these files is bound by its use
restrictions (paragraph 5 and Attachment A).

Changed from the original by the sherpa-onnx project: the weights are stored in 8 bits, and the voices and the
letter table are packed into one file each (https://huggingface.co/$REPO, revision $REV).
Not changed any further here. That copy carries an MIT notice, Copyright (c) 2025 Supertone Inc.

The speech made with these files is artificial. Say so where it is heard: the game shows "AI voice" while it speaks.
N
rm -f "$OUT"
(cd "$D" && find . -type f -exec touch -d 2026-05-11T00:00:00Z {} + && TZ=UTC zip -q -X -9 "$OUT" LICENSE NOTICE.txt SHA256SUMS *.onnx *.bin)
ls -l "$OUT"; sha256sum "$OUT"
