# blender-python: prep_car.py <src-dir> <out-dir> <name>
# Turns a downloaded car into a game vehicle: +Y forward, metres, origin between the axles on the ground, wheels/door/steering
# wheel/wipers as separate nodes, brand lettering removed, unified material names and baked per-vertex ambient occlusion.
import bpy, sys, math, mathutils, numpy as np, logging
from mathutils.bvhtree import BVHTree
logging.disable(50); src, out, name = sys.argv[-3:]
CARS = {
 'sedan': dict(f='4e261bd2d93a438ebdabf8cc6b41cf58', rot=-90, scale=1.0, wheels=['mmGroup114','mmGroup115','mmGroup119','mmGroup12[3478]','mmGroup13[237]','mmGroup14[126]','mmGroup086','mmGroup074','mmGroup168','mmGroup169','mmGroup17[0-2]','mmGroup19[0-9]','mmGroup20[0-3]','mmGroup21[1-7]'],
   kill=['mmGroup72','mmGroup73','mmGroup89','mmGroup75','mmGroup156'], killbox=[],
   obj={'mmGroup1':'chrome','mmGroup8':'mesh','mmGroup71':'plate','mmGroup(5|112|7[6-9]|88|15[45]|159|167)':'paint','Tube01[67]':'paint','default':'paint','069':'paint','mmGroup9[0-7]':'glass','mmGroup1(10|73)':'lens','mmGroup16[24]':'headlight','mmGroup156':'chrome','mmGroup8[234]':'lampinner','mmGroup(8[57]|166)':'tail','taillight_(7|009)':'tail','taillight_(8|010)':'chrome','mmGroup80':'plastic','mmGroup15[0-3]':'black','mmGroup98':'dash','mmGroup99':'gloss','mmGroup100':'steer','mmGroup101':'dash','mmGroup102':'dash','mmGroup10[34]':'doorcard','mmGroup105':'carpet','mmGroup106':'gauge','mmGroup107':'headliner','mmGroup10[89]':'leather','6':'under','067':'under','068':'under','mmGroup(7|9|001|11|1[2-7]|3|4)$':'black'},
   default='plastic', wheelmat={'028089177':'tyre','wheel':'rim'}, cabin=['mmGroup98','mmGroup99','mmGroup10[1-9]'], steer=['mmGroup100'], door=['mmGroup155','mmGroup152','mmGroup96','mmGroup77'], doorsplit=['mmGroup104'], wipers=['mmGroup80']),
 'saloon': dict(f='55aa80115ee04aa79c802f3baf454326', rot=180, scale=.93, wheelsplit=['front right','rear right'], kill=[], killbox=[('malibu body_malibuchrome',.86,9,-1.6,1.9,.55,.95,.10),('malibu body_malibuchrome',0,.9,-9,-2.2,.75,1.2,.13),('malibu body_malibu_black',.86,9,-1.6,1.9,.55,.95,.10),('malibu body_malibuchrome',0,.12,2.2,9,.5,.9,.3),('malibu body_malibupaint',.86,9,-1.6,1.9,.55,.95,.09),('malibu body_malibu_black',0,.13,2.1,9,.72,1.2,.24),('malibu body_malibu_black',0,.03,2.3,9,.5,.7,.2),('malibu body_malibu_black',0,.03,-9,-2.3,.85,1.0,.2),('malibu body_malibuchrome',0,.03,-9,-2.3,.85,1.0,.2)],
   mat={'malibuchrome':'chrome','malibu_blackmetal':'black','malibupaint':'paint','malibuleather':'seat','malibured':'tail','tled':'tail','malibu_rim':'rim','material':'headlight','malibuorange':'indicator','malibuglass':'glass'}, wheelmat={'chrome':'rim','black':'black','white':'rim','tyre':'tyre'}, default='black', cabinmat=['malibuleather']),
 'suv': dict(f='e0bb09118ab84fe0a0530bd0df2fd74a', rot=180, scale=1/30.2, wheelsplit=['LP Tyre'], kill=['Text002','Block 005','Blocker'], killbox=[], mat={'Car_Body':'tex_body','Ligths':'tex_lights','Car_Bottom':'tex_bottom','Glass':'glass'}, wheelmat={'Tire':'tex_wheel'}, default='black'),
 'coupe': dict(f='9363e93183274ea1bad403ea6fe3ee79', rot=180, scale=1.0, wheelsplit=['Object_3','Object_6','Object_8','Object_9','Object_24','Object_25','Object_26'], kill=[], killbox=[('Object_19',0,1.0,1.6,9,.72,.79,.04),('Object_19',0,.7,-9,-1.7,.85,.90,.04)],
   mat={'body_color_supra.001':'paint','plasticBlur':'plastic','chrome':'chrome','plasticShiny':'glass','headlightCovers':'lens','chrome.001':'headlight','chrome_StopLight':'tail','Material.002':'tail','blockers':'under','chrome_turnlight':'indicator'}, wheelmat={'rims':'rim','brakeCalipers':'caliper','rubber':'tyre','tireProtector':'tyre','metal':'disc'}, default='black'),
 'van': dict(f='5c0007c0c6ed4d298b8c80646efa09d2', rot=225, scale=.0102, wheels=['Object_(5|6|9|12|15|25|26|29|32|35|38|41|44|47|48|51|52|55|58|61)'], kill=['Object_137','Object_141','Object_140','Object_18','Object_134','Object_123','Object_90'], killbox=[],
   mat={'S_Boya':'paint','Black':'plastic','13_-_Default':'plastic','Material_326':'glass','Chrome':'chrome','Gray':'plastic','Signal':'indicator','Lights':'headlight','mirror':'chrome','Stop':'tail','10_-_Default':'indicator'}, wheelmat={'Tires':'tyre','Rims_Gray':'rim','Rims':'rim','Black':'black'}, default='plastic'),
 'limo': dict(f='bf29aca039c447ab913608e3f6818875', rot=0, scale=.93, wheelsplit=['Object_15','Object_16','Object_18','Object_19','Object_20'], kill=['Object_17','Object_2[1-7]'], killbox=[],
   mat={'Chrome':'chrome','Paint':'paint','GlossBlack':'black','material':'headlight','MatteBlack':'plastic','RearLED':'tail','LightGlass':'lens','IndicatorLED':'indicator','Mesh':'mesh','Glass':'glass','RearLightInner':'tail'}, wheelmat={'Tire':'tyre','BlackWheel':'rim','SilverWheel':'rim','BrakeDisc':'disc','Caliper':'caliper'}, default='black'),
}
import re
C = CARS[name]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'{src}/{C["f"]}.glb'); bpy.context.view_layer.update()
def hit(o, pats): b = o.name.split('_')[0] if name == 'sedan' and not o.name.startswith('taillight') else o.name; return any(re.fullmatch(p.rstrip('$') + ('' if name == 'sedan' and not p.startswith('tail') else '.*'), b) or (name != 'sedan' and re.fullmatch(p + r'(\..*|_.*)?', b)) for p in pats)
if name in ('coupe','van','limo'):
    def hit(o, pats): return any(re.fullmatch(p, o.name) for p in pats)
if name in ('saloon','suv'):
    def hit(o, pats): return any(o.name.startswith(p) for p in pats)
R = mathutils.Matrix.Rotation(math.radians(C['rot']), 4, 'Z') @ mathutils.Matrix.Scale(C['scale'], 4)
class Part: pass
parts = []
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH' or hit(o, C['kill']): continue
    me = o.data; M = R @ o.matrix_world; n = len(me.vertices); co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); A = np.array(M); co = co @ A[:3, :3].T + A[:3, 3]
    me.calc_loop_triangles(); nt = len(me.loop_triangles); lt = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', lt); vt = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', vt); mi = np.empty(nt, np.int32); me.loop_triangles.foreach_get('material_index', mi)
    cn = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', cn); N3 = np.linalg.inv(A[:3, :3]).T; cn = cn.reshape(-1, 3) @ N3.T; cn /= np.maximum(np.linalg.norm(cn, axis=1, keepdims=True), 1e-9)
    uv = np.zeros((len(me.loops), 2), np.float32); hasuv = bool(me.uv_layers)
    if hasuv: b = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', b); uv = b.reshape(-1, 2)
    flip = np.linalg.det(A[:3, :3]) < 0
    lt = lt.reshape(-1, 3); vt = vt.reshape(-1, 3)
    if flip: lt = lt[:, ::-1]; vt = vt[:, ::-1]
    for k, m in enumerate(me.materials):
        s = mi == k
        if not s.any(): continue
        p = Part(); p.o = o; p.name = o.name; p.mat = m.name if m else '-'; p.img = m; p.P = co[vt[s]]; p.N = cn[lt[s]]; p.UV = uv[lt[s]]; parts.append(p)
# wheel centres → origin
wheel = [p for p in parts if hit(p.o, C.get('wheels', []) + C.get('wheelsplit', []))]
allw = np.concatenate([p.P.reshape(-1, 3) for p in wheel]); lo, hi = allw.min(0), allw.max(0)
cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2; off = np.array([cx, cy, lo[2]]); 
for p in parts: p.P = p.P - off
def comps(P):
    q = np.round(P.reshape(-1, 3) * 20000).astype(np.int64); _, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.reshape(-1, 3); par = np.arange(inv.max() + 1)
    lab = par.copy()
    for _ in range(200):
        m = lab[inv].min(1); new = lab.copy(); np.minimum.at(new, inv.ravel(), np.repeat(m, 3)); new = new[new]
        if (new == lab).all(): break
        lab = new
    return lab[inv[:, 0]]
for (pre, x0, x1, y0, y1, z0, z1, mx) in C['killbox']:
    for p in parts:
        if not p.name.startswith(pre) or not len(p.P): continue
        l = comps(p.P); keep = np.ones(len(p.P), bool)
        for u in np.unique(l):
            s = l == u; q = p.P[s].reshape(-1, 3); a, b = q.min(0), q.max(0); c = (a + b) / 2
            if x0 <= abs(c[0]) <= x1 and y0 <= c[1] <= y1 and z0 <= c[2] <= z1 and (b - a).max() <= mx: keep &= ~s
        print('kill', pre, (~keep).sum()); p.P, p.N, p.UV = p.P[keep], p.N[keep], p.UV[keep]
G = {}
def put(node, mat, P, N, UV, src): G.setdefault(node, []).append((mat, P, N, UV, src))
def matname(p, w):
    if w:
        for k, v in C['wheelmat'].items():
            if k in p.mat or k in p.name: return v
    for k, v in C.get('obj', {}).items():
        if hit(p.o, [k]): return v
    for k, v in C.get('mat', {}).items():
        if p.mat == k: return v
    return C['default']
W = {}
for p in parts:
    if not len(p.P): continue
    w = p in wheel; m = matname(p, w); c = p.P.mean(1)
    if w:
        for sx in (0, 1):
            for sy in (0, 1):
                s = ((c[:, 0] > 0) == bool(sx)) & ((c[:, 1] > 0) == bool(sy))
                if s.any(): put('wheel_' + ('f' if sy else 'r') + ('r' if sx else 'l'), m, p.P[s], p.N[s], p.UV[s], p.img)
    elif hit(p.o, C.get('steer', [])): put('steer', m, p.P, p.N, p.UV, p.img)
    elif hit(p.o, C.get('door', [])): put('door', m, p.P, p.N, p.UV, p.img)
    elif hit(p.o, C.get('doorsplit', [])): s = c[:, 0] < 0; put('door', m, p.P[s], p.N[s], p.UV[s], p.img); put('cabin', m, p.P[~s], p.N[~s], p.UV[~s], p.img)
    elif hit(p.o, C.get('cabin', [])) or p.mat in C.get('cabinmat', []): put('cabin', m, p.P, p.N, p.UV, p.img)
    elif hit(p.o, C.get('wipers', [])):
        l = comps(p.P)
        s = c[:, 0] < (c[:, 0].min() + c[:, 0].max()) / 2; put('wiper_l', m, p.P[s], p.N[s], p.UV[s], p.img); put('wiper_r', m, p.P[~s], p.N[~s], p.UV[~s], p.img)
    else: put('body', m, p.P, p.N, p.UV, p.img)
# ambient occlusion
occ = [x for n, L in G.items() for x in L if x[0] not in ('glass', 'lens')]; T = np.concatenate([x[1] for x in occ]); q = np.round(T.reshape(-1, 3) * 5000).astype(np.int64); uq, inv = np.unique(q, axis=0, return_inverse=True); tv = (uq / 5000.0).tolist(); tris = inv.reshape(-1, 3); ok = (tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2]); bvh = BVHTree.FromPolygons(tv, tris[ok].tolist())
rng = np.random.default_rng(1); RAYS = 40; i = np.arange(RAYS) + .5; z = np.sqrt(1 - i / RAYS); r = np.sqrt(i / RAYS); a = i * 2.39996; hemi = np.stack([r * np.cos(a), r * np.sin(a), z], 1)
def bake(P, N):
    p = P.reshape(-1, 3); n = N.reshape(-1, 3); key = np.concatenate([np.round(p * 400), np.round(n * 4)], 1).astype(np.int32); u, idx, iv = np.unique(key, axis=0, return_index=True, return_inverse=True); iv = iv.ravel(); r = np.ones(len(u), np.float32)
    for k, j in enumerate(idx):
        nn = n[j]; t = np.array([0, 0, 1.0]) if abs(nn[2]) < .9 else np.array([1.0, 0, 0]); t = np.cross(t, nn); t /= np.linalg.norm(t); b = np.cross(nn, t); D = hemi[:, :1] * t + hemi[:, 1:2] * b + hemi[:, 2:] * nn; o = p[j] + nn * .006; v = 0.0
        for d in D:
            h = bvh.ray_cast(o, d, 2.2)
            if h[0] is None: v += 1.0 if d[2] > -.05 else (.45 if o[2] + d[2] * 9 < 0 else 1.0)
        r[k] = v / RAYS
    return np.sqrt(r[iv]).reshape(-1, 3)
UVM = {'leather', 'dash', 'doorcard', 'carpet', 'headliner', 'steer', 'seat', 'plastic', 'tyre', 'gloss', 'gauge', 'plate', 'under'}
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
mats = {}
def material(n, img):
    if n in mats: return mats[n]
    if n.startswith('tex_'): m = img.copy(); m.name = n
    else: m = bpy.data.materials.new(n); m.use_nodes = True
    mats[n] = m; return m
def center(L): q = np.concatenate([x[1].reshape(-1, 3) for x in L]); return (q.min(0) + q.max(0)) / 2, q.min(0), q.max(0)
for k in list(G):  # drop exact duplicate triangles
    seen = set(); L2 = []
    for (m, p, n, uv, img) in G[k]:
        key = np.round(p.mean(1) * 4000).astype(np.int64); keep = np.ones(len(p), bool)
        for j, t in enumerate(map(tuple, key)):
            if t in seen: keep[j] = False
            else: seen.add(t)
        if keep.any(): L2.append((m, p[keep], n[keep], uv[keep], img))
    G[k] = L2
fronts = {k: center(G.pop(k))[0] for k in ('wheel_fl', 'wheel_fr')}
for node, L in G.items():
    c, lo, hi = center(L); org = np.zeros(3)
    if node.startswith('wheel') or node == 'steer': org = c
    if node == 'door': org = np.array([lo[0] + .06, hi[1] - .22, 0.6])
    if node.startswith('wiper'): org = np.array([lo[0] if node == 'wiper_x' else hi[0], c[1], lo[2]])
    P = np.concatenate([x[1] for x in L]).reshape(-1, 3); N = np.concatenate([x[2] for x in L]).reshape(-1, 3); UV = []; mi = []; names = []; AO = []
    for (m, p, n, uv, img) in L:
        if m not in names: names.append(m); material(m, img)
        mi.append(np.full(len(p), names.index(m))); AO.append(bake(p, n) if m not in ('glass', 'lens') else np.ones((len(p), 3), np.float32))
        if m in UVM:
            fn = np.abs(n.mean(1)); ax = fn.argmax(1); uv = np.empty((len(p), 3, 2), np.float32); A = p
            for k, (i1, i2) in enumerate(((1, 2), (0, 2), (0, 1))): s = ax == k; uv[s] = A[s][:, :, [i1, i2]]
        UV.append(uv)
    me = bpy.data.meshes.new(node); nt = len(P) // 3; me.from_pydata((P - org).tolist(), [], np.arange(len(P)).reshape(-1, 3).tolist()); [me.materials.append(mats[x]) for x in names]; me.polygons.foreach_set('material_index', np.concatenate(mi).astype(np.int32)); me.polygons.foreach_set('use_smooth', np.ones(nt, bool))
    ul = me.uv_layers.new(name='UVMap'); ul.data.foreach_set('uv', np.concatenate(UV).astype(np.float32).ravel()); ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); ao = np.concatenate(AO).ravel(); ca.data.foreach_set('color', np.stack([ao, ao, ao, np.ones_like(ao)], 1).astype(np.float32).ravel()); me.normals_split_custom_set(N.tolist())
    o = bpy.data.objects.new(node, me); bpy.context.scene.collection.objects.link(o); o.location = org; print('NODE', node, nt, names, 'org', np.round(org, 3), 'min', np.round(lo, 2), 'max', np.round(hi, 2))
for k, c in fronts.items():
    r = bpy.data.objects['wheel_r' + k[-1]]; o = bpy.data.objects.new(k, r.data); bpy.context.scene.collection.objects.link(o); o.location = (r.location.x, c[1], r.location.z)
bpy.context.view_layer.update(); bpy.ops.export_scene.gltf(filepath=f'{out}/{name}.glb', export_format='GLB', export_normals=True, export_texcoords=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_animations=False, export_yup=True); print('DONE')

# ---- traffic version: welded + decimated body, dark glass, no cabin -------------------------------------------------
if name != 'suv':
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    B = {'body': [], 'wheel_rl': G['wheel_rl'], 'wheel_rr': G['wheel_rr']}
    for k in ('body', 'door'): B['body'] += G.get(k, [])
    cen = {}
    for node, L in B.items():
        c, lo, hi = center(L); org = c if node.startswith('wheel') else np.zeros(3); cen[node] = org; by = {}
        cover = node == 'body' and any(x[0] == 'lens' for x in L)
        for x in L:
            m, P, N, UV, src = x
            if node == 'body' and cover and m in ('headlight', 'lampinner'): continue
            if node == 'body' and m == 'lens': # clear covers carry the traced lamp interior: white in front, red behind
                f = P.mean(1)[:, 1] > 0
                for k, q in (('headlight', f), ('tail', ~f)):
                    if q.any(): by.setdefault(k, []).append((k, P[q], N[q], UV[q], src))
                continue
            by.setdefault('black' if m in ('mesh', 'plastic') and node == 'body' else m, []).append(x)
        if node == 'body': by.pop('under', None) if name == 'coupe' else None
        W8 = {'paint': 2.2, 'glass': 1.5, 'tyre': .5, 'chrome': .7, 'black': .6}; tot = sum(sum(len(x[1]) for x in l) * W8.get(m, 1) for m, l in by.items()); budget = 40000 if node == 'body' else 4200; objs = []
        for m, l in by.items():
            P = np.concatenate([x[1] for x in l]).reshape(-1, 3) - org; n = len(P) // 3; q = np.round(P * 5000).astype(np.int64); u, idx, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); F = inv.reshape(-1, 3); F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
            me = bpy.data.meshes.new(m); me.from_pydata(P[idx].tolist(), [], F.tolist()); me.validate(); me.materials.append(mats.get(m) or material(m, None)); o = bpy.data.objects.new(m, me); bpy.context.scene.collection.objects.link(o)
            r = min(1, max(400, budget * n * W8.get(m, 1) / tot) / max(len(F), 1))
            if r < 1: d = o.modifiers.new('d', 'DECIMATE'); d.ratio = r; d.use_collapse_triangulate = True
            objs.append(o)
        bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); PP = []; NN = []; MI = []; names = []
        for o in objs:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.set_sharp_from_angle(angle=math.radians(32)); me.calc_loop_triangles(); k = len(me.loop_triangles)
            vt = np.empty(k * 3, np.int32); me.loop_triangles.foreach_get('vertices', vt); lt = np.empty(k * 3, np.int32); me.loop_triangles.foreach_get('loops', lt); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); cn = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', cn)
            PP.append(co.reshape(-1, 3)[vt]); NN.append(cn.reshape(-1, 3)[lt]); names.append(o.name.split('.')[0]); MI.append(np.full(k, len(names) - 1)); bpy.data.objects.remove(o)
        P = np.concatenate(PP); N = np.concatenate(NN); ao = bake((P + org).reshape(-1, 3, 3), N.reshape(-1, 3, 3)).ravel(); me = bpy.data.meshes.new(node + '_lo'); me.from_pydata(P.tolist(), [], np.arange(len(P)).reshape(-1, 3).tolist()); [me.materials.append(mats.get(x) or material(x, None)) for x in names]; me.polygons.foreach_set('material_index', np.concatenate(MI).astype(np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(P) // 3, bool))
        ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', np.stack([ao, ao, ao, np.ones_like(ao)], 1).astype(np.float32).ravel()); me.normals_split_custom_set(N.tolist()); o = bpy.data.objects.new(node, me); bpy.context.scene.collection.objects.link(o); o.location = org; print('LO', node, len(P) // 3, names)
    for k, c in fronts.items():
        r = bpy.data.objects['wheel_r' + k[-1]]; o = bpy.data.objects.new(k, r.data); bpy.context.scene.collection.objects.link(o); o.location = (r.location.x, c[1], r.location.z)
    bpy.context.view_layer.update(); bpy.ops.export_scene.gltf(filepath=f'{out}/{name}_lo.glb', export_format='GLB', export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_animations=False, export_yup=True); print('LODONE')
