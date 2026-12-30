# The game's icons as real objects: flat shapes (Phosphor "fill", MIT) cut out of metal and enamel, bevelled, and lit by the
# same northern lights and moon as the scene. All on one sheet, transparent background.
# blender -b -P icons.py -- SVG_DIR CELL_PX SPP OUT [only=name,name]
import bpy, sys, math, os
import numpy as np
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]; DIR, PX, SPP, out = a[0], int(a[1]), int(a[2]), a[3]; opt = dict(x.split("=") for x in a[4:])
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from iconlist import ICONS
names = [i for i in ICONS if not opt.get("only") or i[0] in opt["only"].split(",")]
COL = int(opt.get("cols", 8)); ROW = math.ceil(len(names) / COL)
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module="io_curve_svg"); S = bpy.context.scene; S.render.engine = "CYCLES"; S.cycles.device = "CPU"; S.cycles.samples = SPP; S.cycles.use_denoising = True; S.cycles.denoiser = "OPENIMAGEDENOISE"
S.cycles.max_bounces = 8; S.cycles.sample_clamp_indirect = 5; S.render.threads_mode = "FIXED"; S.render.threads = int(os.environ.get("THR", "4")); S.render.resolution_x = COL * PX; S.render.resolution_y = ROW * PX; S.view_settings.view_transform = "Standard"; S.render.film_transparent = True
def lin(h): return tuple(((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 if int(h[i:i + 2], 16) > 10 else int(h[i:i + 2], 16) / 255 / 12.92 for i in (1, 3, 5)) + (1,)
M = {}
def mat(name, col, metal=1, rough=.24, coat=0, emit=0, ecol=None, dome=1.15):
    m = bpy.data.materials.new(name); m.use_nodes = True; p = m.node_tree.nodes["Principled BSDF"]; p.inputs["Base Color"].default_value = lin(col); p.inputs["Metallic"].default_value = metal; p.inputs["Roughness"].default_value = rough; p.inputs["Coat Weight"].default_value = coat; p.inputs["Coat Roughness"].default_value = .08
    # the faces are gently domed (as pressed metal is), so they mirror the sky at the top and the dark ground at the bottom
    t = m.node_tree; N = lambda k, **q: (lambda x: ([setattr(x, a_, b_) for a_, b_ in q.items()], x)[1])(t.nodes.new(k)); ge = N("ShaderNodeNewGeometry"); fr = N("ShaderNodeVectorMath", operation="FRACTION"); su = N("ShaderNodeVectorMath", operation="SUBTRACT"); su.inputs[1].default_value = (.5, .5, 0); mu = N("ShaderNodeVectorMath", operation="MULTIPLY"); mu.inputs[1].default_value = (dome * .8, dome, 0); ad = N("ShaderNodeVectorMath", operation="ADD"); no = N("ShaderNodeVectorMath", operation="NORMALIZE")
    t.links.new(ge.outputs["Position"], fr.inputs[0]); t.links.new(fr.outputs[0], su.inputs[0]); t.links.new(su.outputs[0], mu.inputs[0]); t.links.new(ge.outputs["Normal"], ad.inputs[0]); t.links.new(mu.outputs[0], ad.inputs[1]); t.links.new(ad.outputs[0], no.inputs[0]); t.links.new(no.outputs[0], p.inputs["Normal"]); t.links.new(no.outputs[0], p.inputs["Coat Normal"])
    if emit: p.inputs["Emission Color"].default_value = lin(ecol or col); p.inputs["Emission Strength"].default_value = emit
    M[name] = m
mat("gold", "#ffb638", rough=.2); mat("silver", "#e9eef6", rough=.18); mat("bronze", "#e08346", rough=.22); mat("ice", "#8fd4ff", metal=.55, rough=.2, coat=1, emit=.12); mat("snow", "#eef6ff", metal=0, rough=.35, coat=.6, emit=.12)
mat("green", "#25d97a", metal=.35, rough=.22, coat=1, emit=.16); mat("red", "#ff4b45", metal=.35, rough=.22, coat=1, emit=.16); mat("amber", "#ffb02e", metal=.2, rough=.25, coat=1, emit=.45, ecol="#ff9a1c"); mat("fire", "#ff7a1f", metal=.2, rough=.25, coat=1, emit=.55, ecol="#ff5a10"); mat("pink", "#ff5a86", metal=.35, rough=.22, coat=1, emit=.18); mat("violet", "#a98cff", metal=.45, rough=.22, coat=1, emit=.14); mat("ink", "#0d1a2e", metal=0, rough=.5)
def shape(svg, m, cx, cy, size, depth, z=0, bevel=.034):
    before = set(bpy.data.objects); bpy.ops.import_curve.svg(filepath=svg); new = [o for o in bpy.data.objects if o not in before]; cs = [o for o in new if o.type == "CURVE"]; objs = []
    for o in cs:
        o.data.dimensions = "2D"; o.data.fill_mode = "BOTH"; o.data.resolution_u = 14; k = o.matrix_world.to_scale().x; K = size / .0722          # 256 svg units = .0722 m in Blender (72 dpi)
        o.scale = (o.scale.x * K, o.scale.y * K, o.scale.z * K); o.location = o.location * K; f = 1 / (o.scale.x); o.data.extrude = depth * size * f; o.data.bevel_depth = bevel * size * f; o.data.bevel_resolution = 4; o.data.offset = -bevel * size * f * .9; o.data.materials.clear(); o.data.materials.append(m); objs.append(o)
    bpy.context.view_layer.update()
    for o in objs: o.location += Vector((cx - size / 2, cy - size / 2, z))
    for c in {c for o in new for c in o.users_collection}:
        pass
    return objs
cells = []
for k, (name, code, svg, m, *extra) in enumerate(names):
    cx, cy = k % COL + .5, ROW - 1 - k // COL + .5; ex = extra[0] if extra else {}; sc = ex.get("s", .86)
    if ex.get("back"):                                          # a second colour seen through the holes of the shape (the tick on a disc, for instance)
        bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=.36 * sc * ex.get("br", 1), depth=.05, location=(cx, cy, -.03)); d = bpy.context.object; d.data.materials.append(M[ex["back"]])
        for p in d.data.polygons: p.use_smooth = len(p.vertices) == 4
    obs = shape(os.path.join(DIR, svg + "-fill.svg"), M[m], cx + ex.get("dx", 0), cy + ex.get("dy", 0), sc, ex.get("d", .045)); cells.append((name, code, k % COL, k // COL))
def area(loc, size, col, L, look):
    l = bpy.data.lights.new("l", "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.color = col; l.energy = L * size[0] * size[1]; o_ = bpy.data.objects.new("l", l); o_.location = loc; o_.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); S.collection.objects.link(o_)
# metal needs something to mirror: a bright soft sky above, dark below, a warm strip at the horizon side
W = bpy.data.worlds.new("w"); S.world = W; W.use_nodes = True; t = W.node_tree; bg = t.nodes["Background"]; tc = t.nodes.new("ShaderNodeTexCoord"); sp = t.nodes.new("ShaderNodeSeparateXYZ"); t.links.new(tc.outputs["Generated"], sp.inputs[0]); rp = t.nodes.new("ShaderNodeValToRGB"); mr = t.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = -1; mr.inputs[2].default_value = 1; t.links.new(sp.outputs["Y"], mr.inputs[0]); t.links.new(mr.outputs[0], rp.inputs[0]); e = rp.color_ramp.elements
e[0].position = 0; e[0].color = (.34, .42, .54, 1); e[1].position = 1; e[1].color = (1.3, 1.34, 1.36, 1)
for p, c in ((.30, (.13, .16, .21, 1)), (.455, (.20, .22, .27, 1)), (.50, (.62, .66, .70, 1)), (.60, (.55, .64, .70, 1)), (.74, (.95, 1.0, 1.0, 1)), (.86, (1.75, 1.8, 1.8, 1))): q = e.new(p); q.color = c
t.links.new(rp.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.05
cx, cy = COL / 2, ROW / 2; area((cx - COL * .9, cy + ROW * 1.4 + 2, 9), (4, 4), (1, .98, .94), 90, (cx, cy, 0)); area((cx + COL * .6, cy - ROW, 7), (5, 2), (.55, .8, 1), 18, (cx, cy, 0))
cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); S.collection.objects.link(cam); S.camera = cam; cd.type = "ORTHO"; cd.ortho_scale = max(COL, ROW); cam.location = (cx, cy, 20); cd.clip_end = 100
S.render.image_settings.file_format = "OPEN_EXR"; S.render.image_settings.color_mode = "RGBA"; S.render.image_settings.color_depth = "32"; S.render.filepath = out + ".exr"; bpy.ops.render.render(write_still=True); i = bpy.data.images.load(out + ".exr"); i.colorspace_settings.name = "Non-Color"; i.alpha_mode = "CHANNEL_PACKED"; X, Y = i.size; q = np.empty(X * Y * 4, np.float32); i.pixels.foreach_get(q); np.save(out + ".npy", q.reshape(Y, X, 4)[::-1]); os.remove(out + ".exr")
