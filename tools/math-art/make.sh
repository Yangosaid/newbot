#!/bin/bash
# Every picture of the winter look of the math game (build 291), from nothing.
#   bash tools/math-art/make.sh [WORK_DIR] [quick]
# WORK_DIR: default tools/out/math-art (not in git). The result is WORK_DIR/art; nothing in the app is touched: look at the
# pictures, then copy them to app/src/main/assets/art by hand.
# quick: small and noisy pictures, only to see that every step runs.
# Needs gcc, Python 3 with numpy, Pillow (WebP) and fontTools, Blender 4.2 on the PATH (tools/install-blender.sh), npm.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); WORK=${1:-$HERE/../out/math-art}; mkdir -p "$WORK"; cd "$WORK"; export THR=${THR:-4}
if [ "${2:-}" = quick ]; then SW=180 SH=390 N=4 KS=.25 ROWS=59; else SW=722 SH=1562 N=0 KS=1 ROWS=236; fi
n() { if [ "$N" -gt 0 ]; then echo "$N"; else echo "$1"; fi; }                                     # samples a pixel
k() { python3 -c "print($1 * $KS)"; }                                                               # scale of a small part
bl() { local s=$1; shift; blender -b --python-exit-code 1 -P "$HERE/$s.py" -- "$@" > "$s.log" 2>&1 || { tail -30 "$s.log"; exit 1; }; echo "  $s $*"; }
py() { local s=$1; shift; python3 "$HERE/$s.py" "$@" > "$s.log" 2>&1 || { tail -30 "$s.log"; exit 1; }; echo "  $s $*"; }

echo "1. two packages: the icon shapes (Phosphor Icons 2.1.1, MIT) and NASA's pictures of the Earth (inside three-globe 2.45.7, MIT)"
mkdir -p dl && cd dl
[ -f phosphor-icons-core-2.1.1.tgz ] || npm pack --silent @phosphor-icons/core@2.1.1 > /dev/null
[ -f three-globe-2.45.7.tgz ] || npm pack --silent three-globe@2.45.7 > /dev/null
sha256sum -c --quiet - <<'S'
313332be6190b724da24107addd781799b48bf76b13963f24501112ffe1baadd  phosphor-icons-core-2.1.1.tgz
2c633a6c4ca0921985e01e8920c8b7f48485484f5fe664e4f6ec21107734e18f  three-globe-2.45.7.tgz
S
mkdir -p ph tg; tar xzf phosphor-icons-core-2.1.1.tgz -C ph; tar xzf three-globe-2.45.7.tgz -C tg; cd ..; SVG=$PWD/dl/ph/package/assets/fill EARTH=$PWD/dl/tg/package/example/img

echo "2. the mountains (uplift and river erosion) and the northern lights (light added up along each view ray)"
gcc -O3 -march=native -ffast-math "$HERE/uplift.c" -o uplift -lm; gcc -O3 -march=native -ffast-math -fopenmp "$HERE/aurora.c" -o aurora -lm
for s in 7 3 19; do [ -f h_$s.raw ] || ./uplift h_$s.raw 1344 768 9 $s 200 9e-6 .86 > uplift_$s.log & done; wait

echo "3. the three nights over the frozen lake"
night() {   # NAME HEIGHTS AURORA_SEED GREEN RED BLUE MOON MOON_DIRECTION SAMPLES
  export KG=$4 KR=$5 KB=$6 MOON=$7 MAZ=$8 SHORE=2050 ZS=1.12 HOR=.22 BS=.35
  py env "$3" .0022 "env_$1.npy" .35; bl scene "h_$2.raw" 1344 768 9 "env_$1.npy" "$1" $SW $SH "$(n "$9")"
  py grade "$1" "$3" .0022 "G_$1" 14; TM=1 py sky "$1" "$3" .0022 "S_$1" 14 $ROWS; }
night A 7 4 1 1 1 .12 -118 40; night B 3 2 .6 4 2.2 .10 -118 40; night C 19 5 .85 1.5 1.6 .12 118 36; unset KG KR KB MOON MAZ SHORE ZS HOR BS

echo "4. the blocks of ice: question card, leaderboard, keypad (the lake is seen through them), three keys, the answer field"
py backdrop G_A_lin.npy .03 .97 .226 .474 339 242 .42 1.0 bq.npy; py backdrop G_A_lin.npy .03 .97 .492 .721 339 179 .35 .95 br.npy; py backdrop G_A_lin.npy .04 .96 .765 .925 333 125 .30 .8 bp.npy
S2=$(k 2) S4=$(k 4) S3=$(k 3)
py frostmask 339 242 $S2 3 fq.npy; py frostmask 339 179 $S2 8 fr.npy .8 .35; py frostmask 333 125 $S2 9 fp.npy .7 .3; for i in 1 2 3; do py frostmask 57 29 $S4 $((i + 10)) fk$i.npy .10 .05; done; py frostmask 142 35 $S4 21 fe.npy .14 .07
C="la=900 lm=700 ls=260 lr=260 lf=40 d0=.06 d1=.45 de=6 rim=.24 fk=.5 bump=.35 back=.62 r0=.09 r1=.17"
bl slab 339 242 22 $S2 "$(n 40)" 5 bq.npy qf frost=fq.npy $C nf=5 fr=1.4 fs=1.2; bl slab 339 179 18 $S2 "$(n 40)" 8 br.npy rf frost=fr.npy $C nf=3 fr=1.0 fs=.7; bl slab 333 125 14 $S2 "$(n 36)" 9 bp.npy pf frost=fp.npy $C nf=2 fr=1.0 fs=.6
C="la=900 lm=700 ls=260 lr=260 lf=40 d0=.3 d1=1 de=5 rim=.5 nf=0 fk=.40 bump=.2 bv=.035 t=.22 nb=9"
for i in 1 2 3; do bl slab 57 29 8 $S4 "$(n 48)" $((i + 30)) - k$i frost=fk$i.npy $C; done; bl slab 142 35 9 $S3 "$(n 40)" 44 - e1 frost=fe.npy $C

echo "5. the steps of the podium, the snow on the edges, the cup, the rings of the photos, the globe, the icons"
bl steps 1 100 25.5 $S4 "$(n 72)" pp1; bl steps 2 100 22.5 $S4 "$(n 72)" pp2; bl steps 3 100 20 $S4 "$(n 72)" pp3
bl snow 315 18 12 9 "$(k 3.5)" "$(n 56)" 3 sc1; bl snow 315 12 7.5 5 "$(k 3.5)" "$(n 56)" 8 sc2
bl metal cup 330 300 "$(n 96)" cup; for i in 1 2 3; do bl metal ring$i 224 224 "$(n 96)" ring$i; done; bl metal globe 300 300 "$(n 64)" globe "$EARTH"
bl icons "$SVG" "$(python3 -c "print(round(160 * max($KS, .5)))")" "$(n 56)" icons

echo "6. the files of the page"
mkdir -p art; python3 "$HERE/pack.py" art; python3 "$HERE/iconfont.py" art/icons.ttf | tee iconfont.txt; echo "done: $PWD/art (the unicode-range of the last line belongs in the @font-face of math.html)"
