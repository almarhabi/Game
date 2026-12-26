import * as THREE from 'three';

type V3 = [number, number, number];
type Num = Float32Array | Int8Array | Uint8Array | Uint32Array;
/** A typed array that grows. The city is ten million vertices; as plain arrays they took gigabytes while it was being built, more than a tablet has. */
class Grow<T extends Num> {
  d: T; n = 0; constructor(private C: new (n: number) => T, private k = 1, cap = 96) { this.d = new C(cap); }
  private room(m: number) { if (this.n + m <= this.d.length) return; const o = new this.C(Math.max(Math.ceil(this.d.length * 1.7), this.n + m)); o.set(this.d as any); this.d = o; }
  push2(a: number, b: number) { this.room(2); const d = this.d, k = this.k; d[this.n++] = a * k; d[this.n++] = b * k; }
  push3(a: number, b: number, c: number) { this.room(3); const d = this.d, k = this.k; d[this.n++] = a * k; d[this.n++] = b * k; d[this.n++] = c * k; }
  push4(a: number, b: number, c: number, e: number) { this.room(4); const d = this.d, k = this.k; d[this.n++] = a * k; d[this.n++] = b * k; d[this.n++] = c * k; d[this.n++] = e * k; }
  get length() { return this.n; } view() { return this.d.subarray(0, this.n) as T; } copy() { return this.d.slice(0, this.n) as T; }
}
/** nor and col hold four numbers per vertex, already in the small form the graphics card gets, unless the mesher was asked to keep them fine. */
interface Buf { pos: Grow<Float32Array>; nor: Grow<Int8Array | Float32Array>; uv: Grow<Float32Array>; col: Grow<Uint8Array | Float32Array>; a: Grow<Float32Array>; b: Grow<Float32Array>; idx: Grow<Uint32Array>; n: number }
const f32 = () => new Grow(Float32Array), A = [0, 0, 0], B4 = [0, 0, 0], C4 = [0, 0, 0], D4 = [0, 0, 0], Q4 = [A, B4, C4, D4] as unknown as [number, number, number][];

/** Accumulates static city geometry into one buffer per (chunk, material). uv are metres; vertex colour is a tint. */
export class Mesher {
  bufs = new Map<string, Buf>(); constructor(private fine = false) {} private mk(): Buf { return { pos: f32(), nor: this.fine ? f32() : new Grow(Int8Array, 127), uv: f32(), col: this.fine ? f32() : new Grow(Uint8Array, 1), a: f32(), b: f32(), idx: new Grow(Uint32Array), n: 0 }; }
  private dye(c: Grow<Uint8Array | Float32Array>, r: number, g: number, b: number) { if (this.fine) c.push4(r, g, b, 1); else c.push4(Math.min(255, r * 200), Math.min(255, g * 200), Math.min(255, b * 200), 255); }
  chunk = 96; tint: V3 = [1, 1, 1]; private ox = 0; private oy = 0; private oz = 0; private c = 1; private s = 0; tag = '';
  /** Local frame: origin + quarter turns about y. Local +z is "outwards". */
  frame(x: number, y: number, z: number, quarter = 0) { this.ox = x; this.oy = y; this.oz = z; const q = ((quarter % 4) + 4) % 4; this.c = [1, 0, -1, 0][q]; this.s = [0, 1, 0, -1][q]; return this; }
  private to(p: V3, o: V3) { const x = p[0], z = p[2]; o[0] = this.ox + x * this.c + z * this.s; o[1] = this.oy + p[1]; o[2] = this.oz - x * this.s + z * this.c; }
  w(p: V3): V3 { return [this.ox + p[0] * this.c + p[2] * this.s, this.oy + p[1], this.oz - p[0] * this.s + p[2] * this.c]; }
  private buf(mat: string, x: number, z: number) { const ch = mat === 'tower' ? 1e5 : this.chunk; const k = this.tag + mat + '|' + Math.floor(x / ch) + '|' + Math.floor(z / ch); let b = this.bufs.get(k); if (!b) this.bufs.set(k, b = this.mk()); return b; }
  /** Quad a,b,c,d counter-clockwise seen from the front. */
  quad(mat: string, a: V3, b: V3, c: V3, d: V3, o: { uv?: number[]; a?: number[]; b?: number[]; tint?: V3; uvo?: [number, number] } = {}) {
    const P = Q4; this.to(a, P[0]); this.to(b, P[1]); this.to(c, P[2]); this.to(d, P[3]); const e0 = P[1][0] - P[0][0], e1 = P[1][1] - P[0][1], e2 = P[1][2] - P[0][2], f0 = P[3][0] - P[0][0], f1 = P[3][1] - P[0][1], f2 = P[3][2] - P[0][2];
    let nx = e1 * f2 - e2 * f1, ny = e2 * f0 - e0 * f2, nz = e0 * f1 - e1 * f0; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const B = this.buf(mat, (P[0][0] + P[2][0]) / 2, (P[0][2] + P[2][2]) / 2); const t = o.tint ?? this.tint; const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz); const i0 = B.n;
    for (let i = 0; i < 4; i++) { const p = P[i]; B.pos.push3(p[0], p[1], p[2]); B.nor.push4(nx, ny, nz, 0); this.dye(B.col, t[0], t[1], t[2]);
      if (o.uv) B.uv.push2(o.uv[i * 2], o.uv[i * 2 + 1]); else { const ux = o.uvo?.[0] ?? 0, uy = o.uvo?.[1] ?? 0; if (ay >= ax && ay >= az) B.uv.push2(p[0] + ux, -p[2] + uy); else if (ax > az) B.uv.push2((nx > 0 ? -p[2] : p[2]) + ux, p[1] + uy); else B.uv.push2((nz > 0 ? p[0] : -p[0]) + ux, p[1] + uy); }
      if (o.a) B.a.push4(o.a[i * 4], o.a[i * 4 + 1], o.a[i * 4 + 2], o.a[i * 4 + 3]); if (o.b) B.b.push4(o.b[0], o.b[1], o.b[2], o.b[3]); }
    B.idx.push3(i0, i0 + 1, i0 + 2); B.idx.push3(i0, i0 + 2, i0 + 3); B.n += 4;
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
    for (let i = 0; i <= seg; i++) { const an = i / seg * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), nx = t.x * ca + v.x * sa, ny = t.y * ca + v.y * sa, nz = t.z * ca + v.z * sa; for (const [P, r, vv] of [[A, r0, 0], [Q, r1, L]] as [V3, number, number][]) { B.pos.push3(P[0] + nx * r, P[1] + ny * r, P[2] + nz * r); B.nor.push4(nx, ny, nz, 0); B.uv.push2(i / seg * 2 * Math.PI * Math.max(r0, r1), vv); this.dye(B.col, c[0], c[1], c[2]); B.n++; } }
    for (let i = 0; i < seg; i++) { const k = i0 + i * 2; B.idx.push3(k, k + 2, k + 1); B.idx.push3(k + 1, k + 2, k + 3); }
    if (cap) for (const [P, r, s] of [[A, r0, -1], [Q, r1, 1]] as [V3, number, number][]) { if (r < 1e-3) continue; const k = B.n; B.pos.push3(P[0], P[1], P[2]); B.nor.push4(d.x * s, d.y * s, d.z * s, 0); B.uv.push2(0, 0); this.dye(B.col, c[0], c[1], c[2]); B.n++; for (let i = 0; i <= seg; i++) { const an = i / seg * Math.PI * 2, ca = Math.cos(an) * r, sa = Math.sin(an) * r; B.pos.push3(P[0] + t.x * ca + v.x * sa, P[1] + t.y * ca + v.y * sa, P[2] + t.z * ca + v.z * sa); B.nor.push4(d.x * s, d.y * s, d.z * s, 0); B.uv.push2(ca, sa); this.dye(B.col, c[0], c[1], c[2]); B.n++; } for (let i = 1; i <= seg; i++) s > 0 ? B.idx.push3(k, k + i, k + i + 1) : B.idx.push3(k, k + i + 1, k + i); }
  }
  /** Surface of revolution around local y: profile = [r, y][] bottom to top. */
  lathe(mat: string, x: number, z: number, prof: [number, number][], seg = 24) {
    const B = this.buf(mat, ...(([p]) => [p[0], p[2]] as [number, number])([this.w([x, 0, z])])), i0 = B.n, c = this.tint; let vv = 0;
    for (let j = 0; j < prof.length; j++) { const p = prof[j], q0 = prof[Math.max(0, j - 1)], q1 = prof[Math.min(prof.length - 1, j + 1)]; let nr = q1[1] - q0[1], ny = q0[0] - q1[0]; const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l; if (j) vv += Math.hypot(p[0] - prof[j - 1][0], p[1] - prof[j - 1][1]);
      for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; const w = this.w([x + Math.cos(a) * p[0], p[1], z + Math.sin(a) * p[0]]), n = this.w([Math.cos(a) * nr, ny, Math.sin(a) * nr]); B.pos.push3(w[0], w[1], w[2]); B.nor.push4(n[0] - this.ox, n[1] - this.oy, n[2] - this.oz, 0); B.uv.push2(a * Math.max(p[0], 0.3), vv); this.dye(B.col, c[0], c[1], c[2]); B.n++; } }
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < seg; i++) { const k = i0 + j * (seg + 1) + i; B.idx.push3(k, k + seg + 1, k + 1); B.idx.push3(k + 1, k + seg + 1, k + seg + 2); }
  }
  /** Turns everything accumulated so far into meshes. */
  build(mats: Record<string, THREE.Material>, o: { cast?: (m: string) => boolean; layers?: number[]; proxy?: boolean } = {}) {
    const g = new THREE.Group(), px: { p: Float32Array; i: Uint16Array | Uint32Array }[] = [];
    for (const [k, B] of [...this.bufs]) {
      this.bufs.delete(k); const name = k.split('|')[0]; const m = mats[name]; if (!m) throw new Error('no material ' + name); const geo = new THREE.BufferGeometry(); const f4 = (d: Grow<any>, C: any, q: number) => { const v = d.view(); if (v instanceof C) return d.copy(); const o = new C(v.length); for (let i = 0; i < v.length; i += 4) { o[i] = Math.min(255, v[i] * q); o[i + 1] = Math.min(255, v[i + 1] * q); o[i + 2] = Math.min(255, v[i + 2] * q); o[i + 3] = C === Uint8Array ? 255 : 0; } return o; };
      const pos = B.pos.copy(), idx = B.n > 65535 ? B.idx.copy() : new Uint16Array(B.idx.view()); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(f4(B.nor, Int8Array, 127), 4, true));
      geo.setAttribute('uv', new THREE.BufferAttribute(B.uv.copy(), 2)); geo.setAttribute('color', new THREE.BufferAttribute(f4(B.col, Uint8Array, 200), 4, true));
      if (B.a.length) geo.setAttribute('aA', new THREE.BufferAttribute(B.a.copy(), 4)); if (B.b.length) geo.setAttribute('aB', new THREE.BufferAttribute(B.b.copy(), 4)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere(); geo.computeBoundingBox();
      const me = new THREE.Mesh(geo, m); me.name = name; me.matrixAutoUpdate = false; me.castShadow = !m.transparent && (o.cast ? o.cast(name) : true); if (o.proxy && me.castShadow) { me.castShadow = false; px.push({ p: pos, i: idx }); } me.receiveShadow = true; me.layers.set(m.transparent ? 1 : 0); if (!m.transparent) for (const l of o.layers ?? [3]) me.layers.enable(l); g.add(me);
    }
    // shadow stand-ins: the same triangles without materials, cut into cells and submitted as one multi-draw per view, so a lamp only draws what stands around it
    if (px.length) {
      let nt = 0, nv = 0; const v0: number[] = []; for (const P of px) { v0.push(nv); nt += P.i.length / 3; nv += P.p.length / 3; }
      const cell = new Uint32Array(nt), ids = new Map<number, number>(), count: number[] = []; let t = 0;
      for (const { p, i: ix } of px) for (let e = 0; e < ix.length; e += 3) { const a = ix[e] * 3, b = ix[e + 1] * 3, c = ix[e + 2] * 3; const k = Math.floor((p[a] + p[b] + p[c]) / 24) + 2048 + 4096 * (Math.floor((p[a + 1] + p[b + 1] + p[c + 1]) / 21) + 512 + 1024 * (Math.floor((p[a + 2] + p[b + 2] + p[c + 2]) / 24) + 2048)); let id = ids.get(k); if (id === undefined) { ids.set(k, id = count.length); count.push(0); } count[id]++; cell[t++] = id; }
      // triangles in the order of their cells
      const at = new Uint32Array(count.length + 1); for (let c = 0; c < count.length; c++) at[c + 1] = at[c] + count[c]; const next = at.slice(), order = new Uint32Array(nt), src = new Uint16Array(nt); t = 0; let s = 0; for (const P of px) { for (let e = 0; e < P.i.length; e += 3) { const q = next[cell[t++]]++; order[q] = e; src[q] = s; } s++; }
      const seen = new Uint32Array(nv), local = new Uint32Array(nv); let used = 0; for (let c = 0; c < count.length; c++) for (let q = at[c]; q < at[c + 1]; q++) { const ix = px[src[q]].i, o0 = v0[src[q]]; for (let e = 0; e < 3; e++) { const v = o0 + ix[order[q] + e]; if (seen[v] !== c + 1) { seen[v] = c + 1; used++; } } }
      const bm = new THREE.BatchedMesh(count.length, used, nt * 3, SHADOW_ONLY); bm.sortObjects = false; bm.perObjectFrustumCulled = true; bm.frustumCulled = false; seen.fill(0);
      for (let c = 0; c < count.length; c++) { const ci = new Uint32Array(count[c] * 3), pos = new Float32Array(count[c] * 9); let n = 0, m = 0; for (let q = at[c]; q < at[c + 1]; q++) { const { p, i: ix } = px[src[q]], o0 = v0[src[q]]; for (let e = 0; e < 3; e++) { const w = ix[order[q] + e], v = o0 + w; if (seen[v] !== c + 1) { seen[v] = c + 1; local[v] = m; pos[m * 3] = p[w * 3]; pos[m * 3 + 1] = p[w * 3 + 1]; pos[m * 3 + 2] = p[w * 3 + 2]; m++; } ci[n++] = local[v]; } } const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, m * 3), 3)); cg.setIndex(new THREE.BufferAttribute(ci, 1)); bm.addInstance(bm.addGeometry(cg)); }
      bm.name = 'shadowproxy'; bm.matrixAutoUpdate = false; bm.castShadow = true; g.add(bm);
    }
    this.bufs.clear(); return g;
  }
}
/** Drawn only into shadow maps: visibility is flipped on while three runs its shadow pass. */
export const SHADOW_ONLY = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); SHADOW_ONLY.visible = false;
/** Stand-ins that only the maps of the street lamps draw. */
export const SHADOW_LAMP = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); SHADOW_LAMP.visible = false;
export const rng = (seed: number) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
export const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length) % a.length];
