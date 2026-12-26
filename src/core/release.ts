import * as THREE from 'three';
import type { Assets } from './assets';
/**
 * Tablets and phones share a few gigabytes between the page and the graphics card, and Safari closes a page that takes too much.
 * There, everything goes to the graphics card the moment it exists and the page forgets its own copy.
 */
export class Release {
  private done = new WeakSet<object>(); private cam = new THREE.Camera(); private rt = new THREE.WebGLRenderTarget(1, 1); private mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position, 1.0); }', fragmentShader: 'precision mediump float; out vec4 o; void main(){ o = vec4(0.0); }', depthTest: false, depthWrite: false });
  constructor(private r: THREE.WebGLRenderer) {}
  /** Static geometry under a node. Bounds are measured first; buffers that belong to a loaded model stay, because other objects may still be made from it. */
  geometry(root: THREE.Object3D, as: Assets) {
    const keep = new Set<any>(); for (const g of as.loaded) g.scene.traverse((o: any) => { if (o.geometry) for (const a of [...Object.values(o.geometry.attributes), o.geometry.index]) keep.add(a); });
    const S = new THREE.Scene(), s = new THREE.Sphere(), b = new THREE.Box3(), range = new Map<THREE.BufferGeometry, [number, number]>(); S.matrixWorldAutoUpdate = false;
    root.traverse((o: any) => {
      const g = o.geometry as THREE.BufferGeometry; if (!g || o.isSkinnedMesh || this.done.has(g)) return; this.done.add(g); let n = 0;
      if (!g.boundingSphere) g.computeBoundingSphere(); if (!g.boundingBox) g.computeBoundingBox(); if (o.isBatchedMesh) for (let i = 0; i < o._geometryInfo.length; i++) { o.getBoundingSphereAt(i, s); o.getBoundingBoxAt(i, b); }
      for (const a of [...Object.values(g.attributes), g.index] as any[]) { if (!a || keep.has(a) || a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.usage !== THREE.StaticDrawUsage || a.array.byteLength < 2048) continue; n++; a.onUpload(function (this: any) { this.array = new this.array.constructor(0); }); }
      if (!n || (g as any).isInstancedBufferGeometry || !g.attributes.position) return; const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.matrixAutoUpdate = false; S.add(m); if (!range.has(g)) range.set(g, [g.drawRange.start, g.drawRange.count]);
    });
    if (!S.children.length) return; const r = this.r, t = r.getRenderTarget(), au = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; for (const g of range.keys()) g.setDrawRange(0, 0);
    r.setRenderTarget(this.rt); r.render(S, this.cam); r.setRenderTarget(t); r.shadowMap.autoUpdate = au; for (const [g, [a, c]] of range) g.setDrawRange(a, c); S.clear();
  }
  /** Compressed textures, all those that share one file together. */
  textures(l: Iterable<THREE.Texture>) { const a = [...new Set(l)].filter(t => (t as any).isCompressedTexture && !this.done.has(t)); for (const t of a) { this.done.add(t); this.r.initTexture(t); } for (const t of a) for (const m of t.mipmaps as any[]) m.data = null; }
  /** Signs, posters and labels that were painted once at the start. */
  canvases(root: THREE.Object3D) {
    const l = new Map<HTMLCanvasElement, THREE.Texture[]>(); root.traverse((o: any) => { for (const m of [o.material].flat()) if (m) for (const t of [...Object.values(m), ...Object.values(m.userData?.customUniforms ?? {}).map((u: any) => u?.value)] as any[]) if (t?.isCanvasTexture && t.version === 1 && t.image.width >= 512) { const q = l.get(t.image) ?? []; if (!q.includes(t)) q.push(t); l.set(t.image, q); } });
    for (const [c, ts] of l) { for (const t of ts) this.r.initTexture(t); c.width = c.height = 1; }
  }
}
export const texturesOf = (root: THREE.Object3D) => { const s = new Set<THREE.Texture>(); root.traverse((o: any) => { for (const m of [o.material].flat()) if (m) for (const t of Object.values(m) as any[]) if (t?.isTexture) s.add(t); }); return s; };

/** Remembers a page that was closed under the player, which no script hears about, and starts lighter the next time: 0 normal, 1 light, 2 lightest. */
export class Guard {
  private static K = 'neo-jeddah-run'; level = 0; /** the last visit ended that way */ hit = false; private lost = false; private active = false;
  constructor(on: boolean) {
    if (!on) return; this.active = true; const v = this.read(); this.level = Math.min(2, (v.level | 0) + (v.on ? 1 : 0)); this.hit = !!v.on; this.write(1);
    addEventListener('pagehide', () => this.write(0)); document.addEventListener('visibilitychange', () => this.write(document.hidden ? 0 : 1)); addEventListener('pageshow', () => this.write(1));
  }
  /** The graphics card gave up on the page, which counts the same: the reload that follows must not look like a normal goodbye. */
  fell() { if (this.active) { this.write(1); this.lost = true; } }
  private read(): any { try { return JSON.parse(localStorage.getItem(Guard.K) ?? '{}'); } catch { return {}; } }
  private write(on: number) { if (this.lost) return; try { localStorage.setItem(Guard.K, JSON.stringify({ on, level: this.level })); } catch { /* no storage, no memory of it */ } }
  /** The player asked for a preset: try it. */
  clear() { if (this.level) { this.level = 0; this.write(1); } }
}
