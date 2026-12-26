import * as THREE from 'three';
import type { Assets } from '../core/assets';
import { GAITS, makePerson, throng, type ClipName, type Person, type TaskName } from '../game/people';
import type { HeldName } from '../game/held';
import { BLOCKS, PROM, SIDEWALK, type Block } from '../world/layout';
import { JUNCTIONS } from '../world/street';
import type { Box } from '../world/world';
import { rng } from '../world/mesher';
import { G } from '../render/globals';

type V2 = [number, number];
/** One place on a route: walk there, then do something for a while. */
export interface Stop { x: number; z: number; ry?: number; wait?: number; clip?: ClipName; task?: TaskName; give?: HeldName; drop?: HeldName }
/** Somebody with something to do at a fixed place. */
export interface Act {
  look: string | string[]; p: [number, number, number]; ry: number; clip?: ClipName; task?: TaskName; items?: [HeldName, ('R' | 'L')?][];
  /** opening hours; may run past midnight */ h?: V2;
  /** share of these people who stay out in the rain */ rain?: number;
  /** conversation number: members take turns to speak and look at each other */ chat?: number;
  /** what they look at while nothing else is going on */ at?: [number, number, number];
  /** little breaks between the main activity */ also?: ClipName[];
  route?: Stop[]; gait?: ClipName; v?: number; /** index of the football match this child plays in */ game?: number;
}
interface Actor { a: Act; s: number; p: Person | null; busy: boolean; pos: THREE.Vector3; yaw: number; i: number; t: number; v: number; brk: number; look: number; d: number; stay: boolean; fast: boolean }
/** Something a passer-by can stop and use. ry: the way the person faces while using it. */
export interface Spot { kind: 'seat' | 'vend' | 'window'; x: number; z: number; ry: number; used?: boolean }
interface Path { n: number; x: Float32Array; z: Float32Array; tx: Float32Array; tz: Float32Array; free: Uint16Array; closed: boolean; spots: { i: number; s: Spot }[]; cross: { i: number; c: Cross; end: 0 | 1 }[] }
interface Cross { a: V2; b: V2; /** junction and the signal groups that have to be green on the other road */ j: number; g: V2; wide: boolean; pa: Path; ia: number; pb: Path; ib: number }
type Mode = 'walk' | 'stand' | 'goto' | 'use' | 'sitdown' | 'sit' | 'standup' | 'wait' | 'cross' | 'off';
interface Ped { p: Person; path: Path; S: number; dir: 1 | -1; lat: number; off: number; v: number; want: number; pos: THREE.Vector3; yaw: number; mode: Mode; t: number; scared: number; wetOk: boolean; push: THREE.Vector2; mates: Ped[]; lead: Ped | null; slot: number; goal: { x: number; z: number; ry: number } | null; spot: Spot | null; cross: { c: Cross; end: 0 | 1 } | null; cool: number; look: number; habit: TaskName; kids: boolean; hand: Ped | null; speech: number }

interface Match { x: number; z: number; id: number; ball: THREE.Group; p: THREE.Vector3; v: THREE.Vector3; to: Actor | null; from: Actor | null; wait: number }
const R0 = 0.11, _bq = new THREE.Quaternion(); /** half-metre samples along a pavement */
const STEP = 0.5, BINS = 13, BW = 0.225, binAt = (b: number) => (b - 6) * BW, ALL = (1 << BINS) - 1;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = THREE.MathUtils.clamp;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _f = new THREE.Vector3();
/** How busy the pavements are over the day: early quiet, midday heat, long evenings. */
const BUSY: V2[] = [[0, 0.85], [1.5, 0.55], [3, 0.2], [5, 0.2], [7, 0.55], [9, 0.75], [12, 0.7], [14, 0.55], [16.5, 0.85], [18, 1], [23, 1], [24, 0.85]];
const busy = (h: number) => { for (let i = 1; i < BUSY.length; i++) if (h <= BUSY[i][0]) { const [a, x] = BUSY[i - 1], [b, y] = BUSY[i]; return x + (y - x) * (h - a) / (b - a); } return 0.85; };
const open = (h: V2 | undefined, t: number) => !h || (h[1] > 24 ? t >= h[0] || t < h[1] - 24 : t >= h[0] && t < h[1]);

/** Pavement life: walkers in ones, pairs and families, people at work or at rest, and what they do with each other. */
export class Crowd {
  peds: Ped[] = []; group = new THREE.Group(); statics: { p: Person; pos: THREE.Vector3 }[] = []; private r = rng(99); paths: Path[] = []; onScare: (p: THREE.Vector3) => void = () => {};
  hour = 20; view: THREE.Camera | null = null; /** how many placed people may be on show at once */ cap = 40; signal: Float32Array | number[] = []; private green: number[] = []; private acts: Actor[] = []; private rank = 0; private making = 0; private chats = new Map<number, { t: number; who: Actor | null }>(); private grid = new Map<number, Box[]>(); private walkways: V2[][] = []; crossings: Cross[] = []; private fresh = 4; private n = 0; private heading = new THREE.Vector3(); private last = new THREE.Vector3();
  constructor(public as: Assets, scene: THREE.Scene, boxes: Box[] = []) {
    scene.add(this.group); this.group.name = 'crowd'; this.group.add(throng.group); for (const b of boxes) { if (b[4] < 0.36 || b[1] > 1.3 || (b[3] - b[0]) * (b[5] - b[2]) > 9000) continue; for (let i = Math.floor(b[0] / 4); i <= Math.floor(b[3] / 4); i++) for (let j = Math.floor(b[2] / 4); j <= Math.floor(b[5] / 4); j++) { const k = i * 4096 + j; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(b); } }
    for (const b of BLOCKS) this.paths.push(this.path(this.ring(b, 2.55), true)); for (const x of [PROM.x1 - 6, PROM.x0 + 5.4]) this.paths.push(this.path([[x, -195], [x, 195]], false)); this.zebras();
  }
  /** True when a body of radius r fits at x, z. */
  fits(x: number, z: number, r = 0.32) { for (let i = Math.floor((x - r) / 4); i <= Math.floor((x + r) / 4); i++) for (let j = Math.floor((z - r) / 4); j <= Math.floor((z + r) / 4); j++) for (const b of this.grid.get(i * 4096 + j) ?? []) if (x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r) return false; return true; }
  private ring(b: Block, d: number): V2[] { const x0 = b.x0 + d, x1 = b.x1 - d, z0 = b.z0 + d, z1 = b.z1 - d, R = 3; const o: V2[] = []; const c = (cx: number, cz: number, a0: number) => { for (let i = 0; i <= 6; i++) { const a = a0 + i / 6 * Math.PI / 2; o.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R]); } }; c(x1 - R, z1 - R, 0); c(x0 + R, z1 - R, Math.PI / 2); c(x0 + R, z0 + R, Math.PI); c(x1 - R, z0 + R, Math.PI * 1.5); return o; }
  /** Samples a line every half metre and notes which strips of the pavement are clear there. */
  private path(pts: V2[], closed: boolean): Path {
    const P: V2[] = closed ? [...pts, pts[0]] : pts; const X: number[] = [], Z: number[] = []; let rest = 0;
    for (let i = 0; i < P.length - 1; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], L = Math.hypot(bx - ax, bz - az); let d = rest; for (; d < L; d += STEP) { X.push(ax + (bx - ax) * d / L); Z.push(az + (bz - az) * d / L); } rest = d - L; }
    const n = X.length, p: Path = { n, x: Float32Array.from(X), z: Float32Array.from(Z), tx: new Float32Array(n), tz: new Float32Array(n), free: new Uint16Array(n), closed, spots: [], cross: [] }; const at = (i: number) => closed ? (i + n) % n : clamp(i, 0, n - 1);
    for (let i = 0; i < n; i++) { const a = at(i - 2), b = at(i + 2), dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz) || 1; p.tx[i] = dx / l; p.tz[i] = dz / l; let m = 0; for (let k = 0; k < BINS; k++) { const s = binAt(k); if (this.fits(X[i] - p.tz[i] * s, Z[i] + p.tx[i] * s, 0.29)) m |= 1 << k; } p.free[i] = m; }
    return p;
  }
  /** Adds a walkway; weight makes it busier. */
  walkway(pts: V2[], weight = 1) { const p = this.path(pts, false); for (let i = 0; i < weight; i++) this.paths.push(p); this.walkways.push(pts); }
  private nearest(x: number, z: number, max: number): { p: Path; i: number; d: number } | null { let best: { p: Path; i: number; d: number } | null = null; for (const p of new Set(this.paths)) for (let i = 0; i < p.n; i += 2) { const d = Math.hypot(p.x[i] - x, p.z[i] - z); if (d < max && (!best || d < best.d)) best = { p, i, d }; } return best; }
  /** Zebra crossings at every signal, tied to the pavements at both ends. */
  private zebras() {
    for (const j of JUNCTIONS) for (const s of [-1, 1]) for (const ns of [true, false]) {
      const e = 0.55, a: V2 = ns ? [j.x - j.hx - e, j.z + s * (j.hz + 2.9)] : [j.x + s * (j.hx + 2.9), j.z - j.hz - e], b: V2 = ns ? [j.x + j.hx + e, a[1]] : [a[0], j.z + j.hz + e]; const A = this.nearest(a[0], a[1], 7), B = this.nearest(b[0], b[1], 7); if (!A || !B || A.p === B.p || !this.fits(...a) || !this.fits(...b)) continue;
      const c: Cross = { a, b, j: j.i, g: ns ? [1, 3] : [0, 2], wide: (ns ? j.hx : j.hz) > 10, pa: A.p, ia: A.i, pb: B.p, ib: B.i }; this.crossings.push(c); A.p.cross.push({ i: A.i, c, end: 0 }); B.p.cross.push({ i: B.i, c, end: 1 });
    }
  }
  /** Registers benches, machines and shop windows; only those that can be reached in a straight line count. */
  spots(list: Spot[]) { for (const s of list) { const g = this.front(s), n = this.nearest(g.x, g.z, 4.2); if (!n) continue; let ok = this.fits(g.x, g.z, 0.2); for (let k = 1; k < 8 && ok; k++) { const u = k / 8; ok = this.fits(g.x + (n.p.x[n.i] - g.x) * u, g.z + (n.p.z[n.i] - g.z) * u, 0.2); } if (ok) n.p.spots.push({ i: n.i, s }); } }
  private front(s: Spot) { const d = s.kind === 'seat' ? 0.42 : 0; return { x: s.x + Math.sin(s.ry) * d, z: s.z + Math.cos(s.ry) * d, ry: s.ry }; }
  /** Hands over the people with fixed occupations. */
  stage(l: Act[]) { for (const a of l) this.acts.push({ a, s: this.r(), p: null, busy: false, pos: new THREE.Vector3(...a.p), yaw: a.ry, i: 0, t: 0, v: 0, brk: 8 + this.r() * 20, look: 0, d: 1e9, stay: this.r() < (a.rain ?? 0.5), fast: false }); }

  /* ---------- casting ---------- */
  private pick<T>(w: [T, number][]): T { let k = this.r() * w.reduce((s, e) => s + e[1], 0); for (const [v, p] of w) if ((k -= p) <= 0) return v; return w[0][0]; }
  private man() { return this.pick<string>([['thobe_a', 9], ['thobe_b', 9], ['thobe_c', 7], ['suit', 5], ['casual', 5], ['elder', 4], ['cap', 4], ['denim', 4], ['hoodie', 3], ['track', 4], ['jacket', 3], ['knit', 2], ['worker', 2.5], ['carpenter', 1.2], ['courier', 2.5], ['bizm', 3], ['bizd', 3], ['hood', 3], ['vest', 3], ['argyle', 3]]); }
  private woman() { return this.pick<string>([['abaya_a', 9], ['niqab', 7], ['abaya_b', 9], ['blazer', 3.5], ['cardigan', 3.5], ['bizf', 3]]); }
  private youth() { return this.pick<string>([['denim', 3], ['hoodie', 3], ['track', 3], ['casual', 2], ['thobe_c', 3], ['jacket', 2], ['hood', 3], ['argyle', 2]]); }
  private party(): string[] { const late = this.hour > 22.7 || this.hour < 7, k = this.r(); if (k < 0.50) return [this.r() < 0.64 ? this.man() : this.woman()]; if (k < 0.62) return [this.pick([['thobe_a', 3], ['thobe_b', 3], ['thobe_c', 2], ['suit', 1]] as [string, number][]), this.pick([['abaya_a', 3], ['niqab', 3], ['abaya_b', 2]] as [string, number][])]; if (k < 0.72) return [this.woman(), this.woman()]; if (k < 0.84 || late) return this.r() < 0.5 ? [this.youth(), this.youth()] : this.r() < 0.6 ? [this.man(), this.man()] : [this.youth(), this.youth(), this.youth()]; if (k < 0.93) return [this.r() < 0.6 ? this.woman() : this.man(), this.r() < 0.5 ? 'girl' : 'boy']; return [this.pick([['thobe_a', 1], ['thobe_b', 1], ['casual', 1]] as [string, number][]), this.pick([['abaya_a', 1], ['niqab', 1], ['abaya_b', 1]] as [string, number][]), this.r() < 0.5 ? 'girl' : 'boy']; }
  /** What people carry follows who they are. The left hand is preferred so that an umbrella fits in the right. */
  private kit(d: Ped) {
    const p = d.p, r = this.r, L = p.look, q = r(); if (p.kid) { if (q < 0.18) p.give('balloon', 'R'); else if (q < 0.4) p.give('backpack'); return; }
    if (L === 'courier') { p.give('backpack'); if (q < 0.5) { p.give('box'); d.habit = 'carry'; } return; } if (L === 'worker' || L === 'carpenter') { if (q < 0.45) p.give('case', 'L'); else if (q < 0.7) p.give('plastic', 'L'); return; }
    if (p.sex === 'f') { if (q < 0.55) p.give('purse', 'L'); else if (q < 0.75) p.give('bags', 'L'); else if (q < 0.85) p.give('plastic', 'L'); } else if (/suit|blazer/.test(L)) { if (q < 0.45) p.give('case', 'L'); } else if (/hoodie|denim|track|jacket|casual/.test(L)) { if (q < 0.4) p.give('backpack'); else if (q < 0.55) p.give('plastic', 'L'); } else if (/thobe|elder|cap|knit/.test(L)) { if (q < 0.16) p.give('beads', 'R'); else if (q < 0.34) p.give('plastic', 'L'); else if (q < 0.42) p.give('news', 'L'); }
    if (d.mates.length === 0 && !p.busyR) { const k = r(); if (k < 0.20) { p.give('phone', 'R', 1); d.habit = 'text'; } else if (k < 0.36) { p.give('phone', 'R', 1); d.habit = 'call'; } else if (k < 0.48) { p.give('cup', 'R'); d.habit = 'sip'; } else if (k < 0.53) { p.give('wrap', 'R'); d.habit = 'eat'; } else if (k < 0.58 && !p.has('bags') && !p.has('case')) p.give('suitcase', 'R'); }
  }
  private gait(p: Person): ClipName { if (p.look === 'elder') return this.r() < 0.5 ? 'slow' : 'stroll'; return p.sex === 'm' ? this.pick<ClipName>([['walk', 3], ['walk2', 4], ['cool', 2], ['stroll', 1], ['brisk', 1.6]]) : this.pick<ClipName>([['walk', 4], ['walk2', 3], ['stroll', 1.5], ['cool', 1.5]]); }

  async populate(n: number, near: THREE.Vector3) {
    this.n = n; while (this.peds.length > n) this.drop(this.peds[this.peds.length - 1]); let count = this.peds.length; const jobs: Promise<void>[] = [];
    while (count < n) {
      const looks = this.party().slice(0, Math.max(1, n - count)); count += looks.length; const sd = looks.map(() => this.r());
      jobs.push(Promise.all(looks.map((l, i) => makePerson(this.as, l, sd[i]))).then(ps => {
        const all: Ped[] = ps.map(p => ({ p, path: this.paths[0], S: 0, dir: 1, lat: 0, off: (this.r() - 0.5) * 2.2, v: 0, want: 1.2, pos: new THREE.Vector3(), yaw: 0, mode: 'walk', t: 0, scared: 0, wetOk: this.r() < 0.72, push: new THREE.Vector2(), mates: [], lead: null, slot: 0, goal: null, spot: null, cross: null, cool: 5 + this.r() * 20, look: 0, habit: '', kids: ps.some(p => p.kid), hand: null, speech: this.r() * 8 } as Ped)); const lead = all[0];
        all.forEach((d, i) => { d.mates = all.filter(o => o !== d); if (i) { d.lead = lead; d.slot = i; } d.p.gait = this.gait(d.p); }); let want = Math.min(...all.map(d => (GAITS[d.p.sex][d.p.gait] ?? 1.1) * (0.97 + this.r() * 0.14))); if (all.some(d => d.p.kid)) want = Math.min(want, 1.0); for (const d of all) { d.want = want; if (all.length > 1) { const best = (['stroll', 'slow', 'cool', 'walk', 'walk2'] as ClipName[]).sort((a, b) => Math.abs((GAITS[d.p.sex][a] ?? 1) - want) - Math.abs((GAITS[d.p.sex][b] ?? 1) - want)); d.p.gait = best[0]; } this.kit(d); this.group.add(d.p.root); this.peds.push(d); }
        const kid = all.find(d => d.p.kid); if (kid && !kid.p.has('balloon')) { kid.hand = lead; }
        this.place(lead, near, 5, 110);
      }));
    } await Promise.all(jobs);
  }
  private drop(d: Ped) { const all = [d, ...d.mates]; for (const o of all) { if (o.spot) o.spot.used = false; o.p.dispose(); } this.peds = this.peds.filter(o => !all.includes(o)); }
  private seen(x: number, z: number) { if (!this.view) return false; _v.set(x, 1, z).sub(this.view.position); this.view.getWorldDirection(_w); const l = _v.length(); return _v.dot(_w) > l * 0.55; }
  /** Puts a party on a pavement at a sensible distance, out of sight where possible. */
  private place(d: Ped, c: THREE.Vector3, lo: number, hi: number, hide = false) {
    for (let t = 0; t < 70; t++) { const P = this.paths[Math.floor(this.r() * this.paths.length)], i = Math.floor(this.r() * P.n), x = P.x[i], z = P.z[i], D = Math.hypot(x - c.x, z - c.z); if (D < lo || D > hi || !P.free[i]) continue; if (hide && t < 50 && D < 62 && this.seen(x, z)) continue; if (hide && t < 40 && this.heading.lengthSq() > 30 && (x - c.x) * this.heading.x + (z - c.z) * this.heading.z < 0) continue; const dir = this.r() < 0.5 ? 1 : -1; for (const o of [d, ...d.mates]) { if (o.spot) { o.spot.used = false; o.spot = null; } o.path = P; o.dir = dir; o.S = i; o.lat = this.slot(P, i, dir, o.off, 6); o.push.set(0, 0); o.mode = 'walk'; o.goal = null; o.cross = null; o.v = o.want; o.pos.set(x - P.tz[i] * o.lat, SIDEWALK, z + P.tx[i] * o.lat); o.yaw = Math.atan2(P.tx[i] * dir, P.tz[i] * dir); o.p.root.visible = true; if (o.habit) o.p.do(o.habit); } return true; } return false;
  }
  /** The clear strip nearest to where this person likes to walk, looking a few metres ahead. */
  private slot(P: Path, S: number, dir: number, off: number, ahead: number, not = 0) { const n = P.n, i0 = Math.floor(S); let m = ALL, best = ALL; for (let k = 0; k <= ahead; k++) { const i = P.closed ? (i0 + dir * k + n * 2) % n : clamp(i0 + dir * k, 0, n - 1); const f = m & P.free[i]; if (!f) break; m = f; best = f; } const c = best & ~not ? best & ~not : best; let b = 6, e = 1e9; for (let k = 0; k < BINS; k++) if (c & (1 << k)) { const q = Math.abs(binAt(k) - off); if (q < e) { e = q; b = k; } } return binAt(b); }
  async stand(look: string, clip: ClipName, pos: THREE.Vector3, ry: number, seed = 0.5) { const p = await makePerson(this.as, look, seed); p.root.position.copy(pos); p.root.rotation.y = ry; p.play(clip, 0); if (clip === 'phone') p.give('phone', 'R', 1); p.update(0.001, 0); this.group.add(p.root); const s = { p, pos: pos.clone() }; this.statics.push(s); return s; }

  /* ---------- every frame ---------- */
  update(dt: number, cam: THREE.Vector3, danger: { p: THREE.Vector3; v: THREE.Vector3; r: number }[], range: number) {
    throng.begin(); if (_v.copy(cam).sub(this.last).lengthSq() > 200) { this.fresh = Math.max(this.fresh, 3); this.last.copy(cam); }
    this.heading.lerp(_v.copy(cam).sub(this.last).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 40), Math.min(1, dt * 2)); this.last.copy(cam); this.fresh -= dt; for (let i = 0; i < this.signal.length; i++) this.green[i] = this.signal[i] > 1.5 ? (this.green[i] ?? 0) + dt : 0;
    for (const s of this.statics) { const d = s.pos.distanceTo(cam); s.p.root.visible = d < range * 0.6; if (s.p.root.visible) s.p.update(dt, d); }
    this.play(dt, cam, range); const quota = Math.round(this.n * busy(this.hour)); let on = 0; for (const d of this.peds) if (d.mode !== 'off') on++; const rain = G.uRain.value > 0.12;
    for (const d of this.peds) { if (d.lead) continue; const all = d.mates.length ? [d, ...d.mates] : [d];
      if (d.mode === 'off') { if (on < quota && !(d.kids && (this.hour > 23 || this.hour < 7)) && this.place(d, cam, 45, 125, true)) on += all.length; continue; }
      const dist = Math.hypot(d.pos.x - cam.x, d.pos.z - cam.z); if (dist > 138) { if (on > quota || (d.kids && (this.hour > 23 || this.hour < 7))) { for (const o of all) { o.mode = 'off'; o.p.root.visible = false; } on -= all.length; continue; } if (!this.place(d, cam, 45, 125, true)) continue; }
      for (const o of all) this.step(o, dt, cam, danger, rain); }
    for (const d of this.peds) { if (d.mode === 'off') continue; const dist = Math.hypot(d.pos.x - cam.x, d.pos.z - cam.z), p = d.p; p.root.visible = dist < range; if (!p.root.visible) continue; p.root.position.copy(d.pos); p.root.rotation.y = d.yaw;
      if (d.hand && d.mode === 'walk' && d.hand.mode === 'walk' && d.v > 0.1) { const o = d.hand, gap = Math.hypot(o.pos.x - d.pos.x, o.pos.z - d.pos.z); if (gap < 0.95) { const rx = -Math.cos(o.yaw), rz = Math.sin(o.yaw), right = (d.pos.x - o.pos.x) * rx + (d.pos.z - o.pos.z) * rz > 0; const w = d.p.link?.p ?? new THREE.Vector3(); w.set(d.pos.x + (o.pos.x - d.pos.x) * 0.40, d.pos.y + 0.80, d.pos.z + (o.pos.z - d.pos.z) * 0.40); d.p.link = { side: right ? 'L' : 'R', p: w }; o.p.link = { side: right ? 'R' : 'L', p: w }; } else { d.p.link = null; o.p.link = null; } } else if (d.hand) { d.p.link = null; d.hand.p.link = null; }
      this.eyes(d, dt, cam, dist); p.shelter(rain && d.wetOk && !p.link && d.mode !== 'sit' && d.mode !== 'use'); p.update(dt, dist); }
    throng.end();
  }
  /** Friends look at each other, strangers glance at the player, crossers check the traffic. */
  private eyes(d: Ped, dt: number, cam: THREE.Vector3, dist: number) {
    d.look -= dt; if (d.look > 0) return; const p = d.p; if (dist > 26) { p.gaze = null; d.look = 1; return; } const q = this.r(); const cr = d.cross ?? d.lead?.cross; if (d.mode === 'wait' && cr) { const c = cr.c, s = q < 0.5 ? 14 : -14, ns = c.a[1] === c.b[1]; p.gaze = (p.gaze ?? new THREE.Vector3()).set(d.pos.x + (ns ? 0 : s), 1.2, d.pos.z + (ns ? s : 0)); d.look = 0.9 + this.r(); return; }
    if (d.mode === 'use' && d.spot) { p.gaze = (p.gaze ?? new THREE.Vector3()).set(d.pos.x + Math.sin(d.yaw) * 1.5 + (q - 0.5), d.spot.kind === 'window' ? 1.0 + q * 0.6 : 1.25, d.pos.z + Math.cos(d.yaw) * 1.5 + (0.5 - q)); d.look = 1.2 + this.r() * 2; return; }
    if (dist < 4.5 && q < 0.5 && cam.y < 4) { p.gaze = (p.gaze ?? new THREE.Vector3()).copy(cam).setY(cam.y + 1.6); d.look = 1 + this.r() * 1.8; return; } if (d.mates.length && q < 0.75) { const o = d.mates[Math.floor(this.r() * d.mates.length)]; if (o.p.root.visible) { p.gaze = o.p.eyes(p.gaze ?? new THREE.Vector3()); d.look = 0.7 + this.r() * 1.6; return; } } p.gaze = null; d.look = 1.5 + this.r() * 3.5;
  }
  private turn(d: Ped, yaw: number, dt: number, k = 3.4) { d.yaw += clamp(wrap(yaw - d.yaw), -dt * k, dt * k); }
  /** Walks straight to a point; true on arrival. */
  private go(d: Ped, x: number, z: number, v: number, dt: number) { const dx = x - d.pos.x, dz = z - d.pos.z, L = Math.hypot(dx, dz); if (L < 0.07) { d.v = 0; return true; } const want = Math.min(v, 0.25 + L * 1.9); d.v += (want - d.v) * Math.min(1, dt * 4); const e = wrap(Math.atan2(dx, dz) - d.yaw); this.turn(d, Math.atan2(dx, dz), dt, 4.6); const s = Math.min(L, d.v * dt * (Math.abs(e) > 1.3 ? 0.25 : 1)); d.pos.x += dx / L * s; d.pos.z += dz / L * s; d.p.play('walk', 0.3); d.p.speed(Math.max(0.3, d.v)); return false; }
  private rejoin(d: Ped) { const P = d.path, i = Math.floor(d.S) % P.n; d.lat = this.slot(P, i, d.dir, d.off, 4); d.push.set(d.pos.x - (P.x[i] - P.tz[i] * d.lat), d.pos.z - (P.z[i] + P.tx[i] * d.lat)); d.mode = 'walk'; d.goal = null; d.cool = 14 + this.r() * 30; if (d.spot) { d.spot.used = false; d.spot = null; } d.p.do(d.habit); }
  private step(d: Ped, dt: number, cam: THREE.Vector3, danger: { p: THREE.Vector3; v: THREE.Vector3; r: number }[], rain: boolean) {
    const p = d.p; d.cool -= dt; d.t -= dt; d.scared -= dt;
    if (d.mode !== 'cross') for (const o of danger) { const ax = d.pos.x - o.p.x, az = d.pos.z - o.p.z, q = Math.hypot(ax, az), v = Math.hypot(o.v.x, o.v.z); if (q < 7 && v > 3 && (ax * o.v.x + az * o.v.z) / v > q * 0.45 && this.onKerb(o.p)) { if (d.scared <= 0) this.onScare(d.pos); d.scared = 1.6; if (d.mode !== 'walk') this.rejoin(d); d.push.x += ax / q * dt * 4.5; d.push.y += az / q * dt * 4.5; } if (q < 1.6) { d.push.x += ax / Math.max(q, 0.1) * dt * 5; d.push.y += az / Math.max(q, 0.1) * dt * 5; } }
    switch (d.mode) {
      case 'walk': this.walk(d, dt, cam, rain); break;
      case 'stand': { d.v = 0; if (d.lead ? d.lead.mode !== 'stand' : d.t < 0) { d.mode = 'walk'; p.do(d.habit); d.cool = 20 + this.r() * 40; break; } if (d.mates.length) { let mx = 0, mz = 0; for (const o of d.mates) { mx += o.pos.x; mz += o.pos.z; } this.turn(d, Math.atan2(mx / d.mates.length - d.pos.x, mz / d.mates.length - d.pos.z), dt, 2.2); d.speech -= dt; if (d.speech < 0) { d.speech = 3 + this.r() * 5; p.play(this.r() < 0.4 ? this.pick<ClipName>([['talk', 1], ['talk2', 1], ['talkx', 0.7]]) : this.r() < 0.6 ? 'listen' : 'idle2', 0.6); } } break; }
      case 'goto': { const g = d.goal!; if (this.go(d, g.x, g.z, Math.min(1.25, d.want), dt)) { this.turn(d, g.ry, dt, 4); p.play('idle', 0.35); if (Math.abs(wrap(g.ry - d.yaw)) < 0.06) this.arrive(d); } break; }
      case 'use': if (d.t < 0) { if (d.spot?.kind === 'vend') { p.do(''); if (!p.busyR) { p.give(this.r() < 0.6 ? 'cup' : 'plastic', this.r() < 0.6 ? 'R' : 'L'); if (p.has('cup') && !d.habit) d.habit = 'sip'; } } this.rejoin(d); } break;
      case 'sitdown': { const s = d.spot!, k = Math.min(1, (p.length('sitdown') - d.t) / 0.16); const f = this.front(s); d.pos.x = f.x + (s.x - f.x) * k; d.pos.z = f.z + (s.z - f.z) * k; if (d.t < 0) { d.mode = 'sit'; d.t = 18 + this.r() * 45; p.play(this.r() < 0.6 ? 'sit' : 'sit2', 0.5); if (d.habit === 'text' || d.habit === 'sip' || d.habit === 'eat') p.do(d.habit); else if (!p.busyR && this.r() < 0.5) { p.give('phone', 'R', 1); d.habit = 'text'; p.do('text'); } } break; }
      case 'sit': if (d.t < 0 || (rain && !d.wetOk)) { p.do(''); d.mode = 'standup'; p.play('standup', 0.25); d.t = p.length('standup'); } break;
      case 'standup': if (d.t < 0.12) { const s = d.spot!, k = clamp(1 - d.t / 0.12, 0, 1), f = this.front(s); p.play('idle', 0.12); d.pos.x = s.x + (f.x - s.x) * k; d.pos.z = s.z + (f.z - s.z) * k; if (d.t < 0) { d.pos.x = f.x; d.pos.z = f.z; this.rejoin(d); } } break;
      case 'wait': { p.play(d.p.sex === 'm' || this.r() < 0.5 ? 'wait' : 'idle', 0.4); const L = d.lead ?? d, c = L.cross?.c; if (!c) { this.rejoin(d); break; } this.turn(d, L.cross!.end ? Math.atan2(c.a[0] - c.b[0], c.a[1] - c.b[1]) : Math.atan2(c.b[0] - c.a[0], c.b[1] - c.a[1]), dt); if (d.lead) { if (L.mode === 'cross') this.launch(d, c, L.cross!.end); break; } const t = Math.max(this.green[c.j * 4 + c.g[0]] ?? 0, this.green[c.j * 4 + c.g[1]] ?? 0); if (t > 0.6 && t < (c.wide ? 2.4 : 4.5) && d.mates.every(o => o.mode === 'wait')) this.launch(d, c, d.cross!.end); else if (d.t < -60) { for (const o of [d, ...d.mates]) { this.rejoin(o); o.cross = null; } } break; }
      case 'cross': { const g = d.goal!, c = d.cross!.c; if (this.go(d, g.x, g.z, c.wide ? 1.95 : 1.55, dt)) { const end = d.cross!.end; d.path = end ? c.pa : c.pb; d.S = end ? c.ia : c.ib; if (d.lead) { d.dir = d.lead.dir; } else d.dir = this.r() < 0.5 ? 1 : -1; d.cross = null; this.rejoin(d); d.cool = 30 + this.r() * 40; } break; }
    }
    const y = this.inside(d.pos.x, d.pos.z) ? SIDEWALK : 0; d.pos.y += (y - d.pos.y) * Math.min(1, dt * 10);
  }
  private launch(d: Ped, c: Cross, end: 0 | 1) { const [tx, tz] = end ? c.a : c.b, ns = c.a[1] === c.b[1], o = [0, 0.75, -0.75, 1.4][d.slot] ?? 0; d.cross = { c, end }; d.goal = { x: tx + (ns ? 0 : o), z: tz + (ns ? o : 0), ry: 0 }; d.mode = 'cross'; }
  private arrive(d: Ped) { const p = d.p, s = d.spot, L = d.lead ?? d; if (L.cross) { d.mode = 'wait'; d.t = 0; p.do(''); return; } if (!s) { this.rejoin(d); return; } if (s.kind === 'seat') { d.mode = 'sitdown'; p.do(''); p.play('sitdown', 0.16); d.t = p.length('sitdown'); } else if (s.kind === 'vend') { d.mode = 'use'; d.t = 4 + this.r() * 5; p.do('press'); p.play('idle2', 0.3); } else { d.mode = 'use'; d.t = 4 + this.r() * 9; p.play(this.pick<ClipName>([['look', 1], ['idle2', 2], ['face', 1.4], ['idle', 1]]), 0.5); } }
  private walk(d: Ped, dt: number, cam: THREE.Vector3, rain: boolean) {
    const P = d.path, n = P.n, L = d.lead, p = d.p; let v = d.want * (rain ? 1.12 : 1) * (d.scared > 0 ? 1.9 : 1), not = 0, goalLat: number; const i = clamp(Math.floor(d.S), 0, n - 1), tx = P.tx[i], tz = P.tz[i];
    const block = (o: { x: number; z: number }, r: number) => { const ax = o.x - d.pos.x, az = o.z - d.pos.z, f = (ax * tx + az * tz) * d.dir, s = -ax * tz + az * tx; if (f < -0.15 || f > 3.6 || Math.abs(s) > 1.6) return false; const lat = d.lat + s; for (let k = 0; k < BINS; k++) if (Math.abs(binAt(k) - lat) < r) not |= 1 << k; return f < 0.85 && Math.abs(s) < 0.42; };
    if (!L) for (const o of this.peds) if (o !== d && o.lead !== d && o.mode !== 'off' && Math.abs(o.pos.x - d.pos.x) < 4 && Math.abs(o.pos.z - d.pos.z) < 4 && block(o.pos, 0.5) && (o.path !== d.path || o.dir === d.dir)) v = Math.min(v, o.v * 0.9); if (!L) for (const o of this.acts) if (o.p && Math.abs(o.pos.x - d.pos.x) < 4 && Math.abs(o.pos.z - d.pos.z) < 4 && block(o.pos, 0.5) && o.v > 0.3) v = Math.min(v, 0.5); if (cam.y < 3.4 && block(cam, 0.62)) v = 0;
    if (L && L.mode === 'stand') { d.mode = 'stand'; p.do(''); d.speech = this.r() * 3; return; }
    if (L) { // keep station beside or behind the leader
      const side = d.slot % 2 ? 1 : -1, want = d.slot < 3 ? 0.62 : 0; const M = P.free[clamp(Math.floor(L.S), 0, n - 1)], ok = (l: number) => { const b = Math.round(l / BW) + 6; return b >= 0 && b < BINS && !!(M & (1 << b)); }; let ds = d.slot < 3 ? -0.12 : -2, dl = want * side; if (d.hand === L) { dl = L.dir * 0.5; ds = -0.05; } else if (d.kids) dl = -L.dir * 0.62; if (!ok(L.lat + dl)) { if (d.mates.length < 2 && ok(L.lat - dl)) dl = -dl; else { dl = 0; ds = -1.7 * d.slot; } } goalLat = L.lat + dl; if (L.path !== d.path) { d.path = L.path; d.S = L.S; } let gap = (L.S + ds * L.dir - d.S) * L.dir; if (P.closed) { if (gap > n / 2) gap -= n; if (gap < -n / 2) gap += n; } d.dir = L.dir; v = clamp(L.v + gap * STEP * 1.1, 0, L.want + 0.9); if (L.mode !== 'walk' && L.mode !== 'goto') v = Math.max(0, gap * STEP); }
    else { goalLat = this.slot(P, d.S, d.dir, d.off, 8, not);
      if (d.cool < 0 && d.scared <= 0) { d.cool = 1.2; if (this.choose(d, i, rain)) return; } }
    d.v += (v - d.v) * Math.min(1, dt * 3.5); const x0 = d.pos.x, z0 = d.pos.z; d.lat += clamp(goalLat - d.lat, -dt * (0.25 + d.v * 0.4), dt * (0.25 + d.v * 0.4)); const pl = d.push.length(); if (pl > 0) d.push.multiplyScalar(Math.max(0, 1 - dt * Math.max(0.6, d.v * 0.85) / Math.max(pl, 1e-4)));
    d.S += d.v * dt / STEP * d.dir; if (P.closed) d.S = (d.S + n) % n; else if (d.S < 1 || d.S > n - 2) { d.S = clamp(d.S, 1, n - 2); if (!L) d.dir = -d.dir as 1 | -1; }
    const a = Math.floor(d.S) % n, b = P.closed ? (a + 1) % n : Math.min(n - 1, a + 1), f = d.S - Math.floor(d.S); const X = P.x[a] + (P.x[b] - P.x[a]) * f, Z = P.z[a] + (P.z[b] - P.z[a]) * f, TX = P.tx[a] + (P.tx[b] - P.tx[a]) * f, TZ = P.tz[a] + (P.tz[b] - P.tz[a]) * f; d.pos.x = X - TZ * d.lat + d.push.x; d.pos.z = Z + TX * d.lat + d.push.y;
    const mx = d.pos.x - x0, mz = d.pos.z - z0, sp = Math.hypot(mx, mz) / Math.max(dt, 1e-3); this.turn(d, sp > 0.12 ? Math.atan2(mx, mz) : Math.atan2(TX * d.dir, TZ * d.dir), dt); if (sp > 0.14) { p.play(sp > 2.1 ? 'run' : 'walk', 0.32); p.speed(clamp(sp, 0.35, 2)); } else p.play('idle', 0.35);
  }
  /** Now and then a walker finds something better to do. */
  private choose(d: Ped, i: number, rain: boolean) {
    const P = d.path, all = [d, ...d.mates], near = (k: number, w: number) => { let q = (k - i) * d.dir; if (P.closed) q = (q + P.n) % P.n; return q >= 0 && q < w; }; const solo = !d.mates.length;
    for (const c of P.cross) if (near(c.i, 3) && this.r() < 0.4) { const [x, z] = c.end ? c.c.b : c.c.a, ns = c.c.a[1] === c.c.b[1]; for (const o of all) { const k = [0, 0.7, -0.7, 1.4][o.slot] ?? 0; o.goal = { x: x + (ns ? 0 : k), z: z + (ns ? k : 0), ry: c.end ? Math.atan2(c.c.a[0] - c.c.b[0], c.c.a[1] - c.c.b[1]) : Math.atan2(c.c.b[0] - c.c.a[0], c.c.b[1] - c.c.a[1]) }; o.mode = 'goto'; } d.cross = { c: c.c, end: c.end }; return true; }
    for (const { i: k, s } of P.spots) { if (s.used || !near(k, 7)) continue; if (s.kind === 'seat' && (!solo || rain || d.habit === 'carry' || this.r() > 0.16)) continue; if (s.kind === 'vend' && (!solo || d.p.busyR || this.r() > 0.3)) continue; if (s.kind === 'window' && (d.habit === 'carry' || this.r() > 0.10)) continue; s.used = true; d.spot = s; const f = this.front(s); for (const o of all) { const e = [0, 0.66, -0.66, 1.3][o.slot] ?? 0; o.goal = { x: f.x + Math.cos(s.ry) * e, z: f.z - Math.sin(s.ry) * e, ry: f.ry }; o.mode = 'goto'; if (o !== d) o.spot = { ...s }; } return true; }
    if (this.r() < (solo ? 0.012 : 0.02) && d.push.length() < 0.1) { d.mode = 'stand'; d.t = solo ? 5 + this.r() * 10 : 9 + this.r() * 22; d.speech = 0; if (solo) d.p.play(d.habit === 'text' || d.habit === 'call' ? 'idle2' : this.pick<ClipName>([['look', 2], ['idle', 1], ['scratch', 1], ['dust', 1], ['yawn', 0.6], ['face', 1]]), 0.5); return true; }
    return false;
  }
  private inside(x: number, z: number) { return x < PROM.x1 || BLOCKS.some(b => x > b.x0 - 0.1 && x < b.x1 + 0.1 && z > b.z0 - 0.1 && z < b.z1 + 0.1); }
  private onKerb(p: THREE.Vector3) { return p.y > 0.09 || this.inside(p.x, p.z); }

  /* ---------- people with an occupation ---------- */
  private wanted(o: Actor) { return open(o.a.h, this.hour) && (o.stay || G.uRain.value < 0.12); }
  private play(dt: number, cam: THREE.Vector3, range: number) {
    if ((this.rank -= dt) < 0) { this.rank = 0.4; const R = Math.min(range * 0.85, 120); for (const o of this.acts) o.d = Math.hypot(o.pos.x - cam.x, o.pos.z - cam.z); const near = this.acts.filter(o => o.d < R && this.wanted(o)).sort((a, b) => a.d - b.d), show = new Set(near.slice(0, this.cap));
      for (const o of this.acts) { if (o.p && !show.has(o)) { if (o.d > R + 8 || !this.seen(o.pos.x, o.pos.z) || o.d > 50) { o.p.dispose(); o.p = null; } } else if (!o.p && !o.busy && show.has(o) && this.making < (this.fresh > 0 ? 9 : 3) && (this.fresh > 0 || o.d > 24 || !this.seen(o.pos.x, o.pos.z))) void this.enter(o); } }
    const groups = new Map<number, Actor[]>(); for (const o of this.acts) { if (!o.p) continue; o.d = Math.hypot(o.pos.x - cam.x, o.pos.z - cam.z); if (o.a.chat !== undefined) { let l = groups.get(o.a.chat); if (!l) groups.set(o.a.chat, l = []); l.push(o); } else if (o.a.route) this.route(o, dt); else if (o.a.game === undefined) this.idle(o, dt); }
    for (const g of this.games) this.match(g, dt, cam, range);
    for (const [k, l] of groups) this.converse(k, l, dt);
    for (const o of this.acts) if (o.p) { const p = o.p; if ((o.look -= dt) < 0) { o.look = 0.6 + this.r() * 2.4; if (o.d < 3.4 && cam.y < 4 && this.r() < 0.55 && !/text|read|repair|chop|cook/.test(o.a.task ?? '')) { p.gaze = (p.gaze ?? new THREE.Vector3()).copy(cam).setY(cam.y + 1.6); o.look = 1.4 + this.r() * 1.6; } else if (o.a.chat === undefined) p.gaze = o.a.at && this.r() < 0.8 ? (p.gaze ?? new THREE.Vector3()).set(o.a.at[0] + (this.r() - 0.5) * 0.6, o.a.at[1] + (this.r() - 0.5) * 0.3, o.a.at[2] + (this.r() - 0.5) * 0.6) : null; } p.root.position.copy(o.pos); p.root.rotation.y = o.yaw; p.update(dt, o.d); }
  }
  private async enter(o: Actor) {
    o.busy = true; this.making++; const a = o.a, look = Array.isArray(a.look) ? a.look[Math.floor(o.s * 997) % a.look.length] : a.look; try { const p = await makePerson(this.as, look, (o.s * 7.31) % 1); for (const [n, side] of a.items ?? []) p.give(n, side ?? 'R', n === 'phone' ? 1 : undefined); if (a.gait) p.gait = a.gait; p.play(a.clip ?? 'idle', 0); if (a.task) p.do(a.task); p.root.position.copy(o.pos); p.root.rotation.y = o.yaw; p.update(0.001, 0); this.group.add(p.root); o.p = p; } finally { o.busy = false; this.making--; }
  }
  private idle(o: Actor, dt: number) { const a = o.a; if (!a.also || (o.brk -= dt) > 0) return; const p = o.p!; if (p.cur === (a.clip ?? 'idle')) { p.play(a.also[Math.floor(this.r() * a.also.length)], 0.6); if (a.task && p.cur !== 'idle') p.do(/^sit/.test(p.cur) ? a.task : ''); o.brk = 4 + this.r() * 3; } else { p.play(a.clip ?? 'idle', 0.6); p.do(a.task ?? ''); o.brk = 9 + this.r() * 22; } }
  private converse(k: number, l: Actor[], dt: number) {
    let c = this.chats.get(k); if (!c) this.chats.set(k, c = { t: 0, who: null }); if ((c.t -= dt) < 0) { c.t = 2.6 + this.r() * 5; const next = l[Math.floor(this.r() * l.length)]; c.who = next; for (const o of l) { const p = o.p!, b = o.a.clip ?? 'idle', me = o === next, seat = /^sit/.test(b), tab = /^table/.test(b); if (!o.a.task || seat || tab) p.play(tab ? (me ? 'tablet' : 'table') : seat ? (me ? 'sitt' : this.r() < 0.6 ? 'sitl' : 'sit') : me ? (['talk', 'talk2', 'talkx'] as ClipName[])[Math.floor(this.r() * 3)] : this.r() < 0.55 ? 'listen' : b, 0.55); } }
    const w = c.who; for (const o of l) { const p = o.p!, t = o === w ? l.find(x => x !== o) : w; if (o.a.route) this.route(o, dt); if (t?.p && o.look < 0.2 && this.r() < 0.9) { p.gaze = t.p.eyes(p.gaze ?? new THREE.Vector3()); o.look = 0.5 + this.r(); } }
  }
  private route(o: Actor, dt: number) {
    const R = o.a.route!, s = R[o.i], p = o.p!, dx = s.x - o.pos.x, dz = s.z - o.pos.z, L = Math.hypot(dx, dz), run = o.a.gait === 'run', top = o.a.v ?? (GAITS[p.sex][p.gait] ?? 1.1); const near = s.wait ? 0.06 : run ? 0.9 : 0.4;
    if (o.t > 0) { o.t -= dt; if (s.ry !== undefined) o.yaw += clamp(wrap(s.ry - o.yaw), -dt * 3, dt * 3); if (o.t <= 0) { if (s.drop) p.drop(s.drop); if (s.give) p.give(s.give); const it = p.has('box') || p.has('crate'); p.do(it ? 'carry' : p.has('cart') ? 'push' : o.a.task ?? ''); o.i = (o.i + 1) % R.length; } return; }
    if (L < near) { if (s.wait) { o.t = s.wait * (0.8 + this.r() * 0.4); o.v = 0; p.play(s.clip ?? 'idle', 0.35); if (s.task !== undefined) p.do(s.task); } else o.i = (o.i + 1) % R.length; return; }
    const want = s.wait ? Math.min(top, 0.3 + L * 1.6) : top; o.v += (want - o.v) * Math.min(1, dt * 3); const a = Math.atan2(dx, dz); o.yaw += clamp(wrap(a - o.yaw), -dt * 4, dt * 4); if (s.wait && L < 1.2) { o.pos.x += dx / L * o.v * dt; o.pos.z += dz / L * o.v * dt; } else { o.pos.x += Math.sin(o.yaw) * o.v * dt; o.pos.z += Math.cos(o.yaw) * o.v * dt; } p.play('walk', 0.3); p.speed(Math.max(0.3, o.v));
  }
  private games: Match[] = [];
  /** Children's football: a real ball, passed around by whoever reaches it. */
  async football(l: { x: number; z: number }[]) { const src = (await this.as.model('../props/dirty_football')).scene; l.forEach((g, i) => { const ball = src.clone(true); ball.visible = false; ball.traverse((o: any) => { if (o.isMesh) o.castShadow = true; }); const c = new THREE.Vector3(); new THREE.Box3().setFromObject(ball).getCenter(c); const piv = new THREE.Group(); ball.position.sub(c); ball.visible = true; piv.add(ball); piv.visible = false; this.group.add(piv); this.games.push({ x: g.x, z: g.z, id: i, ball: piv, p: new THREE.Vector3(g.x, SIDEWALK + R0, g.z), v: new THREE.Vector3(), to: null, from: null, wait: 1 }); }); }
  private match(g: Match, dt: number, cam: THREE.Vector3, range: number) {
    const who = this.acts.filter(o => o.a.game === g.id && o.p); const near = Math.hypot(g.x - cam.x, g.z - cam.z) < range; g.ball.visible = near && who.length > 0; if (!g.ball.visible) { g.v.set(0, 0, 0); g.to = null; return; } dt = Math.min(dt, 0.05);
    const ground = SIDEWALK + R0; g.p.addScaledVector(g.v, dt); if (g.p.y > ground + 0.004 || g.v.y > 0) g.v.y -= 9.81 * dt; if (g.p.y < ground) { g.p.y = ground; g.v.y = g.v.y < -0.7 ? -g.v.y * 0.55 : 0; } const roll = Math.exp(-dt * (g.p.y > ground + 0.02 ? 0.1 : 0.55)); g.v.x *= roll; g.v.z *= roll; if (!this.fits(g.p.x, g.p.z, R0)) { g.p.x -= g.v.x * dt * 1.5; g.p.z -= g.v.z * dt * 1.5; if (this.fits(g.p.x + g.v.x * dt * 2, g.p.z, R0)) g.v.z *= -0.5; else g.v.x *= -0.5; }
    const kc = Math.hypot(g.p.x - cam.x, g.p.z - cam.z); if (kc < 0.45 && cam.y < 3.4) { const k = 3.2 / Math.max(kc, 0.1); g.v.x += (g.p.x - cam.x) * k * 0.5; g.v.z += (g.p.z - cam.z) * k * 0.5; g.to = null; this.onKick(g.p); } // the player can join in
    const sp = Math.hypot(g.v.x, g.v.z); if (sp > 0.02) { _v.set(g.v.z, 0, -g.v.x).normalize(); g.ball.quaternion.premultiply(_bq.setFromAxisAngle(_v, sp * dt / R0)); } g.ball.position.copy(g.p);
    if (!g.to || !g.to.p) { let b: Actor | null = null, e = 1e9; for (const o of who) { if (o === g.from && who.length > 1 && sp > 1) continue; const d = Math.hypot(o.pos.x - g.p.x, o.pos.z - g.p.z); if (d < e) { e = d; b = o; } } g.to = b; g.wait = 0.25 + this.r() * 0.5; }
    for (const o of who) { const p = o.p!, chase = o === g.to, lead = chase ? Math.min(0.9, Math.hypot(o.pos.x - g.p.x, o.pos.z - g.p.z) / 5) : 0; let tx = o.a.p[0], tz = o.a.p[2]; if (chase) { tx = g.p.x + g.v.x * lead; tz = g.p.z + g.v.z * lead; } else { tx += (g.p.x - g.x) * 0.22 + Math.sin(o.s * 40 + this.last.x * 0) * 0.3; tz += (g.p.z - g.z) * 0.22; }
      let dx = tx - o.pos.x, dz = tz - o.pos.z; const L = Math.hypot(dx, dz), stop = chase ? 0.34 : 0.35, want = L < stop ? 0 : chase ? Math.min(2.9, 1.1 + L * 1.1) : L > 0.9 ? 1.2 : o.v > 0.2 ? 0.7 : 0; for (const q of who) if (q !== o) { const ax = o.pos.x - q.pos.x, az = o.pos.z - q.pos.z, d = Math.hypot(ax, az); if (d < 0.6 && d > 0.01) { o.pos.x += ax / d * dt * 0.8; o.pos.z += az / d * dt * 0.8; } }
      o.v += (want - o.v) * Math.min(1, dt * 5); const face = want > 0 ? Math.atan2(dx, dz) : Math.atan2(g.p.x - o.pos.x, g.p.z - o.pos.z); o.yaw += clamp(wrap(face - o.yaw), -dt * 7, dt * 7); if (o.v > 0.1 && L > 0.01) { const nx = o.pos.x + dx / L * o.v * dt, nz = o.pos.z + dz / L * o.v * dt; if (this.fits(nx, nz, 0.25)) { o.pos.x = nx; o.pos.z = nz; } } p.gait = o.v > 1.7 ? 'run' : 'walk2'; if (o.v > 0.25) { p.play('walk', 0.2); p.speed(Math.max(0.5, o.v)); } else p.play(o.s < 0.5 ? 'idle' : 'idle2', 0.3); if (o.look < 0.3) { p.gaze = (p.gaze ?? new THREE.Vector3()).copy(g.p); o.look = 0.35 + this.r() * 0.3; }
      if (chase && Math.hypot(o.pos.x - g.p.x, o.pos.z - g.p.z) < 0.5 && g.p.y < ground + 0.35) { if (g.wait > 0.02 && sp > 1.2) { g.v.multiplyScalar(0.25); p.kick(); this.onKick(g.p); } if ((g.wait -= dt) < 0) { const l = who.filter(q => q !== o), t = l.length ? l[Math.floor(this.r() * l.length)] : null; const ax = (t ? t.pos.x : g.x) - g.p.x, az = (t ? t.pos.z : g.z) - g.p.z, D = Math.hypot(ax, az) || 1, k = clamp(D * 1.15 + 1.2, 2.4, 6.5); g.v.set(ax / D * k + (this.r() - 0.5) * 0.7, this.r() < 0.35 ? 1.2 + this.r() * 1.8 : 0.2, az / D * k + (this.r() - 0.5) * 0.7); g.from = o; g.to = t; g.wait = 0.3 + this.r() * 0.7; p.kick(); this.onKick(g.p); } } }
    if (Math.hypot(g.p.x - g.x, g.p.z - g.z) > 14) { g.p.set(g.x, ground, g.z); g.v.set(0, 0, 0); }
  }
  onKick: (p: THREE.Vector3) => void = () => {};
  /** The closest people, for collision and conversation. */
  around(c: THREE.Vector3, r: number) { const o: { p: Person; pos: THREE.Vector3; d: number; ped?: Ped; act?: Actor }[] = []; const add = (p: Person | null, pos: THREE.Vector3, x: any = {}) => { if (!p?.root.visible) return; const d = Math.hypot(pos.x - c.x, pos.z - c.z); if (d < r && Math.abs(pos.y - c.y) < 1.6) o.push({ p, pos, d, ...x }); }; for (const d of this.peds) if (d.mode !== 'off') add(d.p, d.pos, { ped: d }); for (const a of this.acts) add(a.p, a.pos, { act: a }); for (const s of this.statics) add(s.p, s.pos); return o.sort((a, b) => a.d - b.d); }
  /** Someone stops, turns and answers. */
  greet(e: { p: Person; ped?: Ped; act?: Actor }, at: THREE.Vector3) { const g = new THREE.Vector3(at.x, at.y + 1.6, at.z); if (e.ped && e.ped.mode === 'walk') { const d = e.ped.lead ?? e.ped; d.mode = 'stand'; d.t = 4.5; for (const o of [d, ...d.mates]) { o.speech = 6; o.p.gaze = g; o.look = 4; } e.p.play('idle', 0.3); } if (e.ped) e.ped.look = 4; if (e.act) e.act.look = 4; e.p.gaze = g; const was = e.p.task; if (!e.p.busyR && !was) { e.p.do('wave'); setTimeout(() => { if (e.p.task === 'wave') e.p.do(was); }, 1700); } }
}
