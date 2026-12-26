#!/bin/bash
# Builds the first-person arms used by cube.html, into tools/out/human (it never writes into the app).
# Run setup.sh once first. Then copy by hand:
#   tools/out/human/arms.glb -> app/src/main/assets/models/arms.glb
#   tools/out/human/*.jpg    -> app/src/main/assets/textures/human/
set -e
cd "$(dirname "$0")"
O=../out/human; mkdir -p "$O"; O=$(cd "$O" && pwd)
blender -b -P build_arms.py -- "$O/arms_raw.glb" 2>&1 | grep -E "KEPT|EXPORTED|Error|Traceback" || true
[ -f "$O/arms_raw.glb" ] || { echo "the Blender step failed"; exit 1; }
P="$(blender -b -P ../cache/mpfb/where.py 2>/dev/null | sed -n 's/^MPFB_USER //p')"; D="${P%/}/data"
python3 -I - "$D" "$O" <<'PY'
import sys
from PIL import Image
D, O = sys.argv[1], sys.argv[2]
Image.open(D + "/skins/young_caucasian_male/young_lightskinned_male_diffuse.png").convert("RGB").save(O + "/skin.jpg", quality=92)
for n in ["diffuse", "normal", "ao"]:
    Image.open(D + "/clothes/male_casualsuit01/male_casualsuit01_" + n + ".png").convert("RGB").save(O + "/sleeve_" + n + ".jpg", quality=90)
print("textures ok")
PY
(cd .. && npx gltf-transform quantize "$O/arms_raw.glb" "$O/arms.glb" >/dev/null)
ls -la "$O" | awk 'NR>1{print $5, $9}'
