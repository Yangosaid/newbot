# The winter night behind the math game: a frozen lake, a snowy range, northern lights. Path traced with Cycles.
# blender -b -P scene.py -- HEIGHTS NX NY CELL AURORA_ENV(npy, equirect) OUT_PREFIX WIDTH HEIGHT SAMPLES
import bpy, sys, math, os
import numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
hf, NX, NY, CELL, env, out, W, H, SPP = a[0], int(a[1]), int(a[2]), float(a[3]), a[4], a[5], int(a[6]), int(a[7]), int(a[8])
SHORE = float(os.environ.get("SHORE", "4700")); ZS = float(os.environ.get("ZS", "1")); XOFF = float(os.environ.get("XOFF", "0")); MOON = float(os.environ.get("MOON", "1")); AUR = float(os.environ.get("AUR", "1"))
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; S.render.engine = "CYCLES"; S.cycles.device = "CPU"; S.cycles.samples = SPP; S.cycles.use_denoising = True; S.cycles.denoiser = "OPENIMAGEDENOISE"
S.cycles.max_bounces = 5; S.cycles.diffuse_bounces = 2; S.cycles.glossy_bounces = 3; S.cycles.use_adaptive_sampling = True; S.cycles.adaptive_threshold = 0.02; S.render.threads_mode = "FIXED"; S.render.threads = int(os.environ.get("THR", "4"))
S.render.resolution_x = W; S.render.resolution_y = H; S.render.resolution_percentage = 100; S.view_settings.view_transform = "Standard"; S.cycles.seed = 3
# ---- the range
h = np.fromfile(hf, dtype=np.float32).reshape(NY, NX) * ZS
def jit(x, y, k):
    q = (x.astype(np.uint32) * np.uint32(374761393) + y.astype(np.uint32) * np.uint32(668265263) + np.uint32((k * 2246822519) & 0xffffffff)); q = (q ^ (q >> np.uint32(13))) * np.uint32(1274126177); q ^= q >> np.uint32(16)
    return ((q & np.uint32(0xffff)).astype(np.float32) / 65535 - .5) * .8
yy, xx = np.mgrid[0:NY, 0:NX]; old = np.seterr(over="ignore")
X = ((xx + jit(xx, yy, 1)) - NX / 2) * CELL + XOFF; Y = (yy + jit(xx, yy, 2)) * CELL + SHORE
co = np.stack([X, Y, h - 1.5 + 1.5 * (h > .5)], -1).astype(np.float32).reshape(-1, 3)
i0 = (np.arange((NY - 1) * NX).reshape(NY - 1, NX)[:, :-1]).ravel(); q = np.stack([i0, i0 + 1, i0 + NX + 1, i0 + NX], -1).astype(np.int32)
me = bpy.data.meshes.new("range"); me.vertices.add(len(co)); me.vertices.foreach_set("co", co.ravel()); me.loops.add(q.size); me.loops.foreach_set("vertex_index", q.ravel()); me.polygons.add(len(q))
me.polygons.foreach_set("loop_start", np.arange(0, q.size, 4, dtype=np.int32)); me.polygons.foreach_set("use_smooth", np.ones(len(q), dtype=bool)); me.update(calc_edges=True)
ob = bpy.data.objects.new("range", me); S.collection.objects.link(ob)
def mat(n):
    m = bpy.data.materials.new(n); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); return m, t, (lambda k, **p: (lambda x: ([setattr(x, a, b) for a, b in p.items()], x)[1])(t.nodes.new(k)))
def math_(t, N, op, A, B=None, C=None, clamp=False):   # a number or a socket for each input
    n = N("ShaderNodeMath", operation=op, use_clamp=clamp)
    for k, v in enumerate((A, B, C)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[k].default_value = v
        else: t.links.new(v, n.inputs[k])
    return n.outputs[0]
def ramp(t, N, fac, lo, hi):   # smooth step from lo to hi
    n = N("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP"); n.inputs[1].default_value = lo; n.inputs[2].default_value = hi; t.links.new(fac, n.inputs[0]); return n.outputs[0]
m, t, N = mat("rock and snow"); geo = N("ShaderNodeNewGeometry"); sep = N("ShaderNodeSeparateXYZ"); t.links.new(geo.outputs["Normal"], sep.inputs[0])
def noise(vec, scale, det=6, rough=.55, dist=0):
    n = N("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = det; n.inputs["Roughness"].default_value = rough; n.inputs["Distortion"].default_value = dist; t.links.new(vec, n.inputs["Vector"]); return n.outputs["Fac"]
pos = geo.outputs["Position"]; n1 = noise(pos, .012, 8, .62); n2 = noise(pos, .0021, 6, .6)
sl = math_(t, N, "ADD", sep.outputs[2], math_(t, N, "MULTIPLY_ADD", n1, .30, -.15)); sl = math_(t, N, "ADD", sl, math_(t, N, "MULTIPLY_ADD", n2, .26, -.13))
snow = ramp(t, N, sl, float(os.environ.get("SN0", ".64")), float(os.environ.get("SN1", ".73")))                                   # snow stays where it is flatter than about 48 degrees
rock = N("ShaderNodeValToRGB"); rock.color_ramp.elements[0].color = (.016, .019, .025, 1); rock.color_ramp.elements[1].color = (.085, .09, .1, 1); t.links.new(n1, rock.inputs[0])
sn = N("ShaderNodeBsdfPrincipled"); sn.inputs["Base Color"].default_value = (.80, .87, .95, 1); sn.inputs["Roughness"].default_value = .75
rk = N("ShaderNodeBsdfPrincipled"); t.links.new(rock.outputs[0], rk.inputs["Base Color"]); rk.inputs["Roughness"].default_value = .9
b1 = N("ShaderNodeBump"); b1.inputs["Strength"].default_value = .55; b1.inputs["Distance"].default_value = 14; t.links.new(noise(pos, .03, 9, .66), b1.inputs["Height"]); t.links.new(b1.outputs[0], rk.inputs["Normal"])
b2 = N("ShaderNodeBump"); b2.inputs["Strength"].default_value = .3; b2.inputs["Distance"].default_value = 5; t.links.new(noise(pos, .02, 7, .6), b2.inputs["Height"]); t.links.new(b2.outputs[0], sn.inputs["Normal"])
mx = N("ShaderNodeMixShader"); t.links.new(snow, mx.inputs[0]); t.links.new(rk.outputs[0], mx.inputs[1]); t.links.new(sn.outputs[0], mx.inputs[2]); o = N("ShaderNodeOutputMaterial"); t.links.new(mx.outputs[0], o.inputs[0]); me.materials.append(m)
# ---- the lake: clear black ice with white cracks at several sizes, a little wind-blown snow
bpy.ops.mesh.primitive_plane_add(size=60000, location=(0, 10000, 0)); lk = bpy.context.object
m, t, N = mat("ice"); geo = N("ShaderNodeNewGeometry"); pos = geo.outputs["Position"]
def warp(vec, scale, amt):
    n = N("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 4; t.links.new(vec, n.inputs["Vector"]); s = N("ShaderNodeVectorMath", operation="SUBTRACT"); s.inputs[1].default_value = (.5, .5, .5); t.links.new(n.outputs["Color"], s.inputs[0])
    k = N("ShaderNodeVectorMath", operation="SCALE"); k.inputs["Scale"].default_value = amt; t.links.new(s.outputs[0], k.inputs[0]); d = N("ShaderNodeVectorMath", operation="ADD"); t.links.new(vec, d.inputs[0]); t.links.new(k.outputs[0], d.inputs[1]); return d.outputs[0]
# where the line of sight runs inside the ice: it bends at the surface (n = 1.31), then goes down; a crack is a thin wall
# in the ice, so it is looked for at several depths along that line, fainter with depth (the blue of the ice)
inc = N("ShaderNodeSeparateXYZ"); t.links.new(geo.outputs["Incoming"], inc.inputs[0])
hx = math_(t, N, "MULTIPLY", inc.outputs[0], -1 / 1.31); hy = math_(t, N, "MULTIPLY", inc.outputs[1], -1 / 1.31)
cz = math_(t, N, "SQRT", math_(t, N, "MAXIMUM", math_(t, N, "SUBTRACT", 1.0, math_(t, N, "ADD", math_(t, N, "MULTIPLY", hx, hx), math_(t, N, "MULTIPLY", hy, hy))), .05))
tx = math_(t, N, "DIVIDE", hx, cz); ty = math_(t, N, "DIVIDE", hy, cz)
wn = N("ShaderNodeTexWhiteNoise", noise_dimensions="3D"); sc_ = N("ShaderNodeVectorMath", operation="SCALE"); sc_.inputs["Scale"].default_value = 7919.0; t.links.new(pos, sc_.inputs[0]); t.links.new(sc_.outputs[0], wn.inputs["Vector"]); jr = wn.outputs["Value"]     # a different depth for every sample: no bands
def at(depth):
    cx = N("ShaderNodeCombineXYZ"); t.links.new(math_(t, N, "MULTIPLY", tx, depth), cx.inputs[0]); t.links.new(math_(t, N, "MULTIPLY", ty, depth), cx.inputs[1])
    ad = N("ShaderNodeVectorMath", operation="ADD"); t.links.new(pos, ad.inputs[0]); t.links.new(cx.outputs[0], ad.inputs[1]); return ad.outputs[0]
def cracks(p, cell, width, soft, warpamt, off):
    v = N("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE", voronoi_dimensions="2D"); mp = N("ShaderNodeMapping"); mp.inputs["Location"].default_value = (off, off * 1.7, 0); mp.inputs["Rotation"].default_value = (0, 0, off); t.links.new(warp(p, .9 / cell, cell * warpamt), mp.inputs[0]); t.links.new(mp.outputs[0], v.inputs["Vector"]); v.inputs["Scale"].default_value = 1 / cell
    r = N("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP"); r.inputs[1].default_value = width / cell; r.inputs[2].default_value = (width + soft) / cell; r.inputs[3].default_value = 1; r.inputs[4].default_value = 0; t.links.new(v.outputs["Distance"], r.inputs[0]); return r.outputs[0]
SETS = ((.55, .0008, .0035, .55, 1.3, .05), (1.9, .0015, .008, .6, 4.1, .16), (7.5, .004, .03, .7, 7.7, .34), (48, .05, .3, .8, 2.9, .5), (380, .5, 4, .8, 5.5, .5))   # cell, half width, soft edge, bend, seed, depth of the wall (m)
br = ramp(t, N, noise(pos, .7, 5, .6), .30, .60); c = None
for (cell, wd, sf, wa, off, dp) in SETS:
    lv = cracks(pos, cell, wd, sf, wa, off)
    if cell < 40:
        for q in range(1, 6): lv = math_(t, N, "MAXIMUM", lv, math_(t, N, "MULTIPLY", cracks(at(math_(t, N, "MULTIPLY_ADD", jr, dp / 5, dp * (q - .5) / 5)), cell, wd * 1.2, sf * (1.5 + q * .8), wa, off), .52 * (1 - q / 6.5)))
    if cell < 5: lv = math_(t, N, "MULTIPLY", lv, br)
    c = lv if c is None else math_(t, N, "MAXIMUM", c, lv)
veil = math_(t, N, "MULTIPLY", ramp(t, N, noise(warp(at(.12), .5, 1.2), 1.7, 8, .68), .58, .9), .20)          # feathery fractures inside the ice
bub = N("ShaderNodeTexVoronoi", voronoi_dimensions="2D"); t.links.new(at(.09), bub.inputs["Vector"]); bub.inputs["Scale"].default_value = 26; bm_ = N("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP"); bm_.inputs[1].default_value = .10; bm_.inputs[2].default_value = .19; bm_.inputs[3].default_value = .75; bm_.inputs[4].default_value = 0; t.links.new(bub.outputs["Distance"], bm_.inputs[0])
bubs = math_(t, N, "MULTIPLY", bm_.outputs[0], ramp(t, N, noise(pos, 1.3, 3, .5), .60, .70)); veil = math_(t, N, "MAXIMUM", veil, bubs)      # frozen gas bubbles, in groups
sn1 = noise(warp(pos, .06, 6), .09, 7, .62); sn2 = noise(pos, 1.6, 6, .6); ptch = ramp(t, N, math_(t, N, "ADD", sn1, math_(t, N, "MULTIPLY_ADD", sn2, .22, -.11)), .56, .66)
ice = N("ShaderNodeBsdfPrincipled"); ic = N("ShaderNodeMix", data_type="RGBA"); ic.inputs[6].default_value = (.004, .017, .028, 1); ic.inputs[7].default_value = (.55, .74, .82, 1); t.links.new(math_(t, N, "MAXIMUM", c, veil), ic.inputs[0]); t.links.new(ic.outputs[2], ice.inputs["Base Color"])
rg = N("ShaderNodeMapRange"); rg.inputs[1].default_value = .3; rg.inputs[2].default_value = .75; rg.inputs[3].default_value = .05; rg.inputs[4].default_value = .24; t.links.new(noise(pos, .35, 6, .6), rg.inputs[0]); t.links.new(rg.outputs[0], ice.inputs["Roughness"]); ice.inputs["IOR"].default_value = 1.31
bm = N("ShaderNodeBump"); bm.inputs["Strength"].default_value = .25; bm.inputs["Distance"].default_value = .02; t.links.new(math_(t, N, "ADD", noise(pos, 1.1, 5, .55), math_(t, N, "MULTIPLY", c, .5)), bm.inputs["Height"]); t.links.new(bm.outputs[0], ice.inputs["Normal"])
sw = N("ShaderNodeBsdfPrincipled"); sw.inputs["Base Color"].default_value = (.80, .87, .95, 1); sw.inputs["Roughness"].default_value = .7; b3 = N("ShaderNodeBump"); b3.inputs["Strength"].default_value = .5; b3.inputs["Distance"].default_value = .05; t.links.new(math_(t, N, "ADD", sn2, noise(pos, 14, 5, .6)), b3.inputs["Height"]); t.links.new(b3.outputs[0], sw.inputs["Normal"])
mx = N("ShaderNodeMixShader"); t.links.new(ptch, mx.inputs[0]); t.links.new(ice.outputs[0], mx.inputs[1]); t.links.new(sw.outputs[0], mx.inputs[2]); o = N("ShaderNodeOutputMaterial"); t.links.new(mx.outputs[0], o.inputs[0]); lk.data.materials.append(m)
# ---- the light: the sky with the northern lights (all round), and the moon behind the left shoulder
E = np.load(env); eh, ew = E.shape[:2]; im = bpy.data.images.new("sky", ew, eh, float_buffer=True, is_data=False); im.colorspace_settings.name = "Linear Rec.709"
px = np.ones((eh, ew, 4), np.float32); px[:, :, :3] = E[::-1]; im.pixels.foreach_set(px.ravel()); im.pack()
w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; wt = w.node_tree; et = wt.nodes.new("ShaderNodeTexEnvironment"); et.image = im; et.interpolation = "Cubic"; wt.links.new(et.outputs[0], wt.nodes["Background"].inputs[0]); wt.nodes["Background"].inputs[1].default_value = 1
w.cycles.sampling_method = "MANUAL"; w.cycles.sample_map_resolution = 1024
sd = bpy.data.lights.new("moon", "SUN"); sd.energy = 1.05 * MOON; sd.angle = math.radians(.6); sd.color = (.80, .90, 1); so = bpy.data.objects.new("moon", sd); S.collection.objects.link(so)
from mathutils import Vector
az, el = math.radians(float(os.environ.get("MAZ", "-118"))), math.radians(float(os.environ.get("MEL", "27"))); d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))); so.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
# ---- the camera: level, at eye height, the horizon at 22 % of the picture
cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); S.collection.objects.link(cam); S.camera = cam; cam.location = (0, 0, 1.65); cam.rotation_euler = (math.radians(90), 0, 0); cd.clip_end = 100000; cd.clip_start = .05
F = float(os.environ.get("FPX", "425")) * W / 361; HOR = float(os.environ.get("HOR", ".22")); cd.sensor_fit = "VERTICAL"; cd.sensor_height = 36; cd.lens = 36 * F / H; cd.shift_y = -(.5 - HOR)   # negative: more ground than sky
S.render.use_compositing = True; S.view_layers[0].use_pass_z = True; S.use_nodes = True; ct = S.node_tree; ct.nodes.clear(); rl = ct.nodes.new("CompositorNodeRLayers"); fo = ct.nodes.new("CompositorNodeOutputFile"); fo.base_path = os.path.dirname(os.path.abspath(out)); fo.format.file_format = "OPEN_EXR"; fo.format.color_depth = "32"; b = os.path.basename(out)
fo.file_slots.clear(); fo.file_slots.new(b + "_rgb_"); fo.file_slots.new(b + "_z_"); ct.links.new(rl.outputs["Image"], fo.inputs[0]); ct.links.new(rl.outputs["Depth"], fo.inputs[1]); cp = ct.nodes.new("CompositorNodeComposite"); ct.links.new(rl.outputs["Image"], cp.inputs[0])
bpy.ops.render.render(write_still=False)
for k in ("rgb", "z"):
    p = os.path.join(fo.base_path, f"{b}_{k}_0001.exr"); i = bpy.data.images.load(p); i.colorspace_settings.name = "Non-Color"; n = np.empty(W * H * 4, np.float32); i.pixels.foreach_get(n); n = n.reshape(H, W, 4)[::-1]; np.save(f"{out}_{k}.npy", n[:, :, :3] if k == "rgb" else n[:, :, 0]); os.remove(p)
