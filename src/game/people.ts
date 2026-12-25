import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Assets } from '../core/assets';
import { FLAG_DYNAMIC } from '../render/patch';

export type ClipName = 'walk' | 'idle' | 'talk' | 'sit' | 'phone';
export const LOOKS: Record<string, { sex: 'm' | 'f'; label: string }> = {
  thobe_a: { sex: 'm', label: 'White thobe, red shemagh' }, thobe_b: { sex: 'm', label: 'White thobe, white ghutra' }, thobe_c: { sex: 'm', label: 'Thobe, no headdress' }, casual: { sex: 'm', label: 'Casual' }, suit: { sex: 'm', label: 'Business suit' },
  abaya_a: { sex: 'f', label: 'Black abaya' }, abaya_b: { sex: 'f', label: 'Hijab, modern' }, worker: { sex: 'm', label: 'Construction' }, courier: { sex: 'm', label: 'Courier' },
};
/** stride speed of the captured walks, m/s */
export const WALK_SPEED = { m: 1.01, f: 1.21 };
let clips: Record<string, THREE.AnimationClip> | null = null; let loading: Promise<void> | null = null;
export function loadClips(): Promise<void> {
  return loading ??= (async () => {
    const [j, b] = await Promise.all([fetch('assets/models/clips.json').then(r => r.json()), fetch('assets/models/clips.bin').then(r => r.arrayBuffer())]); clips = {};
    for (const c of j.clips) {
      const times = Float32Array.from({ length: c.n }, (_, i) => c.dur * i / (c.n - 1)); const tr: THREE.KeyframeTrack[] = []; const nm = (s: string) => THREE.PropertyBinding.sanitizeNodeName(s);
      for (const [n, o] of c.rot) { const q = new Int16Array(b, o, c.n * 4), f = new Float32Array(q.length); for (let i = 0; i < f.length; i++) f[i] = q[i] / 32767; tr.push(new THREE.QuaternionKeyframeTrack(nm(n) + '.quaternion', times as any, f as any)); }
      for (const [n, o] of c.pos) tr.push(new THREE.VectorKeyframeTrack(nm(n) + '.position', times as any, new Float32Array(b, o, c.n * 3) as any));
      clips[c.name] = new THREE.AnimationClip(c.name, c.dur, tr);
    }
  })();
}
const ARM = ['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Finger0', 'Finger01', 'Finger1', 'Finger11', 'Finger2', 'Finger21', 'Finger3', 'Finger31', 'Finger4', 'Finger41'].map(n => 'Bip01_R_' + n);
let brolly: { canopy: THREE.BufferGeometry; frame: THREE.BufferGeometry; rim: THREE.BufferGeometry; mats: THREE.Material[]; metal: THREE.Material; rims: THREE.Material[] } | null = null;
/** Umbrellas for wet nights; one in three carries an LED rim. */
function umbrella(seed: number) {
  if (!brolly) { const P = (r: number, y: number) => new THREE.Vector2(r, y); const canopy = new THREE.LatheGeometry([P(0.54, 0.40), P(0.47, 0.475), P(0.36, 0.545), P(0.22, 0.595), P(0.10, 0.62), P(0.001, 0.628)], 8); const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.0055, 0.0055, 0.80, 6).translate(0, 0.28, 0), new THREE.CylinderGeometry(0.014, 0.017, 0.12, 8).translate(0, -0.07, 0)]; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const g = new THREE.CylinderGeometry(0.0028, 0.0028, 0.36, 4); g.rotateZ(Math.PI / 2 - 0.36).translate(0.2, 0.49, 0).rotateY(a); parts.push(g); } const frame = mergeGeometries(parts); const rim = new THREE.TorusGeometry(0.538, 0.006, 5, 8); rim.rotateX(Math.PI / 2).rotateY(Math.PI / 8 * 0).translate(0, 0.40, 0); const std = (c: number, o = {}) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.38, side: THREE.DoubleSide, ...o }); m.userData.flagU = FLAG_DYNAMIC; return m; }; brolly = { canopy, frame, rim, mats: [0x0a0a0c, 0x0a0a0c, 0x121826, 0x4a0d12, 0x0d2f33, 0x6a6f74, 0x5a4a12].map(c => std(c)), metal: std(0x8a8d92, { metalness: 0.9, roughness: 0.3 }), rims: [[0.05, 0.75, 1], [1, 0.1, 0.4], [1, 0.55, 0.1]].map(c => std(0x101010, { emissive: new THREE.Color(...(c as [number, number, number])), emissiveIntensity: 0.28 })) }; }
  const g = new THREE.Group(), b = brolly, k = Math.floor(seed * 997); const add = (geo: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; g.add(o); }; add(b.canopy, b.mats[k % b.mats.length]); add(b.frame, b.metal); if (k % 3 === 0) add(b.rim, b.rims[k % 2 + (k % 7 === 0 ? 1 : 0)]); g.rotation.set(-0.10, seed * 6, 0.06); return g;
}
export class Person {
  private arm: { b: THREE.Object3D; q: THREE.Quaternion }[] = []; private brolly: THREE.Object3D | null = null; private hand: THREE.Object3D | null = null;
  /** Opens or closes an umbrella: the right arm takes the raised pose of the phone clip while the legs keep walking. */
  shelter(on: boolean) { if (on === !!this.brolly) return; if (!on) { this.brolly!.removeFromParent(); this.brolly = null; this.arm = []; return; } const c = clips!.m_phone; for (const n of ARM) { const t = c.tracks.find(t => t.name === n + '.quaternion'), b = this.body.getObjectByName(n); if (!t || !b) continue; const i = Math.floor(t.times.length * 0.5) * 4; this.arm.push({ b, q: new THREE.Quaternion().fromArray(t.values as any, i) }); if (n.endsWith('Hand')) this.hand = b; } this.brolly = umbrella(this.sd); this.root.add(this.brolly); this.hold(); }
  private hold() { if (!this.brolly || !this.hand) return; for (const a of this.arm) a.b.quaternion.copy(a.q); this.root.updateWorldMatrix(false, true); this.root.worldToLocal(this.brolly.position.setFromMatrixPosition(this.hand.matrixWorld)); this.brolly.position.z += 0.05; }
  root = new THREE.Group(); mixer: THREE.AnimationMixer; private acts: Partial<Record<ClipName, THREE.AnimationAction>> = {}; cur: ClipName | '' = ''; body: THREE.Object3D; private acc = 0; sex: 'm' | 'f'; head: THREE.Object3D | null = null; ready = true;
  private sd = 0;
  constructor(src: THREE.Object3D, public look: string, seed = Math.random()) { this.sd = seed;
    this.body = cloneSkinned(src); this.root.add(this.body); this.sex = LOOKS[look].sex; this.mixer = new THREE.AnimationMixer(this.body); this.body.traverse((o: any) => { if (o.isSkinnedMesh) { o.castShadow = true; o.frustumCulled = false; } if (o.name === 'Bip01_Head') this.head = o; });
    for (const n of ['walk', 'idle', 'talk', 'sit', 'phone'] as ClipName[]) { const c = clips![(n === 'phone' ? 'm' : this.sex) + '_' + n]; const a = this.mixer.clipAction(c); a.setLoop(n === 'walk' ? THREE.LoopRepeat : THREE.LoopPingPong, Infinity); a.time = seed * c.duration; this.acts[n] = a; }
    this.root.scale.setScalar(0.97 + seed * 0.06);
  }
  play(n: ClipName, fade = 0.3) { if (this.cur === n) return; const b = this.acts[n]!; const a = this.cur ? this.acts[this.cur]! : null; b.enabled = true; b.setEffectiveWeight(1); b.play(); if (a) a.crossFadeTo(b, fade, false); this.cur = n; }
  speed(v: number) { this.acts.walk!.timeScale = v / WALK_SPEED[this.sex]; }
  /** Distant people animate at a reduced rate. */
  update(dt: number, dist: number) { this.acc += dt; if (this.acc < (dist > 45 ? 0.1 : dist > 22 ? 0.045 : 0)) return; this.mixer.update(this.acc); this.acc = 0; if (this.brolly) this.hold(); }
}
const srcs = new Map<string, Promise<THREE.Object3D>>();
export function personSource(as: Assets, look: string): Promise<THREE.Object3D> {
  let p = srcs.get(look); if (p) return p; p = Promise.all([as.model('p_' + look), loadClips()]).then(([g]) => {
    g.scene.traverse((o: any) => { if (!o.isMesh) return; const m: THREE.MeshStandardMaterial = o.material; m.metalness = 0; m.userData.flagU = FLAG_DYNAMIC; if (/opacity/.test(m.name)) { m.alphaTest = 0.4; m.transparent = false; m.side = THREE.DoubleSide; m.roughness = 0.6; } if (m.map) m.map.anisotropy = 4; if (/head/.test(m.name)) m.roughness = 0.52; m.color.setScalar(0.92); });
    return g.scene; }); srcs.set(look, p); return p;
}
export async function makePerson(as: Assets, look: string, seed?: number) { return new Person(await personSource(as, look), look, seed); }
