# One block of clear lake ice, cut and polished, lit from its edges: what the cards, keys and podium of the math game are
# made of. Two pictures of the same block: "moon" = the night light only, "glow" = only the light hidden in its edges, in
# white (the page gives it a colour). Path traced with Cycles.
# blender -b -P slab.py -- W_CSS H_CSS RADIUS_CSS SCALE SPP SEED BACK(npy or -) OUT_PREFIX [key=value ...]
import bpy, sys, math, os, random
import numpy as np
from mathutils import Vector, noise as mn
a = sys.argv[sys.argv.index("--") + 1:]
WC, HC, RC, SC, SPP, SEED, BACK, out = float(a[0]), float(a[1]), float(a[2]), float(a[3]), int(a[4]), int(a[5]), a[6], a[7]; opt = dict(x.split("=") for x in a[8:]); g = lambda k, d: float(opt.get(k, d))
U = 100.0; w, h, r = WC / U, HC / U, RC / U; T = g("t", .42); BV = g("bv", .055)      # thickness and width of the polished edge
rnd = random.Random(SEED)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = "CYCLES"; S.cycles.device = "CPU"; S.cycles.samples = SPP; S.cycles.use_denoising = True; S.cycles.denoiser = "OPENIMAGEDENOISE"
S.cycles.max_bounces = 14; S.cycles.transmission_bounces = 12; S.cycles.glossy_bounces = 6; S.cycles.diffuse_bounces = 3; S.cycles.volume_bounces = 2; S.cycles.transparent_max_bounces = 16; S.cycles.caustics_refractive = True; S.cycles.caustics_reflective = False; S.cycles.sample_clamp_indirect = 6; S.cycles.blur_glossy = .3
S.render.threads_mode = "FIXED"; S.render.threads = int(os.environ.get("THR", "4")); S.render.resolution_x = round(WC * SC); S.render.resolution_y = round(HC * SC); S.view_settings.view_transform = "Standard"; S.render.film_transparent = False
def mat(n):
    m = bpy.data.materials.new(n); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); return m, t, (lambda k, **p: (lambda x: ([setattr(x, q, b) for q, b in p.items()], x)[1])(t.nodes.new(k)))
# ---- the block: a rounded rectangle with a polished edge in front and behind
def ring(inset, y, n=14):
    rr = max(.004, r - inset); ww, hh = w / 2 - inset, h / 2 - inset; p = []
    for cx, cz, a0 in ((ww - rr, hh - rr, 0), (-(ww - rr), hh - rr, 90), (-(ww - rr), -(hh - rr), 180), (ww - rr, -(hh - rr), 270)):
        for k in range(n + 1): q = math.radians(a0 + 90 * k / n); p.append((cx + rr * math.cos(q), y, cz + rr * math.sin(q)))
    return p
prof = [(BV * (1 - math.sin(q)), BV * (1 - math.cos(q))) for q in [math.radians(x) for x in range(0, 91, 9)]]        # a quarter round: (inset, depth)
rings = [ring(i, d) for i, d in prof] ; rings += [ring(i, T - d) for i, d in reversed(prof)]
# prof runs from the front face (inset BV, depth 0) to the side (inset 0, depth BV)
n = len(rings[0]); vs = [v for q in rings for v in q]; fs = [tuple(range(n))]
for k in range(len(rings) - 1):
    for i in range(n): fs.append((k * n + i, (k + 1) * n + i, (k + 1) * n + (i + 1) % n, k * n + (i + 1) % n))
fs.append(tuple(reversed(range((len(rings) - 1) * n, len(rings) * n))))
me = bpy.data.meshes.new("block"); me.from_pydata(vs, [], fs); me.update(); ob = bpy.data.objects.new("block", me); S.collection.objects.link(ob)
bpy.context.view_layer.objects.active = ob; ob.select_set(True); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode="OBJECT")
for p in me.polygons: p.use_smooth = len(p.vertices) == 4
m, t, N = mat("ice"); tc = N("ShaderNodeNewGeometry"); gl = N("ShaderNodeBsdfPrincipled"); gl.inputs["Base Color"].default_value = (.93, .98, 1, 1); gl.inputs["Transmission Weight"].default_value = 1; gl.inputs["IOR"].default_value = 1.31; gl.inputs["Coat Weight"].default_value = g("coat", 1); gl.inputs["Coat Roughness"].default_value = .06; gl.inputs["Coat IOR"].default_value = 1.33
nz = N("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 2.2; nz.inputs["Detail"].default_value = 7; nz.inputs["Roughness"].default_value = .6; t.links.new(tc.outputs["Position"], nz.inputs["Vector"])
rg = N("ShaderNodeMapRange"); rg.inputs[1].default_value = .35; rg.inputs[2].default_value = .7; rg.inputs[3].default_value = g("r0", .10); rg.inputs[4].default_value = g("r1", .26); t.links.new(nz.outputs["Fac"], rg.inputs[0]); t.links.new(rg.outputs[0], gl.inputs["Roughness"])
bp = N("ShaderNodeBump"); bp.inputs["Strength"].default_value = g("bump", .22); bp.inputs["Distance"].default_value = .03; n2 = N("ShaderNodeTexNoise"); n2.inputs["Scale"].default_value = 3.1; n2.inputs["Detail"].default_value = 5; n2.inputs["Roughness"].default_value = .5; t.links.new(tc.outputs["Position"], n2.inputs["Vector"]); t.links.new(n2.outputs["Fac"], bp.inputs["Height"]); t.links.new(bp.outputs[0], gl.inputs["Normal"])
# frost on the front: fern-like ice in the corners (a mask made by frostmask.py), white and matt
fm = opt.get("frost")
o = N("ShaderNodeOutputMaterial"); surf = gl.outputs[0]
if fm:
    F = np.load(fm); fh, fw = F.shape; im = bpy.data.images.new("frost", fw, fh, float_buffer=True, is_data=True); q = np.ones((fh, fw, 4), np.float32); q[:, :, :3] = F[::-1, :, None]; im.pixels.foreach_set(q.ravel()); im.pack()
    mp = N("ShaderNodeSeparateXYZ"); t.links.new(tc.outputs["Position"], mp.inputs[0]); cb = N("ShaderNodeCombineXYZ")
    for k, d in ((0, w), (2, h)):
        mm = N("ShaderNodeMath", operation="MULTIPLY_ADD"); mm.inputs[1].default_value = 1 / d; mm.inputs[2].default_value = .5; t.links.new(mp.outputs[k], mm.inputs[0]); t.links.new(mm.outputs[0], cb.inputs[0 if k == 0 else 1])
    it = N("ShaderNodeTexImage"); it.image = im; it.extension = "EXTEND"; t.links.new(cb.outputs[0], it.inputs[0])
    fr = N("ShaderNodeBsdfPrincipled"); fr.inputs["Base Color"].default_value = (.86, .93, 1, 1); fr.inputs["Roughness"].default_value = .55; tr = N("ShaderNodeBsdfTranslucent"); tr.inputs[0].default_value = (.86, .93, 1, 1); f2 = N("ShaderNodeMixShader"); f2.inputs[0].default_value = .45; t.links.new(fr.outputs[0], f2.inputs[1]); t.links.new(tr.outputs[0], f2.inputs[2])
    front = N("ShaderNodeMath", operation="LESS_THAN"); front.inputs[1].default_value = BV * .9; t.links.new(mp.outputs[1], front.inputs[0]); mk = N("ShaderNodeMath", operation="MULTIPLY"); t.links.new(front.outputs[0], mk.inputs[0]); t.links.new(it.outputs[0], mk.inputs[1]); mk2 = N("ShaderNodeMath", operation="MULTIPLY"); mk2.inputs[1].default_value = g("fk", .8); t.links.new(mk.outputs[0], mk2.inputs[0])
    b2 = N("ShaderNodeBump"); b2.inputs["Strength"].default_value = .6; b2.inputs["Distance"].default_value = .01; t.links.new(it.outputs[0], b2.inputs["Height"]); t.links.new(b2.outputs[0], fr.inputs["Normal"])
    mx = N("ShaderNodeMixShader"); t.links.new(mk2.outputs[0], mx.inputs[0]); t.links.new(surf, mx.inputs[1]); t.links.new(f2.outputs[0], mx.inputs[2]); surf = mx.outputs[0]
t.links.new(surf, o.inputs[0])
vd = N("ShaderNodeVolumePrincipled"); vd.inputs["Color"].default_value = (.62, .86, 1, 1); vd.inputs["Absorption Color"].default_value = (.30, .62, .78, 1); vd.inputs["Anisotropy"].default_value = .35
n3 = N("ShaderNodeTexNoise"); n3.inputs["Scale"].default_value = 1.7; n3.inputs["Detail"].default_value = 6; n3.inputs["Roughness"].default_value = .62; t.links.new(tc.outputs["Position"], n3.inputs["Vector"]); dm = N("ShaderNodeMapRange"); dm.inputs[1].default_value = .38; dm.inputs[2].default_value = .75; dm.inputs[3].default_value = g("d0", .35); dm.inputs[4].default_value = g("d1", 1.7); t.links.new(n3.outputs["Fac"], dm.inputs[0]); ps = N("ShaderNodeSeparateXYZ"); t.links.new(tc.outputs["Position"], ps.inputs[0])
def ed(k, half):
    ab = N("ShaderNodeMath", operation="ABSOLUTE"); t.links.new(ps.outputs[k], ab.inputs[0]); sb = N("ShaderNodeMath", operation="SUBTRACT"); sb.inputs[0].default_value = half; t.links.new(ab.outputs[0], sb.inputs[1]); return sb.outputs[0]
mn_ = N("ShaderNodeMath", operation="MINIMUM"); t.links.new(ed(0, w / 2), mn_.inputs[0]); t.links.new(ed(2, h / 2), mn_.inputs[1])
fo = N("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP"); fo.inputs[1].default_value = 0; fo.inputs[2].default_value = g("rim", .55) * min(w, h) / 2.4; fo.inputs[3].default_value = 1; fo.inputs[4].default_value = 0; t.links.new(mn_.outputs[0], fo.inputs[0])
f2_ = N("ShaderNodeMath", operation="POWER"); f2_.inputs[1].default_value = 1.6; t.links.new(fo.outputs[0], f2_.inputs[0]); f3_ = N("ShaderNodeMath", operation="MULTIPLY_ADD"); f3_.inputs[1].default_value = g("de", 5); f3_.inputs[2].default_value = 1; t.links.new(f2_.outputs[0], f3_.inputs[0])
f4_ = N("ShaderNodeMath", operation="MULTIPLY"); t.links.new(f3_.outputs[0], f4_.inputs[0]); t.links.new(dm.outputs[0], f4_.inputs[1]); t.links.new(f4_.outputs[0], vd.inputs["Density"]); t.links.new(vd.outputs[0], o.inputs[1])
me.materials.append(m)
# ---- inside: fractures (thin, curved, feathery) near the edges and corners, and groups of small gas bubbles
mf, t, N = mat("fracture"); tc = N("ShaderNodeTexCoord"); n1 = N("ShaderNodeTexNoise"); n1.inputs["Scale"].default_value = 9; n1.inputs["Detail"].default_value = 9; n1.inputs["Roughness"].default_value = .7; n1.inputs["Distortion"].default_value = 1.4; t.links.new(tc.outputs["Object"], n1.inputs["Vector"])
rp = N("ShaderNodeMapRange"); rp.inputs[1].default_value = .46; rp.inputs[2].default_value = .72; t.links.new(n1.outputs["Fac"], rp.inputs[0]); gr = N("ShaderNodeTexGradient", gradient_type="SPHERICAL"); t.links.new(tc.outputs["Object"], gr.inputs[0]); mu = N("ShaderNodeMath", operation="MULTIPLY"); t.links.new(rp.outputs[0], mu.inputs[0]); t.links.new(gr.outputs["Fac"], mu.inputs[1]); mu2 = N("ShaderNodeMath", operation="MULTIPLY"); mu2.inputs[1].default_value = g("fr", 1.0); mu2.use_clamp = True; t.links.new(mu.outputs[0], mu2.inputs[0])
tp = N("ShaderNodeBsdfTransparent"); d1 = N("ShaderNodeBsdfDiffuse"); d1.inputs[0].default_value = (.85, .95, 1, 1); d2 = N("ShaderNodeBsdfTranslucent"); d2.inputs[0].default_value = (.85, .95, 1, 1); m1 = N("ShaderNodeMixShader"); t.links.new(d1.outputs[0], m1.inputs[1]); t.links.new(d2.outputs[0], m1.inputs[2]); m2 = N("ShaderNodeMixShader"); t.links.new(mu2.outputs[0], m2.inputs[0]); t.links.new(tp.outputs[0], m2.inputs[1]); t.links.new(m1.outputs[0], m2.inputs[2]); o = N("ShaderNodeOutputMaterial"); t.links.new(m2.outputs[0], o.inputs[0])
def fracture(x, z, s, rot):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=24, y_subdivisions=24, size=2, location=(0, 0, 0)); f = bpy.context.object
    for v in f.data.vertices: v.co.z += .22 * mn.noise(Vector((v.co.x * 1.1 + x * 9, v.co.y * 1.1, 3.1)))
    f.scale = (s, s * rnd.uniform(.5, 1), s); f.rotation_euler = rot; f.location = (x, T * rnd.uniform(.35, .65), z); f.data.materials.append(mf)
    for p in f.data.polygons: p.use_smooth = True
for _ in range(int(g("nf", 7))):
    e = rnd.random(); sx, sz = rnd.choice((-1, 1)), rnd.choice((-1, 1)); x = sx * w / 2 * (rnd.uniform(.80, .97) if e < .5 else rnd.uniform(.1, .9)); z = sz * h / 2 * (rnd.uniform(.1, .9) if e < .5 else rnd.uniform(.82, .97))
    fracture(x, z, rnd.uniform(.10, .30) * g("fs", 1), (rnd.uniform(.2, 1.3), rnd.uniform(-1, 1), rnd.uniform(0, 6.28)))
mb, t, N = mat("bubble"); gb = N("ShaderNodeBsdfGlass"); gb.inputs["IOR"].default_value = 1 / 1.31; gb.inputs["Roughness"].default_value = 0; o = N("ShaderNodeOutputMaterial"); t.links.new(gb.outputs[0], o.inputs[0])
nb = int(g("nb", 90))
if nb:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=1); b0 = bpy.context.object
    for p in b0.data.polygons: p.use_smooth = True
    b0.data.materials.append(mb); b0.location = (0, 50, 0); cl = [(rnd.choice((-1, 1)) * w / 2 * rnd.uniform(.72, .95), rnd.choice((-1, 1)) * h / 2 * rnd.uniform(.4, .95)) for _ in range(5)]
    for _ in range(nb):
        c = rnd.choice(cl); b = b0.copy(); S.collection.objects.link(b); rr = .004 + .014 * rnd.random() ** 3; x = min(w / 2 - .06, max(-w / 2 + .06, c[0] + rnd.gauss(0, .10))); z = min(h / 2 - .06, max(-h / 2 + .06, c[1] + rnd.gauss(0, .12))); b.location = (x, rnd.uniform(.12, T - .08), z); b.scale = (rr, rr * .8, rr * rnd.uniform(.8, 1.6))
# ---- behind the block: the scene itself (blurred by the ice), a little darker so the writing stands out
mk_, t, N = mat("back"); em = N("ShaderNodeEmission"); o = N("ShaderNodeOutputMaterial"); t.links.new(em.outputs[0], o.inputs[0])
if BACK != "-":
    B = np.load(BACK); bh, bw = B.shape[:2]; im = bpy.data.images.new("b", bw, bh, float_buffer=True); im.colorspace_settings.name = "Linear Rec.709"; q = np.ones((bh, bw, 4), np.float32); q[:, :, :3] = B[::-1]; im.pixels.foreach_set(q.ravel()); im.pack(); it = N("ShaderNodeTexImage"); it.image = im; it.extension = "EXTEND"; t.links.new(it.outputs[0], em.inputs[0])
else: em.inputs[0].default_value = (.010, .026, .050, 1)
em.inputs[1].default_value = g("back", 1); bpy.ops.mesh.primitive_plane_add(size=1, rotation=(math.radians(90), 0, 0), location=(0, T + .35, 0)); bk = bpy.context.object; bk.scale = (w * 1.15, h * 1.15, 1); bk.data.materials.append(mk_)
# ---- the light in the edges: thin strips all round, outside the block and facing into its sides (edge-lit, like a sign cut
# from acrylic); stronger below, as if it came up from the ground
me_, t, N = mat("strip"); es = N("ShaderNodeEmission"); es.inputs[0].default_value = (1, 1, 1, 1); es.inputs[1].default_value = 0; o = N("ShaderNodeOutputMaterial"); t.links.new(es.outputs[0], o.inputs[0]); strips = []
def strip(loc, rot, sx, k):
    mm = me_.copy(); mm.node_tree.nodes["Emission"].inputs[1].default_value = 0; bpy.ops.mesh.primitive_plane_add(size=1, rotation=rot, location=loc); s = bpy.context.object; s.scale = (sx, T * g("sw", .5), 1); s.data.materials.append(mm); strips.append((mm.node_tree.nodes["Emission"].inputs[1], k)); s.visible_camera = False
L = g("side", .55); H9 = math.radians(90); yc = T * g("sy", .62)
strip((0, yc, -h / 2 - .03), (0, 0, 0), w - 1.4 * r, g("bot", 1.0)); strip((0, yc, h / 2 + .03), (0, 0, 0), w - 1.4 * r, g("top", .5)); strip((-w / 2 - .03, yc, 0), (0, H9, 0), h - 1.4 * r, L); strip((w / 2 + .03, yc, 0), (0, H9, 0), h - 1.4 * r, L)
# ---- the night light: a big soft sky above, green from the aurora, a cool moon from the upper left, a faint rim from below
def area(name, loc, size, col, e, look=(0, 0, 0)):
    l = bpy.data.lights.new(name, "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.color = col; l.energy = e; o_ = bpy.data.objects.new(name, l); o_.location = loc; o_.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); S.collection.objects.link(o_); return l
# (narrow and bright, as in product photography: thin lines on the polished edges, little light on the face)
night = [area("aurora", (0, -1.9, h / 2 + 3.2), (w + 4, g("wa", .05)), (.50, 1, .82), g("la", 60) * (w + 4) * g("wa", .05), (0, 0, h / 2)),
         area("moon", (-w / 2 - 3.2, -1.7, .6), (g("wm", .05), h + 4), (.82, .92, 1), g("lm", 60) * (h + 4) * g("wm", .05), (-w / 2, 0, 0)),
         area("snow", (0, -1.7, -h / 2 - 3.2), (w + 4, .05), (.45, .70, 1), g("ls", 25) * (w + 4) * .05, (0, 0, -h / 2)),
         area("right", (w / 2 + 3.2, -1.7, -.3), (.05, h + 4), (.45, .85, .95), g("lr", 25) * (h + 4) * .05, (w / 2, 0, 0)),
         area("soft", (-2.5, -6, 5), (4, 3), (.62, .86, 1), g("lf", 30))]                                      # energies are per square unit, so L is the brightness of the strip
W_ = bpy.data.worlds.new("w"); S.world = W_; W_.use_nodes = True; bgd = W_.node_tree.nodes["Background"]; bgd.inputs[0].default_value = (.012, .026, .050, 1); bgd.inputs[1].default_value = g("lw", 1)
cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); S.collection.objects.link(cam); S.camera = cam; cd.type = "ORTHO"; cd.ortho_scale = max(w, h); cam.location = (0, -10, 0); cam.rotation_euler = (math.radians(90), 0, 0); cd.clip_end = 100
S.render.image_settings.file_format = "OPEN_EXR"; S.render.image_settings.color_depth = "32"
if opt.get("crop"):
    c_ = [float(q) for q in opt["crop"].split(",")]; S.render.use_border = True; S.render.use_crop_to_border = True; S.render.border_min_x, S.render.border_max_x, S.render.border_min_y, S.render.border_max_y = c_
def go(tag):
    S.render.filepath = out + "_" + tag + ".exr"; bpy.ops.render.render(write_still=True); i = bpy.data.images.load(S.render.filepath); i.colorspace_settings.name = "Non-Color"; X, Y = i.size; q = np.empty(X * Y * 4, np.float32); i.pixels.foreach_get(q); np.save(out + "_" + tag + ".npy", q.reshape(Y, X, 4)[::-1, :, :3]); os.remove(S.render.filepath)
only = opt.get("only", "both")
if only != "glow": go("moon")
if only != "moon":
    e0 = [l.energy for l in night]
    for l in night: l.energy = 0
    bgd.inputs[1].default_value = 0; em.inputs[1].default_value = 0
    for s, k in strips: s.default_value = k * g("ls_", 14)
    go("glow")
