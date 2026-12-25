import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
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
export class Person {
  root = new THREE.Group(); mixer: THREE.AnimationMixer; private acts: Partial<Record<ClipName, THREE.AnimationAction>> = {}; cur: ClipName | '' = ''; body: THREE.Object3D; private acc = 0; sex: 'm' | 'f'; head: THREE.Object3D | null = null; ready = true;
  constructor(src: THREE.Object3D, public look: string, seed = Math.random()) {
    this.body = cloneSkinned(src); this.root.add(this.body); this.sex = LOOKS[look].sex; this.mixer = new THREE.AnimationMixer(this.body); this.body.traverse((o: any) => { if (o.isSkinnedMesh) { o.castShadow = true; o.frustumCulled = false; } if (o.name === 'Bip01_Head') this.head = o; });
    for (const n of ['walk', 'idle', 'talk', 'sit', 'phone'] as ClipName[]) { const c = clips![(n === 'phone' ? 'm' : this.sex) + '_' + n]; const a = this.mixer.clipAction(c); a.setLoop(n === 'walk' ? THREE.LoopRepeat : THREE.LoopPingPong, Infinity); a.time = seed * c.duration; this.acts[n] = a; }
    this.root.scale.setScalar(0.97 + seed * 0.06);
  }
  play(n: ClipName, fade = 0.3) { if (this.cur === n) return; const b = this.acts[n]!; const a = this.cur ? this.acts[this.cur]! : null; b.enabled = true; b.setEffectiveWeight(1); b.play(); if (a) a.crossFadeTo(b, fade, false); this.cur = n; }
  speed(v: number) { this.acts.walk!.timeScale = v / WALK_SPEED[this.sex]; }
  /** Distant people animate at a reduced rate. */
  update(dt: number, dist: number) { this.acc += dt; if (this.acc < (dist > 45 ? 0.1 : dist > 22 ? 0.045 : 0)) return; this.mixer.update(this.acc); this.acc = 0; }
}
const srcs = new Map<string, Promise<THREE.Object3D>>();
export function personSource(as: Assets, look: string): Promise<THREE.Object3D> {
  let p = srcs.get(look); if (p) return p; p = Promise.all([as.model('p_' + look), loadClips()]).then(([g]) => {
    g.scene.traverse((o: any) => { if (!o.isMesh) return; const m: THREE.MeshStandardMaterial = o.material; m.metalness = 0; m.userData.flagU = FLAG_DYNAMIC; if (/opacity/.test(m.name)) { m.alphaTest = 0.4; m.transparent = false; m.side = THREE.DoubleSide; m.roughness = 0.6; } if (m.map) m.map.anisotropy = 4; if (/head/.test(m.name)) m.roughness = 0.52; m.color.setScalar(0.92); });
    return g.scene; }); srcs.set(look, p); return p;
}
export async function makePerson(as: Assets, look: string, seed?: number) { return new Person(await personSource(as, look), look, seed); }
