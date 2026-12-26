# Blender headless check: builds a rounded 3x3 cubie, exports GLB to tools/out/blender_smoke.glb
# Run: blender -b --python tools/blender-smoke.py
import bpy, os
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add(size=1)
o = bpy.context.active_object
m = o.modifiers.new("bevel", "BEVEL"); m.width = .08; m.segments = 4
mat = bpy.data.materials.new("sticker"); mat.use_nodes = True
mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.0, 0.32, 0.73, 1)
o.data.materials.append(mat)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "blender_smoke.glb"); os.makedirs(os.path.dirname(out), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_apply=True)
print("EXPORTED", out, os.path.getsize(out))
