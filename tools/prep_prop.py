# blender-python: prep_prop.py <in.glb> <out.glb> <rot-deg> <scale> [drop material regex] [join]
# Metres, front towards -Y (three.js +Z), origin at the bottom centre, one object per material.
import bpy, sys, math, mathutils, re, logging; logging.disable(50)
a = sys.argv[-6:]; src, out, rot, sc, drop, mode = a; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src); bpy.context.view_layer.update()
M = mathutils.Matrix.Rotation(math.radians(float(rot)), 4, 'Z') @ mathutils.Matrix.Scale(float(sc), 4); obs = []
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH' or (drop != '-' and (re.search(drop, o.name) or any(m and re.search(drop, m.name) for m in o.data.materials))): continue
    w = M @ o.matrix_world; o.data = o.data.copy(); o.data.transform(w); 
    if w.determinant() < 0: o.data.flip_normals()
    obs.append(o)
for o in obs: o.parent = None; o.matrix_world = mathutils.Matrix.Identity(4)
for o in list(bpy.context.scene.objects):
    if o not in obs: bpy.data.objects.remove(o)
P = [v.co for o in obs for v in o.data.vertices]; mn = [min(p[i] for p in P) for i in range(3)]; mx = [max(p[i] for p in P) for i in range(3)]; c = mathutils.Vector(((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, mn[2]))
if mode == 'trunk':
    low = [p for p in P if p.z < mn[2] + (mx[2] - mn[2]) * .08]; c = mathutils.Vector((sum(p.x for p in low) / len(low), sum(p.y for p in low) / len(low), mn[2]))
for o in obs: o.data.transform(mathutils.Matrix.Translation(-c))
bpy.context.view_layer.update(); print('SIZE', [round(b - a_, 3) for a_, b in zip(mn, mx)], len(obs), [m.name for o in obs for m in o.data.materials][:12]); bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_yup=True)
