# One step of the winners' podium: a block of ice with a thin layer of snow on top and a metal plate on its front (the points
# are written on it). blender -b -P steps.py -- PLACE W_CSS H_CSS SCALE SPP OUT
import bpy, sys, math, os
import numpy as np
from mathutils import Vector, noise as mn
a = sys.argv[sys.argv.index("--") + 1:]; PL, W, H, SC, SPP, out = int(a[0]), float(a[1]), float(a[2]), float(a[3]), int(a[4]), a[5]
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = "CYCLES"; S.cycles.device = "CPU"; S.cycles.samples = SPP; S.cycles.use_denoising = True; S.cycles.denoiser = "OPENIMAGEDENOISE"; S.cycles.max_bounces = 12; S.cycles.transmission_bounces = 10; S.cycles.volume_bounces = 1; S.cycles.sample_clamp_indirect = 5; S.cycles.caustics_reflective = False
S.render.threads_mode = "FIXED"; S.render.threads = int(os.environ.get("THR", "4")); S.render.resolution_x = round(W * SC); S.render.resolution_y = round(H * SC); S.view_settings.view_transform = "Standard"; S.render.film_transparent = True
U = 10.0; TL = math.radians(14); D = 9.5 / U; top = D * math.sin(TL); w, h = W / U, H / U; bh = (h - top - .10) / math.cos(TL); sn = {1: .15, 2: .13, 3: .11}[PL]           # the front face, the seen part of the top, the snow
def lin(c): return tuple(((int(c[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)) + (1,)
def rbox(name, sx, sy, sz, loc, m, bev, seg=5):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.object; o.name = name; o.scale = (sx, sy, sz); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); b = o.modifiers.new("b", "BEVEL"); b.width = bev; b.segments = seg; o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    o.modifiers.new("n", "WEIGHTED_NORMAL"); return o
def pm(n): m = bpy.data.materials.new(n); m.use_nodes = True; return m, m.node_tree, m.node_tree.nodes["Principled BSDF"]
ice, t, p = pm("ice"); p.inputs["Base Color"].default_value = (.85, .95, 1, 1); p.inputs["Transmission Weight"].default_value = 1; p.inputs["IOR"].default_value = 1.31; p.inputs["Roughness"].default_value = .22; p.inputs["Coat Weight"].default_value = 1; p.inputs["Coat Roughness"].default_value = .06
v = t.nodes.new("ShaderNodeVolumePrincipled"); v.inputs["Color"].default_value = (.7, .9, 1, 1); v.inputs["Density"].default_value = 1.4; t.links.new(v.outputs[0], t.nodes["Material Output"].inputs[1])
met, t, p = pm("metal"); p.inputs["Base Color"].default_value = lin({1: "#ffb638", 2: "#e9eef6", 3: "#e08346"}[PL]); p.inputs["Metallic"].default_value = 1; p.inputs["Roughness"].default_value = .24; p.inputs["Anisotropic"].default_value = .5
g = t.nodes.new("ShaderNodeNewGeometry"); mp = t.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1.2, 1, 60); n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 2; n.inputs["Detail"].default_value = 4; b = t.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = .10; b.inputs["Distance"].default_value = .01; t.links.new(g.outputs["Position"], mp.inputs[0]); t.links.new(mp.outputs[0], n.inputs["Vector"]); t.links.new(n.outputs["Fac"], b.inputs["Height"]); # the plate is very slightly domed, so its light runs from bright at the top to darker below
s1 = t.nodes.new("ShaderNodeVectorMath"); s1.operation = "SUBTRACT"; s1.inputs[1].default_value = (0, 0, bh / 2); s2 = t.nodes.new("ShaderNodeVectorMath"); s2.operation = "MULTIPLY"; s2.inputs[1].default_value = (.35 / w, 0, .95 / bh); s3 = t.nodes.new("ShaderNodeVectorMath"); s3.operation = "ADD"; s4 = t.nodes.new("ShaderNodeVectorMath"); s4.operation = "NORMALIZE"; s3b = t.nodes.new("ShaderNodeVectorMath"); s3b.operation = "ADD"; s3b.inputs[1].default_value = (0, 0, .30)
t.links.new(g.outputs["Position"], s1.inputs[0]); t.links.new(s1.outputs[0], s2.inputs[0]); t.links.new(b.outputs[0], s3.inputs[0]); t.links.new(s2.outputs[0], s3.inputs[1]); t.links.new(s3.outputs[0], s3b.inputs[0]); t.links.new(s3b.outputs[0], s4.inputs[0]); t.links.new(s4.outputs[0], p.inputs["Normal"])
rbox("block", w - .06, D, bh, (0, D / 2, bh / 2), ice, .16); rbox("plate", w - .62, .10, bh - .20, (0, -.02, bh / 2), met, .05)
# snow on the top face
nx, ny = 160, 26; vs = []; fs = []
def fb(x, y, z, o=4): return sum(mn.noise(Vector((x * 2 ** k, y * 2 ** k, z + 5 * k))) * .5 ** k for k in range(o))
for i in range(nx + 1):
    for j in range(ny + 1):
        x = (i / nx - .5) * (w - .16); q = math.pi * j / ny; y = D / 2 - math.cos(q) * (D * .5 - .02); e = min(1, (w / 2 - .08 - abs(x)) / .35); k = max(0, e) ** .5 * max(0, math.sin(q)) ** .45; z = bh - .02 + (sn * (.75 + .6 * fb(x * .5, y * .5, PL)) + .05 * fb(x * 2.4, y * 2.4, PL + 3)) * k
        if j < 5: f = 1 - j / 5; z -= max(0, .10 + .22 * fb(x * 1.3, 2, PL * 3)) * f * max(0, e) ** .5; y -= .05 * f
        vs.append((x, y, z))
for i in range(nx):
    for j in range(ny): q = i * (ny + 1) + j; fs.append((q, q + ny + 1, q + ny + 2, q + 1))
me = bpy.data.meshes.new("s"); me.from_pydata(vs, [], fs); me.update(); so = bpy.data.objects.new("s", me); S.collection.objects.link(so); ms, t, p = pm("snow"); p.inputs["Base Color"].default_value = (.90, .945, .99, 1); p.inputs["Roughness"].default_value = .6; p.inputs["Subsurface Weight"].default_value = .7; p.inputs["Subsurface Radius"].default_value = (.05, .09, .15); me.materials.append(ms)
for q in me.polygons: q.use_smooth = True
def area(loc, size, col, L, look=(0, 0, .8)):
    l = bpy.data.lights.new("l", "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.color = col; l.energy = L * size[0] * size[1]; o_ = bpy.data.objects.new("l", l); o_.location = loc; o_.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); S.collection.objects.link(o_)
area((-5, -8, 9), (3, 3), (.92, .96, 1), 16); area((3, -5, 10), (w * 1.4, 2), (.5, 1, .84), 5); area((0, 6, 5), (w, 2), (.55, .85, 1), 8)
# what the plate mirrors: a bright band above eye level, darker towards the ground
W_ = bpy.data.worlds.new("w"); S.world = W_; W_.use_nodes = True; t = W_.node_tree; bg = t.nodes["Background"]; tc = t.nodes.new("ShaderNodeTexCoord"); sp = t.nodes.new("ShaderNodeSeparateXYZ"); t.links.new(tc.outputs["Generated"], sp.inputs[0]); rp = t.nodes.new("ShaderNodeValToRGB"); mr = t.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = -1; mr.inputs[2].default_value = 1; t.links.new(sp.outputs["Z"], mr.inputs[0]); t.links.new(mr.outputs[0], rp.inputs[0]); e = rp.color_ramp.elements
e[0].position = 0; e[0].color = (.12, .16, .24, 1); e[1].position = 1; e[1].color = (.9, .97, 1.0, 1)
for q, c in ((.40, (.30, .36, .44, 1)), (.52, (.62, .68, .72, 1)), (.62, (1.05, 1.1, 1.1, 1)), (.75, (.55, .66, .70, 1))): x = e.new(q); x.color = c
t.links.new(rp.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = .85
cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); S.collection.objects.link(cam); S.camera = cam; cd.type = "ORTHO"; cd.ortho_scale = max(w, h); up = Vector((0, math.sin(TL), math.cos(TL))); d = Vector((0, -math.cos(TL), math.sin(TL))); cam.location = Vector((0, 0, 0)) + up * (h / 2) + d * 40; cam.rotation_euler = (math.radians(90) - TL, 0, 0); cd.clip_end = 100
S.render.image_settings.file_format = "OPEN_EXR"; S.render.image_settings.color_mode = "RGBA"; S.render.image_settings.color_depth = "32"; S.render.filepath = out + ".exr"; bpy.ops.render.render(write_still=True); i = bpy.data.images.load(out + ".exr"); i.colorspace_settings.name = "Non-Color"; i.alpha_mode = "CHANNEL_PACKED"; X, Y = i.size; q = np.empty(X * Y * 4, np.float32); i.pixels.foreach_get(q); np.save(out + ".npy", q.reshape(Y, X, 4)[::-1]); os.remove(out + ".exr")
