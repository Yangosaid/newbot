#!/bin/bash
# Installs MPFB 2 (MakeHuman Plugin For Blender, code GPL-3, assets CC0) into Blender 4.2 and the CC0 asset packs it needs.
# Needs: blender on PATH (../install-blender.sh), network access to extensions.blender.org and files.makehumancommunity.org.
# Downloads are cached in tools/cache/mpfb (git-ignored). Safe to run again: finished steps are skipped.
set -e
cd "$(dirname "$0")"
command -v blender >/dev/null || { echo "blender not found: run ../install-blender.sh first"; exit 1; }
C=../cache/mpfb; mkdir -p "$C"
SHA=c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad
[ -f "$C/mpfb.zip" ] || curl -sL -o "$C/mpfb.zip" "https://extensions.blender.org/download/sha256:$SHA/add-on-mpfb-v2.0.18.zip"
echo "$SHA  $C/mpfb.zip" | sha256sum -c --quiet
[ -f "$C/system.zip" ] || curl -sL -o "$C/system.zip" https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip
[ -f "$C/faceunits01.zip" ] || curl -sL -o "$C/faceunits01.zip" https://files.makehumancommunity.org/functional/faceunits01.zip
cat > "$C/where.py" <<'PY'
import bpy
print("MPFB_ADDON", any("mpfb" in m for m in bpy.context.preferences.addons.keys()))
print("MPFB_USER", bpy.utils.extension_path_user("bl_ext.user_default.mpfb", path="", create=True))
PY
if ! blender -b -P "$C/where.py" 2>/dev/null | grep -q "MPFB_ADDON True"; then
  blender --command extension install-file -r user_default -e "$C/mpfb.zip"
fi
P="$(blender -b -P "$C/where.py" 2>/dev/null | sed -n 's/^MPFB_USER //p')"; D="${P%/}/data"
mkdir -p "$D"
[ -d "$D/skins/young_caucasian_male" ] || unzip -q -o "$C/system.zip" -d "$D"
[ -n "$(ls "$D" | grep -i faceunit)" ] || unzip -q -o "$C/faceunits01.zip" -d "$D"
blender -b -P "$C/where.py" 2>/dev/null | grep MPFB_
echo "MPFB data: $D ($(du -sh "$D" | cut -f1))"
