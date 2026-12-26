import * as THREE from 'three';
import { Mesher, rng } from './mesher';
import { BLOCKS, EW, NS, PROM, ROADS, SEA_X, SIDEWALK, type Block, type Road } from './layout';
import { rsUV } from './signs';
import type { Ctx } from './buildings';

/** world position from road coordinates: s>0 is the lane side that travels towards +t */
export const roadPos = (R: Road, s: number, t: number): [number, number] => R.axis === 'z' ? [R.c - s, t] : [t, R.c + s];
export interface Junction { x: number; z: number; ns: Road; ew: Road; i: number; hx: number; hz: number; signal: boolean }
export const JUNCTIONS: Junction[] = []; NS.forEach(n => EW.forEach(e => JUNCTIONS.push({ x: n.c, z: e.c, ns: n, ew: e, i: JUNCTIONS.length, hx: n.hw, hz: e.hw, signal: true })));

export function roads(C: Ctx) {
  const { M } = C; M.frame(0, 0, 0); M.tint = [1, 1, 1];
  for (const R of ROADS) {
    const cross = R.axis === 'z' ? EW : NS; const cuts = cross.map(c => [c.c - c.hw, c.c + c.hw]); let t0 = R.a; const segs: [number, number, number][] = [];
    cuts.forEach(([a, b], i) => { if (a > t0 + 1) segs.push([t0, a, (i > 0 ? 1 : 0) | 2]); t0 = b; }); if (R.b > t0 + 1) segs.push([t0, R.b, 1]);
    for (const [a, b, fl] of segs) {
      const L = b - a; const n = Math.max(1, Math.round(L / 16)); for (let i = 0; i < n; i++) { const u = L * i / n, v = L * (i + 1) / n; const p = (s: number, t: number): [number, number, number] => { const [x, z] = roadPos(R, s, a + t); return [x, 0, z]; }; const h = R.hw;
        const q = R.axis === 'z' ? [p(h, v), p(-h, v), p(-h, u), p(h, u)] : [p(h, u), p(h, v), p(-h, v), p(-h, u)]; const st = R.axis === 'z' ? [h, v, -h, v, -h, u, h, u] : [h, u, h, v, -h, v, -h, u]; const A: number[] = []; for (let k = 0; k < 4; k++) A.push(st[k * 2], st[k * 2 + 1], L, 1); M.quad('road', q[0], q[1], q[2], q[3], { a: A, b: [R.hw, R.lanes, R.med, fl + (R.hw === 7 ? 4 : 0)] }); }
      if (R.med > 0.1 && L > 40) median(C, R, a + 9.5, b - 9.5);
    }
  }
  for (const j of JUNCTIONS) { const z: number[] = []; for (let k = 0; k < 4; k++) z.push(0, 0, 0, 0); M.quad('road', [j.x - j.hx, 0, j.z + j.hz], [j.x + j.hx, 0, j.z + j.hz], [j.x + j.hx, 0, j.z - j.hz], [j.x - j.hx, 0, j.z - j.hz], { a: z, b: [0, 0, 0, 0] }); }
}
function median(C: Ctx, R: Road, a: number, b: number) {
  const { M } = C, m = R.med - 0.25, y = SIDEWALK; const B = (mat: string, s0: number, y0: number, t0: number, s1: number, y1: number, t1: number, sk = '', o = {}) => { const [xa, za] = roadPos(R, s0, t0), [xb, zb] = roadPos(R, s1, t1); M.box(mat, Math.min(xa, xb), y0, Math.min(za, zb), Math.max(xa, xb), y1, Math.max(za, zb), sk, o); };
  const c = 0.16; const T: any = { tint: R.axis === 'x' ? [1.1, 1, 1] : [1, 1, 1] }; B('curb', -m, 0, a, -m + c, y, b, 'y', T); B('curb', m - c, 0, a, m, y, b, 'y', T); const E: any = { tint: R.axis === 'x' ? [1, 1, 1] : [1.1, 1, 1] }; B('curb', -m + c, 0, a, m - c, y, a + c, 'y', E); B('curb', -m + c, 0, b - c, m - c, y, b, 'y', E);
  B('grass', -m + c, 0, a + c, m - c, y - 0.02, b - c, 'yxXzZ'); { const [xa, za] = roadPos(R, -m + c, a + c), [xb, zb] = roadPos(R, m - c, b - c); C.lawns.push([Math.min(xa, xb), Math.min(za, zb), Math.max(xa, xb), Math.max(za, zb), y - 0.02]); } const n = Math.floor((b - a) / 9); const r = rng(Math.round(a * 7 + R.c)); for (let i = 0; i < n; i++) { const t = a + (b - a) * (i + 0.5) / n; const [x, z] = roadPos(R, 0, t); if (i % 3 === 1) continue; C.inst(R.id === 'corniche' ? 'palm_a' : 'palm_b', x, y - 0.05, z, r() * 6.3, 0.85 + r() * 0.35); uplight(C, x, y - 0.02, z, 0); C.box(x - 0.2, 0, z - 0.2, x + 0.2, 5, z + 0.2); }
  for (let i = 0; i < (b - a) * 1.3; i++) { const t = a + 1 + r() * (b - a - 2), s = (r() - 0.5) * (m * 2 - 0.8); const [x, z] = roadPos(R, s, t); C.inst(r() < 0.35 ? 'shrub' : 'grass', x, y - 0.04, z, r() * 6.3, r() < 0.3 ? 1.6 : 1.1); }
  const [xa, za] = roadPos(R, -m, a), [xb, zb] = roadPos(R, m, b); C.box(Math.min(xa, xb), -1, Math.min(za, zb), Math.max(xa, xb), y, Math.max(za, zb));
}
/** Kerbed sidewalk ring with rounded corners, plus the lot surface inside. */
export function blockGround(C: Ctx, b: Block, sw: number, inner: string) {
  const { M } = C; M.frame(0, 0, 0); M.tint = [1, 1, 1]; const R = 5, N = 7, y = SIDEWALK; const P: [number, number, number, number][] = []; // outline xz + inward normal
  const corner = (cx: number, cz: number, a0: number) => { for (let i = 0; i <= N; i++) { const a = a0 + i / N * Math.PI / 2; P.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R, -Math.cos(a), -Math.sin(a)]); } };
  corner(b.x1 - R, b.z1 - R, 0); corner(b.x0 + R, b.z1 - R, Math.PI / 2); corner(b.x0 + R, b.z0 + R, Math.PI); corner(b.x1 - R, b.z0 + R, Math.PI * 1.5);
  const ix0 = b.x0 + sw, ix1 = b.x1 - sw, iz0 = b.z0 + sw, iz1 = b.z1 - sw; const inn = (p: number[]) => [Math.min(ix1, Math.max(ix0, p[0])), Math.min(iz1, Math.max(iz0, p[1]))]; const K = 0.17;
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; const len = Math.hypot(q[0] - p[0], q[1] - p[1]); const n = Math.max(1, Math.round(len / 14));
    for (let k = 0; k < n; k++) { const L = (u: number, j: number) => p[j] + (q[j] - p[j]) * u; const u0 = k / n, u1 = (k + 1) / n; const A = [L(u0, 0), L(u0, 1)], B = [L(u1, 0), L(u1, 1)]; const Ai = [A[0] + p[2] * K, A[1] + p[3] * K], Bi = [B[0] + q[2] * K, B[1] + q[3] * K]; const alongX = Math.abs(B[0] - A[0]) > Math.abs(B[1] - A[1]); const T: any = { tint: alongX ? [1.1, 1, 1] : [1, 1, 1] };
      const e = 0.022, Ac = [A[0] + p[2] * e, A[1] + p[3] * e], Bc = [B[0] + q[2] * e, B[1] + q[3] * e]; M.quad('curb', [B[0], 0, B[1]], [A[0], 0, A[1]], [A[0], y - e, A[1]], [B[0], y - e, B[1]], T); M.quad('curb', [B[0], y - e, B[1]], [A[0], y - e, A[1]], [Ac[0], y, Ac[1]], [Bc[0], y, Bc[1]], T); M.quad('curb', [Ac[0], y, Ac[1]], [Ai[0], y, Ai[1]], [Bi[0], y, Bi[1]], [Bc[0], y, Bc[1]], T); const a = inn(Ai), c = inn(Bi); M.quad('pavers', [Ai[0], y, Ai[1]], [a[0], y, a[1]], [c[0], y, c[1]], [Bi[0], y, Bi[1]]); } }
  const nx = Math.ceil((ix1 - ix0) / 30), nz = Math.ceil((iz1 - iz0) / 30); const z4 = new Array(16).fill(0); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x0 = ix0 + (ix1 - ix0) * i / nx, x1 = ix0 + (ix1 - ix0) * (i + 1) / nx, z0 = iz0 + (iz1 - iz0) * j / nz, z1 = iz0 + (iz1 - iz0) * (j + 1) / nz; M.quad(inner, [x0, y - 0.005, z1], [x1, y - 0.005, z1], [x1, y - 0.005, z0], [x0, y - 0.005, z0], inner === 'road' ? { a: z4, b: [0, 0, 0, 0] } : {}); }
  C.box(b.x0 + 1.2, -1, b.z0, b.x1 - 1.2, y, b.z1); C.box(b.x0, -1, b.z0 + 1.2, b.x1, y, b.z1 - 1.2);
}
export function streetLamp(C: Ctx, x: number, z: number, dx: number, dz: number, h = 8, arms = 1, reach = 2.2) {
  const { M } = C; const y = SIDEWALK; M.frame(0, 0, 0); M.tint = [0.42, 0.43, 0.45]; M.tube('metalw', [x, y, z], [x, y + 0.5, z], 0.13, 0.12, 10); M.tube('metalw', [x, y + 0.5, z], [x, h, z], 0.085, 0.05, 10); M.box('concrete', x - 0.24, y, z - 0.24, x + 0.24, y + 0.06, z + 0.24, 'y'); C.box(x - 0.12, 0, z - 0.12, x + 0.12, h, z + 0.12);
  streetLampTrim(C, x, z, dx, dz, h); for (let k = 0; k < arms; k++) { const s = k ? -1 : 1, ex = x + dx * reach * s, ez = z + dz * reach * s; M.tube('metalw', [x, h - 0.3, z], [ex, h + 0.12, ez], 0.045, 0.035, 8); const w = Math.abs(dx) > 0.5; const hx = w ? 0.34 : 0.13, hz = w ? 0.13 : 0.34; M.box('metalw', ex - hx, h + 0.09, ez - hz, ex + hx, h + 0.17, ez + hz, ''); M.box('glowlamp', ex - hx + 0.04, h + 0.08, ez - hz + 0.03, ex + hx - 0.04, h + 0.092, ez + hz - 0.03, 'Y'); { const k = Math.abs(Math.floor(ex * 0.31) * 7 + Math.floor(ez * 0.29) * 13) % 5; C.lamp(ex, h + 0.02, ez, k < 2 ? 0xc4e6ff : k === 2 ? 0x9fd4ff : 0xffb878, 5.6, 22, { street: 1 }); } }
}
/** Mast-arm signals; lens state comes from a uniform array indexed by junction. */
export function signals(C: Ctx) {
  const { M } = C; for (const j of JUNCTIONS) { if (j.x < -150 && Math.abs(j.z) > 185) continue;
    const at = (x: number, z: number, q: number, group: number, reach: number) => { M.frame(x, 0, z, q); M.tint = [1, 1, 1]; const y = SIDEWALK; M.tube('metald', [0, y, 0], [0, 6.1, 0], 0.11, 0.08, 10); M.tube('metald', [0, 5.9, 0], [-reach, 6.15, 0], 0.07, 0.05, 8); M.box('concrete', -0.25, y, -0.25, 0.25, y + 0.08, 0.25, 'y');
      const head = (hx: number, hy: number) => { M.box('dark', hx - 0.17, hy, -0.12, hx + 0.17, hy + 1.02, 0.1, ''); M.box('metald', hx - 0.3, hy - 0.1, -0.135, hx + 0.3, hy + 1.12, -0.12, ''); for (let k = 0; k < 3; k++) { const cy = hy + 0.83 - k * 0.32, N = 12, r = 0.115; for (let i = 0; i < N; i += 2) { const a0 = i / N * 6.2832, a1 = (i + 1) / N * 6.2832, a2 = (i + 2) / N * 6.2832; M.quad('siglens', [hx, cy, 0.112], [hx + Math.cos(a0) * r, cy + Math.sin(a0) * r, 0.108], [hx + Math.cos(a1) * r, cy + Math.sin(a1) * r, 0.108], [hx + Math.cos(a2) * r, cy + Math.sin(a2) * r, 0.108], { a: new Array(4).fill([j.i, group, k, 0]).flat() }); } M.box('dark', hx - 0.14, cy + 0.11, 0.1, hx + 0.14, cy + 0.13, 0.26, ''); } };
      head(-reach + 0.3, 5.2); head(-reach * 0.45, 5.15); head(0, 2.6); M.tube('metald', [0, 6.0, 0], [0, 8.6, 0], 0.08, 0.05, 8); M.tube('metald', [0, 8.4, 0], [-1.5, 8.7, 1.5], 0.045, 0.035, 8); M.box('metalw', -1.8, 8.66, 1.3, -1.3, 8.74, 1.8, ''); M.box('glowlamp', -1.76, 8.65, 1.34, -1.34, 8.662, 1.76, 'Y'); { const l = M.w([-1.6, 8.6, 1.6]); C.lamp(l[0], l[1], l[2], 0x9adcff, 6.0, 23, { street: 1 }); } const w = M.w([0, 0, 0]); C.box(w[0] - 0.13, 0, w[2] - 0.13, w[0] + 0.13, 6, w[2] + 0.13); };
    // each approach: the head faces the oncoming driver, pole on the far right corner
    const e = 0.9; at(j.x + j.hx + e, j.z - j.hz - e, 0, 0, j.hx + e - 1.2); if (j.x > -150) at(j.x - j.hx - e, j.z + j.hz + e, 2, 2, j.hx + e - 1.2); else at(j.x - j.hx - e, j.z + j.hz + e, 2, 2, 6);
    at(j.x - j.hx - e, j.z - j.hz - e, 1, 1, j.hz + e - 1.2); if (j.x > -150) at(j.x + j.hx + e, j.z + j.hz + e, 3, 3, j.hz + e - 1.2); }
  M.frame(0, 0, 0);
}
export function roadSign(C: Ctx, x: number, z: number, q: number, cell: number, size = 0.6, y = 2.2, post = true) {
  const { M } = C; M.frame(x, SIDEWALK, z, q); M.tint = [1, 1, 1]; if (post) M.tube('metalw', [0, 0, 0], [0, y + size, 0], 0.03, 0.03, 8); const [u0, v0, u1, v1] = rsUV(cell); const s = size / 2; M.quad('rsign', [-s, y, 0.05], [s, y, 0.05], [s, y + size, 0.05], [-s, y + size, 0.05], { uv: [u0, v0, u1, v0, u1, v1, u0, v1], tint: [1.25, 1.25, 1.25] }); const [a0, b0, a1, b1] = rsUV(13); if (cell !== 0 && cell !== 1) M.quad('rsign', [s, y, 0.045], [-s, y, 0.045], [-s, y + size, 0.045], [s, y + size, 0.045], { uv: [a0, b0, a1, b0, a1, b1, a0, b1], tint: [0.17, 0.175, 0.18] }); M.frame(0, 0, 0);
}
export function furniture(C: Ctx) {
  const r = rng(77);
  for (const b of BLOCKS) {
    const W = b.x1 - b.x0, H = b.z1 - b.z0; const e = 0.75; // lamps on all four kerbs, staggered with the opposite side
    const ph = (b.i + b.j) % 2 ? 0.25 : 0.0; const nx = Math.round(W / 28), nz = Math.round(H / 28);
    for (let i = 0; i < nx; i++) { const x = b.x0 + W * ((i + 0.3 + ph) / nx); if (!(b.j === 2)) streetLamp(C, x, b.z0 + e, 0, -1); if (!(b.j === 1)) streetLamp(C, Math.min(b.x1 - 4, x + 9), b.z1 - e, 0, 1); }
    for (let i = 0; i < nz; i++) { const z = b.z0 + H * ((i + 0.35 + ph) / nz); if (b.i > 0) streetLamp(C, b.x0 + e, z, -1, 0); streetLamp(C, b.x1 - e, Math.min(b.z1 - 4, z + 8), 1, 0); }
    for (const [x, z, q, c] of [[b.x0 + 5.5, b.z1 - 0.9, 0, EW[b.j + 1].name], [b.x1 - 0.9, b.z0 + 5.5, 1, NS[b.i + 1].name], [b.x0 + 0.9, b.z1 - 6.5, 3, NS[b.i].name]] as number[][]) roadSign(C, x, z, q, c, 0.8, 2.5);
    roadSign(C, b.x0 + W * 0.55, b.z0 + 0.7, 1, 1, 0.6, 2.2); roadSign(C, b.x0 + W * 0.3, b.z1 - 0.7, 1, 2, 0.5, 2.1);
    C.inst('ubox1', b.x0 + W * 0.21, SIDEWALK, b.z1 - 3.1, 0, 1); C.box(b.x0 + W * 0.21 - 0.3, 0, b.z1 - 3.4, b.x0 + W * 0.21 + 0.3, 1.2, b.z1 - 2.8); C.inst('ubox2', b.x1 - 3.0, SIDEWALK, b.z0 + H * 0.62, Math.PI / 2, 1); C.box(b.x1 - 3.3, 0, b.z0 + H * 0.62 - 0.5, b.x1 - 2.7, 1.2, b.z0 + H * 0.62 + 0.5);
    for (let k = 0; k < 7; k++) { const s = Math.floor(r() * 4), t = 0.12 + r() * 0.76; const x = s % 2 ? (s === 1 ? b.x1 - 1.0 : b.x0 + 1.0) : b.x0 + W * t, z = s % 2 ? b.z0 + H * t : (s === 0 ? b.z1 - 1.0 : b.z0 + 1.0); bin(C, x, z, r() < 0.4); }
    if (b.j === 1 || b.j === 2) { const z = b.j === 1 ? b.z1 - 1.4 : b.z0 + 1.4; for (let i = 0; i < 3; i++) { const x = b.x0 + W * (0.2 + 0.3 * i); C.inst('bench', x, SIDEWALK, z, b.j === 1 ? Math.PI : 0, 1); C.box(x - 0.95, 0, z - 0.35, x + 0.95, 0.6, z + 0.35); treePit(C, x + 4, z, r); treePit(C, x - 5, z, r); } }
    else for (let i = 0; i < 4; i++) treePit(C, b.x0 + W * (0.14 + i * 0.23), b.z1 - 1.3, r, 1 + (b.i * 2 + b.j) % 3);
  }
  for (const R of ROADS) for (let t = R.a + 18; t < R.b - 10; t += 37) { const [x, z] = roadPos(R, (r() - 0.5) * R.hw * 1.1, t); C.inst('manhole', x, -0.058, z, r() * 6, 1); }
}
function bin(C: Ctx, x: number, z: number, big: boolean) { const { M } = C; M.frame(0, 0, 0); const y = SIDEWALK; if (big) { M.tint = [1, 1, 1]; M.box('green', x - 0.55, y + 0.18, z - 0.4, x + 0.55, y + 1.1, z + 0.4, ''); for (const s of [-1, 1]) { const f = z + s * 0.4; for (let i = 0; i < 6; i++) { const a = x - 0.5 + i * 0.2; M.box('green', a - 0.022, y + 0.2, f - 0.03, a + 0.022, y + 0.98, f + 0.03, 'yY'); } M.box('green', x - 0.57, y + 0.98, f - 0.045, x + 0.57, y + 1.07, f + 0.045, ''); M.box('metald', x + s * 0.55 - 0.05, y + 0.82, z - 0.14, x + s * 0.55 + 0.05, y + 0.87, z + 0.14, ''); for (const e of [-0.3, 0.3]) M.box('green', x + s * 0.55 - 0.03, y + 0.2, z + e - 0.03, x + s * 0.55 + 0.03, y + 1.0, z + e + 0.03, 'yY'); } for (let i = 0; i < 4; i++) M.box('dark', x - 0.46 + i * 0.25, y + 1.17, z - 0.38, x - 0.40 + i * 0.25, y + 1.195, z + 0.38, 'y'); M.tube('metald', [x - 0.5, y + 1.16, z - 0.44], [x + 0.5, y + 1.16, z - 0.44], 0.018, 0.018, 8); M.box('dark', x - 0.58, y + 1.1, z - 0.43, x + 0.58, y + 1.17, z + 0.43, ''); for (const [a, b] of [[-0.45, -0.3], [0.45, -0.3], [0.45, 0.3], [-0.45, 0.3]]) M.tube('rubber', [x + a - 0.03, y + 0.09, z + b], [x + a + 0.03, y + 0.09, z + b], 0.09, 0.09, 10); C.box(x - 0.55, 0, z - 0.4, x + 0.55, 1.3, z + 0.4); } else { M.lathe('metald', x, z, [[0.17, y], [0.21, y + 0.05], [0.24, y + 0.78], [0.25, y + 0.8], [0.18, y + 0.86], [0.17, y + 0.8], [0.15, y + 0.4]], 16); C.box(x - 0.22, 0, z - 0.22, x + 0.22, 1, z + 0.22); } }
/** kind 0 is a palm, 1 to 3 the broadleaf trees */
/** A buried spot in the corner of the pit, aimed up the trunk into the crown. */
function uplight(C: Ctx, x: number, y: number, z: number, kind: number) {
  const { M } = C, id = Math.abs(Math.round(x * 1.3) * 7 + Math.round(z * 0.7) * 3), st = Math.abs(Math.round(x / 100) * 2 + Math.round(z / 90)); const sx = id % 2 ? 1 : -1, sz = id % 4 > 1 ? 1 : -1, lx = x + sx * 0.4, lz = z + sz * 0.4; const [hex, c] = ([[0xffd3a0, [1, 0.80, 0.52]], [0xa6ecfa, [0.35, 0.92, 1]], [0xffd3a0, [1, 0.80, 0.52]], [0xffa0cc, [1, 0.34, 0.70]], [0xc9b8ff, [0.62, 0.45, 1]]] as [number, [number, number, number]][])[kind ? 0 : (st + (id % 7 === 0 ? 1 : 0)) % 5];
  M.tint = [0.2, 0.2, 0.21]; M.tube('metald', [lx, y - 0.02, lz], [lx, y + 0.075, lz], 0.10, 0.10, 14); M.tint = c; M.tube('neon', [lx, y + 0.07, lz], [lx, y + 0.08, lz], 0.072, 0.072, 14); M.tint = [1, 1, 1];
  C.lamp(lx, y + 0.12, lz, hex, kind ? 5 : 7.5, kind ? 10 : 12, { dir: [-sx * 0.03, 1, -sz * 0.03], inner: 0.95, outer: 0.70, size: 1.9 });
}
/** Fairy lights wound round the trunk. */
function fairy(C: Ctx, x: number, y: number, z: number, s: number) {
  const { M } = C, id = Math.abs(Math.round(x * 2.1) + Math.round(z * 1.7)); if (id % 5 > 2) return; const warm = id % 5 !== 1, top = 3.6 * s, n = 190, turns = 15; for (let i = 0; i < n; i++) { const t = i / n, h = 0.45 + t * (top - 0.45), a = t * turns * 6.2832 + Math.sin(i * 12.9) * 0.05, R = (0.205 + 0.07 * Math.exp(-h / s * 1.6)) * s + 0.012, c = Math.cos(a), q = Math.sin(a), e = 0.009; M.tint = warm ? [1, 0.72, 0.36] : i % 2 ? [0.45, 0.9, 1] : [1, 1, 1]; const px = x + c * R, pz = z + q * R; M.quad('neon', [px - q * e, y + h - e, pz + c * e], [px + q * e, y + h - e, pz - c * e], [px + q * e, y + h + e, pz - c * e], [px - q * e, y + h + e, pz + c * e]); }
  M.tint = [1, 1, 1];
}
export function treePit(C: Ctx, x: number, z: number, r: () => number, kind = 0) { const { M } = C; M.frame(0, 0, 0); M.tint = [1, 1, 1]; const y = SIDEWALK, s = 0.62; M.box('granite', x - s, y, z - s, x + s, y + 0.07, z - s + 0.12, 'y'); M.box('granite', x - s, y, z + s - 0.12, x + s, y + 0.07, z + s, 'y'); M.box('granite', x - s, y, z - s + 0.12, x - s + 0.12, y + 0.07, z + s - 0.12, 'yzZ'); M.box('granite', x + s - 0.12, y, z - s + 0.12, x + s, y + 0.07, z + s - 0.12, 'yzZ'); M.quad('dirt', [x - s, y + 0.03, z + s], [x + s, y + 0.03, z + s], [x + s, y + 0.03, z - s], [x - s, y + 0.03, z - s]); if (kind) { C.inst(`tree${kind - 1}${Math.floor(r() * 2)}`, x, y, z, r() * 6.3, 0.92 + r() * 0.22); C.inst('bush80', x, y + 0.03, z, r() * 6, 0.9); } else { const ry = r() * 6.3, sc = 0.72 + r() * 0.3; C.inst('palm_a', x, y, z, ry, sc); fairy(C, x, y, z, sc); } uplight(C, x, y, z, kind); for (let i = 0; i < 4; i++) C.inst(r() < 0.4 ? 'shrub' : 'grass', x + (r() - 0.5) * 0.7, y + 0.02, z + (r() - 0.5) * 0.7, r() * 6, 0.9); C.box(x - 0.18, 0, z - 0.18, x + 0.18, 5, z + 0.18); }
export function promenade(C: Ctx) {
  const { M } = C, { x0, x1 } = PROM, z0 = -205, z1 = 205, y = SIDEWALK; M.frame(0, 0, 0); M.tint = [1, 1, 1]; const r = rng(5);
  for (let z = z0; z < z1; z += 20) { const q: any = { tint: [1, 1, 1] }; M.quad('curb', [x1, 0, z + 20], [x1, 0, z], [x1, y, z], [x1, y, z + 20], q); M.quad('curb', [x1 - 0.17, y, z + 20], [x1, y, z + 20], [x1, y, z], [x1 - 0.17, y, z], q);
    M.quad('promenade', [x0 + 3, y, z + 20], [x1 - 0.17, y, z + 20], [x1 - 0.17, y, z], [x0 + 3, y, z]); M.quad('granite', [x0, y, z + 20], [x0 + 3, y, z + 20], [x0 + 3, y, z], [x0, y, z]);
    // sea wall with steel railing
    M.box('limestone', x0 - 0.45, y - 2.4, z, x0, y + 0.42, z + 20, 'yzZ'); M.tint = [1, 0.70, 0.36]; M.box('neon', x0 + 0.002, y + 0.30, z + 0.4, x0 + 0.03, y + 0.335, z + 19.6, 'x'); M.tint = [0.05, 0.62, 1]; M.box('neon', x0 - 0.49, y + 0.06, z, x0 - 0.45, y + 0.11, z + 20, 'X'); M.tint = [1, 1, 1]; for (const d of [5, 15]) C.lamp(x0 + 0.5, y + 0.42, z + d, 0xffb469, 0.34, 7, { size: 0.5 }); for (let k = 0; k < 10; k++) { const p = z + k * 2 + 1; M.tube('alu', [x0 - 0.22, y + 0.42, p], [x0 - 0.22, y + 1.12, p], 0.024, 0.024, 8, false); } for (const h of [0.7, 0.9, 1.12]) M.tube('alu', [x0 - 0.22, y + h, z], [x0 - 0.22, y + h, z + 20], h > 1 ? 0.03 : 0.014, h > 1 ? 0.03 : 0.014, 8, false); }
  C.box(x0 - 0.5, -3, z0, x0, 2.5, z1); C.box(x0, -1, z0, x1, y, z1);
  for (let i = 0; i < 22; i++) { const z = z0 + 14 + i * 18.4; if (Math.abs(z) < 10) continue; const x = x1 - 3.2; treePit(C, x, z, r); if (i % 2) { C.inst('bench', x0 + 3.4, y, z + 4, -Math.PI / 2, 1); C.box(x0 + 3.05, 0, z + 3.05, x0 + 3.75, 0.6, z + 4.95); bin(C, x0 + 3.3, z + 6, false); } streetLamp(C, x1 - 1.0, z + 9, 1, 0, 9, 2, 2.4); if (i % 3 === 0) { // raised planter
      const px = x0 + 8.5; M.tint = [1, 1, 1]; M.box('travertine', px - 1.5, y, z - 3.2, px + 1.5, y + 0.48, z + 3.2, 'y'); M.box('grass', px - 1.25, y, z - 2.95, px + 1.25, y + 0.5, z + 2.95, 'yxXzZ'); C.box(px - 1.5, 0, z - 3.2, px + 1.5, y + 0.48, z + 3.2); for (let k = 0; k < 14; k++) C.inst(r() < 0.5 ? 'shrub' : 'grass', px + (r() - 0.5) * 2.1, y + 0.47, z + (r() - 0.5) * 5.4, r() * 6, 1.4 + r() * 0.6); C.inst('palm_b', px, y + 0.4, z, r() * 6, 0.9); uplight(C, px, y + 0.5, z, 0); } }
  // armour rocks at the waterline
  for (let i = 0; i < 330; i++) { const z = z0 + r() * (z1 - z0), t = r(); C.inst(r() < 0.6 ? 'rock_a' : 'rock_b', x0 - 1.6 - t * 6.2, -0.75 - t * 1.35 + r() * 0.3, z, r() * 6.3, 0.8 + r() * 0.75); }
  void SEA_X;
}
/** What a lamp post carries besides the lamp: base flange, hatch, bands, camera pair, speaker, banner arms. */
function streetLampTrim(C: Ctx, x: number, z: number, dx: number, dz: number, h: number) {
  const { M } = C, y = SIDEWALK, id = Math.abs(Math.round(x * 3.7) + Math.round(z * 5.3)); M.tint = [0.34, 0.35, 0.37]; M.tube('metald', [x, y + 0.06, z], [x, y + 0.10, z], 0.19, 0.18, 12); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; M.tube('metalw', [x + Math.cos(a) * 0.155, y + 0.10, z + Math.sin(a) * 0.155], [x + Math.cos(a) * 0.155, y + 0.135, z + Math.sin(a) * 0.155], 0.014, 0.014, 6); } M.tube('metald', [x, y + 0.10, z], [x, y + 1.05, z], 0.125, 0.118, 8); for (const b of [1.05, 2.7, 4.4]) M.tube('metald', [x, y + b, z], [x, y + b + 0.06, z], 0.112, 0.112, 12); M.box('metald', x - 0.055, y + 0.42, z - 0.13, x + 0.055, y + 0.78, z + 0.13, '');
  M.tint = [[0.95, 0.62, 0.05], [0.85, 0.85, 0.85], [0.75, 0.08, 0.05]][id % 3] as [number, number, number]; for (const b of [1.35, 1.5]) M.tube('metalw', [x, y + b, z], [x, y + b + 0.07, z], 0.094, 0.094, 12, false);
  if (id % 2) { const px = -dz, pz = dx; M.tint = [0.7, 0.71, 0.73]; M.tube('metald', [x - px * 0.5, y + 4.9, z - pz * 0.5], [x + px * 0.5, y + 4.9, z + pz * 0.5], 0.018, 0.018, 7); for (const s of [-1, 1]) { const cx = x + px * 0.45 * s, cz = z + pz * 0.45 * s; M.box('plastic2', cx - 0.06, y + 4.70, cz - 0.06, cx + 0.06, y + 4.82, cz + 0.06, ''); M.lathe('dark', cx, cz, [[0.001, y + 4.62], [0.045, y + 4.64], [0.06, y + 4.70]], 12); } M.tint = [1, 0.06, 0.04]; M.box('neon', x - 0.012, y + 4.93, z - 0.012, x + 0.012, y + 4.95, z + 0.012, ''); }
  if (id % 3 === 0) { const px = -dz, pz = dx, w = 0.62; M.tint = [0.25, 0.25, 0.26]; for (const b of [3.0, 4.6]) M.tube('metald', [x, y + b, z], [x + px * (w + 0.1), y + b, z + pz * (w + 0.1)], 0.014, 0.014, 6); const c = [[0.05, 0.42, 0.48], [0.62, 0.10, 0.24], [0.68, 0.42, 0.06], [0.24, 0.12, 0.46]][id % 4] as [number, number, number]; M.tint = c; const a: [number, number, number] = [x + px * 0.09, y + 3.03, z + pz * 0.09], b: [number, number, number] = [x + px * w, y + 3.03, z + pz * w], t = 1.54; M.quad('fabric', a, b, [b[0], b[1] + t, b[2]], [a[0], a[1] + t, a[2]]); M.quad('fabric', b, a, [a[0], a[1] + t, a[2]], [b[0], b[1] + t, b[2]]); }
  M.tint = [1, 1, 1]; void h;
}
