"""Room kit for Cycles: surfaces, furniture, stocked shelves, garments, machines, people. z up, y into the room, viewer at -y."""
import bpy, bmesh, math, os, random, numpy as np
from mathutils import Vector, Matrix
S=os.environ.get('NJ_WORK','work'); PH=S+'/dl/phm/'; TX=S+'/dl/pht/'; T1=S+'/dl/ph/t/'; IM=S+'/rooms/'
D=bpy.data; rnd=random.Random(1); MATS={}; COLS={}; MESH={}; GLASS=[]
def reset(seed):
    bpy.ops.wm.read_factory_settings(use_empty=True); MATS.clear(); COLS.clear(); MESH.clear(); GLASS.clear(); rnd.seed(seed)
def link(o): bpy.context.scene.collection.objects.link(o); return o
def nodes(name):
    m=D.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'); return m,nt,b
def img(path,nc=False):
    i=D.images.load(path,check_existing=True)
    if nc: i.colorspace_settings.name='Non-Color'
    return i
def mat(c,rough=.5,metal=0,emit=0,trans=0,coat=0,sheen=0,noise=0):
    k=(tuple(c),rough,metal,emit,trans,coat,sheen,noise)
    if k in MATS: return MATS[k]
    m,nt,b=nodes('m'); b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; b.inputs['Transmission Weight'].default_value=trans; b.inputs['Coat Weight'].default_value=coat; b.inputs['Sheen Weight'].default_value=sheen
    if emit: b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=emit
    if noise:
        n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=noise; r=nt.nodes.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value=max(.05,rough-.15); r.inputs['To Max'].default_value=min(1,rough+.15); nt.links.new(n.outputs[0],r.inputs['Value']); nt.links.new(r.outputs[0],b.inputs['Roughness'])
    MATS[k]=m; return m
def tex(slug,scale=2.0,tint=(1,1,1),rough=None,bump=.35,rot=0):
    k=(slug,scale,tint,rough)
    if k in MATS: return MATS[k]
    d=TX+slug+'/' if os.path.exists(TX+slug) else T1+slug+'/'; m,nt,b=nodes(slug); N=nt.nodes; L=nt.links; tc=N.new('ShaderNodeTexCoord'); mp=N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1/scale,)*3; mp.inputs['Rotation'].default_value=(0,0,math.radians(rot)); L.new(tc.outputs['Object'],mp.inputs[0])
    def t(f,nc):
        n=N.new('ShaderNodeTexImage'); n.image=img(d+f,nc); n.projection='BOX'; n.projection_blend=.05; L.new(mp.outputs[0],n.inputs[0]); return n
    c=t('diff.jpg',False); mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs['Factor'].default_value=1; s=[i for i in mx.inputs if i.type=='RGBA']; L.new(c.outputs[0],s[0]); s[1].default_value=(*tint,1); L.new([o for o in mx.outputs if o.type=='RGBA'][0],b.inputs['Base Color'])
    if rough is None and os.path.exists(d+'arm.jpg'): a=t('arm.jpg',True); sp=N.new('ShaderNodeSeparateColor'); L.new(a.outputs[0],sp.inputs[0]); L.new(sp.outputs[1],b.inputs['Roughness'])
    else: b.inputs['Roughness'].default_value=.5 if rough is None else rough
    if os.path.exists(d+'disp.jpg'): h=t('disp.jpg',True); bu=N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=bump; bu.inputs['Distance'].default_value=.02; L.new(h.outputs[0],bu.inputs['Height']); L.new(bu.outputs[0],b.inputs['Normal'])
    MATS[k]=m; return m
def atlas(name,nx,ny,rough=.35,emit=0,coat=.3):
    """picture cell chosen by the object's pass index"""
    k=('atlas',name,nx,ny,rough,emit)
    if k in MATS: return MATS[k]
    m,nt,b=nodes(name); N=nt.nodes; L=nt.links; uv=N.new('ShaderNodeTexCoord'); oi=N.new('ShaderNodeObjectInfo'); sp=N.new('ShaderNodeSeparateXYZ'); L.new(uv.outputs['UV'],sp.inputs[0])
    def M(op,a,b_=None):
        n=N.new('ShaderNodeMath'); n.operation=op
        for i,v in enumerate((a,b_)):
            if v is None: continue
            if isinstance(v,(int,float)): n.inputs[i].default_value=v
            else: L.new(v,n.inputs[i])
        return n.outputs[0]
    i=oi.outputs['Object Index']; cx=M('MODULO',i,nx); cy=M('FLOOR',M('DIVIDE',M('ADD',i,.01),nx)); u=M('DIVIDE',M('ADD',cx,M('MULTIPLY',M('ADD',M('MULTIPLY',sp.outputs[0],.98),.01),1)),nx); v=M('SUBTRACT',1,M('DIVIDE',M('ADD',cy,M('SUBTRACT',1,M('ADD',M('MULTIPLY',sp.outputs[1],.98),.01))),ny)); cb=N.new('ShaderNodeCombineXYZ'); L.new(u,cb.inputs[0]); L.new(v,cb.inputs[1]); t=N.new('ShaderNodeTexImage'); t.image=img(IM+name); L.new(cb.outputs[0],t.inputs[0]); L.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough; b.inputs['Coat Weight'].default_value=coat
    if emit: L.new(t.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=emit
    MATS[k]=m; return m
def tinted(rough=.8,slug=None,scale=.4,sheen=.3,metal=0,trans=0):
    """cloth or plastic in the object's own colour"""
    k=('tint',rough,slug,scale,metal,trans)
    if k in MATS: return MATS[k]
    m,nt,b=nodes('tint'); N=nt.nodes; L=nt.links; oi=N.new('ShaderNodeObjectInfo'); L.new(oi.outputs['Color'],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough; b.inputs['Sheen Weight'].default_value=sheen; b.inputs['Metallic'].default_value=metal; b.inputs['Transmission Weight'].default_value=trans
    if slug:
        d=TX+slug+'/'; tc=N.new('ShaderNodeTexCoord'); mp=N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1/scale,)*3; L.new(tc.outputs['Object'],mp.inputs[0]); n=N.new('ShaderNodeTexImage'); n.image=img(d+'diff.jpg'); n.projection='BOX'; L.new(mp.outputs[0],n.inputs[0]); bw=N.new('ShaderNodeRGBToBW'); L.new(n.outputs[0],bw.inputs[0]); r=N.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value=.05; r.inputs['From Max'].default_value=.6; r.inputs['To Min'].default_value=.55; r.inputs['To Max'].default_value=1.2; L.new(bw.outputs[0],r.inputs['Value']); mx=N.new('ShaderNodeVectorMath'); mx.operation='SCALE'; L.new(oi.outputs['Color'],mx.inputs[0]); L.new(r.outputs[0],mx.inputs['Scale']); L.new(mx.outputs[0],b.inputs['Base Color'])
    MATS[k]=m; return m
def glass(tint=(1,1,1),rough=.02):
    k=('glass',tint)
    if k in MATS: return MATS[k]
    m=D.materials.new('glass'); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); o=nt.nodes.new('ShaderNodeOutputMaterial'); t=nt.nodes.new('ShaderNodeBsdfTransparent'); t.inputs[0].default_value=(*[.93*c for c in tint],1); g=nt.nodes.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value=rough; f=nt.nodes.new('ShaderNodeFresnel'); mx=nt.nodes.new('ShaderNodeMixShader'); nt.links.new(f.outputs[0],mx.inputs[0]); nt.links.new(t.outputs[0],mx.inputs[1]); nt.links.new(g.outputs[0],mx.inputs[2]); nt.links.new(mx.outputs[0],o.inputs[0]); MATS[k]=m; return m
def obj(me,m=None,x=0,y=0,z=0,r=0,s=1,col=None,idx=0):
    o=link(D.objects.new('o',me)); o.location=(x,y,z); o.rotation_euler=(0,0,math.radians(r)); o.scale=(s,s,s) if isinstance(s,(int,float)) else s; o.pass_index=idx
    if col: o.color=(*col,1)
    if m is not None:
        if not me.materials: me.materials.append(m)
        else: o.material_slots[0].link='OBJECT'; o.material_slots[0].material=m
    return o
def box(x0,y0,z0,x1,y1,z1,m,bev=.004,idx=0,uvfront=False,col=None):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1,calc_uvs=True); X,Y,Z=x1-x0,y1-y0,z1-z0
    for v in bm.verts: v.co=Vector((v.co.x*X,v.co.y*Y,v.co.z*Z))
    if bev and min(X,Y,Z)>bev*2.2: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=bev,segments=2,affect='EDGES',profile=.5)
    uvl=bm.loops.layers.uv.verify()
    for f in bm.faces:
        for l in f.loops: c=l.vert.co; n=f.normal; l[uvl].uv=((c.x/X+.5,c.z/Z+.5) if abs(n.y)>.5 or abs(n.z)>.5 else (c.y/Y+.5,c.z/Z+.5))
        f.smooth=False
    me=D.meshes.new('b'); bm.to_mesh(me); bm.free(); return obj(me,m,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,idx=idx,col=col)
def lathe_mesh(prof,seg=24,uv=None):
    vs=[];fs=[];us=[]
    for r,z in prof:
        for i in range(seg+1): a=i/seg*math.tau; vs.append((r*math.sin(a),-r*math.cos(a),z))
    n=seg+1
    for j in range(len(prof)-1):
        for i in range(seg): fs.append((j*n+i,j*n+i+1,(j+1)*n+i+1,(j+1)*n+i))
    me=D.meshes.new('l'); me.from_pydata(vs,[],fs); u=me.uv_layers.new(); z0,z1=uv or (prof[0][1],prof[-1][1])
    for f in me.polygons:
        f.use_smooth=True; j=f.index//seg; i=f.index%seg
        for l,(a,b) in zip(f.loop_indices,((i,j),(i+1,j),(i+1,j+1),(i,j+1))): u.data[l].uv=((a/seg*2.0+.5)%1.0001 if False else ((a/seg-.0)*2.0)%2.0/1.0 if False else (a/seg*2.0)-math.floor(i/seg*2.0), (prof[b][1]-z0)/max(1e-6,z1-z0))
    return me
def lathe(prof,m,x,y,z,seg=24,col=None,idx=0,s=1): return obj(lathe_mesh(prof,seg),m,x,y,z,col=col,idx=idx,s=s)
def cyl(a,b,r,m,seg=16):
    a,b=Vector(a),Vector(b); d=b-a; me=lathe_mesh([(0,0),(r,0),(r,d.length),(0,d.length)],seg); o=obj(me,m); o.matrix_world=Matrix.Translation(a)@d.to_track_quat('Z','Y').to_matrix().to_4x4(); return o
def plane(x0,z0,x1,z1,y,m,idx=0): # picture facing the viewer
    me=D.meshes.new('p'); me.from_pydata([(x0,y,z0),(x1,y,z0),(x1,y,z1),(x0,y,z1)],[],[(0,1,2,3)]); u=me.uv_layers.new()
    for i,c in enumerate(((0,0),(1,0),(1,1),(0,1))): u.data[i].uv=c
    return obj(me,m,idx=idx)
def model(slug):
    if slug in COLS: return COLS[slug]
    before=set(D.objects); bpy.ops.import_scene.gltf(filepath=PH+slug+'/'+slug+'.gltf'); new=[o for o in D.objects if o not in before]; c=D.collections.new(slug); bpy.context.view_layer.update(); lo=Vector((9e9,)*3); hi=-lo
    for o in new:
        if o.type=='MESH':
            for v in o.bound_box: p=o.matrix_world@Vector(v); lo=Vector(map(min,lo,p)); hi=Vector(map(max,hi,p))
    for o in new:
        for k in list(o.users_collection): k.objects.unlink(o)
        c.objects.link(o)
    c.instance_offset=((lo.x+hi.x)/2,(lo.y+hi.y)/2,lo.z); COLS[slug]=(c,hi-lo); return COLS[slug]
def P(slug,x,y,z=0,r=0,s=1,h=None):
    c,d=model(slug); s=h/d.z if h else s; o=link(D.objects.new(slug,None)); o.instance_type='COLLECTION'; o.instance_collection=c; o.location=(x,y,z); o.rotation_euler=(0,0,math.radians(r)); o.scale=(s,)*3; return o
def hang(slug,x,y,top,r=0,s=1): c,d=model(slug); return P(slug,x,y,top-d.z*s,r,s)
def one(slug,part,x,y,z=0,r=0,s=1):
    """a single object out of a set"""
    c,_=model(slug); ms=[o for o in c.objects if o.type=='MESH']; src=ms[part%len(ms)]; o=link(D.objects.new('i',src.data)); bb=[src.matrix_world.to_3x3()@Vector(v) for v in src.bound_box]; lo=Vector([min(b[i] for b in bb) for i in range(3)]); hi=Vector([max(b[i] for b in bb) for i in range(3)]); o.matrix_world=Matrix.Translation((x,y,z))@Matrix.Rotation(math.radians(r),4,'Z')@Matrix.Scale(s,4)@Matrix.Translation((-(lo.x+hi.x)/2,-(lo.y+hi.y)/2,-lo.z))@src.matrix_world.to_3x3().to_4x4(); return o
def light(x,y,z,w,d,power,col=(1,.93,.84),down=True,rot=None):
    l=D.lights.new('a','AREA'); l.shape='RECTANGLE'; l.size=w; l.size_y=d; l.energy=power; l.color=col; o=link(D.objects.new('a',l)); o.location=(x,y,z)
    if rot: o.rotation_euler=tuple(map(math.radians,rot))
    return o
def spot(x,y,z,tx,ty,tz,power,col=(1,.85,.65),ang=50,size=.04):
    l=D.lights.new('s','SPOT'); l.energy=power; l.color=col; l.spot_size=math.radians(ang); l.spot_blend=.6; l.shadow_soft_size=size; o=link(D.objects.new('s',l)); o.location=(x,y,z); o.rotation_euler=(Vector((tx,ty,tz))-Vector((x,y,z))).to_track_quat('-Z','Y').to_euler(); return o
def panels(R,nx,ny,power,col=(1,.97,.92),w=.6,d=.6,e=6):
    for i in range(nx):
        for j in range(ny): x=-R[0]/2+R[0]*(i+.5)/nx; y=.6+(R[2]-.8)*(j+.5)/ny; box(x-w/2,y-d/2,R[1]-.015,x+w/2,y+d/2,R[1]-.004,mat(col,.5,emit=e),0); light(x,y,R[1]-.03,w,d,power,col)
def tube(x0,y0,z0,x1,y1,z1,col,e=14,r=.008): cyl((x0,y0,z0),(x1,y1,z1),r,mat(col,.4,emit=e),8)
def shell(R,floor,wall,ceil,back=None,left=None,skirt=mat):
    W,H,Dp=R; w=W/2; e=.1; box(-w-e,-.0,-e,w+e,Dp+e,0,floor,0); box(-w-e,0,H,w+e,Dp+e,H+e,ceil,0); box(-w-e,0,0,-w,Dp,H,left or wall,0); box(w,0,0,w+e,Dp,H,wall,0); box(-w-e,Dp,0,w+e,Dp+e,H,back or wall,0)
def skirting(R,m,h=.1,t=.015): W,H,Dp=R; w=W/2; box(-w,Dp-t,0,w,Dp,h,m,.003); box(-w,0,0,-w+t,Dp,h,m,.003); box(w-t,0,0,w,Dp,h,m,.003)
def tileceil(R): # suspended ceiling: tiles in a metal grid
    W,H,Dp=R; g=mat((.55,.55,.55),.4,.3); x=-W/2
    while x<W/2: box(x-.012,0,H-.006,x+.012,Dp,H+.01,g,0); x+=.6
    y=0
    while y<Dp: box(-W/2,y-.012,H-.006,W/2,y+.012,H+.01,g,0); y+=.6
# ---------------------------------------------------------------- goods
def goods_mesh(k):
    if k in MESH: return MESH[k]
    lab=atlas('labels.png',8,8)
    if k[0]=='box':
        _,w,d,h=k; o=box(-w/2,-d/2,0,w/2,d/2,h,lab,.003); me=o.data; me.transform(Matrix.Translation((0,0,h/2))); D.objects.remove(o)
    elif k[0]=='can': _,r,h=k; me=lathe_mesh([(0,.002),(r*.9,.0),(r,.006),(r,h-.008),(r*.9,h-.002),(r*.86,h-.005),(0,h-.005)],20,(.006,h-.008)); me.materials.append(lab); me.materials.append(mat((.75,.75,.76),.25,1)); [setattr(p,'material_index',0 if p.index//20==2 else 1) for p in me.polygons]
    elif k[0]=='bottle': _,r,h=k; me=lathe_mesh([(0,0),(r*.9,0),(r,.01),(r,h*.18),(r,h*.55),(r,h*.62),(r*.75,h*.74),(r*.32,h*.84),(r*.3,h*.9),(r*.36,h*.9),(r*.36,h),(0,h)],20,(h*.18,h*.55)); me.materials.append(lab); me.materials.append(tinted(.12,sheen=0)); me.materials.append(mat((.8,.8,.82),.4)); [setattr(p,'material_index',0 if p.index//20==3 else 2 if p.index//20>=8 else 1) for p in me.polygons]
    elif k[0]=='jar': _,r,h=k; me=lathe_mesh([(0,0),(r*.94,0),(r,.01),(r,h*.15),(r,h*.62),(r,h*.72),(r*.85,h*.8),(r*.85,h*.82),(r*.92,h*.82),(r*.92,h),(0,h)],20,(h*.15,h*.62)); me.materials.append(lab); me.materials.append(tinted(.1,sheen=0)); me.materials.append(mat((.7,.55,.2),.3,1)); [setattr(p,'material_index',0 if p.index//20==3 else 2 if p.index//20>=7 else 1) for p in me.polygons]
    else: # bag
        _,w,h=k; n=12; vs=[];fs=[];R=random.Random(4)
        for s in (-1,1):
            for j in range(n+1):
                for i in range(n+1): u,v=i/n*2-1,j/n*2-1; t=max(0,(1-u**4)*(1-v**6))**.6; vs.append((u*w/2*(1-.06*(1-v*v)),s*(t*w*.17+.001)+(R.random()-.5)*.006*t,(v+1)/2*h))
        N=n+1
        for s in (0,1):
            for j in range(n):
                for i in range(n): a=s*N*N+j*N+i; f=(a,a+1,a+N+1,a+N); fs.append(f if s==0 else f[::-1])
        me=D.meshes.new('bag'); me.from_pydata(vs,[],fs); u=me.uv_layers.new()
        for f in me.polygons:
            f.use_smooth=True
            for l in f.loop_indices: v=me.vertices[me.loops[l].vertex_index].co; u.data[l].uv=(v.x/w+.5,v.z/h)
        me.materials.append(lab)
    MESH[k]=me; return me
KIND={'grocery':[('box',.16,.06,.23),('box',.11,.07,.17),('can',.037,.11),('can',.05,.075),('bottle',.035,.24),('jar',.04,.13),('bag',.17,.23),('bag',.13,.19),('box',.2,.08,.13)],'drinks':[('bottle',.034,.23),('can',.033,.12),('bottle',.044,.3),('can',.033,.115)],'pharma':[('box',.07,.03,.11),('box',.1,.04,.07),('box',.05,.05,.13),('bottle',.025,.13),('jar',.03,.09),('box',.12,.05,.09)],'clean':[('bottle',.045,.27),('box',.17,.09,.24),('bottle',.05,.3),('bag',.2,.26),('jar',.05,.14)],'parts':[('box',.13,.1,.1),('box',.2,.13,.12),('can',.045,.18),('bottle',.05,.24),('box',.1,.1,.17)],'snack':[('bag',.17,.23),('bag',.14,.2),('box',.16,.05,.12),('bag',.12,.18)]}
def stock(x0,x1,y,z,h,kind='grocery',depth=2,full=.96):
    """one shelf of facings from x0 to x1, fronts at y"""
    x=x0+.01; L=[k for k in KIND[kind] if k[-1]<h-.02] or [KIND[kind][-1]]
    while x<x1-.06:
        k=rnd.choice(L); w=k[1] if k[0] in('box','bag') else k[1]*2; dp=k[2] if k[0]=='box' else w*.4 if k[0]=='bag' else w; n=rnd.randint(2,6); idx=rnd.randrange(64); col=rnd.choice([(.5,.2,.03),(.7,.65,.55),(.05,.25,.08),(.6,.05,.04),(.75,.55,.1),(.8,.85,.9),(.12,.05,.02)]); g=w*1.06+.004
        for i in range(n):
            if x+w>x1: break
            for j in range(depth):
                if rnd.random()<full-(.25 if j==0 and rnd.random()<.12 else 0): obj(goods_mesh(k),None,x+w/2+(rnd.random()-.5)*.004,y+dp/2+j*(dp+.006)+rnd.random()*.008,z,r=(rnd.random()-.5)*7,idx=idx,col=col)
            x+=g
        x+=.012
def shelf(x0,x1,y,dp,levels,kind='grocery',m=None,back=None,tags=True,led=None,depth=2,r=None):
    m=m or mat((.72,.72,.72),.35,.2); H=levels[-1]
    for x in (x0,x1): box(x-.012,y,0,x+.012,y+dp,H+.03,m)
    if back: box(x0,y+dp-.012,0,x1,y+dp,H,back,0)
    n=max(1,round((x1-x0)/1.0))
    for i in range(1,n): X=x0+(x1-x0)*i/n; box(X-.008,y+dp*.1,0,X+.008,y+dp,H,m,0)
    for a,b in zip(levels,levels[1:]):
        box(x0,y,a-.02,x1,y+dp,a,m,.002)
        if tags:
            box(x0,y-.006,a-.035,x1,y,a+.0,mat((.75,.05,.04) if kind=='snack' else (.82,.82,.8),.4),0); x=x0+.05
            while x<x1-.08: box(x,y-.008,a-.032,x+.055,y-.005,a-.004,mat((.95,.93,.7) if rnd.random()<.8 else (.9,.75,.05),.5),0); x+=.1+rnd.random()*.14
        if led: tube(x0+.02,y+.012,b-.03,x1-.02,y+.012,b-.03,led,18,.005)
        if kind: stock(x0+.02,x1-.02,y+.02,a,b-a-.02,kind,depth)
    box(x0,y,H,x1,y+dp,H+.02,m,.002)
def side(fn,x,y0,y1,right,*a,**k):
    """build along y on a side wall: fn is called in a frame whose +x runs along the wall, then turned"""
    before=set(D.objects); fn(0,y1-y0,0,*a,**k); bpy.context.view_layer.update(); M=Matrix.Translation((x,y1 if right else y0,0))@Matrix.Rotation(math.radians(-90 if right else 90),4,'Z')
    for o in set(D.objects)-before:
        if o.parent is None: o.matrix_world=M@o.matrix_world
def books(x0,x1,y,z,h):
    x=x0; me=MESH.get('book')
    if not me: o=box(-.5,-.5,0,.5,.5,1,atlas('books.png',32,2,.5),0); me=o.data; me.transform(Matrix.Translation((0,0,.5))); D.objects.remove(o); MESH['book']=me
    while x<x1-.05:
        w=.018+rnd.random()*.035; t=min(h-.03,.17+rnd.random()*.12); lean=0
        if rnd.random()<.05: x+=.03+rnd.random()*.06; continue
        o=obj(me,None,x+w/2,y+.09,z,s=(w*.96,.16,t),idx=rnd.randrange(32)); x+=w
def garment(col,L=.75,w=.44,sleeve=.55,slug='cotton_jersey'):
    k=('g',round(L,2),w,sleeve,rnd.randrange(4))
    if k not in MESH:
        R=random.Random(str(k)); n=48; rows=22; vs=[]; fs=[]; ph=[R.random()*6 for _ in range(4)]
        for j in range(rows+1):
            v=j/rows; z=-v*L; a=(.065+(w/2-.065)*min(1,v/.09)**.8) if v<.09 else w/2*(1-.08*math.sin((v-.09)*3))+(.05*v if L>.9 else 0); b=.035+.045*min(1,v*6)
            for i in range(n): t=i/n*math.tau; f=1+.16*min(1,v*2.2)*(math.sin(7*t+ph[0]+v*1.5)+.6*math.sin(13*t+ph[1]-v*2)); vs.append((a*math.cos(t)*(1+.02*math.sin(9*t+ph[2])),b*math.sin(t)*f,z-(.05*abs(math.cos(t)) if v<.1 else .05)*(1 if v>.01 else .6)))
        for j in range(rows):
            for i in range(n): p=j*n+i; q=j*n+(i+1)%n; fs.append((p,p+n,q+n,q))
        if sleeve:
            for sd in (-1,1):
                o=len(vs); m2=14
                for j in range(13):
                    v=j/12; cx=sd*(w/2-.035+.055*min(1,v*3)); 
                    for i in range(m2): t=i/m2*math.tau; r=(.055-.018*v)*(1+.10*math.sin(3*t+v*14+ph[3])); vs.append((cx+r*.8*math.cos(t),r*math.sin(t),-.06-v*sleeve))
                for j in range(12):
                    for i in range(m2): p=o+j*m2+i; q=o+j*m2+(i+1)%m2; fs.append((p,p+m2,q+m2,q))
        me=D.meshes.new('g'); me.from_pydata(vs,[],fs); [setattr(f,'use_smooth',True) for f in me.polygons]; MESH[k]=me
    return MESH[k],tinted(.85,slug,.35),col
CLOTH=[(.02,.02,.022),(.62,.6,.55),(.05,.07,.16),(.28,.05,.05),(.35,.27,.17),(.12,.2,.17),(.7,.68,.66),(.2,.2,.21),(.45,.16,.05),(.33,.36,.42),(.5,.32,.35)]
def rail(x0,x1,y,z,pal=None,L=(.6,.8),sleeve=.55,stand=True,slug='cotton_jersey'):
    m=mat((.55,.5,.42),.25,1) ; cyl((x0,y,z),(x1,y,z),.013,m)
    if stand:
        for x in (x0,x1): cyl((x,y,0),(x,y,z),.013,m); cyl((x,y-.25,.02),(x,y+.25,.02),.013,m)
    x=x0+.06
    while x<x1-.05:
        c=rnd.choice(pal or CLOTH); l=rnd.uniform(*L); n=rnd.randint(3,7)
        for i in range(n):
            if x>x1-.05: break
            me,mt,c=garment(c,round(l*20)/20,sleeve=sleeve,slug=slug); o=obj(me,mt,x,y,z-.09,r=90+rnd.uniform(-9,9),col=[q*rnd.uniform(.9,1.1) for q in c]); cyl((x,y,z-.09),(x,y,z+.005),.002,m,6); x+=rnd.uniform(.035,.055)
        x+=.03
def stack(x,y,z,n,pal=None,w=.26,d=.3,t=.028):
    for i in range(n):
        c=rnd.choice(pal or CLOTH); a=rnd.uniform(-.008,.008); o=box(x-w/2+a,y-d/2,z+i*t,x+w/2+a,y+d/2,z+(i+1)*t-.002,tinted(.9,'cotton_jersey',.3),.011,col=c)
def person(name,x,y,z=0,r=0):
    if not D.meshes.get(name):
        with D.libraries.load(IM+'people.blend') as (a,b): b.objects=[name]
    src=D.objects[name]; o=link(D.objects.new('p',src.data)); o.location=(x,y,z); o.rotation_euler=(0,0,math.radians(r)); return o
def screen(x0,z0,x1,z1,y,idx,e=2.2,frame=.012,dp=.035,name='boards.png',nx=4,ny=4): box(x0-frame,y,z0-frame,x1+frame,y+dp,z1+frame,mat((.012,.012,.014),.25),.004); plane(x0,z0,x1,z1,y-.002,atlas(name,nx,ny,.12,e),idx)
def frame(x,z,w,h,y,idx=0,wood=(.03,.025,.02)): box(x-w/2-.03,y,z-h/2-.03,x+w/2+.03,y+.03,z+h/2+.03,mat(wood,.4),.004); plane(x-w/2,z-h/2,x+w/2,z+h/2,y-.002,atlas('art.png',4,4,.35,0,.2),idx%16)

def onside(sd,fn,L,d,y0,W=6.0):
    """run fn in a frame along a side wall: x from 0 to L, y=0 at the front, the wall at y=d"""
    before=set(D.objects); fn(); bpy.context.view_layer.update(); M=Matrix.Translation((sd*(W/2-d),y0 if sd<0 else y0+L,0))@Matrix.Rotation(math.radians(90 if sd<0 else -90),4,'Z')
    for o in set(D.objects)-before:
        if o.parent is None and not any(o.name in c[0].objects for c in COLS.values()): o.matrix_world=M@o.matrix_world
def fridge(x0,x1,y,dp=.62,H=2.0,kind='drinks',col=(.03,.03,.035),sign=(.1,.6,1)):
    b=mat(col,.3,.3); t=.05; box(x0,y,0,x0+t,y+dp,H,b); box(x1-t,y,0,x1,y+dp,H,b); box(x0,y+dp-t,0,x1,y+dp,H,mat((.8,.82,.83),.4)); box(x0,y,0,x1,y+dp,.16,b); box(x0,y-.01,H-.26,x1,y+dp,H,b); box(x0+.04,y-.016,H-.22,x1-.04,y-.01,H-.05,mat(sign,.4,emit=5),0); lv=[.18,.5,.82,1.14,1.46]; w=mat((.8,.82,.83),.3)
    for a,c in zip(lv,lv[1:]+[H-.27]): box(x0+t,y+.05,a-.014,x1-t,y+dp-t,a,w,0); stock(x0+t,x1-t,y+.08,a,c-a-.01,kind,2)
    n=max(1,round((x1-x0)/.68)); w1=(x1-x0)/n
    for i in range(n):
        X=x0+i*w1; [box(a,y-.02,.16,a+.03,y,H-.27,b) for a in (X+.004,X+w1-.034)]; GLASS.append(box(X+.03,y-.012,.17,X+w1-.03,y-.008,H-.28,glass(),0)); cyl((X+w1-.08,y-.05,.8),(X+w1-.08,y-.05,1.3),.011,mat((.7,.7,.72),.2,1),8)
        for a in (X+.045,X+w1-.045): tube(a,y+.03,.2,a,y+.03,H-.3,(.85,.94,1),16,.006)
def door(x,y,c=(.2,.13,.09),w=.85,h=2.08): m=mat(c,.4); f=mat((.7,.68,.65),.4); box(x-w/2-.06,y-.02,0,x+w/2+.06,y+.03,h+.06,f,.004); box(x-w/2,y-.045,.01,x+w/2,y-.01,h,m,.004); [box(x-w/2+.12,y-.052,a,x+w/2-.12,y-.044,b,m,.003) for a,b in ((.15,.9),(1.05,1.95))]; cyl((x+w/2-.09,y-.1,1.0),(x+w/2-.2,y-.1,1.0),.01,mat((.7,.6,.4),.2,1),10); cyl((x+w/2-.09,y-.045,1.0),(x+w/2-.09,y-.1,1.0),.012,mat((.7,.6,.4),.2,1),10)
def split(x,y,z): w=mat((.8,.8,.79),.35); box(x-.45,y-.2,z,x+.45,y,z+.28,w,.03); box(x-.41,y-.205,z+.015,x+.41,y-.16,z+.05,mat((.06,.06,.065),.5),.004); box(x+.3,y-.203,z+.12,x+.36,y-.199,z+.135,mat((.2,1,.5),.4,emit=4),0)
def sconce(x,y,z,col=(1,.75,.45),p=14): cyl((x,y,z),(x,y-.08,z),.03,mat((.5,.38,.2),.3,1),12); o=lathe([(.05,0),(.09,.14),(.085,.14),(.045,.0)],mat(col,.8,emit=5),x,y-.12,z,20); light(x,y-.2,z+.05,.12,.12,p,col,rot=(-90,0,0))
def fittings_(R,sd=1,cam=True):
    W,H,Dp=R; mt=mat((.7,.7,.7),.4); box(-.12,Dp-1.2,H-.02,.12,Dp-.96,H-.004,mat((.75,.75,.75),.5),.003); lathe([(0,0),(.05,.0),(.06,.03),(0,.03)],mt,.8,1.0,H-.03,18); lathe([(0,0),(.05,.0),(.06,.03),(0,.03)],mt,-.9,Dp-1.0,H-.03,18)
    if cam: P('security_camera_02',W/2-.25,Dp-.3,H-.4,-140,.8)
