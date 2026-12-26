import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import type { Assets } from '../core/assets';
import { FLAG_DYNAMIC, hook } from '../render/patch';
import { heldModel, type HeldName } from './held';
import { Throng } from '../sim/throng';

/** Draws everybody beyond a few metres; see throng.ts. */
export const throng = new Throng();

/** Motion-captured clips. Missing variants fall back to the other build's capture. */
export type ClipName = 'walk' | 'walk2' | 'stroll' | 'slow' | 'cool' | 'brisk' | 'idle' | 'idle2' | 'look' | 'wait' | 'face' | 'stretch' | 'pace' | 'talk' | 'talk2' | 'talkx' | 'listen' | 'phone' | 'drink' | 'docs' | 'news' | 'bag' | 'trolley' | 'sit' | 'sit2' | 'sitt' | 'sitl' | 'sitn' | 'table' | 'tablet' | 'tables' | 'crouch' | 'sitdown' | 'standup' | 'run' | 'dust' | 'yawn' | 'scratch';
/** What the arms are doing on top of the captured motion; solved each frame with two-bone inverse kinematics. */
export type TaskName = '' | 'sweep' | 'wipe' | 'polish' | 'carry' | 'push' | 'text' | 'read' | 'eat' | 'sip' | 'cook' | 'water' | 'photo' | 'beads' | 'direct' | 'serve' | 'repair' | 'fish' | 'chop' | 'type' | 'cold' | 'call' | 'press' | 'wave' | 'point' | 'pick';
/** cut: which recolouring suits the outfit; kid: size class; wear: offered in the player's wardrobe */
export const LOOKS: Record<string, { sex: 'm' | 'f'; label: string; cut?: 'white' | 'any' | 'dark' | 'none'; kid?: boolean; wear?: boolean }> = {
  thobe_a: { sex: 'm', label: 'White thobe, red shemagh', cut: 'white', wear: true }, thobe_b: { sex: 'm', label: 'White thobe, white ghutra', cut: 'white', wear: true }, thobe_c: { sex: 'm', label: 'Thobe, no headdress', cut: 'white', wear: true }, casual: { sex: 'm', label: 'Casual shirt', cut: 'any', wear: true }, suit: { sex: 'm', label: 'Shirt and trousers', cut: 'white', wear: true },
  abaya_a: { sex: 'f', label: 'Black abaya', cut: 'dark', wear: true }, abaya_b: { sex: 'f', label: 'Hijab, modern', cut: 'any', wear: true }, worker: { sex: 'm', label: 'Construction', cut: 'none', wear: true }, courier: { sex: 'm', label: 'Courier', cut: 'any', wear: true },
  knit: { sex: 'm', label: 'Knitwear', cut: 'any', wear: true }, hoodie: { sex: 'm', label: 'Hooded jacket', cut: 'any', wear: true }, jacket: { sex: 'm', label: 'Field jacket', cut: 'any', wear: true }, denim: { sex: 'm', label: 'Denim jacket', cut: 'any', wear: true }, track: { sex: 'm', label: 'Track jacket', cut: 'any', wear: true }, elder: { sex: 'm', label: 'Pressed shirt', cut: 'any', wear: true }, cap: { sex: 'm', label: 'Shirt and cap', cut: 'any', wear: true },
  cardigan: { sex: 'f', label: 'Cardigan', cut: 'any', wear: true }, blazer: { sex: 'f', label: 'Blazer', cut: 'any', wear: true }, niqab: { sex: 'f', label: 'Full veil', cut: 'dark', wear: true },
  girl: { sex: 'f', label: 'Girl', cut: 'any', kid: true }, boy: { sex: 'm', label: 'Boy', cut: 'any', kid: true }, carpenter: { sex: 'm', label: 'Carpenter', cut: 'any' }, boiler: { sex: 'm', label: 'Mechanic', cut: 'none' }, sweeper: { sex: 'm', label: 'City cleaner', cut: 'none' }, chef: { sex: 'f', label: 'Chef', cut: 'none' }, guard: { sex: 'm', label: 'Guard', cut: 'none' }, traffic: { sex: 'm', label: 'Traffic officer', cut: 'none' }, pharmacist: { sex: 'm', label: 'Pharmacist', cut: 'none' }, gardener: { sex: 'm', label: 'Gardener', cut: 'none' }, jogger: { sex: 'm', label: 'Runner', cut: 'any' },
  bizm: { sex: 'm', label: 'Business suit', cut: 'dark', wear: true }, bizd: { sex: 'm', label: 'Pinstripe suit', cut: 'dark', wear: true }, hood: { sex: 'm', label: 'Hoodie, hood up', cut: 'any', wear: true }, vest: { sex: 'm', label: 'Padded waistcoat', cut: 'any', wear: true }, argyle: { sex: 'm', label: 'Argyle jumper', cut: 'any', wear: true }, bizf: { sex: 'f', label: 'Trouser suit', cut: 'dark', wear: true },
};
/** stride speed of the captured walks, m/s */
export const GAITS: Record<'m' | 'f', Partial<Record<ClipName, number>>> = { m: { walk: 1.01 }, f: { walk: 1.21 } };
export const WALK_SPEED = { m: 1.01, f: 1.21 };
let clips: Record<string, THREE.AnimationClip> | null = null; let loading: Promise<void> | null = null;
export function loadClips(): Promise<void> {
  return loading ??= (async () => {
    const [j, b] = await Promise.all([fetch('assets/models/clips.json').then(r => r.json()), fetch('assets/models/clips.bin').then(r => r.arrayBuffer())]); clips = {};
    for (const c of j.clips) {
      const times = Float32Array.from({ length: c.n }, (_, i) => c.dur * i / (c.n - 1)); const tr: THREE.KeyframeTrack[] = []; const nm = (s: string) => THREE.PropertyBinding.sanitizeNodeName(s);
      for (const [n, o] of c.rot) { const q = new Int16Array(b, o, c.n * 4), f = new Float32Array(q.length); for (let i = 0; i < f.length; i++) f[i] = q[i] / 32767; tr.push(new THREE.QuaternionKeyframeTrack(nm(n) + '.quaternion', times as any, f as any)); }
      for (const [n, o] of c.pos) tr.push(new THREE.VectorKeyframeTrack(nm(n) + '.position', times as any, new Float32Array(b, o, c.n * 3) as any));
      clips[c.name] = new THREE.AnimationClip(c.name, c.dur, tr); if (c.v) GAITS[c.name[0] as 'm' | 'f'][c.name.slice(2) as ClipName] = c.v;
    }
  })();
}
const ARM = ['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Finger0', 'Finger01', 'Finger1', 'Finger11', 'Finger2', 'Finger21', 'Finger3', 'Finger31', 'Finger4', 'Finger41'].map(n => 'Bip01_R_' + n);
let brolly: { canopy: THREE.BufferGeometry; frame: THREE.BufferGeometry; rim: THREE.BufferGeometry; mats: THREE.Material[]; metal: THREE.Material; rims: THREE.Material[] } | null = null;
/** Umbrellas for wet nights; one in three carries an LED rim. */
function umbrella(seed: number) {
  if (!brolly) { const P = (r: number, y: number) => new THREE.Vector2(r, y); const canopy = new THREE.LatheGeometry([P(0.54, 0.40), P(0.47, 0.475), P(0.36, 0.545), P(0.22, 0.595), P(0.10, 0.62), P(0.001, 0.628)], 8); const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.0055, 0.0055, 0.80, 6).translate(0, 0.28, 0), new THREE.CylinderGeometry(0.014, 0.017, 0.12, 8).translate(0, -0.07, 0)]; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const g = new THREE.CylinderGeometry(0.0028, 0.0028, 0.36, 4); g.rotateZ(Math.PI / 2 - 0.36).translate(0.2, 0.49, 0).rotateY(a); parts.push(g); } const frame = mergeGeometries(parts); const rim = new THREE.TorusGeometry(0.538, 0.006, 5, 8); rim.rotateX(Math.PI / 2).rotateY(Math.PI / 8 * 0).translate(0, 0.40, 0); const std = (c: number, o = {}) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.38, side: THREE.DoubleSide, ...o }); m.userData.flagU = FLAG_DYNAMIC; return m; }; brolly = { canopy, frame, rim, mats: [0x0a0a0c, 0x0a0a0c, 0x121826, 0x4a0d12, 0x0d2f33, 0x6a6f74, 0x5a4a12].map(c => std(c)), metal: std(0x8a8d92, { metalness: 0.9, roughness: 0.3 }), rims: [[0.05, 0.75, 1], [1, 0.1, 0.4], [1, 0.55, 0.1]].map(c => std(0x101010, { emissive: new THREE.Color(...(c as [number, number, number])), emissiveIntensity: 0.28 })) }; }
  if (!throng.umbrellas) throng.canopies(brolly.canopy, Object.assign(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, side: THREE.DoubleSide }), { name: 'canopy' }));
  const g = new THREE.Group(), b = brolly, k = Math.floor(seed * 997); const add = (geo: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; g.add(o); }; add(b.canopy, b.mats[k % b.mats.length]); add(b.frame, b.metal); if (k % 3 === 0) add(b.rim, b.rims[k % 2 + (k % 7 === 0 ? 1 : 0)]); g.rotation.set(-0.10, seed * 6, 0.06); return g;
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
interface Arm { up: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; thumb: THREE.Object3D; mid: THREE.Object3D; l1: number; l2: number; s: number }
type Mount = 'hang' | 'up' | 'face' | 'back' | 'task'; const MOUNT: Partial<Record<HeldName, Mount>> = { bag: 'hang', bags: 'hang', plastic: 'hang', case: 'hang', purse: 'hang', beads: 'hang', suitcase: 'hang', phone: 'face', news: 'face', clip: 'face', book: 'face', backpack: 'back', broom: 'task', squeegee: 'task', box: 'task', crate: 'task', cart: 'task', hose: 'task', rod: 'task', tray: 'up', balloon: 'up', spatula: 'task', spanner: 'task', cloth: 'task', wand: 'task' };
interface Feature { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }
const XX = new THREE.Vector3(1, 0, 0), ZX = new THREE.Vector3(0, 0, 1), SPEAK = new Set(['talk', 'talk2', 'talkx', 'sitt', 'tablet', 'phone']);
export class Person {
  private arm: { b: THREE.Object3D; q: THREE.Quaternion }[] = []; private brolly: THREE.Object3D | null = null; private hand: THREE.Object3D | null = null;
  /** Opens or closes an umbrella: the right arm takes the raised pose of the phone clip while the legs keep walking. */
  shelter(on: boolean) { if (on && (this.busyR || this.task)) on = false; if (on === !!this.brolly) return; if (!on) { this.brolly!.removeFromParent(); this.brolly = null; this.arm = []; return; } const c = clips!.m_phone; for (const n of ARM) { const t = c.tracks.find(t => t.name === n + '.quaternion'), b = this.body.getObjectByName(n); if (!t || !b) continue; const i = Math.floor(t.times.length * 0.5) * 4; this.arm.push({ b, q: new THREE.Quaternion().fromArray(t.values as any, i) }); if (n.endsWith('Hand')) this.hand = b; } this.brolly = umbrella(this.sd); this.root.add(this.brolly); this.hold(); }
  private hold() { if (!this.brolly || !this.hand) return; for (const a of this.arm) a.b.quaternion.copy(a.q); this.root.updateWorldMatrix(false, true); this.root.worldToLocal(this.brolly.position.setFromMatrixPosition(this.hand.matrixWorld)); this.brolly.position.z += 0.05; }
  root = new THREE.Group(); mixer: THREE.AnimationMixer; private acts = new Map<ClipName, THREE.AnimationAction>(); cur: ClipName | '' = ''; body: THREE.Object3D; private acc = 0; sex: 'm' | 'f'; head: THREE.Object3D | null = null; ready = true; gait: ClipName = 'walk'; kid = false;
  private sd = 0; private arms: { R: Arm; L: Arm } | null = null; private spine: THREE.Object3D | null = null; private skins: { m: THREE.SkinnedMesh; g: THREE.BufferGeometry[] }[] = []; private lod = 0; private items: { o: THREE.Group; side: 'R' | 'L'; mount: Mount; name: HeldName }[] = []; private t = 0; private wt = 0; task: TaskName = ''; k = 1; private gy = 0; private gp = 0; private bend = 0; private thigh: THREE.Object3D | null = null; private kt = 0;
  /** A short swing of the right leg. */ kick() { this.kt = 0.42; }
  /** world point the eyes follow, or null to leave the head to the captured motion */
  gaze: THREE.Vector3 | null = null;
  /** world point a hand reaches for: used when a parent holds a child's hand */
  link: { side: 'R' | 'L'; p: THREE.Vector3 } | null = null;
  constructor(src: THREE.Object3D, public look: string, seed = Math.random()) { this.sd = seed; const L = LOOKS[look]; this.kid = !!L.kid;
    this.body = cloneSkinned(src); this.root.add(this.body); this.sex = L.sex; this.mixer = new THREE.AnimationMixer(this.body); const v = Math.floor(seed * 9973) % VARIANTS; const B: Record<string, THREE.Object3D> = {}; this.body.traverse((o: any) => { if (o.isSkinnedMesh) { if (this.skins.length) o.skeleton = this.skins[0].m.skeleton; o.castShadow = true; o.frustumCulled = false; o.material = outfit(o.material, look, v); this.skins.push({ m: o, g: lods(o.geometry) }); } if (o.name.startsWith('Bip01')) B[o.name] = o; });
    this.features(B); this.head = B.Bip01_Head ?? null; this.spine = B.Bip01_Spine1 ?? null; this.thigh = B.Bip01_R_Thigh ?? null; this.root.updateWorldMatrix(false, true); if (this.head) this.k = _a.setFromMatrixPosition(this.head.matrixWorld).y / 1.60;
    const mk = (S: 'R' | 'L'): Arm => { const g = (n: string) => B[`Bip01_${S}_${n}`]; const p = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); const up = g('UpperArm'), fore = g('Forearm'), hand = g('Hand'); return { up, fore, hand, thumb: g('Finger01') ?? hand, mid: g('Finger21') ?? hand, l1: p(up).distanceTo(p(fore)), l2: p(fore).distanceTo(p(hand)), s: S === 'L' ? 1 : -1 }; }; if (B.Bip01_R_UpperArm && B.Bip01_L_UpperArm) this.arms = { R: mk('R'), L: mk('L') };
    this.root.scale.setScalar(this.kid ? 0.92 + seed * 0.14 : 0.965 + seed * 0.07);
  }
  private action(n: ClipName) { let a = this.acts.get(n); if (a) return a; let c = clips![this.sex + '_' + n] ?? clips!['m_' + n] ?? clips![this.sex + '_idle']; if (this.kid) c = small(c, /^(sit|table)/.test(n) ? 0.93 : (this.body.getObjectByName('Bip01')?.userData.h ?? 0.72) / 0.895); a = this.mixer.clipAction(c); const once = n === 'sitdown' || n === 'standup'; if (once) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } else { a.setLoop(GAITS.m[n] ? THREE.LoopRepeat : THREE.LoopPingPong, Infinity); a.time = this.sd * c.duration; } this.acts.set(n, a); return a; }
  /** 'walk' plays whichever gait this person has. */
  play(n: ClipName, fade = 0.3) { if (n === 'walk') n = this.gait; if (this.cur === n) return; const b = this.action(n), a = this.cur ? this.action(this.cur) : null; if (n === 'sitdown' || n === 'standup') b.reset(); b.enabled = true; b.setEffectiveWeight(1); b.play(); if (a) a.crossFadeTo(b, fade, false); this.cur = n; }
  speed(v: number) { this.action(this.gait).timeScale = v / (GAITS[this.sex][this.gait] ?? 1.1); }
  get busyR() { return this.items.some(i => i.side === 'R' && i.mount !== 'back'); }
  give(name: HeldName, side: 'R' | 'L' = 'R', variant = Math.floor(this.sd * 61)) { const o = heldModel(name, variant); if (this.kid) o.scale.setScalar(0.8); this.root.add(o); this.items.push({ o, side, mount: MOUNT[name] ?? 'up', name }); return this; }
  drop(name?: HeldName) { this.items = this.items.filter(i => { if (name && i.name !== name) return true; i.o.removeFromParent(); return false; }); }
  has(name: HeldName) { return this.items.some(i => i.name === name); }
  do(t: TaskName) { this.task = t; return this; }
  private mug: { eyes: Feature[]; lids: (Feature & { e: THREE.Vector3; up: number })[]; jaw: Feature | null; lips: Feature[]; brow: Feature | null; blink: number; next: number; gy: number; gp: number; ty: number; tp: number; look: number; say: number; mood: number } | null = null;
  /** Finds the bones of the face. Along the head bone x points up, y forward and z to the person's left. */
  private features(B: Record<string, THREE.Object3D>) {
    const f = (n: string): Feature | null => { const o = B['Bip01_' + n]; return o ? { o, p: o.position.clone(), q: o.quaternion.clone() } : null; }; const R = f('REye'), L = f('LEye'); if (!R || !L) return; const lid = (n: string, e: Feature, up: number) => { const l = f(n); return l ? { ...l, e: e.p, up } : null; };
    this.mug = { eyes: [R, L], lids: [lid('REyeBlinkTop', R, 1), lid('LEyeBlinkTop', L, 1), lid('REyeBlinkBottom', R, 0), lid('LEyeBlinkBottom', L, 0)].filter(Boolean) as any, jaw: f('MJaw'), lips: [f('RMouthCorner'), f('LMouthCorner')].filter(Boolean) as Feature[], brow: f('MMiddleEyebrow'), blink: 9, next: 1 + this.sd * 4, gy: 0, gp: 0, ty: 0, tp: 0, look: 0, say: 0, mood: (this.sd * 7.31) % 1 };
  }
  /** Blinking, the small jumps eyes make, and a mouth that moves with speech. */
  private expression(d: number) {
    const m = this.mug; if (!m) return; const r = Math.random; if ((m.next -= d) < 0) { m.blink = 0; m.next = r() < 0.15 ? 0.28 : 1.8 + r() * 4.2; } m.blink += d; const b = m.blink < 0.07 ? m.blink / 0.07 : m.blink < 0.20 ? 1 - (m.blink - 0.07) / 0.13 : 0;
    if ((m.look -= d) < 0) { m.look = 0.4 + r() * r() * 3; const w = this.gaze ? 0.05 : 0.30; m.ty = (r() - 0.5) * w * 2; m.tp = (r() - 0.45) * w * 0.6; }
    let y = m.ty, p = m.tp + (this.task === 'text' || this.task === 'read' || this.cur === 'news' || this.cur === 'phone' ? 0.24 : 0); if (this.gaze && this.head) { this.head.updateWorldMatrix(true, false); const t = this.head.worldToLocal(_a.copy(this.gaze)).sub(_b.copy(m.eyes[0].p).lerp(m.eyes[1].p, 0.5)); if (t.y > 0) { y += Math.atan2(t.z, t.y); p += -Math.atan2(t.x, Math.hypot(t.y, t.z)); } } y = Math.max(-0.55, Math.min(0.55, y)); p = Math.max(-0.32, Math.min(0.40, p)); const s = Math.min(1, d * 26); m.gy += (y - m.gy) * s; m.gp += (p - m.gp) * s;
    for (const e of m.eyes) e.o.quaternion.setFromAxisAngle(ZX, m.gp).premultiply(_q.setFromAxisAngle(XX, m.gy)).multiply(e.q);
    for (const l of m.lids) { const a = l.up ? 0.10 + Math.max(-0.12, m.gp * 0.75) + (0.86 - m.gp * 0.7) * b : m.gp * 0.35 - 0.10 * b; _q.setFromAxisAngle(ZX, a); l.o.position.copy(l.p).sub(l.e).applyQuaternion(_q).add(l.e); l.o.quaternion.copy(_q).multiply(l.q); }
    const on = SPEAK.has(this.cur as string) || this.task === 'call'; const t = this.t * 1.0 + this.sd * 50; const env = on ? Math.max(0, Math.sin(t * 1.7) * 0.6 + Math.sin(t * 2.9 + 1.3) * 0.5 + 0.35) : 0, v = env * (0.5 + 0.5 * Math.sin(t * 19 + 2 * Math.sin(t * 5.3))) * (0.75 + 0.25 * Math.sin(t * 31)); m.say += (v - m.say) * Math.min(1, d * 28);
    if (m.jaw) m.jaw.o.quaternion.setFromAxisAngle(ZX, 0.012 + m.say * 0.17).multiply(m.jaw.q); const u = m.eyes[1].p.z - m.eyes[0].p.z, sm = (m.mood - 0.35) * 0.045 + (on ? 0.01 : 0); m.lips.forEach((l, i) => { l.o.position.copy(l.p); l.o.position.x += u * (sm - m.say * 0.03); l.o.position.z += u * (i ? 1 : -1) * (sm * 0.6 - m.say * 0.05); }); if (m.brow) { m.brow.o.position.copy(m.brow.p); m.brow.o.position.x += u * (0.02 * Math.sin(t * 0.9) * (on ? 1 : 0.3) + (m.mood - 0.5) * 0.02 + m.say * 0.03); }
  }
  /** Distant people animate at a reduced rate and drop to lighter meshes. */
  private far = false; private par: THREE.Object3D | null = null;
  /** Hands the drawing over to the instanced crowd; false while that is not possible. */
  private distant(dt: number, dist: number) {
    if (!this.cur || this.cur === 'sitdown' || this.cur === 'standup' || !throng.has(this.look)) return false; const a = this.action(this.cur) as any, c: THREE.AnimationClip = a.getClip(), D = c.duration; a.time += dt * a.timeScale; while (a.time > D) { a.time -= D; a._loopCount++; } const odd = a.loop === THREE.LoopPingPong && (a._loopCount & 1) === 1;
    if (!throng.add({ look: this.look, variant: Math.floor(this.sd * 9973) % VARIANTS, root: this.root, clip: c, time: odd ? D - a.time : a.time, canopy: this.brolly ? Math.floor(this.sd * 997) : -1 }, dist)) return false;
    this.t += dt; if (!this.far) { this.far = true; this.par = this.root.parent; this.root.removeFromParent(); } return true;
  }
  /** Back to a full skeleton: only the motion playing now survives. */
  private close() { this.far = false; this.par?.add(this.root); this.root.visible = true; for (const [n, a] of this.acts) if (n !== this.cur) a.stop(); else { a.stopFading(); a.enabled = true; a.setEffectiveWeight(1); } this.acc = 0; this.mixer.update(0); }
  update(dt: number, dist: number) {
    if (dist > (this.far ? 14 : 16) && this.distant(dt, dist)) return; if (this.far) this.close();
    this.acc += dt; const l = dist < 5.5 ? 0 : dist < 13 ? 1 : dist < 34 ? 2 : 3; if (l !== this.lod) { this.lod = l; for (const s of this.skins) { s.m.geometry = s.g[l]; s.m.castShadow = l < 3; } }
    if (this.acc < (dist > 45 ? 0.1 : dist > 22 ? 0.045 : 0)) return; const d = this.acc; this.acc = 0; this.t += d; this.mixer.update(d); if (dist < 11) this.expression(d); if (this.brolly) this.hold();
    if (this.arms && (this.kt > 0 || this.task || this.wt > 0 || this.items.length || this.link || this.gaze || this.gy || this.gp)) this.post(d);
  }
  /** Frees the bone texture and cached tracks; geometry and materials stay shared. */
  dispose() { this.root.removeFromParent(); this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.body); for (const s of this.skins) s.m.skeleton.dispose(); }
  /** Seconds a one-shot clip takes. */
  length(n: ClipName) { return this.action(n).getClip().duration; }
  /** Where the eyes are, for others to look at. */
  eyes(v: THREE.Vector3) { return this.head && !this.far ? v.setFromMatrixPosition(this.head.matrixWorld) : v.copy(this.root.position).setY(this.root.position.y + 1.6); }
  private toWorld(b: THREE.Object3D, q: THREE.Quaternion) { return b.getWorldQuaternion(q); }
  /** Turns a bone by a world-space rotation. */
  private twist(b: THREE.Object3D, d: THREE.Quaternion) { b.parent!.getWorldQuaternion(_r); b.getWorldQuaternion(_s); b.quaternion.copy(_r.invert().multiply(_q.copy(d).multiply(_s))); b.updateWorldMatrix(false, true); }
  /** Two-bone reach: puts the wrist at a point given in the person's own frame. w blends from the captured pose. */
  private reach(A: Arm, x: number, y: number, z: number, w = 1, out = 0.55, world?: THREE.Vector3) {
    const S = _a.setFromMatrixPosition(A.up.matrixWorld), H = _b.setFromMatrixPosition(A.hand.matrixWorld), T = _c; if (world) T.copy(world); else this.root.localToWorld(T.set(x * this.k, (y - this.low) * this.k, z * this.k)); T.lerpVectors(H, T, w); const sc = this.root.scale.x, a = A.l1 * sc, b = A.l2 * sc;
    const D = _d.copy(T).sub(S); let L = D.length(); D.divideScalar(L || 1); L = Math.min(L, (a + b) * 0.995); const ca = (a * a + L * L - b * b) / (2 * a * L), al = Math.acos(Math.min(1, Math.max(-1, ca))); const pole = _e.set(A.s * out, -0.8, -0.45).applyQuaternion(this.root.quaternion); pole.addScaledVector(D, -pole.dot(D)).normalize();
    const E = _f.copy(S).addScaledVector(D, Math.cos(al) * a).addScaledVector(pole, Math.sin(al) * a); const hx = S.x + D.x * L, hy = S.y + D.y * L, hz = S.z + D.z * L;
    const c0 = new THREE.Vector3().setFromMatrixPosition(A.fore.matrixWorld).sub(S).normalize(), c1 = E.clone().sub(S).normalize(); this.twist(A.up, new THREE.Quaternion().setFromUnitVectors(c0, c1)); const e = new THREE.Vector3().setFromMatrixPosition(A.fore.matrixWorld); c0.setFromMatrixPosition(A.hand.matrixWorld).sub(e).normalize(); c1.set(hx, hy, hz).sub(e).normalize(); this.twist(A.fore, new THREE.Quaternion().setFromUnitVectors(c0, c1));
  }
  /** how far the hands come down while seated */ private low = 0;
  private grip(A: Arm, v: THREE.Vector3) { v.setFromMatrixPosition(A.thumb.matrixWorld); _d.setFromMatrixPosition(A.mid.matrixWorld); return this.root.worldToLocal(v.lerp(_d, 0.55)); }
  private post(d: number) {
    const { R, L } = this.arms!; this.wt = this.task ? Math.min(1, this.wt + d * 2.6) : Math.max(0, this.wt - d * 3); const w = smooth(0, 1, this.wt), t = this.t + this.sd * 20, k = this.k; this.low = this.task !== 'type' && /^(sit|table)/.test(this.cur) && !/down|up$/.test(this.cur) ? 0.40 : 0; this.root.updateWorldMatrix(true, true); let pitch = 0, bend = 0; const put = (n: HeldName, x: number, y: number, z: number, f?: (o: THREE.Group) => void) => { const i = this.items.find(i => i.name === n); if (i) { i.o.position.set(x * k, (y - this.low) * k, z * k); f?.(i.o); } };
    if (this.task === 'repair' || this.task === 'chop' || this.task === 'polish') { bend = this.task === 'repair' ? 0.62 : this.task === 'polish' ? 0.34 : 0.16; } this.bend += (bend - this.bend) * Math.min(1, d * 3); if (this.bend > 0.01 && this.spine) { _q.setFromAxisAngle(_e.set(1, 0, 0).applyQuaternion(this.root.quaternion), this.bend); this.twist(this.spine, _q.clone()); }
    if (this.wt > 0) switch (this.task) {
      case 'sweep': { const f = t * 2.7, bx = -0.05 + 0.34 * Math.sin(f), bz = 0.66 + 0.06 * Math.cos(f), top = _e.set(-0.04 + 0.05 * Math.sin(f), 1.46, 0.17), ax = top.x - bx, ay = top.y - 0.04, az = top.z - bz, l = Math.hypot(ax, ay, az), at = (s: number): [number, number, number] => [bx + ax / l * s, 0.04 + ay / l * s, bz + az / l * s]; const p = at(1.10), u = at(1.44); put('broom', p[0], p[1], p[2], o => { o.quaternion.setFromUnitVectors(UP, new THREE.Vector3(ax / l, ay / l, az / l)); }); this.reach(R, p[0] - 0.05, p[1] + 0.03, p[2] - 0.05, w); this.reach(L, u[0] + 0.05, u[1] + 0.02, u[2] - 0.05, w, 0.8); pitch = 0.42; break; }
      case 'wipe': { const f = t * 1.5, x = 0.30 * Math.sin(f), y = 1.38 + 0.26 * Math.sin(f * 0.37); this.reach(R, x - 0.06, y - 0.02, 0.36, w); put('squeegee', x - 0.05, y, 0.42, o => o.rotation.set(0.12, 0, -0.35 * Math.cos(f))); put('cloth', x - 0.05, y, 0.46); pitch = -0.08; break; }
      case 'polish': { const f = t * 3.1, x = -0.12 + 0.20 * Math.sin(f), z = 0.52 + 0.10 * Math.cos(f); this.reach(R, x, 0.98, z, w); this.reach(L, 0.26, 0.96, 0.46, w); put('cloth', x, 0.93, z + 0.07, o => o.rotation.set(-1.45, 0, f * 0.3)); pitch = 0.4; break; }
      case 'carry': { const y = 1.02 + 0.012 * Math.sin(t * 9); this.reach(R, -0.235, y, 0.33, w, 0.8); this.reach(L, 0.235, y, 0.33, w, 0.8); put('box', 0, y + 0.07, 0.40); put('crate', 0, y + 0.07, 0.40); break; }
      case 'push': { this.reach(R, -0.23, 0.99, 0.40, w, 0.7); this.reach(L, 0.23, 0.99, 0.40, w, 0.7); put('cart', 0, 0.955 / k, 0.46); break; }
      case 'text': { const y = 1.20 + 0.008 * Math.sin(t * 7); this.reach(R, -0.055, y, 0.25, w, 0.5); this.reach(L, 0.07, y - 0.035, 0.24, w, 0.5); pitch = 0.46; break; }
      case 'read': { this.reach(R, -0.16, 1.17, 0.29, w, 0.6); this.reach(L, 0.16, 1.17, 0.29, w, 0.6); pitch = 0.36; break; }
      case 'eat': case 'sip': { const T = this.task === 'eat' ? 5.2 : 9, f = (t % T) / T, u = smooth(0.30, 0.42, f) * (1 - smooth(0.56, 0.70, f)); this.reach(R, -0.17 + 0.115 * u, 1.05 + 0.39 * u, 0.33 - 0.14 * u, w, 0.65); pitch = 0.16 * (1 - u); break; }
      case 'cook': { const f = t * 2.2; this.reach(R, -0.16 + 0.13 * Math.sin(f), 1.10 + 0.05 * Math.sin(f * 2.1), 0.34, w); this.reach(L, 0.22, 1.02, 0.30, w); put('spatula', -0.15 + 0.13 * Math.sin(f), 1.10 + 0.05 * Math.sin(f * 2.1), 0.42, o => o.rotation.set(0.45 + 0.2 * Math.sin(f * 2.1), 0.2 * Math.sin(f), 0)); pitch = 0.45; break; }
      case 'chop': { const f = Math.abs(Math.sin(t * 5.5)) * smooth(-0.2, 0.2, Math.sin(t * 0.7)); this.reach(R, -0.14 + 0.05 * Math.sin(t * 0.7), 1.00 + 0.07 * f, 0.36, w); this.reach(L, 0.12, 0.99, 0.38, w); pitch = 0.5; break; }
      case 'water': { const y = 0.32 * Math.sin(t * 0.45); this.reach(R, -0.16 - 0.1 * y, 1.04, 0.36, w); put('hose', -0.17 - 0.1 * y, 1.04, 0.43, o => o.rotation.set(0.1, y, 0)); pitch = 0.3; break; }
      case 'photo': { this.reach(R, -0.075, 1.46, 0.31, w, 0.9); this.reach(L, 0.085, 1.45, 0.31, w, 0.9); break; }
      case 'beads': { this.reach(R, -0.15, 1.00 + 0.006 * Math.sin(t * 5), 0.24, w, 0.5); break; }
      case 'direct': { const T = 7, f = (t % T) / T, u = smooth(0.1, 0.2, f) * (1 - smooth(0.6, 0.7, f)), v = Math.sin(t * 4.2) * u; this.reach(R, -0.42, 1.08 + 0.36 * u, 0.12 + 0.24 * u + 0.10 * v, w, 0.9); put('wand', 0, 0, 0); { const i = this.items.find(i => i.name === 'wand'); if (i) { this.grip(R, i.o.position); i.o.rotation.set(0.5 + 0.5 * v, 0, 0.9 * u + 0.15); } } this.reach(L, 0.42, 1.0 + 0.42 * smooth(0.65, 0.75, f) * (1 - smooth(0.92, 0.99, f)), 0.30, w * smooth(0.6, 0.7, f), 0.9); break; }
      case 'serve': { this.reach(L, 0.24, 1.10, 0.27, w, 0.5); this.reach(R, -0.14, 1.12, 0.30, w * (0.5 + 0.5 * Math.sin(t * 0.8)), 0.5); break; }
      case 'repair': { const f = Math.sin(t * 2.3) * smooth(-0.3, 0.3, Math.sin(t * 0.6)); this.reach(R, -0.14, 0.92 + 0.06 * f, 0.66, w); this.reach(L, 0.20, 0.95, 0.62, w); put('spanner', -0.14, 0.93 + 0.06 * f, 0.72, o => o.rotation.set(1.2, 0, 0.7 * f)); pitch = 0.3; break; }
      case 'fish': { const f = 0.02 * Math.sin(t * 0.9); this.reach(R, -0.10, 0.98 + f, 0.26, w); this.reach(L, 0.10, 1.14 + f, 0.44, w); put('rod', -0.02, 1.0 + f, 0.31, o => o.rotation.set(f * 1.4, 0.1, 0)); break; }
      case 'type': { const f = t * 8; this.reach(R, -0.12 + 0.02 * Math.sin(f), 0.80 + 0.008 * Math.sin(f * 1.7), 0.42, w); this.reach(L, 0.12 + 0.02 * Math.sin(f * 0.8), 0.80 + 0.008 * Math.sin(f * 1.3), 0.42, w); pitch = 0.24; break; }
      case 'call': { this.reach(R, -0.125, 1.53, 0.085, w, 1.0); put('phone', -0.092, 1.575, 0.045, o => o.rotation.set(0.32, -1.45, 0)); pitch = 0.04; break; }
      case 'press': { const f = Math.max(0, Math.sin(t * 3.7)); this.reach(R, -0.07 + 0.03 * Math.sin(t * 1.3), 1.18 + 0.04 * Math.sin(t * 0.9), 0.36 + 0.07 * f, w, 0.6); pitch = 0.24; break; }
      case 'wave': { this.reach(R, -0.34 + 0.07 * Math.sin(t * 9), 1.62, 0.20, w, 0.9); break; }
      case 'point': { this.reach(R, -0.30, 1.40 + 0.02 * Math.sin(t * 2), 0.52, w, 0.4); break; }
      case 'pick': { const T = 3.4, f = (t % T) / T, u = smooth(0.05, 0.35, f) * (1 - smooth(0.6, 0.9, f)); this.reach(R, -0.12 + 0.10 * Math.sin(Math.floor(t / T) * 2.1), 0.92 + 0.04 * (1 - u), 0.24 + 0.32 * u, w, 0.6); pitch = 0.42; break; }
      case 'cold': { this.reach(R, 0.10, 1.12, 0.17, w, 1.1); this.reach(L, -0.10, 1.10, 0.19, w, 1.1); break; }
    }
    if (this.kt > 0 && this.thigh) { this.kt -= d; const u = 1 - Math.max(0, this.kt) / 0.42, a = u < 0.35 ? 0.55 * smooth(0, 0.35, u) : 0.55 - 1.45 * smooth(0.35, 0.62, u) + 0.9 * smooth(0.62, 1, u); this.twist(this.thigh, new THREE.Quaternion().setFromAxisAngle(_e.set(1, 0, 0).applyQuaternion(this.root.quaternion), a)); }
    if (this.link) this.reach(this.arms![this.link.side], 0, 0, 0, 1, 0.3, this.link.p);
    // the head follows what the eyes are on, within what a neck allows
    let ty = 0, tp = pitch * w; if (this.gaze && this.head) { _a.setFromMatrixPosition(this.head.matrixWorld); _b.copy(this.gaze).sub(_a); const e = Math.atan2(_b.x, _b.z) - this.root.rotation.y, y = Math.atan2(Math.sin(e), Math.cos(e)); if (Math.abs(y) < 1.9) { ty = Math.max(-1.05, Math.min(1.05, y)); tp = Math.max(-0.35, Math.min(0.5, -Math.atan2(_b.y - 0.08, Math.hypot(_b.x, _b.z)))); } } const h = Math.min(1, d * 4.5); this.gy += (ty - this.gy) * h; this.gp += (tp - this.gp) * h; if (Math.abs(this.gy) < 0.002 && !ty) this.gy = 0; if (Math.abs(this.gp) < 0.002 && !tp) this.gp = 0;
    if (this.head && (this.gy || this.gp)) { const yq = new THREE.Quaternion().setFromAxisAngle(UP, this.gy), ax = _e.set(1, 0, 0).applyQuaternion(this.root.quaternion).applyQuaternion(yq); this.twist(this.head, new THREE.Quaternion().setFromAxisAngle(ax, this.gp).multiply(yq)); }
    for (const i of this.items) { const A = this.arms![i.side], o = i.o; if (i.mount === 'back') { if (this.spine) { this.root.worldToLocal(o.position.setFromMatrixPosition(this.spine.matrixWorld)); o.position.y += 0.10 * k; o.position.z -= 0.13 * k; } continue; } if (this.task === 'call' && i.name === 'phone') continue; if (i.mount === 'task') { if (!this.task) this.grip(A, o.position); continue; }
      this.grip(A, o.position); if (i.mount === 'hang') { const z0 = o.userData.z ?? o.position.z; o.userData.z = z0 + (o.position.z - z0) * Math.min(1, d * 7); o.rotation.set(THREE.MathUtils.clamp((o.position.z - o.userData.z) * 2.2, -0.35, 0.35), i.name === 'suitcase' ? 0 : 0.12 * A.s, 0); if (i.name === 'suitcase') { o.position.y = 0.83; } }
      else if (i.mount === 'face' && this.head) { this.root.worldToLocal(_a.setFromMatrixPosition(this.head.matrixWorld)); _a.y += 0.05; _b.copy(o.position).sub(_a); if (i.name === 'news') { o.position.x = 0; o.position.z += 0.07; _b.x = 0; } if (i.name === 'clip' || i.name === 'book') o.position.x += -A.s * 0.06; const n = _b.normalize(); if (this.cur === 'phone') { o.rotation.set(0.25, -A.s * 1.35, 0); o.position.y += 0.02; } else o.quaternion.setFromUnitVectors(_c.set(0, 0, 1), n); }
      else o.rotation.set(0, 0, 0); }
  }
}
/** The captured motion of an adult, with the hips brought down to a child's height. */
const smallC = new Map<string, THREE.AnimationClip>(); const small = (c: THREE.AnimationClip, k: number) => { const id = c.name + k.toFixed(3); let o = smallC.get(id); if (o) return o; o = new THREE.AnimationClip(c.name, c.duration, c.tracks.map(t => { if (t.name !== 'Bip01.position') return t; const q = t.clone(); q.values = Float32Array.from(t.values as ArrayLike<number>, v => v * k); return q; })); smallC.set(id, o); return o; };
const clothGLSL = (look: string, head: boolean) => {
  const mask = `gSkin = 0.0; gHair = 0.0; gWetE = 0.0;
#ifdef USE_ROUGHNESSMAP
  { float a = texelRoughness.r, b = texelRoughness.b; gWetE = min(a, b); gSkin = clamp(a - gWetE, 0.0, 1.0); gHair = clamp(b - gWetE, 0.0, 1.0); }
#endif
`;
  // cloth takes the colourway; skin, hair and eyes keep the photograph
  const skin = head ? '' : `{ vec3 c = diffuseColor.rgb; float sk = clamp(gSkin * 1.3, 0.0, 1.0); float L = dot(c, vec3(0.2126, 0.7152, 0.0722)); vec3 g = mix(vec3(L), c, uCloth.y), k = vec3(0.57735); float cs = cos(uCloth.x), sn = sin(uCloth.x); vec3 h = max(g * cs + cross(k, g) * sn + k * dot(k, g) * (1.0 - cs), vec3(0.0)); float Lh = max(dot(h, vec3(0.2126, 0.7152, 0.0722)), 1e-4); h *= dot(g, vec3(0.2126, 0.7152, 0.0722)) / Lh * uCloth.z; h = mix(h * uClothT, c, ${look === 'niqab' ? '0.0' : 'sk'});
    vec2 w = vMapUv * 760.0; float px = max(length(dFdx(w)), length(dFdy(w))); float f = 1.0 - smoothstep(0.35, 1.1, px); float wv = sin(w.x * 6.2832) * sin(w.y * 6.2832); h *= 1.0 + (1.0 - sk) * f * 0.13 * wv; diffuseColor.rgb = h; }`;
  // pores, a little unevenness in the blood under the skin, and single strands close up
  const face = `{ float t = max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * 2048.0, f = 1.0 - smoothstep(0.5, 1.6, t); vec4 n = texture2D(uNoise, vMapUv * ${head ? '31.0' : '40.0'}), m = texture2D(uNoise, vMapUv * 6.0 + 0.3); diffuseColor.rgb *= 1.0 + 0.10 * (n.r - 0.5) * f * gSkin; diffuseColor.r *= 1.0 + 0.10 * (m.g - 0.5) * gSkin; roughnessFactor = clamp(roughnessFactor + (0.24 * (n.g - 0.5) * f + 0.10 * (m.b - 0.5)) * gSkin, 0.05, 1.0);
    if (f > 0.01) { vec2 e = vec2(1.0 / 8192.0, 0.0); float h0 = n.r, hx = texture2D(uNoise, (vMapUv + e) * ${head ? '31.0' : '40.0'}).r - h0, hy = texture2D(uNoise, (vMapUv + e.yx) * ${head ? '31.0' : '40.0'}).r - h0; vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition); vec2 du1 = dFdx(vMapUv), du2 = dFdy(vMapUv); vec3 q1 = cross(dp2, normal), q2 = cross(normal, dp1), T = q1 * du1.x + q2 * du2.x, B = q1 * du1.y + q2 * du2.y; float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12)); normal = normalize(normal - (T * hx + B * hy) * im * f * gSkin * 1.6); } }`;
  return { skin: mask + skin, face };
};
const COLOURS: Record<string, [number, number, number, number, number, number][]> = { none: [[0, 1, 1, 1, 1, 1]], white: [[0, 1, 1, 1, 1, 1], [0, 1, 0.94, 1, 0.965, 0.90], [0, 1, 0.86, 0.95, 0.98, 1.03], [0, 1, 0.80, 1.03, 0.97, 0.88], [0, 1, 0.99, 1, 1, 1]], dark: [[0, 1, 1, 1, 1, 1], [0, 0.4, 0.55, 1, 1, 1], [0.9, 0.6, 0.8, 1, 1, 1], [-0.8, 0.8, 0.9, 1.1, 0.95, 0.95], [2.2, 0.7, 0.7, 1, 1, 1.1]], any: [[0, 1, 1, 1, 1, 1], [2.6, 0.5, 0.8, 1, 1, 1], [-0.9, 0.55, 0.95, 1, 1, 1], [0.6, 0.25, 0.55, 1, 1, 1], [3.6, 0.42, 1.1, 1, 0.98, 0.94]] };
const VARIANTS = 5; const looksM = new Map<string, THREE.Material>();
/** Five colourways per outfit: cloth is recoloured, skin is left alone. The weave shows up close. */
function outfit(m: THREE.MeshStandardMaterial, look: string, v: number): THREE.Material {
  const cut = LOOKS[look].cut ?? 'none', head = /head|opacity/.test(m.name); if (cut === 'none' || head) v = 0; const key = look + m.name + v; const c = looksM.get(key); if (c) return c; if (/opacity/.test(m.name)) { looksM.set(key, m); return m; }
  const n = m.clone(); n.userData = { ...m.userData }; n.name = m.name; const p = [...COLOURS[cut][v % COLOURS[cut].length]]; if (look === 'niqab') { p[1] = 0.12; p[2] = 0.10 + 0.05 * (v % 3); }
  const { skin, face } = clothGLSL(look, head); n.defines = { ...n.defines, CLOTH: '', PERSON: '' };
  hook(n, { key: 'cloth' + (head ? 'h' : look === 'niqab' ? 'n' : ''), pars: 'uniform vec3 uCloth, uClothT;', surface: skin + face }, { uCloth: { value: new THREE.Vector3(p[0], p[1], p[2]) }, uClothT: { value: new THREE.Vector3(p[3], p[4], p[5]) } }); looksM.set(key, n); return n;
}
const lodC = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry[]>();
/** Three lighter index lists over the same vertices, made when a character first loads. */
function lods(g: THREE.BufferGeometry) {
  let l = lodC.get(g); if (l) return l; l = [g, g, g, g]; lodC.set(g, l); if (!MeshoptSimplifier.supported || !g.index) return l; const p = g.attributes.position, pos = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); } const ix = new Uint32Array(g.index.array as any);
  [0.30, 0.115, 0.036].forEach((q, i) => { const [r] = MeshoptSimplifier.simplify(ix, pos, 3, Math.floor(ix.length * q / 3) * 3, [0.006, 0.02, 0.06][i], []); const c = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g.attributes)) c.setAttribute(n, a as any); c.setIndex(new THREE.BufferAttribute(p.count > 65535 ? r : new Uint16Array(r), 1)); c.boundingSphere = g.boundingSphere; c.boundingBox = g.boundingBox; l![i + 1] = c; }); return l;
}
/** The same outfit for the instanced crowd: all five colourways in one material, chosen per person. */
function far(m: THREE.MeshStandardMaterial, look: string) {
  const n = m.clone(); n.userData = { flagU: FLAG_DYNAMIC }; n.name = m.name; const cut = LOOKS[look].cut ?? 'none', head = /head|opacity/.test(m.name); if (/opacity/.test(m.name)) return { m: n, pars: '', u: {}, key: 'o', surface: '' }; const c: THREE.Vector3[] = [], t: THREE.Vector3[] = [];
  for (let v = 0; v < VARIANTS; v++) { const p = [...(head ? COLOURS.none[0] : COLOURS[cut][v % COLOURS[cut].length])]; if (look === 'niqab') { p[1] = 0.12; p[2] = 0.10 + 0.05 * (v % 3); } c.push(new THREE.Vector3(p[0], p[1], p[2])); t.push(new THREE.Vector3(p[3], p[4], p[5])); }
  const { skin, face } = clothGLSL(look, head); n.defines = { ...n.defines, CLOTH: '', PERSON: '' }; const surf = (skin + face).replace(/uClothT/g, 'tClT').replace(/uCloth/g, 'tCl');
  return { m: n, pars: 'uniform vec3 uCl[5], uCt[5];', u: { uCl: { value: c }, uCt: { value: t } }, key: 'c' + (head ? 'h' : look === 'niqab' ? 'n' : ''), surface: 'vec3 tCl = uCl[int(vVar + 0.5)], tClT = uCt[int(vVar + 0.5)];' + surf };
}
const srcs = new Map<string, Promise<THREE.Object3D>>();
export function personSource(as: Assets, look: string): Promise<THREE.Object3D> {
  let p = srcs.get(look); if (p) return p; p = Promise.all([as.model('p_' + look), loadClips(), MeshoptSimplifier.ready]).then(([g]) => {
    g.scene.traverse((o: any) => { if (o.name === 'Bip02') { o.name = 'Bip01'; o.userData.h = o.position.y; } if (!o.isMesh) return; const m: THREE.MeshStandardMaterial = o.material; m.metalness = 0; m.metalnessMap = null; if (m.roughnessMap) m.roughness = 1; m.userData.flagU = FLAG_DYNAMIC; if (/opacity/.test(m.name)) { m.alphaTest = 0.4; m.transparent = false; m.side = THREE.DoubleSide; m.roughness = 0.6; } if (m.map) m.map.anisotropy = 8; m.color.setScalar(0.94); });
    throng.register(look, cloneSkinned(g.scene), lods, m => far(m, look));
    return g.scene; }); srcs.set(look, p); return p;
}
export async function makePerson(as: Assets, look: string, seed?: number) { return new Person(await personSource(as, look), look, seed); }
