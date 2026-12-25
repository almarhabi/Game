# blender-python: prep_people.py avatar <fbx> <texture-prefix-path> <out.glb>   |   prep_people.py clip <fbx> <out.glb>
import bpy, sys, os, glob, logging; logging.disable(50)
a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=a[1]); sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'EMPTY' and 'Footsteps' in o.name: bpy.data.objects.remove(o)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
import re
for b in arm.data.bones:
    if re.match(r'Bip0[2-9]', b.name): b.name = 'Bip01' + b.name[5:]
FACE = {b.name for b in arm.data.bones if b.parent and any(p.name == 'Bip01 Head' for p in b.parent_recursive)}
TIP = {b.name for b in arm.data.bones if 'Finger' in b.name and b.name[-2:-1] in '01234' and b.name[-1] == '2' and len(b.name.split('Finger')[1]) == 2}
if a[0] == 'avatar':
    me = next(o for o in sc.objects if o.type == 'MESH'); arm.animation_data_clear(); vg = me.vertex_groups
    def merge(src, dst):
        if src not in vg: return
        d = vg.get(dst) or vg.new(name=dst); s = vg[src]
        for v in me.data.vertices:
            for g in v.groups:
                if g.group == s.index and g.weight > 0: d.add([v.index], g.weight, 'ADD')
        vg.remove(vg[src])
    par = {b.name: b.parent.name for b in arm.data.bones if b.parent}
    for b in FACE: merge(b, 'Bip01 Head')
    for b in TIP: merge(b, par[b])
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for b in FACE | TIP: arm.data.edit_bones.remove(arm.data.edit_bones[b])
    bpy.ops.object.mode_set(mode='OBJECT'); T = {os.path.basename(f).split('__')[-1].split('_', 1)[1][:-4]: f for f in glob.glob(a[2] + '*.tga')}
    for i, m in enumerate(me.data.materials):
        k = (m.name.split('_', 1) + ['body'])[1].split('.')[0].lower().removeprefix('a_'); n = bpy.data.materials.new(k); n.use_nodes = True; nt = n.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = .5 if k == 'head' else .82
        f = lambda e: T.get(k + e) or next((v for q, v in T.items() if q.startswith(k + e)), None) or T.get(e[1:]); c = f('_color'); nn = f('_normal'); print(k, bool(c), bool(nn))
        if c:
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(c); nt.links.new(t.outputs[0], b.inputs['Base Color'])
            if k == 'opacity': nt.links.new(t.outputs[1], b.inputs['Alpha'])
        if nn: t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(nn); t.image.colorspace_settings.name = 'Non-Color'; q = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0], q.inputs['Color']); nt.links.new(q.outputs[0], b.inputs['Normal'])
        me.data.materials[i] = n
    me.name = 'mesh'; bpy.ops.export_scene.gltf(filepath=a[3], export_format='GLB', export_animations=False, export_yup=True, export_skins=True, export_def_bones=False)
else:
    h = bpy.data.actions.get('MotionExtractionHelper|Take 001|BaseLayer')
    if h:
        try:
            for fc in h.layers[0].strips[0].channelbags[0].fcurves:
                if fc.data_path == 'location': print('MOVE', fc.array_index, round(fc.keyframe_points[-1].co[1] - fc.keyframe_points[0].co[1], 3), 'frames', fc.keyframe_points[-1].co[0])
        except Exception as e: print('helper', e)
    sc.frame_start = 1; sc.frame_end = min(int(arm.animation_data.action.frame_range[1]), int(a[3])); print('FRAMES', sc.frame_end)
    bpy.ops.export_scene.gltf(filepath=a[2], export_format='GLB', export_animations=True, export_animation_mode='ACTIVE_ACTIONS', export_frame_range=True, export_yup=True, export_force_sampling=True, export_optimize_animation_size=False)
