import * as THREE from 'three';
import { hook } from '../render/patch';
import { FLAG_DYNAMIC } from '../render/patch';

/**
 * Everyone more than a few metres away. Their motion-captured clips are baked once into a texture of bone matrices, and each outfit is
 * then drawn with a single instanced call per material, so whole streets can be busy without a skeleton per head on the processor.
 */
export interface Extra { look: string; variant: number; root: THREE.Object3D; clip: THREE.AnimationClip; time: number; canopy: number }
interface Part { im: THREE.InstancedMesh; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; col: number }
interface Look { ready: boolean; parts: [Part[], Part[]]; n: [number, number]; src: THREE.Object3D; bones: number[]; cap: number }
interface Baked { base: number; frames: number; dur: number }
const W = 1024, H = 2048, CAP = 40;

const VERT_PARS = /* glsl */`attribute vec4 skinIndex, skinWeight; attribute vec4 aF; attribute vec3 aG; uniform highp sampler2D uBones; varying float vVar;
  vec4 bt(float i){ return texelFetch(uBones, ivec2(int(mod(i + 0.5, ${W}.0)), int((i + 0.5) / ${W}.0)), 0); }
  mat3x4 bone(float b, float f){ float i = aF.x + aG.x + f * aF.w + b * 3.0; return mat3x4(bt(i), bt(i + 1.0), bt(i + 2.0)); }
  mat3x4 pose(){ mat3x4 m = mat3x4(0.0); for (int k = 0; k < 4; k++) { float w = skinWeight[k]; if (w > 0.01) { float b = skinIndex[k]; m += (bone(b, aF.y) * (1.0 - aG.y) + bone(b, aF.z) * aG.y) * w; } } return m; }
`;
const VERT = /* glsl */`mat3x4 PM = pose(); { float ws = skinWeight.x * step(0.01, skinWeight.x) + skinWeight.y * step(0.01, skinWeight.y) + skinWeight.z * step(0.01, skinWeight.z) + skinWeight.w * step(0.01, skinWeight.w); PM = PM * (1.0 / max(ws, 0.05)); } transformed = vec4(position, 1.0) * PM; vVar = aG.z;`;

export class Throng {
  group = new THREE.Group(); private looks = new Map<string, Look>(); private baked = new Map<string, Baked>(); private data = new Uint16Array(W * H * 4); private tex: THREE.DataTexture; private next = 0; private budget = 0; private mixers = new Map<string, { root: THREE.Object3D; mixer: THREE.AnimationMixer }>(); private can: { im: THREE.InstancedMesh; n: number } | null = null; count = 0;
  constructor() {
    this.group.name = 'throng'; this.tex = new THREE.DataTexture(this.data, W, H, THREE.RGBAFormat, THREE.HalfFloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true;
  }
  /** Prepares an outfit: src is the loaded character, lods gives the lighter index lists, material the instanced twin of its material. */
  register(look: string, src: THREE.Object3D, lods: (g: THREE.BufferGeometry) => THREE.BufferGeometry[], material: (m: THREE.MeshStandardMaterial) => { m: THREE.Material; pars: string; u: Record<string, THREE.IUniform>; key: string; surface: string }) {
    if (this.looks.has(look)) return; const L: Look = { ready: true, parts: [[], []], n: [0, 0], src, bones: [], cap: CAP }; this.looks.set(look, L); const col = 0;
    src.updateMatrixWorld(true); src.traverse((o: any) => {
      if (!o.isSkinnedMesh) return; const M = material(o.material), g = lods(o.geometry); const mat = hook(M.m, { key: 'throng' + M.key, vertexPars: VERT_PARS, vertex: VERT + ' vNormal = normalize(normalMatrix * (mat3(instanceMatrix) * (vec4(normal, 0.0) * PM)));', pars: 'varying float vVar;' + M.pars, surface: M.surface }, { ...M.u, uBones: { value: this.tex } });
      const depth = hook(new THREE.MeshDepthMaterial({ side: (o.material as THREE.Material).side }), { key: 'throngd', vertexPars: VERT_PARS, vertex: VERT }, { uBones: { value: this.tex } } as any);
      for (const t of [0, 1]) { const s = g[t + 2], c = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'tangent']) if (s.attributes[n]) c.setAttribute(n, s.attributes[n]); c.setIndex(s.index); const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); c.setAttribute('aF', a); c.setAttribute('aG', b); const im = new THREE.InstancedMesh(c, mat, CAP); im.name = 'throng'; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.visible = false; im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; im.customDepthMaterial = depth; this.group.add(im); L.parts[t].push({ im, a, b, col }); }
      if (!L.bones.length) L.bones.push(o.skeleton.bones.length); });
  }
  get umbrellas() { return !!this.can; }
  has(look: string) { return this.looks.has(look); }
  /** Umbrellas over people too far away to see the hand that holds them. */
  canopies(g: THREE.BufferGeometry, m: THREE.Material) { const im = new THREE.InstancedMesh(g, m, 160); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(480).fill(1), 3); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = true; im.count = 0; im.visible = false; im.name = 'throng'; this.group.add(im); this.can = { im, n: 0 }; }
  /** Samples a clip into the bone texture; a few per frame at most. */
  private bake(look: string, L: Look, clip: THREE.AnimationClip): Baked | null {
    const key = look + '|' + clip.name + '|' + clip.duration.toFixed(3) + (clip as any).k; const h = this.baked.get(key); if (h) return h; if (this.budget <= 0) return null;
    const stride = L.bones.reduce((s, b) => s + b * 3, 0), frames = Math.min(48, Math.max(18, Math.ceil(clip.duration * 14))); if (this.next + stride * frames > W * H) return null; this.budget--;
    let mx = this.mixers.get(look); if (!mx) { const root = L.src; mx = { root, mixer: new THREE.AnimationMixer(root) }; this.mixers.set(look, mx); }
    const rest: [THREE.Object3D, THREE.Quaternion, THREE.Vector3][] = []; mx.root.traverse(o => rest.push([o, o.quaternion.clone(), o.position.clone()])); const a = mx.mixer.clipAction(clip); a.reset().play(); const base = this.next, F = THREE.DataUtils.toHalfFloat, M = new THREE.Matrix4(), skins: THREE.SkinnedMesh[] = []; mx.root.traverse((o: any) => { if (o.isSkinnedMesh && !skins.length) skins.push(o); });
    for (let f = 0; f < frames; f++) { a.time = clip.duration * f / (frames - 1) * 0.9999; mx.mixer.update(0); mx.root.updateMatrixWorld(true); let i = base + f * stride; for (const s of skins) for (let b = 0; b < s.skeleton.bones.length; b++) { M.multiplyMatrices(s.skeleton.bones[b].matrixWorld, s.skeleton.boneInverses[b]).multiply(s.bindMatrix); const e = M.elements; for (let r = 0; r < 3; r++, i++) for (let c = 0; c < 4; c++) this.data[i * 4 + c] = F(e[c * 4 + r]); } }
    a.stop(); mx.mixer.uncacheAction(clip); for (const [o, q, p] of rest) { o.quaternion.copy(q); o.position.copy(p); } mx.root.updateMatrixWorld(true);
    this.next = base + stride * frames; const r0 = Math.floor(base / W), r1 = Math.min(H, Math.ceil(this.next / W)); for (let r = r0; r < r1; r++) this.tex.addUpdateRange(r * W * 4, W * 4); this.tex.needsUpdate = true; const B = { base, frames, dur: clip.duration }; this.baked.set(key, B); return B;
  }
  begin() { this.budget = 3; this.count = 0; for (const L of this.looks.values()) L.n[0] = L.n[1] = 0; if (this.can) this.can.n = 0; }
  /** Adds somebody for this frame. False when the look or clip is not ready; the caller then draws the person in full. */
  add(e: Extra, dist: number): boolean {
    const L = this.looks.get(e.look); if (!L) return false; const t = dist < 30 ? 0 : 1; if (L.n[t] >= CAP) return false; const B = this.bake(e.look, L, e.clip); if (!B) return false;
    const stride = L.bones.reduce((s, b) => s + b * 3, 0), x = Math.min(0.9999, Math.max(0, e.time / B.dur)) * (B.frames - 1), f = Math.floor(x), i = L.n[t]++; e.root.updateMatrix(); this.count++;
    for (const p of L.parts[t]) { p.im.setMatrixAt(i, e.root.matrix); p.a.setXYZW(i, B.base, f, Math.min(f + 1, B.frames - 1), stride); p.b.setXYZ(i, p.col, x - f, e.variant); }
    const c = this.can; if (c && e.canopy >= 0 && c.n < 160) { _m.makeTranslation(-0.10, 1.62 - 0.40 + 0.18, 0.10).premultiply(e.root.matrix); c.im.setMatrixAt(c.n, _m); const k = CANOPY[e.canopy % CANOPY.length]; c.im.instanceColor!.setXYZ(c.n++, k[0], k[1], k[2]); }
    return true;
  }
  end() {
    for (const L of this.looks.values()) for (const t of [0, 1]) for (const p of L.parts[t]) { const n = L.n[t]; p.im.count = n; p.im.visible = n > 0; if (!n) continue; up(p.im.instanceMatrix, n * 16); up(p.a, n * 4); up(p.b, n * 3); }
    const c = this.can; if (c) { c.im.count = c.n; c.im.visible = c.n > 0; if (c.n) { up(c.im.instanceMatrix, c.n * 16); up(c.im.instanceColor!, c.n * 3); } }
  }
}
const CANOPY: [number, number, number][] = [[0.012, 0.012, 0.015], [0.012, 0.012, 0.015], [0.012, 0.018, 0.04], [0.09, 0.012, 0.016], [0.016, 0.06, 0.07], [0.20, 0.21, 0.23], [0.16, 0.10, 0.02]];
const _m = new THREE.Matrix4(); void FLAG_DYNAMIC;
const up = (a: THREE.BufferAttribute, n: number) => { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; };
