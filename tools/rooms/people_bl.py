import bpy,sys,glob,os,math
sys.path.insert(0,sys.argv[1]); S=os.environ.get('NJ_WORK','work'); A=S+'/dl/av/'
C={'idle_m':'Animations__all_animations_max_motextr_static__m_idle_neutral_01.max.fbx','idle_f':'Animations__all_animations_max_motextr_static__f_idle_neutral_01.max.fbx','talk_m':'Animations__all_animations_max_motextr_static__m_gestic_talk_neutral_01.max.fbx','talk_f':'Animations__all_animations_max_motextr_static__f_gestic_talk_neutral_01.max.fbx','sit_m':'Animations__all_animations_max_motextr_static__m_sit_chair_idle_neutral_01.max.fbx','sit_f':'Animations__all_animations_max_motextr_static__f_sit_chair_idle_neutral_01.max.fbx','phone_m':'A__m_cell_phone_talk_01.fbx'}
bpy.ops.wm.read_factory_settings(use_empty=True); acts={}
for k,f in C.items():
    b=set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=A+f); n=[o for o in bpy.data.objects if o not in b]; arm=next(o for o in n if o.type=='ARMATURE'); a,z=arm.animation_data.action.frame_range; acts[k]=[]
    for fr in (20,95):
        bpy.context.scene.frame_set(int(a+min(fr,(z-a)*.8))); bpy.context.view_layer.update(); L={}
        for pb in arm.pose.bones: L[pb.name]=((pb.parent.matrix.inverted()@pb.matrix) if pb.parent else pb.matrix).copy()
        acts[k].append((L,arm.matrix_world.copy()))
    for o in n: bpy.data.objects.remove(o)
keep=[]
for fb in sorted(glob.glob(A+'Avatars__Adults__*__Export__*.fbx')):
    n0=fb.split('__')[2]; sex='f' if n0.startswith('Female') else 'm'; b=set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=fb); n=[o for o in bpy.data.objects if o not in b]; arm=next(o for o in n if o.type=='ARMATURE'); me=next(o for o in n if o.type=='MESH')
    T={os.path.basename(f).split('__')[-1].split('_',1)[1][:-4]:f for f in glob.glob(A+f'Avatars__Adults__{n0}__Textures__*.tga')}
    for i,m in enumerate(me.data.materials):
        k=m.name.split('_',1)[1].split('.')[0].lower(); q=bpy.data.materials.new(n0+k); q.use_nodes=True; nt=q.node_tree; bs=next(x for x in nt.nodes if x.type=='BSDF_PRINCIPLED'); bs.inputs['Roughness'].default_value=.5 if k=='head' else .85; c=T.get(k+'_color'); nn=T.get(k+'_normal')
        if c:
            t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(c); nt.links.new(t.outputs[0],bs.inputs['Base Color'])
            if k=='opacity': nt.links.new(t.outputs[1],bs.inputs['Alpha'])
        if nn: t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(nn); t.image.colorspace_settings.name='Non-Color'; w=nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0],w.inputs['Color']); nt.links.new(w.outputs[0],bs.inputs['Normal'])
        me.data.materials[i]=q
    if arm.animation_data: arm.animation_data_clear()
    for k,poses in acts.items():
        if k[-1]!=sex: continue
        for v,(L,mw) in enumerate(poses):
            for pb in arm.pose.bones:
                bn=pb.bone; rl=(bn.parent.matrix_local.inverted()@bn.matrix_local) if bn.parent else bn.matrix_local; q=L.get(pb.name)
                if q is None: pb.matrix_basis.identity(); continue
                import mathutils
                M=mathutils.Matrix.Translation(q.translation if not bn.parent else rl.translation)@q.to_quaternion().to_matrix().to_4x4(); pb.matrix_basis=rl.inverted()@M
            bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); ev=me.evaluated_get(dg); m2=bpy.data.meshes.new_from_object(ev,depsgraph=dg); m2.transform(ev.matrix_world); xs=[p.co for p in m2.vertices]; lo=[min(c[i] for c in xs) for i in range(3)]; hi=[max(c[i] for c in xs) for i in range(3)]; import mathutils; m2.transform(mathutils.Matrix.Translation((-(lo[0]+hi[0])/2,-(lo[1]+hi[1])/2,-lo[2]))); nm=f'{n0}_{k[:-2]}_{v}'; o=bpy.data.objects.new(nm,m2); m2.name=nm; o.use_fake_user=True; keep.append(nm); print(nm,[round(hi[i]-lo[i],2) for i in range(3)],flush=True)
    for o in n: bpy.data.objects.remove(o)
bpy.ops.file.pack_all() if False else None
bpy.data.libraries.write(S+'/rooms/people.blend',{bpy.data.objects[k] for k in keep},path_remap='ABSOLUTE',compress=True)
