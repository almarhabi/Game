import * as THREE from 'three';

type V3 = [number, number, number];
interface Buf { pos: number[]; nor: number[]; uv: number[]; col: number[]; a: number[]; b: number[]; idx: number[]; n: number }
const mk = (): Buf => ({ pos: [], nor: [], uv: [], col: [], a: [], b: [], idx: [], n: 0 });

/** Accumulates static city geometry into one buffer per (chunk, material). uv are metres; vertex colour is a tint. */
export class Mesher {
  bufs = new Map<string, Buf>(); chunk = 96; tint: V3 = [1, 1, 1]; private ox = 0; private oy = 0; private oz = 0; private c = 1; private s = 0; tag = '';
  /** Local frame: origin + quarter turns about y. Local +z is "outwards". */
  frame(x: number, y: number, z: number, quarter = 0) { this.ox = x; this.oy = y; this.oz = z; const q = ((quarter % 4) + 4) % 4; this.c = [1, 0, -1, 0][q]; this.s = [0, 1, 0, -1][q]; return this; }
  w(p: V3): V3 { return [this.ox + p[0] * this.c + p[2] * this.s, this.oy + p[1], this.oz - p[0] * this.s + p[2] * this.c]; }
  private buf(mat: string, x: number, z: number) { const ch = mat === 'tower' ? 1e5 : this.chunk; const k = this.tag + mat + '|' + Math.floor(x / ch) + '|' + Math.floor(z / ch); let b = this.bufs.get(k); if (!b) this.bufs.set(k, b = mk()); return b; }
  /** Quad a,b,c,d counter-clockwise seen from the front. */
  quad(mat: string, a: V3, b: V3, c: V3, d: V3, o: { uv?: number[]; a?: number[]; b?: number[]; tint?: V3; uvo?: [number, number] } = {}) {
    const P = [this.w(a), this.w(b), this.w(c), this.w(d)]; const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const B = this.buf(mat, (P[0][0] + P[2][0]) / 2, (P[0][2] + P[2][2]) / 2); const t = o.tint ?? this.tint; const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz); const i0 = B.n;
    for (let i = 0; i < 4; i++) { const p = P[i]; B.pos.push(p[0], p[1], p[2]); B.nor.push(nx, ny, nz); B.col.push(t[0], t[1], t[2]);
      if (o.uv) B.uv.push(o.uv[i * 2], o.uv[i * 2 + 1]); else { const ux = o.uvo?.[0] ?? 0, uy = o.uvo?.[1] ?? 0; if (ay >= ax && ay >= az) B.uv.push(p[0] + ux, -p[2] + uy); else if (ax > az) B.uv.push((nx > 0 ? -p[2] : p[2]) + ux, p[1] + uy); else B.uv.push((nz > 0 ? p[0] : -p[0]) + ux, p[1] + uy); }
      if (o.a) B.a.push(...o.a.slice(i * 4, i * 4 + 4)); if (o.b) B.b.push(...o.b); }
    B.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); B.n += 4;
  }
  /** Axis-aligned box in local space. skip: any of 'xXyYzZ' (lower = min side). */
  box(mat: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = '', o: any = {}) {
    if (!skip.includes('Z')) this.quad(mat, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], o); if (!skip.includes('z')) this.quad(mat, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], o);
    if (!skip.includes('X')) this.quad(mat, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], o); if (!skip.includes('x')) this.quad(mat, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], o);
    if (!skip.includes('Y')) this.quad(mat, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], o); if (!skip.includes('y')) this.quad(mat, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], o);
  }
  /** Smooth tube/cone between two points (local). */
  tube(mat: string, a: V3, b: V3, r0: number, r1: number, seg = 10, cap = true) {
    const A = this.w(a), Q = this.w(b); const d = new THREE.Vector3(Q[0] - A[0], Q[1] - A[1], Q[2] - A[2]); const L = d.length(); d.normalize(); const u = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); const t = new THREE.Vector3().crossVectors(u, d).normalize(), v = new THREE.Vector3().crossVectors(d, t);
    const B = this.buf(mat, A[0], A[2]), i0 = B.n; const c = this.tint;
    for (let i = 0; i <= seg; i++) { const an = i / seg * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), nx = t.x * ca + v.x * sa, ny = t.y * ca + v.y * sa, nz = t.z * ca + v.z * sa; for (const [P, r, vv] of [[A, r0, 0], [Q, r1, L]] as [V3, number, number][]) { B.pos.push(P[0] + nx * r, P[1] + ny * r, P[2] + nz * r); B.nor.push(nx, ny, nz); B.uv.push(i / seg * 2 * Math.PI * Math.max(r0, r1), vv); B.col.push(c[0], c[1], c[2]); B.n++; } }
    for (let i = 0; i < seg; i++) { const k = i0 + i * 2; B.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    if (cap) for (const [P, r, s] of [[A, r0, -1], [Q, r1, 1]] as [V3, number, number][]) { if (r < 1e-3) continue; const k = B.n; B.pos.push(...P); B.nor.push(d.x * s, d.y * s, d.z * s); B.uv.push(0, 0); B.col.push(c[0], c[1], c[2]); B.n++; for (let i = 0; i <= seg; i++) { const an = i / seg * Math.PI * 2, ca = Math.cos(an) * r, sa = Math.sin(an) * r; B.pos.push(P[0] + t.x * ca + v.x * sa, P[1] + t.y * ca + v.y * sa, P[2] + t.z * ca + v.z * sa); B.nor.push(d.x * s, d.y * s, d.z * s); B.uv.push(ca, sa); B.col.push(c[0], c[1], c[2]); B.n++; } for (let i = 1; i <= seg; i++) s > 0 ? B.idx.push(k, k + i, k + i + 1) : B.idx.push(k, k + i + 1, k + i); }
  }
  /** Surface of revolution around local y: profile = [r, y][] bottom to top. */
  lathe(mat: string, x: number, z: number, prof: [number, number][], seg = 24) {
    const B = this.buf(mat, ...(([p]) => [p[0], p[2]] as [number, number])([this.w([x, 0, z])])), i0 = B.n, c = this.tint; let vv = 0;
    for (let j = 0; j < prof.length; j++) { const p = prof[j], q0 = prof[Math.max(0, j - 1)], q1 = prof[Math.min(prof.length - 1, j + 1)]; let nr = q1[1] - q0[1], ny = q0[0] - q1[0]; const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l; if (j) vv += Math.hypot(p[0] - prof[j - 1][0], p[1] - prof[j - 1][1]);
      for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; const w = this.w([x + Math.cos(a) * p[0], p[1], z + Math.sin(a) * p[0]]), n = this.w([Math.cos(a) * nr, ny, Math.sin(a) * nr]); B.pos.push(...w); B.nor.push(n[0] - this.ox, n[1] - this.oy, n[2] - this.oz); B.uv.push(a * Math.max(p[0], 0.3), vv); B.col.push(c[0], c[1], c[2]); B.n++; } }
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < seg; i++) { const k = i0 + j * (seg + 1) + i; B.idx.push(k, k + seg + 1, k + 1, k + 1, k + seg + 1, k + seg + 2); }
  }
  /** Turns everything accumulated so far into meshes. */
  build(mats: Record<string, THREE.Material>, o: { cast?: (m: string) => boolean; layers?: number[]; proxy?: boolean } = {}) {
    const g = new THREE.Group(); const px = new Map<string, { p: number[]; i: number[] }>();
    for (const [k, B] of this.bufs) {
      const name = k.split('|')[0]; const m = mats[name]; if (!m) throw new Error('no material ' + name); const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3)); const n8 = new Int8Array(B.nor.length / 3 * 4); for (let i = 0, j = 0; i < B.nor.length; i += 3, j += 4) { n8[j] = B.nor[i] * 127; n8[j + 1] = B.nor[i + 1] * 127; n8[j + 2] = B.nor[i + 2] * 127; } geo.setAttribute('normal', new THREE.BufferAttribute(n8, 4, true));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2)); const c8 = new Uint8Array(B.col.length / 3 * 4); for (let i = 0, j = 0; i < B.col.length; i += 3, j += 4) { c8[j] = Math.min(255, B.col[i] * 200); c8[j + 1] = Math.min(255, B.col[i + 1] * 200); c8[j + 2] = Math.min(255, B.col[i + 2] * 200); c8[j + 3] = 255; } geo.setAttribute('color', new THREE.BufferAttribute(c8, 4, true));
      if (B.a.length) geo.setAttribute('aA', new THREE.Float32BufferAttribute(B.a, 4)); if (B.b.length) geo.setAttribute('aB', new THREE.Float32BufferAttribute(B.b, 4)); geo.setIndex(B.n > 65535 ? new THREE.Uint32BufferAttribute(B.idx, 1) : new THREE.Uint16BufferAttribute(B.idx, 1)); geo.computeBoundingSphere(); geo.computeBoundingBox();
      const me = new THREE.Mesh(geo, m); me.name = name; me.matrixAutoUpdate = false; me.castShadow = !m.transparent && (o.cast ? o.cast(name) : true); if (o.proxy && me.castShadow) { me.castShadow = false; const ck = ''; let P = px.get(ck); if (!P) px.set(ck, P = { p: [], i: [] }); const b0 = P.p.length / 3; for (const v of B.pos) P.p.push(v); for (const v of B.idx) P.i.push(v + b0); } me.receiveShadow = true; me.layers.set(m.transparent ? 1 : 0); if (!m.transparent) for (const l of o.layers ?? [3]) me.layers.enable(l); g.add(me);
    }
    // shadow stand-ins: the same triangles without materials, cut into cells and submitted as one multi-draw per view, so a lamp only draws what stands around it
    for (const P of px.values()) {
      const p = P.p, cells = new Map<string, number[]>(); for (let t = 0; t < P.i.length; t += 3) { const a = P.i[t] * 3, b = P.i[t + 1] * 3, c = P.i[t + 2] * 3; const k = Math.floor((p[a] + p[b] + p[c]) / 24) + ',' + Math.floor((p[a + 1] + p[b + 1] + p[c + 1]) / 21) + ',' + Math.floor((p[a + 2] + p[b + 2] + p[c + 2]) / 24); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(t); }
      let nv = 0; const seen = new Int32Array(p.length / 3).fill(-1); const parts = [...cells.values()].map((l, ci) => { const ix = new Uint32Array(l.length * 3), pos: number[] = []; const map = new Map<number, number>(); let n = 0; for (const t of l) for (let e = 0; e < 3; e++) { const q = P.i[t + e]; if (seen[q] !== ci) { seen[q] = ci; map.set(q, pos.length / 3); pos.push(p[q * 3], p[q * 3 + 1], p[q * 3 + 2]); } ix[n++] = map.get(q)!; } nv += pos.length / 3; const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setIndex(new THREE.BufferAttribute(ix, 1)); return cg; });
      const bm = new THREE.BatchedMesh(parts.length, nv, P.i.length, SHADOW_ONLY); bm.sortObjects = false; bm.perObjectFrustumCulled = true; bm.frustumCulled = false; for (const cg of parts) { bm.addInstance(bm.addGeometry(cg)); } bm.name = 'shadowproxy'; bm.matrixAutoUpdate = false; bm.castShadow = true; g.add(bm); }
    this.bufs.clear(); return g;
  }
}
/** Drawn only into shadow maps: visibility is flipped on while three runs its shadow pass. */
export const SHADOW_ONLY = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); SHADOW_ONLY.visible = false;
/** Stand-ins that only the maps of the street lamps draw. */
export const SHADOW_LAMP = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); SHADOW_LAMP.visible = false;
export const rng = (seed: number) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
export const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length) % a.length];
