# Realistic arms (MPFB 2 / MakeHuman)
Builds the first-person arms of the cube game: `app/src/main/assets/models/arms.glb` and `textures/human/*.jpg`.

    ../install-blender.sh   # Blender 4.2 LTS, headless
    ./setup.sh              # MPFB 2.0.18 extension + makehuman_system_assets and faceunits01 packs (~330 MB, cached in tools/cache)
    ./build.sh              # -> tools/out/human/arms.glb and the textures (about 5 s)

Then copy `tools/out/human/arms.glb` to `app/src/main/assets/models/` and the `.jpg` files to `app/src/main/assets/textures/human/`.
The build is reproducible: run on 2026-12-26, it gave the same bytes as the files in the app.

What `build_arms.py` does:
- Makes an adult male with MPFB (muscle 0.62, proportions 0.65), the `game_engine` skeleton (53 bones, 3 per finger), the young_caucasian_male skin and the male_casualsuit01 shirt.
- Applies the masks MPFB puts on the body (no skin pokes through the sleeves), then keeps only what belongs to the arms (vertex weight on arm bones ≥ 0.5).
- One level of subdivision, export as GLB; `build.sh` turns the textures into JPG and quantizes the mesh with glTF-Transform (1.5 MB -> 0.96 MB).

Skin micro-detail: `python3 skin_detail.py ../../app/src/main/assets/textures/human/skin_detail_n.jpg` makes the tileable normal map (pores and the fine furrow network of the back of the hand, 512 px, one 4 cm tile) that the game lays over the MPFB skin. Deterministic: same bytes on every run.

In the game (`lib/mpfb-arms.js`): two-bone IK for each arm (shoulder, elbow, wrist) and finger IK, so each fingertip lands on its contact point on the cube (thumb on the front, the four fingers behind) without going through it.
Licences: MPFB code GPL-3 (only used here, not shipped); MakeHuman assets and the generated arms CC0 1.0.
