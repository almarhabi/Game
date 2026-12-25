import * as THREE from 'three';
import { G } from './globals';

/**
 * Reflections in wet streets. The city is drawn a second time from the eye point mirrored in the road, so signs, windows and lamps
 * that are above or beside the picture still show in the water. Rasterised, not ray traced; screen-space hits (cars, people) go on top.
 */
export class GroundMirror {
  rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); cam = new THREE.PerspectiveCamera(); vp = new THREE.Matrix4(); on = false; hide: THREE.Object3D[] = [];
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene) {}
  update(cam: THREE.PerspectiveCamera, w: number, h: number, y0 = 0.02) {
    const e = _e.setFromMatrixPosition(cam.matrixWorld); if (e.y < y0 + 0.2) { this.on = false; return; } if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); this.on = true;
    const c = this.cam; c.fov = cam.fov; c.aspect = cam.aspect; c.near = cam.near; c.far = Math.min(cam.far, 420); _f.set(0, 0, -1).transformDirection(cam.matrixWorld); _u.set(0, 1, 0).transformDirection(cam.matrixWorld);
    c.position.set(e.x, 2 * y0 - e.y, e.z); _f.y = -_f.y; _u.y = -_u.y; c.up.copy(_u); c.lookAt(_t.copy(c.position).add(_f)); c.updateMatrixWorld(true); c.updateProjectionMatrix(); this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    // near plane = the road itself (Lengyel)
    _p.set(new THREE.Vector3(0, 1, 0), -(y0 - 0.03)).applyMatrix4(c.matrixWorldInverse); const P = c.projectionMatrix.elements; const q = _q.set((Math.sign(_p.normal.x) + P[8]) / P[0], (Math.sign(_p.normal.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); const d = _d.set(_p.normal.x, _p.normal.y, _p.normal.z, _p.constant); d.multiplyScalar(2 / d.dot(q)); P[2] = d.x; P[6] = d.y; P[10] = d.z + 1; P[14] = d.w;
    const r = this.r, sh = r.shadowMap.autoUpdate, sp = G.uSplitSun.value, vis = this.hide.map(o => o.visible); this.hide.forEach(o => o.visible = false); r.shadowMap.autoUpdate = false; G.uSplitSun.value = 0; G.uCapture.value = 1; const cp = _c.copy(G.uCamPos.value); G.uCamPos.value.copy(c.position); c.layers.set(0); r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.clear(); r.render(this.scene, c); r.setRenderTarget(null); r.setClearColor(0, 0);
    G.uCamPos.value.copy(cp); G.uCapture.value = 0; G.uSplitSun.value = sp; r.shadowMap.autoUpdate = sh; this.hide.forEach((o, i) => o.visible = vis[i]);
  }
}
const _e = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3(), _c = new THREE.Vector3(), _p = new THREE.Plane(), _q = new THREE.Vector4(), _d = new THREE.Vector4();
