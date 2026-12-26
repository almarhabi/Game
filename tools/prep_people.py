# blender-python: prep_people.py avatar <fbx> <folder from people_tex.py> <out.glb>   |   prep_people.py clip <fbx> <out.glb>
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
    # what a living face needs: eyes, lids, jaw, brows and the corners of the mouth. The rest follows the skull or the jaw.
    KEEP = {'Bip01 ' + n for n in ('REye', 'LEye', 'MJaw', 'REyeBlinkTop', 'LEyeBlinkTop', 'REyeBlinkBottom', 'LEyeBlinkBottom', 'RMouthCorner', 'LMouthCorner', 'MMiddleEyebrow')}
    for b in FACE - KEEP: merge(b, 'Bip01 MJaw' if re.search(r'Tongue|BottomLip|MouthBottom', b) and 'Bip01 MJaw' in FACE else 'Bip01 MMiddleEyebrow' if 'Eyebrow' in b and 'Bip01 MMiddleEyebrow' in FACE else 'Bip01 Head')
    for b in TIP: merge(b, par[b])
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for b in (FACE - KEEP) | TIP: arm.data.edit_bones.remove(arm.data.edit_bones[b])
    bpy.ops.object.mode_set(mode='OBJECT'); T = {os.path.basename(f)[:-4]: f for f in glob.glob(a[2] + '/*.png')}
    # rounder shapes: every triangle becomes four, the new corners lie on the curve the normals describe
    import bmesh
    from mathutils import Vector
    bpy.context.view_layer.objects.active = me; me.select_set(True)
    if me.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bm = bmesh.new(); bm.from_mesh(me.data); bmesh.ops.triangulate(bm, faces=bm.faces); bm.normal_update(); n0 = len(bm.verts); bm.verts.ensure_lookup_table()
    P = [v.co.copy() for v in bm.verts]; Nn = [v.normal.copy() for v in bm.verts]; lay = bm.verts.layers.int.new('src'); 
    for v in bm.verts: v[lay] = v.index + 1
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    for v in bm.verts:
        if v.index >= 0 and v.index < n0 and (v.co - P[v.index]).length < 1e-9: continue
        o = [e.other_vert(v) for e in v.link_edges]; m = [w for w in o if any((w.co - P[k]).length < 1e-9 for k in ([w.index] if 0 <= w.index < n0 else []))]
        if len(m) != 2: continue
        i, j = m[0].index, m[1].index; d = P[j] - P[i]; L = d.length
        if L < 1e-7 or Nn[i].dot(Nn[j]) < 0.15: continue
        q = -(d.dot(Nn[i]) * Nn[i] - d.dot(Nn[j]) * Nn[j]) / 8
        if q.length > L * 0.13: q *= L * 0.13 / q.length
        v.co = v.co + q
    for f in bm.faces: f.smooth = True
    bm.verts.layers.int.remove(bm.verts.layers.int['src']); bm.to_mesh(me.data); bm.free(); print('SMOOTH', n0, '->', len(me.data.vertices))
    for i, m in enumerate(me.data.materials):
        k = (m.name.split('_', 1) + ['body'])[1].split('.')[0].lower().removeprefix('a_'); n = bpy.data.materials.new(k); n.use_nodes = True; nt = n.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = 1; b.inputs['Metallic'].default_value = 1
        q = k if k + '_color' in T else next((t[:-6] for t in sorted(T) if t.endswith('_color') and (t.startswith(k) or k.startswith(t[:-6]))), 'body'); c, nn, orm = (T.get(q + e) for e in ('_color', '_normal', '_orm')); print(k, q, bool(c), bool(nn), bool(orm))
        def tex(f, linear):
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f); 
            if linear: t.image.colorspace_settings.name = 'Non-Color'
            return t
        if c:
            t = tex(c, False); nt.links.new(t.outputs[0], b.inputs['Base Color'])
            if k == 'opacity': nt.links.new(t.outputs[1], b.inputs['Alpha'])
        if nn: t = tex(nn, True); u = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0], u.inputs['Color']); nt.links.new(u.outputs[0], b.inputs['Normal'])
        if orm: t = tex(orm, True); u = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs[0], u.inputs[0]); nt.links.new(u.outputs[1], b.inputs['Roughness']); nt.links.new(u.outputs[2], b.inputs['Metallic'])
        else: b.inputs['Metallic'].default_value = 0; b.inputs['Roughness'].default_value = .6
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
