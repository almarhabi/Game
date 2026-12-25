import * as THREE from 'three';
import { Mesher, pick, rng } from './mesher';
import { SHOPS, signUV } from './signs';
import { shopKind } from './windows';

export interface Ctx { lawns: import('./flora').Lawn[]; M: Mesher; box: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => void; inst: (n: string, x: number, y: number, z: number, ry?: number, s?: number, rx?: number) => void; lamp: (x: number, y: number, z: number, c: number, i: number, range: number, o?: any) => void; sites: import('./neon').Site[]; shopsAt: { x: number; z: number; ox: number; oz: number; sign: number; w: number; shut: boolean }[] }
type T3 = [number, number, number];
/** soot, rust and cold concrete: the city has been through a lot */
const GRIME: T3[] = [[0.62, 0.64, 0.68], [0.46, 0.5, 0.55], [0.7, 0.62, 0.54], [0.38, 0.42, 0.46], [0.78, 0.78, 0.8], [0.5, 0.42, 0.4], [0.42, 0.52, 0.52]];
const TINTS: Record<string, T3[]> = {
  render: [[1.05, 1.08, 1.12], [1, 0.97, 0.92], [1.08, 1.12, 1.2], [0.86, 0.86, 0.88], [0.98, 0.9, 0.8], [0.72, 0.72, 0.74]], plaster: [[1.08, 1.08, 1.08], [0.98, 0.94, 0.88], [0.82, 0.84, 0.86], [1.05, 0.96, 0.84]], stucco: [[1.1, 1.12, 1.14], [1, 0.93, 0.84], [0.95, 0.84, 0.72], [1.06, 1.05, 1.0], [0.8, 0.8, 0.8]], limestone: [[1.1, 1.13, 1.18], [1.08, 1.04, 0.98], [1, 1, 1]], travertine: [[1, 1, 1], [1.05, 1.08, 1.12], [0.88, 0.86, 0.85]], concrete: [[1, 1, 1]], marblew: [[1, 1, 1]], blocks: [[1, 0.95, 0.88]],
};
export interface Style { name: string; wall: string[]; band: string; bay: [number, number]; win: [number, number]; sill: number; fh: number; kind: number; tint: number; frame: string; balc: number; rail: 'glass' | 'bars' | 'solid'; trim: boolean; pil: boolean; ac: number }
export const STYLES: Style[] = [
  { name: 'modern', wall: ['render', 'plaster'], band: 'travertine', bay: [3.2, 4.2], win: [1.9, 1.75], sill: 0.85, fh: 3.3, kind: 0, tint: 0.35, frame: 'metald', balc: 0.4, rail: 'glass', trim: false, pil: false, ac: 0.12 },
  { name: 'stone', wall: ['limestone', 'travertine'], band: 'limestone', bay: [3.0, 3.6], win: [1.35, 1.9], sill: 0.7, fh: 3.5, kind: 0, tint: 0.2, frame: 'bronze', balc: 0.3, rail: 'bars', trim: true, pil: true, ac: 0.1 },
  { name: 'office', wall: ['travertine', 'concrete'], band: 'alu', bay: [2.4, 3.0], win: [9, 1.9], sill: 0.75, fh: 3.6, kind: 2, tint: 0.75, frame: 'alu', balc: 0, rail: 'glass', trim: false, pil: false, ac: 0 },
  { name: 'curtain', wall: ['marbleb', 'concrete'], band: 'alu', bay: [1.6, 1.9], win: [9, 2.75], sill: 0.42, fh: 3.7, kind: 2, tint: 0.9, frame: 'alu', balc: 0, rail: 'glass', trim: false, pil: false, ac: 0 },
  { name: 'heritage', wall: ['plaster', 'stucco'], band: 'plaster', bay: [3.2, 3.8], win: [1.1, 1.8], sill: 0.75, fh: 3.7, kind: 0, tint: 0.1, frame: 'wood', balc: 0, rail: 'bars', trim: true, pil: false, ac: 0.15 },
  { name: 'old', wall: ['stucco', 'render'], band: 'concrete', bay: [2.8, 3.4], win: [1.25, 1.35], sill: 0.95, fh: 3.1, kind: 0, tint: 0.25, frame: 'white', balc: 0.35, rail: 'solid', trim: false, pil: false, ac: 0.4 },
];
let sid = 1;
/** A pane whose room is ray-traced in the shader. x,y = lower left. */
export function pane(M: Mesher, x: number, y: number, w: number, h: number, z: number, kind: number, tint: number, depth = 4.2, seed = sid++ * 1.37 + 0.11) { M.quad('window', [x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], { a: [0, 0, w, h, w, 0, w, h, w, h, w, h, 0, h, w, h], b: [seed, kind, depth, tint] }); }
/** Recessed window: reveals, frame, mullions, sill. */
export function windowUnit(M: Mesher, wall: string, x: number, y: number, w: number, h: number, o: { rd?: number; frame?: string; kind?: number; tint?: number; mull?: number; trans?: boolean; sill?: boolean }) {
  const rd = o.rd ?? 0.2, f = o.frame ?? 'metald', x1 = x + w, y1 = y + h; const t = M.tint;
  M.quad(wall, [x, y, 0], [x, y, -rd], [x, y1, -rd], [x, y1, 0]); M.quad(wall, [x1, y, -rd], [x1, y, 0], [x1, y1, 0], [x1, y1, -rd]); M.quad(wall, [x, y1, -rd], [x1, y1, -rd], [x1, y1, 0], [x, y1, 0]); M.quad(o.sill ? 'limestone' : wall, [x, y, 0], [x1, y, 0], [x1, y, -rd], [x, y, -rd]);
  M.tint = [1, 1, 1]; const fw = 0.055, z0 = -rd, z1 = -rd + 0.05; pane(M, x, y, w, h, -rd + 0.012, o.kind ?? 0, o.tint ?? 0.3);
  M.box(f, x, y, z0, x + fw, y1, z1, 'zxyY'); M.box(f, x1 - fw, y, z0, x1, y1, z1, 'zXyY'); M.box(f, x + fw, y1 - fw, z0, x1 - fw, y1, z1, 'zxXY'); M.box(f, x + fw, y, z0, x1 - fw, y + fw, z1, 'zxXy');
  const n = o.mull ?? Math.max(1, Math.round(w / 0.95)); for (let i = 1; i < n; i++) { const c = x + w * i / n; M.box(f, c - 0.03, y + fw, z0, c + 0.03, y1 - fw, z1, 'zyY'); } if (o.trans) M.box(f, x + fw, y + h * 0.74, z0, x1 - fw, y + h * 0.74 + 0.05, z1, 'zxX');
  if (o.sill) M.box('limestone', x - 0.08, y - 0.07, -0.02, x1 + 0.08, y, 0.07, 'z'); M.tint = t;
}
export function railing(M: Mesher, kind: string, x0: number, x1: number, y: number, d: number, tint: T3, wall: string) {
  const h = 1.05; if (kind === 'solid') { M.box(wall, x0, y, d - 0.12, x1, y + h - 0.1, d, 'y'); M.box(wall, x0, y, 0, x0 + 0.12, y + h - 0.1, d - 0.12, 'yzZ'); M.box(wall, x1 - 0.12, y, 0, x1, y + h - 0.1, d - 0.12, 'yzZ'); M.box('metald', x0 + 0.02, y + h, d - 0.08, x1 - 0.02, y + h + 0.04, d - 0.04); return; }
  const m = 'metald'; const T = M.tint; M.tint = [1, 1, 1]; M.box(m, x0, y + h - 0.04, d - 0.05, x1, y + h, d, ''); M.box(m, x0, y + h - 0.04, 0, x0 + 0.05, y + h, d - 0.05, 'zZ'); M.box(m, x1 - 0.05, y + h - 0.04, 0, x1, y + h, d - 0.05, 'zZ');
  if (kind === 'glass') { M.quad('glasst', [x0 + 0.04, y + 0.06, d - 0.025], [x1 - 0.04, y + 0.06, d - 0.025], [x1 - 0.04, y + h - 0.05, d - 0.025], [x0 + 0.04, y + h - 0.05, d - 0.025]); M.quad('glasst', [x0 + 0.025, y + 0.06, 0], [x0 + 0.025, y + 0.06, d - 0.05], [x0 + 0.025, y + h - 0.05, d - 0.05], [x0 + 0.025, y + h - 0.05, 0]); M.quad('glasst', [x1 - 0.025, y + 0.06, d - 0.05], [x1 - 0.025, y + 0.06, 0], [x1 - 0.025, y + h - 0.05, 0], [x1 - 0.025, y + h - 0.05, d - 0.05]); for (const x of [x0, x1 - 0.05]) M.box(m, x, y, d - 0.05, x + 0.05, y + h, d, 'yY'); }
  else { const n = Math.round((x1 - x0) / 0.125); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0 - 0.018) * i / n; M.box(m, x, y, d - 0.035, x + 0.018, y + h - 0.04, d - 0.017, 'yYz'); } const k = Math.round(d / 0.14); for (let i = 1; i < k; i++) { const z = d * i / k; M.box(m, x0 + 0.015, y, z, x0 + 0.033, y + h - 0.04, z + 0.018, 'yYX'); M.box(m, x1 - 0.033, y, z, x1 - 0.015, y + h - 0.04, z + 0.018, 'yYx'); } M.box(m, x0, y + 0.08, d - 0.035, x1, y + 0.11, d - 0.012, ''); }
  M.tint = T;
}
/** Upper-floor façade in the current frame. */
function facade(C: Ctx, W: number, y0: number, floors: number, S: Style, wall: string, tint: T3, r: () => number, front: boolean, rich: boolean, org: { x: number; y: number; z: number; q: number }, holes: Hole[] = []) {
  const { M } = C; for (const h of holes) if (h.q === org.q) C.sites[C.sites.length - 1].occ[h.q].push([h.u0 - 1.5, org.y - 0.15 + h.f * S.fh - 1.2, h.u1 + 1.5, org.y - 0.15 + (h.f + 1) * S.fh + 0.6]); const ribbon = S.win[0] > 5; const n = Math.max(1, Math.round((W - 0.8) / (S.bay[0] + r() * (S.bay[1] - S.bay[0])))); const m0 = 0.4, bw = (W - 2 * m0) / n; const balcCols = new Set<number>(); if (S.balc && rich) for (let i = 0; i < n; i++) if (r() < S.balc * (front ? 1.2 : 0.5)) balcCols.add(i);
  const roshan = new Set<number>(); if (S.name === 'heritage' && rich) for (let i = 0; i < n; i++) if (r() < 0.5) roshan.add(i);
  for (let f = 0; f < floors; f++) {
    const y = y0 + f * S.fh, yt = y + S.fh; M.tint = tint;
    if (ribbon) {
      const a = y + S.sill, b = Math.min(yt - 0.35, a + S.win[1]); C.sites[C.sites.length - 1].ribs[org.q].push([0.35, org.y - 0.15 + a, W - 0.35, org.y - 0.15 + b]); M.quad(wall, [0, y, 0], [W, y, 0], [W, a, 0], [0, a, 0]); M.quad(wall, [0, b, 0], [W, b, 0], [W, yt, 0], [0, yt, 0]); const e = 0.35; M.quad(wall, [0, a, 0], [e, a, 0], [e, b, 0], [0, b, 0]); M.quad(wall, [W - e, a, 0], [W, a, 0], [W, b, 0], [W - e, b, 0]); const k = Math.max(1, Math.round((W - 2 * e) / 7.5)); for (let i = 0; i < k; i++) { const xa = e + (W - 2 * e) * i / k, xb = e + (W - 2 * e) * (i + 1) / k; windowUnit(M, wall, xa, a, xb - xa, b - a, { rd: 0.12, frame: S.frame, kind: 2, tint: S.tint, mull: Math.round((xb - xa) / 1.5) }); if (i) { M.tint = [1, 1, 1]; M.box(S.frame, xa - 0.06, a, -0.12, xa + 0.06, b, S.name === 'curtain' ? 0.16 : 0.05, 'zyY'); M.tint = tint; } }
      if (S.name === 'curtain') { M.tint = [1, 1, 1]; const q = Math.round(W / 3); for (let i = 0; i <= q; i++) { const x = W * i / q; M.box('alu', x - 0.035, y, 0, x + 0.035, yt, 0.2, 'zyY'); } }
      continue;
    }
    const plan: { x: number; w: number; y: number; h: number; bal: boolean; ro: boolean }[] = []; for (let i = 0; i < n; i++) { const bal = balcCols.has(i), ro = roshan.has(i); const ww = Math.min(bw - 0.5, bal ? Math.max(S.win[0], 1.7) : S.win[0]); const wy = bal ? 0.06 : S.sill, wh = bal ? 2.35 : S.win[1]; plan.push({ x: m0 + bw * (i + 0.5) - ww / 2, w: ww, y: y + wy, h: wh, bal, ro }); }
    let px = 0; const H = holes.find(h => h.q === org.q && h.f === f); if (H) for (let i = plan.length - 1; i >= 0; i--) if (plan[i].x + plan[i].w > H.u0 - 0.5 && plan[i].x < H.u1 + 0.5) plan.splice(i, 1);
    if (H) { const span = (a: number, b: number) => { if (b - a < 0.01) return; let q = a; for (const p of plan) { if (p.x < a || p.x > b) continue; M.quad(wall, [q, y, 0], [p.x, y, 0], [p.x, yt, 0], [q, yt, 0]); M.quad(wall, [p.x, y, 0], [p.x + p.w, y, 0], [p.x + p.w, p.y, 0], [p.x, p.y, 0]); M.quad(wall, [p.x, p.y + p.h, 0], [p.x + p.w, p.y + p.h, 0], [p.x + p.w, yt, 0], [p.x, yt, 0]); q = p.x + p.w; } M.quad(wall, [q, y, 0], [b, y, 0], [b, yt, 0], [q, yt, 0]); }; span(0, H.u0); span(H.u1, W); }
    else { for (const p of plan) { M.quad(wall, [px, y, 0], [p.x, y, 0], [p.x, yt, 0], [px, yt, 0]); M.quad(wall, [p.x, y, 0], [p.x + p.w, y, 0], [p.x + p.w, p.y, 0], [p.x, p.y, 0]); M.quad(wall, [p.x, p.y + p.h, 0], [p.x + p.w, p.y + p.h, 0], [p.x + p.w, yt, 0], [p.x, yt, 0]); px = p.x + p.w; } M.quad(wall, [px, y, 0], [W, y, 0], [W, yt, 0], [px, yt, 0]); }
    const occ = C.sites[C.sites.length - 1].occ[org.q], oy = org.y - 0.15; plan.forEach((p, i) => { C.sites[C.sites.length - 1].wins[org.q].push([p.x, oy + p.y, p.w, p.h, p.bal ? 1 : p.ro ? 2 : 0]);
      if (p.bal) occ.push([p.x - 0.5, oy + y - 0.2, p.x + p.w + 0.5, oy + yt - 0.3]); else if (p.ro) occ.push([p.x - 0.6, oy + y, p.x + p.w + 0.6, oy + yt]);
      M.tint = tint;
      if (p.ro) { // carved wooden bay window of old Jeddah
        const a = p.x - 0.45, b = p.x + p.w + 0.45, yb = y + 0.35, yh = yt - 0.35, d = 0.72; M.tint = [1, 1.1, 1]; M.box('roshan', a - 0.06, yb - 0.16, 0, b + 0.06, yb, d + 0.06, 'z'); M.box('roshan', a - 0.1, yh, 0, b + 0.1, yh + 0.14, d + 0.12, 'z'); M.box('roshan', a - 0.05, yh + 0.14, 0, b + 0.05, yh + 0.26, d + 0.05, 'z'); const k = 3; for (let j = 0; j <= k; j++) { const x = a + (b - a) * j / k; M.box('roshan', x - 0.045, yb, d - 0.05, x + 0.045, yh, d + 0.03, 'yY'); } for (const q of [0.36, 0.7]) M.box('roshan', a, yb + (yh - yb) * q - 0.04, d - 0.05, b, yb + (yh - yb) * q + 0.04, d + 0.025, 'xX'); M.tint = [0.9, 0.9, 0.9]; M.box('roshan', a, yb, 0, b, yh, d, 'zyY'); M.tint = tint; return; }
      windowUnit(M, wall, p.x, p.y, p.w, p.h, { rd: S.trim ? 0.26 : 0.2, frame: S.frame, kind: S.kind, tint: S.tint, trans: S.trim, sill: !p.bal && S.trim });
      if (S.trim && !p.bal) { M.tint = [1.05, 1.03, 1]; const e = 0.13; M.box(S.band, p.x - e, p.y, 0, p.x, p.y + p.h, 0.05, 'zyY'); M.box(S.band, p.x + p.w, p.y, 0, p.x + p.w + e, p.y + p.h, 0.05, 'zyY'); M.box(S.band, p.x - e - 0.05, p.y + p.h, 0, p.x + p.w + e + 0.05, p.y + p.h + 0.2, 0.09, 'z'); }
      if (p.bal) { const a = p.x - 0.45, b = p.x + p.w + 0.45, d = 1.25; M.tint = tint; M.box(wall, a, y - 0.17, 0, b, y, d, 'z'); railing(M, S.rail, a, b, y, d, tint, wall); if (r() < 0.45) { const w = M.w([a + 0.55, y, 0.42]); C.inst('ac', w[0], w[1], w[2], org.q * Math.PI / 2, 1); } if (r() < 0.25) { const w = M.w([b - 0.4, y, 0.8]); C.inst('pot', w[0], w[1], w[2], r() * 6, 0.8 + r() * 0.4); } }
      else if (rich && r() < S.ac) { // split unit on brackets with its pipe run
        const x = p.x + p.w / 2 - 0.4 + (r() - 0.5) * 0.3, yy = p.y - 0.82; occ.push([x, oy + yy, x + 0.9, oy + yy + 0.7]); const w = M.w([x + 0.4, yy, 0.24]); C.inst('ac', w[0], w[1], w[2], org.q * Math.PI / 2, 0.82); M.tint = [1, 1, 1]; M.box('metalw', x + 0.05, yy - 0.05, 0, x + 0.09, yy, 0.42, 'z'); M.box('metalw', x + 0.71, yy - 0.05, 0, x + 0.75, yy, 0.42, 'z'); M.box('white', x + 0.86, yy + 0.1, 0, x + 0.93, yt - 0.3, 0.06, 'zy'); }
    });
    M.tint = tint; if (S.pil && front) for (let i = 0; i <= n; i++) { const x = m0 + bw * i; M.box(S.band, Math.max(0, x - 0.2), y, 0, Math.min(W, x + 0.2), yt, 0.09, 'zyY'); }
    if (S.trim || (S.name === 'modern' && f % 2 === 0)) { M.tint = S.trim ? [1.05, 1.02, 0.98] : tint; M.box(S.band, 0, yt - 0.13, 0, W, yt, 0.07, 'z'); }
  }
}
export function shopfront(C: Ctx, x0: number, x1: number, H: number, sign: number, r: () => number, closed: boolean, org: { q: number }) {
  const { M } = C, W = x1 - x0; const uv = signUV(sign); M.tint = [1, 1, 1]; const sy = H - 1.0, st = H - 0.2, d = 0.16; const a: T3 = [x0 + 0.12, sy, d], b: T3 = [x1 - 0.12, st, d]; M.quad('sign', [a[0], a[1], d], [b[0], a[1], d], [b[0], b[1], d], [a[0], b[1], d], { uv: [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]] }); M.box('metald', a[0], sy, 0, b[0], st, d - 0.002, 'zZ');
  const zi = -0.4, top = sy - 0.12; M.quad('granite', [x0, 0, 0], [x1, 0, 0], [x1, 0, zi], [x0, 0, zi]); M.quad('plaster', [x0 + 0.3, top, zi], [x1 - 0.3, top, zi], [x1 - 0.3, top, 0], [x0 + 0.3, top, 0]); M.quad('plaster', [x0, top, 0], [x1, top, 0], [x1, H, 0], [x0, H, 0]);
  for (const s of [0, 1]) { const xa = s ? x1 - 0.3 : x0, xb = xa + 0.3; M.box('marbleb', xa, 0, zi, xb, top, 0, s ? 'zXy' : 'zxy'); }
  const u0 = x0 + 0.3, u1 = x1 - 0.3, w = u1 - u0;
  if (closed) { M.quad('shutter', [u0, 0, zi + 0.06], [u1, 0, zi + 0.06], [u1, top, zi + 0.06], [u0, top, zi + 0.06]); return; }
  pane(M, u0, 0.02, w, top - 0.02, zi, shopKind(sign), 0.08, 6.5, 500 + sign * 7.7 + r()); const n = Math.max(2, Math.round(w / 1.25)); const f = r() < 0.5 ? 'metald' : 'alu'; for (let i = 0; i <= n; i++) { const x = u0 + (w - 0.06) * i / n; M.box(f, x, 0, zi, x + 0.06, top, zi + 0.07, 'zyY'); } M.box(f, u0, 2.25, zi, u1, 2.31, zi + 0.06, 'zxX'); M.box(f, u0, 0, zi, u1, 0.09, zi + 0.06, 'zxXy'); M.box(f, u0, top - 0.07, zi, u1, top, zi + 0.06, 'zxXY');
  const di = Math.floor(n / 2), dx = u0 + w * di / n; M.box('alu', dx + 0.1, 0.85, zi + 0.07, dx + 0.13, 1.45, zi + 0.12, ''); 
  if (r() < 0.35) { const c: T3 = pick(r, [[0.5, 0.12, 0.1], [0.14, 0.3, 0.2], [0.8, 0.72, 0.6], [0.16, 0.2, 0.32]]); M.tint = c; const ya = sy - 0.04, yb = ya - 0.55, z = 1.15; M.quad('fabric', [x0 + 0.1, yb, z], [x1 - 0.1, yb, z], [x1 - 0.1, ya, 0.02], [x0 + 0.1, ya, 0.02]); M.quad('fabric', [x1 - 0.1, yb, z - 0.01], [x0 + 0.1, yb, z - 0.01], [x0 + 0.1, ya, 0.01], [x1 - 0.1, ya, 0.01]); M.quad('fabric', [x0 + 0.1, yb - 0.2, z], [x1 - 0.1, yb - 0.2, z], [x1 - 0.1, yb, z], [x0 + 0.1, yb, z]); M.tint = [1, 1, 1]; }
  const w0 = M.w([(x0 + x1) / 2, H - 0.6, 1.15]); { const a = M.w([(x0 + x1) / 2, 0, 0]), b = M.w([(x0 + x1) / 2, 0, 1]); C.shopsAt.push({ x: a[0], z: a[2], ox: b[0] - a[0], oz: b[2] - a[2], sign, w: x1 - x0, shut: false }); } const sp = SHOPS[sign]; const cc = new THREE.Color(sp[2]).lerp(new THREE.Color(sp[3]), 0.5).lerp(new THREE.Color(1, 0.86, 0.68), 0.65); C.lamp(w0[0], w0[1], w0[2], cc.getHex(), 0.75, 8.5, { shop: 1 });
}
export interface Hole { q: number; f: number; u0: number; u1: number }
export interface BOpt { holes?: Hole[];  floors: number; style: number; gf?: number; shops?: (number | null)[][]; seed: number; fronts: boolean[]; rich?: boolean; roofStuff?: boolean; noBody?: boolean; wall?: string; tint?: T3; skipGF?: boolean[] }
/** fronts: [south, east, north, west] = has shops on that side */
export function building(C: Ctx, x0: number, z0: number, x1: number, z1: number, o: BOpt) {
  const { M } = C; const r = rng(o.seed); for (let i = 0; i < 4; i++) r(); const S = STYLES[o.style]; const wall = o.wall ?? pick(r, S.wall), tint = o.tint ?? (pick(r, TINTS[wall] ?? [[1, 1, 1]] as T3[]).map((v, i) => v * GRIME[o.seed % GRIME.length][i]) as T3); const gf = o.gf ?? 4.4, base = 0.15; const top = base + gf + o.floors * S.fh; const rich = o.rich ?? true; C.sites.push({ x0, z0, x1, z1, top, gf, floors: o.floors, fh: S.fh, fronts: o.fronts, seed: o.seed, home: !!o.noBody, kind: S.kind, occ: [[], [], [], []], wins: [[], [], [], []], ribs: [[], [], [], []], bays: [[], [], [], []] });
  const sides = [[x0, z1, x1 - x0], [x1, z1, z1 - z0], [x1, z0, x1 - x0], [x0, z0, z1 - z0]];
  sides.forEach(([ox, oz, W], q) => {
    M.frame(ox, base, oz, q); const org = { x: ox, y: base, z: oz, q };
    if (!o.skipGF?.[q]) {
      if (o.fronts[q]) { const n = Math.max(1, Math.round(W / (4.6 + r() * 2.2))); for (let i = 0; i < n; i++) { const a = W * i / n, b = W * (i + 1) / n; let s = o.shops?.[q]?.[i] ?? null; if (s === null) do s = Math.floor(r() * SHOPS.length); while (SHOPS[s][5] !== 'x'); M.tint = tint; const shut = r() < 0.1; C.sites[C.sites.length - 1].bays[q].push([a, b, gf - 0.15, s!, shut ? 1 : 0]); shopfront(C, a, b, gf - 0.15, s!, r, shut, org); M.tint = tint; } M.tint = [1, 1, 1]; M.box(S.band, 0, gf - 0.15, 0, W, gf, 0.22, 'z'); M.tint = tint; }
      else { // service side: plinth, vents, a steel door, high windows
        M.tint = [0.9, 0.88, 0.86]; M.box('granite', 0, 0, 0, W, 0.55, 0.05, 'zy'); M.tint = tint; const n = Math.max(1, Math.floor(W / 4.2)); let px = 0; for (let i = 0; i < n; i++) { const w = 1.4, x = W * (i + 0.5) / n - w / 2, y = 2.1, h = 1.2; M.quad(wall, [px, 0.5, 0], [x, 0.5, 0], [x, gf, 0], [px, gf, 0]); M.quad(wall, [x, 0.5, 0], [x + w, 0.5, 0], [x + w, y, 0], [x, y, 0]); M.quad(wall, [x, y + h, 0], [x + w, y + h, 0], [x + w, gf, 0], [x, gf, 0]); windowUnit(M, wall, x, y, w, h, { frame: S.frame, kind: 0, tint: 0.5 }); C.sites[C.sites.length - 1].wins[q].push([x, y, w, h, 3]); px = x + w; } M.quad(wall, [px, 0.5, 0], [W, 0.5, 0], [W, gf, 0], [px, gf, 0]); if (W > 8) { M.tint = [1, 1, 1]; const x = W * 0.5 + (r() - 0.5) * 1.2; M.box('metald', x - 0.55, 0, 0, x + 0.55, 2.2, 0.06, 'zy'); M.box('alu', x + 0.38, 0.95, 0.06, x + 0.42, 1.15, 0.11, 'z'); } }
    }
    M.frame(ox, base + gf, oz, q); facade(C, W, 0, o.floors, S, wall, tint, r, o.fronts[q], rich, { ...org, y: base + gf }, o.holes);
    // parapet
    M.frame(ox, top, oz, q); M.tint = tint; const ph = 1.05; M.quad(wall, [0, 0, 0], [W, 0, 0], [W, ph, 0], [0, ph, 0]); M.quad(wall, [W - 0.2, 0, -0.2], [0.2, 0, -0.2], [0.2, ph, -0.2], [W - 0.2, ph, -0.2]); M.tint = [1, 0.98, 0.95]; M.box(S.trim ? S.band : 'concrete', -0.05, ph, -0.25, W + 0.05, ph + 0.08, 0.06, ''); if (S.trim) M.box(S.band, -0.1, -0.1, 0, W + 0.1, 0.18, 0.28, 'z');
  });
  M.frame(0, 0, 0, 0); M.tint = [1, 1, 1]; M.quad('roof', [x0, top, z1], [x1, top, z1], [x1, top, z0], [x0, top, z0]);
  if (o.roofStuff !== false) {
    const cx = x0 + (x1 - x0) * (0.3 + r() * 0.4), cz = (z0 + z1) / 2; M.tint = tint; M.box(wall, cx - 1.7, top, cz - 2.2, cx + 1.7, top + 2.8, cz + 2.2, 'y'); M.tint = [1, 1, 1]; M.box('concrete', cx - 1.85, top + 2.8, cz - 2.35, cx + 1.85, top + 2.95, cz + 2.35, ''); M.box('metald', cx + 1.7, top, cz - 0.5, cx + 1.75, top + 2.1, cz + 0.5, 'x');
    const n = 1 + Math.floor(r() * 3); for (let i = 0; i < n; i++) { const tx = x0 + 2 + r() * (x1 - x0 - 4), tz = z0 + 2 + r() * (z1 - z0 - 4); if (Math.abs(tx - cx) < 3 && Math.abs(tz - cz) < 3.5) continue; M.lathe('white', tx, tz, [[0.75, top + 0.35], [0.78, top + 0.5], [0.78, top + 1.0], [0.8, top + 1.03], [0.78, top + 1.06], [0.78, top + 1.6], [0.62, top + 1.8], [0.2, top + 1.9], [0.001, top + 1.92]], 14); for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) M.box('concrete', tx + a - 0.1, top, tz + b - 0.1, tx + a + 0.1, top + 0.36, tz + b + 0.1, 'y'); }
    for (let i = 0; i < 2 + r() * 3; i++) C.inst('ac', x0 + 1.5 + r() * (x1 - x0 - 3), top, z0 + 1.2 + r() * 2, r() < 0.5 ? 0 : Math.PI, 1); if (r() < 0.7) { const dx = x0 + 1.5 + r() * (x1 - x0 - 3), dz = z1 - 1.6; M.tube('metalw', [dx, top, dz], [dx, top + 0.7, dz], 0.03, 0.03, 6); const B = 10; void B; M.lathe('metalw', dx, dz, [[0.02, top + 0.68], [0.25, top + 0.74], [0.42, top + 0.9]], 14); }
  }
  if (!o.noBody) C.box(x0, 0, z0, x1, top + 1, z1); return top;
}
