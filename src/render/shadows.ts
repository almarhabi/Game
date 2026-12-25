import * as THREE from 'three';
import { G } from './globals';
import { SHADOW_ONLY } from '../world/mesher';

/** Two cascades packed side by side in one depth atlas, rendered through three's own shadow pass. */
class PairShadow extends (THREE as any).LightShadow {
  cams: THREE.OrthographicCamera[]; frusta = [new THREE.Frustum(), new THREE.Frustum()];
  constructor(public owner: CascadedSun, public first: number, size: number) {
    super(new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 100));
    (this as any).mapSize.set(size, size); (this as any)._viewportCount = 2; (this as any)._frameExtents.set(2, 1);
    (this as any)._viewports = [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(1, 0, 1, 1)]; (this as any).autoUpdate = false;
    this.cams = [new THREE.OrthographicCamera(), new THREE.OrthographicCamera()];
  }
  getCamera(i = 0) { return this.cams[i]; }
  getFrustum(i = 0) { return this.frusta[i]; }
  getMatrix(i = 0) { return G.uShadowMat.value[this.first + i]; }
  updateMatrices() { SHADOW_ONLY.visible = true; for (let i = 0; i < 2; i++) this.owner.fit(this.first + i, this.cams[i], this.frusta[i]); }
}

const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _c = new THREE.Vector3(), _bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export class CascadedSun {
  near: THREE.DirectionalLight; far: THREE.DirectionalLight; radii = [7, 24, 75, 240]; private frame = 0; private lastDir = new THREE.Vector3();
  constructor(scene: THREE.Scene, public size = 2048) {
    const mk = (first: number, s: number) => { const l = new THREE.DirectionalLight(0xffffff, 0); l.castShadow = true; (l as any).shadow = new PairShadow(this, first, s); scene.add(l); return l; };
    this.near = mk(0, size); this.far = mk(2, size);
  }
  center = new THREE.Vector3(); forward = new THREE.Vector3();
  setSize(s: number) { this.size = s; for (const l of [this.near, this.far]) { const sh: any = l.shadow; sh.mapSize.set(s, s); if (sh.map) { sh.map.depthTexture?.dispose(); sh.map.dispose(); sh.map = null; } } this.frame = 0; }
  fit(i: number, cam: THREE.OrthographicCamera, fr: THREE.Frustum) {
    const dir = G.uSunDir.value, r = this.radii[i], tex = 2 * r / this.size;
    _c.copy(this.center).addScaledVector(this.forward, r * 0.62);
    cam.up.set(Math.abs(dir.y) > 0.99 ? 1 : 0, Math.abs(dir.y) > 0.99 ? 0 : 1, 0);
    _m.lookAt(dir, _v.set(0, 0, 0), cam.up); const inv = _m.clone().invert();
    _c.applyMatrix4(inv); _c.x = Math.round(_c.x / tex) * tex; _c.y = Math.round(_c.y / tex) * tex; _c.applyMatrix4(_m);
    const back = 60 + r * 1.4, depth = back + 40 + r * 1.6;
    cam.position.copy(_c).addScaledVector(dir, back); cam.quaternion.setFromRotationMatrix(_m);
    cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 0; cam.far = depth; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(_m);
    G.uShadowMat.value[i].multiplyMatrices(_bias, _m); G.uShadowInfo.value[i].set(tex, depth, r, 1 / this.size);
  }
  update(cam: THREE.Camera, enabled: boolean) {
    this.center.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(this.forward); this.forward.y *= 0.5;
    const moved = this.lastDir.distanceToSquared(G.uSunDir.value) > 1e-6; if (moved) this.lastDir.copy(G.uSunDir.value);
    (this.near.shadow as any).needsUpdate = enabled; (this.far.shadow as any).needsUpdate = enabled && (this.frame % 4 === 0);
    this.frame++;
  }
  bind() { G.uShadowNear.value = (this.near.shadow.map as any)?.depthTexture ?? null; G.uShadowFar.value = (this.far.shadow.map as any)?.depthTexture ?? null; }
}
