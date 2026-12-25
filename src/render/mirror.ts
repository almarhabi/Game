import * as THREE from 'three';
import { G } from './globals';
import type { Pipeline } from './pipeline';
import { hook } from './patch';

/** Planar mirrors: the scene is really rendered again from the mirrored eye point, with the player's body included. */
export class Mirrors {
  rt: THREE.WebGLRenderTarget; cam = new THREE.PerspectiveCamera(); list: { mesh: THREE.Mesh; pos: THREE.Vector3; n: THREE.Vector3; w: number; h: number }[] = []; mat: THREE.MeshStandardMaterial; avatar: THREE.Object3D | null = null; private vp = new THREE.Matrix4(); active: any = null; private U = { tMir: { value: null as THREE.Texture | null }, uMirVP: { value: this.vp }, uMirOn: { value: 0 } };
  constructor(public aspect = 1, public share = 1) { this.rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.U.tMir.value = this.rt.texture; this.mat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.06, metalness: 0 }); this.mat.defines = { ...this.mat.defines, NO_WET: '', NO_SHADOW: '' }; hook(this.mat, { key: 'mir', pars: 'uniform sampler2D tMir; uniform mat4 uMirVP; uniform float uMirOn;', surface: 'if (uMirOn > 0.5) { vec4 q = uMirVP * vec4(wpos, 1.0); vec2 u = q.xy / q.w * 0.5 + 0.5; totalEmissiveRadiance += texture2D(tMir, u).rgb * vec3(0.90, 0.93, 0.92); } else { diffuseColor.rgb = vec3(0.35, 0.37, 0.38); }' }, this.U); this.mat.name = 'mirror'; }
  add(l: Mirrors['list']) { for (const m of l) { m.mesh.material = this.mat; this.list.push(m); } }
  /** `always` skips the search for the nearest mirror: used by the car mirrors, which are drawn on alternate frames. */
  update(pl: Pipeline, cam: THREE.PerspectiveCamera, always = false) {
    const size = Math.round(pl.q.mirror * this.share); let best: any = null, bd = 7; if (size) for (const m of this.list) { const d = cam.position.clone().sub(m.pos); const f = d.dot(m.n), L = d.length(); const fw = cam.getWorldDirection(_f); if (f < 0.05 || L > bd || (!always && fw.dot(d) > L * 0.35)) continue; bd = L; best = m; } this.active = best; this.U.uMirOn.value = best ? 1 : 0; if (!best) return; const sh0 = Math.round(size / this.aspect); if (this.rt.width !== size || this.rt.height !== sh0) this.rt.setSize(size, sh0);
    // off-axis frustum whose near plane is the mirror itself
    const n = best.n as THREE.Vector3, e = cam.position.clone().addScaledVector(n, -2 * cam.position.clone().sub(best.pos).dot(n)); const c = this.cam; c.position.copy(e); c.up.set(0, 1, 0).applyQuaternion(best.mesh.getWorldQuaternion(_q)); c.lookAt(e.clone().add(n)); c.updateMatrixWorld(true); const l = best.pos.clone().applyMatrix4(c.matrixWorldInverse); const near = Math.max(0.02, -l.z), k = 1; c.near = near; c.far = 180; c.projectionMatrix.makePerspective((l.x - best.w / 2) * k, (l.x + best.w / 2) * k, (l.y + best.h / 2) * k, (l.y - best.h / 2) * k, near, 180); c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const r = pl.r, sh = r.shadowMap.autoUpdate, sp = G.uSplitSun.value; r.shadowMap.autoUpdate = false; G.uSplitSun.value = 0; G.uCapture.value = 1; if (this.avatar) this.avatar.visible = true; for (const m of this.list) m.mesh.visible = false; /* they all sample this target */ const cp = G.uCamPos.value.clone(); G.uCamPos.value.copy(e); c.layers.set(0); r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.clear(); r.render(pl.scene, c); for (const m of this.list) m.mesh.visible = true; if (this.avatar) this.avatar.visible = false; G.uCamPos.value.copy(cp); G.uCapture.value = 0; G.uSplitSun.value = sp; r.shadowMap.autoUpdate = sh; r.setClearColor(0, 0);
  }
}
const _f = new THREE.Vector3(), _q = new THREE.Quaternion();
