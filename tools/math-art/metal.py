# The gold cup, the three photo rings and the globe, path traced in the same light as the icons. Transparent background.
# blender -b -P metal.py -- WHAT W H SPP OUT [IMG_DIR]      WHAT = cup | ring1 | ring2 | ring3 | globe
import bpy, sys, math, os
import numpy as np
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]; WHAT, WP, HP, SPP, out = a[0], int(a[1]), int(a[2]), int(a[3]), a[4]; IMG = a[5] if len(a) > 5 else ""
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = "CYCLES"; S.cycles.device = "CPU"; S.cycles.samples = SPP; S.cycles.use_denoising = True; S.cycles.denoiser = "OPENIMAGEDENOISE"; S.cycles.max_bounces = 10; S.cycles.sample_clamp_indirect = 5
S.render.threads_mode = "FIXED"; S.render.threads = int(os.environ.get("THR", "4")); S.render.resolution_x = WP; S.render.resolution_y = HP; S.view_settings.view_transform = "Standard"; S.render.film_transparent = True
def lin(h): return tuple(((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 if int(h[i:i + 2], 16) > 10 else int(h[i:i + 2], 16) / 255 / 12.92 for i in (1, 3, 5)) + (1,)
def mat(col, metal=1, rough=.2, coat=0, bump=0, scale=30):
    m = bpy.data.materials.new("m"); m.use_nodes = True; t = m.node_tree; p = t.nodes["Principled BSDF"]; p.inputs["Base Color"].default_value = lin(col); p.inputs["Metallic"].default_value = metal; p.inputs["Roughness"].default_value = rough; p.inputs["Coat Weight"].default_value = coat
    if bump: n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 6; b = t.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = bump; b.inputs["Distance"].default_value = .01; t.links.new(n.outputs["Fac"], b.inputs["Height"]); t.links.new(b.outputs[0], p.inputs["Normal"])
    return m
def smooth(o, ang=40):
    for p in o.data.polygons: p.use_smooth = True
    o.data.materials[0] if o.data.materials else None
def lathe(prof, seg=128, m=None):
    vs = []; fs = []
    for r, z in prof:
        for k in range(seg): q = 2 * math.pi * k / seg; vs.append((r * math.cos(q), r * math.sin(q), z))
    for i in range(len(prof) - 1):
        for k in range(seg): fs.append((i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k))
    me = bpy.data.meshes.new("l"); me.from_pydata(vs, [], fs); me.update(); o = bpy.data.objects.new("l", me); S.collection.objects.link(o); me.materials.append(m)
    for p in me.polygons: p.use_smooth = True
    return o
def cr(pts, n=10):                                                        # Catmull-Rom through the points
    o = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]
        for k in range(n):
            t = k / n; o.append(tuple(.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t ** 3) for j in range(len(p1))))
    return o + [pts[-1]]
def area(loc, size, col, L, look=(0, 0, 0)):
    l = bpy.data.lights.new("l", "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.color = col; l.energy = L * size[0] * size[1]; o_ = bpy.data.objects.new("l", l); o_.location = loc; o_.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); S.collection.objects.link(o_); return l
W = bpy.data.worlds.new("w"); S.world = W; W.use_nodes = True; t = W.node_tree; bg = t.nodes["Background"]; tc = t.nodes.new("ShaderNodeTexCoord"); sp = t.nodes.new("ShaderNodeSeparateXYZ"); t.links.new(tc.outputs["Generated"], sp.inputs[0]); rp = t.nodes.new("ShaderNodeValToRGB"); mr = t.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = -1; mr.inputs[2].default_value = 1; t.links.new(sp.outputs["Z"], mr.inputs[0]); t.links.new(mr.outputs[0], rp.inputs[0]); e = rp.color_ramp.elements
e[0].position = 0; e[0].color = (.34, .42, .54, 1); e[1].position = 1; e[1].color = (1.3, 1.34, 1.36, 1)
for p, c in ((.30, (.10, .13, .18, 1)), (.455, (.12, .14, .19, 1)), (.50, (.62, .66, .70, 1)), (.60, (.40, .50, .56, 1)), (.74, (.75, .82, .84, 1)), (.86, (1.6, 1.65, 1.65, 1))): q = e.new(p); q.color = c
t.links.new(rp.outputs[0], bg.inputs[0]); cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); S.collection.objects.link(cam); S.camera = cam; cd.clip_end = 100
if WHAT == "cup":
    gold = mat("#ffb638", rough=.16); inner = mat("#ffb638", rough=.3); dark = mat("#10151f", metal=0, rough=.25, coat=1)
    # the bowl: out and up from the stem, a rolled rim, and down again inside
    bowl = cr([(.075, .58), (.12, .63), (.30, .74), (.43, .95), (.485, 1.22), (.50, 1.50)], 12); rim = [(.50 + .022 * math.sin(q), 1.522 - .022 * math.cos(q)) for q in [math.radians(x) for x in range(0, 271, 18)]]; ins = cr([(.478, 1.50), (.462, 1.22), (.405, .97), (.28, .78), (0.0, .70)], 12); lathe(bowl + rim + ins, m=gold)
    lathe(cr([(.40, 0.985), (.418, .992), (.43, 1.0), (.442, 1.012), (.44, 1.03), (.446, 1.045)], 6), m=gold)                                    # a fine band round the bowl
    lathe(cr([(.27, .235), (.262, .27), (.16, .30), (.085, .36), (.055, .43), (.058, .47)], 10), m=gold); lathe([(.058, .47)] + [(.058 + .055 * math.sin(q), .51 - .04 * math.cos(q)) for q in [math.radians(x) for x in range(8, 173, 12)]] + [(.06, .55), (.075, .58)], m=gold)
    lathe([(0, 0), (.37, 0), (.385, .012), (.385, .05), (.37, .062), (.335, .07), (.325, .085), (.32, .20), (.315, .215), (.29, .225), (.27, .235), (0, .235)], m=dark); lathe([(.387, .018), (.392, .022), (.392, .040), (.387, .044)], m=gold)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -.318, .142)); pl = bpy.context.object; pl.scale = (.30, .02, .085); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); bv = pl.modifiers.new("b", "BEVEL"); bv.width = .008; bv.segments = 4; pl.data.materials.append(gold)
    for sg in (-1, 1):                                                                # the two handles
        pts = cr([(.474, 1.36), (.60, 1.43), (.735, 1.36), (.76, 1.20), (.66, 1.03), (.50, .92), (.375, .845)], 12); cu = bpy.data.curves.new("h", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = .030; cu.bevel_resolution = 8; s_ = cu.splines.new("POLY"); s_.points.add(len(pts) - 1)
        for p_, q_ in zip(s_.points, pts): p_.co = (sg * q_[0], 0, q_[1], 1)
        for k_, p_ in enumerate(s_.points): f = k_ / (len(pts) - 1); p_.radius = .75 + .55 * math.sin(math.pi * f)
        o = bpy.data.objects.new("h", cu); S.collection.objects.link(o); cu.materials.append(gold)
        for sp_ in cu.splines: sp_.use_smooth = True
    area((-2.6, -3.0, 3.0), (.9, 2.4), (1, .98, .95), 26, (0, 0, 1)); area((2.8, -1.6, 1.4), (.25, 2.6), (.5, .95, .85), 30, (0, 0, .9)); area((0, -4, .2), (3, .5), (.6, .8, 1), 4, (0, 0, .8))
    cd.type = "PERSP"; cd.lens = 85; cam.location = (0, -7.2, 1.35); cam.rotation_euler = (Vector((0, 0, .775)) - cam.location).to_track_quat("-Z", "Y").to_euler(); cd.sensor_fit = "VERTICAL"; cd.sensor_height = 1.66 / 7.2 * 85
elif WHAT.startswith("ring"):
    m = mat({"1": "#ffb638", "2": "#e9eef6", "3": "#e08346"}[WHAT[4]], rough=.17, bump=.05, scale=60)
    # the profile of the ring, seen in section: a wide rounded band, a groove, a thin bead inside; lies in the XZ plane facing the camera
    R = .5; pr = [(-.052, .0), (-.050, .020), (-.040, .030), (-.028, .030), (-.020, .022), (-.012, .022), (.0, .040), (.018, .050), (.036, .046), (.050, .030), (.055, .0)]; pr = cr(pr, 5); o = lathe([(R - .06 + x, y) for x, y in pr], 160, m); o.rotation_euler = (math.radians(90), 0, 0)
    # lathe's axis was Z: after the turn it points at the camera (-Y), so the relief faces it
    area((-2.2, -2.6, 2.6), (.8, .8), (1, .99, .96), 60); area((2.4, -1.2, -.6), (.2, 2.0), (.5, .95, .85), 40); area((0, -1.4, 3), (2.4, .1), (1, 1, 1), 60)
    cd.type = "ORTHO"; cd.ortho_scale = 1.04; cam.location = (0, -6, 0); cam.rotation_euler = (math.radians(90), 0, 0)
else:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=192, ring_count=96, radius=.47); o = bpy.context.object
    for p in o.data.polygons: p.use_smooth = True
    m = bpy.data.materials.new("e"); m.use_nodes = True; t = m.node_tree; p = t.nodes["Principled BSDF"]; T = lambda f, cs: (lambda n: (setattr(n, "image", bpy.data.images.load(os.path.join(IMG, f))), setattr(n.image.colorspace_settings, "name", cs), n)[2])(t.nodes.new("ShaderNodeTexImage"))
    d, w, h = T("earth-blue-marble.jpg", "sRGB"), T("earth-water.png", "Non-Color"), T("earth-topology.png", "Non-Color"); g = t.nodes.new("ShaderNodeHueSaturation"); g.inputs["Saturation"].default_value = 1.25; g.inputs["Value"].default_value = 1.75; t.links.new(d.outputs[0], g.inputs["Color"]); sea = t.nodes.new("ShaderNodeMix"); sea.data_type = "RGBA"; sea.blend_type = "ADD"; sea.clamp_result = False; sk = t.nodes.new("ShaderNodeMath"); sk.operation = "MULTIPLY"; sk.inputs[1].default_value = 1; t.links.new(w.outputs[0], sk.inputs[0]); t.links.new(sk.outputs[0], sea.inputs[0]); sea.inputs[7].default_value = (.010, .060, .165, 1); t.links.new(g.outputs[0], sea.inputs[6]); t.links.new(sea.outputs[2], p.inputs["Base Color"])
    r = t.nodes.new("ShaderNodeMapRange"); r.inputs[3].default_value = .85; r.inputs[4].default_value = .5; t.links.new(w.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], p.inputs["Roughness"]); b = t.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = .55; b.inputs["Distance"].default_value = .012; t.links.new(h.outputs[0], b.inputs["Height"]); t.links.new(b.outputs[0], p.inputs["Normal"])
    # the thin blue air at the rim
    lw = t.nodes.new("ShaderNodeLayerWeight"); lw.inputs[0].default_value = .22; em = t.nodes.new("ShaderNodeEmission"); em.inputs[0].default_value = (.25, .60, 1, 1); em.inputs[1].default_value = 1.1; mx = t.nodes.new("ShaderNodeMixShader"); t.links.new(lw.outputs["Facing"], mx.inputs[0]); pw = t.nodes.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 2.2; t.links.new(lw.outputs["Facing"], pw.inputs[0]); t.links.new(pw.outputs[0], mx.inputs[0]); t.links.new(p.outputs[0], mx.inputs[1]); t.links.new(em.outputs[0], mx.inputs[2]); t.links.new(mx.outputs[0], t.nodes["Material Output"].inputs[0]); o.data.materials.append(m)
    lon, lat = -32, 20; o.rotation_euler = (math.radians(lat), 0, math.radians(-90 - lon)); o.rotation_mode = "XYZ"          # the Atlantic in the middle: the Americas on the left, Europe and Africa on the right
    s_ = bpy.data.lights.new("s", "SUN"); s_.energy = 4.2; s_.angle = .01; s_.color = (1, .97, .92); so = bpy.data.objects.new("s", s_); so.rotation_euler = Vector((.42, .85, -.36)).to_track_quat("-Z", "Y").to_euler(); S.collection.objects.link(so); bg.inputs[1].default_value = .30
    cd.type = "ORTHO"; cd.ortho_scale = 1; cam.location = (0, -6, 0); cam.rotation_euler = (math.radians(90), 0, 0)
S.render.image_settings.file_format = "OPEN_EXR"; S.render.image_settings.color_mode = "RGBA"; S.render.image_settings.color_depth = "32"; S.render.filepath = out + ".exr"; bpy.ops.render.render(write_still=True); i = bpy.data.images.load(out + ".exr"); i.colorspace_settings.name = "Non-Color"; i.alpha_mode = "CHANNEL_PACKED"; X, Y = i.size; q = np.empty(X * Y * 4, np.float32); i.pixels.foreach_get(q); np.save(out + ".npy", q.reshape(Y, X, 4)[::-1]); os.remove(out + ".exr")
