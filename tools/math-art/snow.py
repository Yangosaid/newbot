# Snow lying on an edge, seen from the front and a little above: a long soft drift, thin at both ends, hanging over the edge
# here and there. Transparent background. blender -b -P snow.py -- W_CSS H_CSS EDGE_CSS(from the top) TOP_CSS(highest snow) SCALE SPP SEED OUT
import bpy, sys, math, os
import numpy as np
from mathutils import Vector, noise as mn
a = sys.argv[sys.argv.index("--") + 1:]; W, H, EDGE, TOP, SC, SPP, SEED, out = float(a[0]), float(a[1]), float(a[2]), float(a[3]), float(a[4]), int(a[5]), int(a[6]), a[7]
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = "CYCLES"; S.cycles.device = "CPU"; S.cycles.samples = SPP; S.cycles.use_denoising = True; S.cycles.denoiser = "OPENIMAGEDENOISE"; S.cycles.max_bounces = 6
S.render.threads_mode = "FIXED"; S.render.threads = int(os.environ.get("THR", "4")); S.render.resolution_x = round(W * SC); S.render.resolution_y = round(H * SC); S.view_settings.view_transform = "Standard"; S.render.film_transparent = True
U = 10.0                                                                                       # 10 css px = 1 unit
def fb(x, y, z, o=4, g=.5): return sum(mn.noise(Vector((x * 2 ** k, y * 2 ** k, z + 7.3 * k))) * g ** k for k in range(o))
nx = int(W * 2.2); nt = 46; vs = []; fs = []
for i in range(nx + 1):
    x = W * i / nx; u = x / W; ends = min(1, u / .10, (1 - u) / .13); ends = max(0, ends) ** .55 * (.9 + .1 * math.sin(u * 9))
    h = TOP * ends * max(.25, .66 + .50 * fb(x / 62, 0, SEED * 3.1, 3)); over = max(0, 1.0 + 3.0 * fb(x / 17, 4, SEED * 5.7, 3)) * ends * (TOP / 9); dep = 11.0
    for j in range(nt + 1):
        q = math.pi * (j / nt); c, s = math.cos(q), math.sin(q)                                    # from the front edge over the top to the back
        y = -c * dep * .5; z = h * (max(0, s) ** .62)
        if j < nt * .28: f = 1 - j / (nt * .28); z -= over * f ** 1.3; y -= .9 * (1 - abs(2 * f - 1)) * min(1, over)      # hangs over the edge
        n = fb(x / 9, y / 9, z / 9 + SEED, 4) * .55 + fb(x / 2.2, y / 2.2, z / 2.2 + SEED, 3) * .16; k = min(1, h / 3)
        vs.append(((x - W / 2) / U, (y - n * k * -c) / U, (z + n * k * max(.15, s)) / U))
for i in range(nx):
    for j in range(nt): p = i * (nt + 1) + j; fs.append((p, p + nt + 1, p + nt + 2, p + 1))
me = bpy.data.meshes.new("snow"); me.from_pydata(vs, [], fs); me.update(); o = bpy.data.objects.new("snow", me); S.collection.objects.link(o)
for p in me.polygons: p.use_smooth = True
m = bpy.data.materials.new("s"); m.use_nodes = True; t = m.node_tree; p = t.nodes["Principled BSDF"]; p.inputs["Base Color"].default_value = (.90, .945, .99, 1); p.inputs["Roughness"].default_value = .6; p.inputs["Subsurface Weight"].default_value = .75; p.inputs["Subsurface Radius"].default_value = (.05, .09, .15); p.inputs["Subsurface Scale"].default_value = 1; p.inputs["Sheen Weight"].default_value = .3
n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 26; n.inputs["Detail"].default_value = 5; b = t.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = .35; b.inputs["Distance"].default_value = .02; ge = t.nodes.new("ShaderNodeNewGeometry"); t.links.new(ge.outputs["Position"], n.inputs["Vector"]); t.links.new(n.outputs["Fac"], b.inputs["Height"]); t.links.new(b.outputs[0], p.inputs["Normal"]); me.materials.append(m)
def area(loc, size, col, L, look=(0, 0, 0)):
    l = bpy.data.lights.new("l", "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.color = col; l.energy = L * size[0] * size[1]; o_ = bpy.data.objects.new("l", l); o_.location = loc; o_.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); S.collection.objects.link(o_)
su = bpy.data.lights.new("m", "SUN"); su.energy = 1.9; su.angle = .03; su.color = (.86, .93, 1); so = bpy.data.objects.new("m", su); so.rotation_euler = Vector((.55, .55, -.62)).to_track_quat("-Z", "Y").to_euler(); S.collection.objects.link(so)
area((4, -6, 12), (W / U * 1.3, 4), (.50, 1, .84), 6); area((0, -14, -4), (W / U, 3), (.35, .55, .95), 2.2)
w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.10, .19, .34, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); S.collection.objects.link(cam); S.camera = cam; cd.type = "ORTHO"; cd.ortho_scale = max(W, H) / U; tl = math.radians(9); zc = (EDGE - H / 2) / U; cam.location = Vector((0, -30 * math.cos(tl), zc + 30 * math.sin(tl))); cam.rotation_euler = (math.radians(90) - tl, 0, 0); cd.clip_end = 100
S.render.image_settings.file_format = "OPEN_EXR"; S.render.image_settings.color_mode = "RGBA"; S.render.image_settings.color_depth = "32"; S.render.filepath = out + ".exr"; bpy.ops.render.render(write_still=True); i = bpy.data.images.load(out + ".exr"); i.colorspace_settings.name = "Non-Color"; i.alpha_mode = "CHANNEL_PACKED"; X, Y = i.size; q = np.empty(X * Y * 4, np.float32); i.pixels.foreach_get(q); np.save(out + ".npy", q.reshape(Y, X, 4)[::-1]); os.remove(out + ".exr")
