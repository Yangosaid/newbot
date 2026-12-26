"""Build realistic first-person arms (shoulder to fingertips) with MPFB2 (GPL-3, assets CC0).
Run: blender -b -P build_arms.py -- <out.glb> [skin] [shirt]
Needs the MPFB extension and the makehuman_system_assets pack (see setup.sh).
The arms keep the game_engine skeleton (3 bones per finger) so the game can pose every finger."""
import bpy, bmesh, sys, os, json
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.locationservice import LocationService

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/arms.glb"
SKIN = argv[1] if len(argv) > 1 else "young_caucasian_male"
SHIRT = argv[2] if len(argv) > 2 else "male_casualsuit01"

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

macro = {"gender": 1.0, "age": 0.5, "muscle": 0.62, "weight": 0.5, "proportions": 0.65, "height": 0.55,
         "cupsize": 0.5, "firmness": 0.5, "race": {"asian": 0.1, "caucasian": 0.8, "african": 0.1}}
bm = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True,
                               feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
rig = HumanService.add_builtin_rig(bm, "game_engine", import_weights=True)
HumanService.set_character_skin(LocationService.get_user_data("skins/%s/%s.mhmat" % (SKIN, SKIN)), bm, skin_type="GAMEENGINE")
HumanService.add_mhclo_asset(LocationService.get_user_data("clothes/%s/%s.mhclo" % (SHIRT, SHIRT)), bm,
                             asset_type="Clothes", subdiv_levels=0, material_type="MAKESKIN")
shirt = [o for o in bpy.data.objects if o.type == "MESH" and o is not bm][0]
print("OBJECTS", [(o.name, o.type, len(o.data.vertices) if o.type == "MESH" else 0) for o in bpy.data.objects])

ARM = ("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky")
BONES = set(b.name for b in rig.data.bones)

def keep_arms(obj, thr=0.5):
    """delete every vertex whose skinning is not mostly on an arm/hand/finger bone; bake shape keys first"""
    bpy.context.view_layer.objects.active = obj
    if obj.data.shape_keys:
        obj.shape_key_add(name="mix", from_mix=True)
        keys = obj.data.shape_keys.key_blocks
        mixed = [v.co.copy() for v in keys["mix"].data]
        for k in list(keys):
            obj.shape_key_remove(k)
        for v, c in zip(obj.data.vertices, mixed):
            v.co = c
    # apply the masks MPFB set up (helpers, and body parts hidden under the clothes) so no skin pokes through
    print("MODS", obj.name, [(m.name, m.type, getattr(m, "vertex_group", ""), getattr(m, "invert_vertex_group", "")) for m in obj.modifiers])
    for m in [m for m in obj.modifiers if m.type == "MASK"]:
        bpy.ops.object.select_all(action="DESELECT"); obj.select_set(True); bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=m.name)
    gi = {vg.index: vg.name for vg in obj.vertex_groups}
    arm_idx = {i for i, n in gi.items() if n.startswith(ARM)}
    bone_idx = {i for i, n in gi.items() if n in BONES}
    drop = []
    for v in obj.data.vertices:
        wa = sum(g.weight for g in v.groups if g.group in arm_idx)
        wt = sum(g.weight for g in v.groups if g.group in bone_idx)
        if wt <= 0 or wa / wt < thr:
            drop.append(v.index)
    me = obj.data
    b = bmesh.new(); b.from_mesh(me); b.verts.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[b.verts[i] for i in drop], context="VERTS")
    b.to_mesh(me); b.free()
    # remove helper/mask modifiers (helpers are gone with the deleted verts), keep the armature
    for m in list(obj.modifiers):
        if m.type not in ("ARMATURE",):
            obj.modifiers.remove(m)
    print("KEPT", obj.name, len(me.vertices))

keep_arms(bm, 0.5)
keep_arms(shirt, 0.5)
for o, lv in ((bm, 1), (shirt, 1)):
    sd = o.modifiers.new("sub", "SUBSURF"); sd.levels = lv; sd.render_levels = lv
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.shade_smooth()
bm.name = "arms_skin"; shirt.name = "arms_sleeve"

# textures the game will load separately (UVs are exported, materials are rebuilt in three.js)
info = {"skin": SKIN, "shirt": SHIRT, "textures": {}}
for o, key in ((bm, "skin"), (shirt, "sleeve")):
    for slot in o.material_slots:
        if not slot.material or not slot.material.node_tree:
            continue
        for n in slot.material.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                info["textures"].setdefault(key, []).append({"node": n.name, "label": n.label, "file": bpy.path.abspath(n.image.filepath)})
        for n in slot.material.node_tree.nodes:
            if n.type == "GROUP" and n.node_tree:
                for m in n.node_tree.nodes:
                    if m.type == "TEX_IMAGE" and m.image:
                        info["textures"].setdefault(key, []).append({"node": m.name, "file": bpy.path.abspath(m.image.filepath)})
print("TEXINFO", json.dumps(info))

bpy.ops.object.select_all(action="DESELECT")
for o in (rig, bm, shirt):
    o.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True,
                          export_skins=True, export_animations=False, export_morph=False,
                          export_materials="PLACEHOLDER", export_texcoords=True, export_normals=True, export_yup=True)
json.dump(info, open(os.path.splitext(OUT)[0] + ".json", "w"), indent=1)
print("EXPORTED", OUT, os.path.getsize(OUT))
