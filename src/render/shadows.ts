import * as THREE from 'three';
import { G } from './globals';
import { SHADOW_LAMP, SHADOW_ONLY } from '../world/mesher';
import type { Lamp } from './lights';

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
  updateMatrices() { SHADOW_ONLY.visible = true; SHADOW_LAMP.visible = false; for (let i = 0; i < 2; i++) this.owner.fit(this.first + i, this.cams[i], this.frusta[i]); }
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

/** Several perspective views in one depth atlas, one per lamp. */
class LampAtlas extends (THREE as any).LightShadow {
  cams: THREE.PerspectiveCamera[]; frusta: THREE.Frustum[];
  constructor(public owner: LampShadows, public first: number, public n: number, public cols: number, rows: number, size: number) {
    super(new THREE.PerspectiveCamera(90, 1, 0.2, 20)); (this as any).mapSize.set(size, size); (this as any)._viewportCount = n; (this as any)._frameExtents.set(cols, rows); (this as any)._viewports = Array.from({ length: n }, (_, i) => new THREE.Vector4(i % cols, Math.floor(i / cols), 1, 1)); (this as any).autoUpdate = false;
    this.cams = Array.from({ length: n }, () => new THREE.PerspectiveCamera(90, 1, 0.2, 20)); this.frusta = Array.from({ length: n }, () => new THREE.Frustum());
  }
  getCamera(i = 0) { return this.cams[i]; }
  getFrustum(i = 0) { return this.frusta[i]; }
  /** The small atlas redraws one row of four lamps per frame; the rest of the map is left as it was. */
  setRow(row: number) { this.first = 4 + row * this.cols; const V: THREE.Vector4[] = (this as any)._viewports; V.forEach((v, i) => v.set(i, row, 1, 1)); const m: THREE.WebGLRenderTarget | null = (this as any).map; if (m) { const s = (this as any).mapSize.x; m.scissorTest = true; m.scissor.set(0, row * s, s * this.cols, s); } }
  getMatrix(i = 0) { return G.uLampMat.value[this.first + i]; }
  updateMatrices() { SHADOW_ONLY.visible = true; SHADOW_LAMP.visible = true; this.owner.hideHeavy(this.first > 0); if (this.first > 0) this.setRow((this.first - 4) / this.cols); for (let i = 0; i < this.n; i++) this.owner.fit(this.first + i, this.cams[i], this.frusta[i]); }
}
/** Gives real shadows to the 16 lamps that matter most around the camera. The nearest four are redrawn every frame, the rest in turn. */
export class LampShadows {
  a: THREE.DirectionalLight; b: THREE.DirectionalLight; slots: (Lamp | null)[] = new Array(16).fill(null); private fade = new Float32Array(16); private fresh = new Uint8Array(16).fill(1); private row = 0; private frame = 0; enabled = true; private f = new THREE.Vector3(); private c = new THREE.Vector3();
  constructor(scene: THREE.Scene, size = 1024) {
    const mk = (first: number, n: number, c: number, r: number, s: number) => { const l = new THREE.DirectionalLight(0xffffff, 0); l.castShadow = true; (l as any).shadow = new LampAtlas(this, first, n, c, r, s); scene.add(l); return l; }; this.a = mk(0, 4, 2, 2, size); this.b = mk(4, 4, 4, 3, size / 2); G.uLampRes.value.set(1 / size, 2 / size);
  }
  setSize(s: number) { for (const [l, k] of [[this.a, s], [this.b, s / 2]] as [THREE.DirectionalLight, number][]) { const sh: any = l.shadow; sh.mapSize.set(k, k); if (sh.map) { sh.map.depthTexture?.dispose(); sh.map.dispose(); sh.map = null; } } G.uLampRes.value.set(1 / s, 2 / s); this.frame = 0; this.fresh.fill(1); }
  fit(i: number, cam: THREE.PerspectiveCamera, fr: THREE.Frustum) {
    const l = this.slots[i], inf = G.uLampInf.value[i]; if (!l) { cam.position.set(0, -500, 0); cam.far = 0.3; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(_m); inf.w = 0; return; }
    cam.fov = l.outer > -0.99 ? THREE.MathUtils.clamp(2.12 * Math.acos(Math.max(-0.2, l.outer)) * 57.2958, 40, 142) : 148; cam.near = l.headlamp ? 0.35 : 0.24; cam.far = Math.max(1, Math.min(l.range * 1.02, i < 4 ? 30 : 15)); cam.position.copy(l.pos); const d = l.outer > -0.99 ? l.dir : _down; cam.up.set(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0); cam.lookAt(_v.copy(l.pos).add(d)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(_m); G.uLampMat.value[i].multiplyMatrices(_bias, _m); inf.set(cam.near, cam.far, 2 * Math.tan(cam.fov / 114.5916), inf.w);
  }
  /** Redraw the near four and one row of the others on alternate frames. */ half = false;
  /** Picks lamps before the light grid is packed. vol = light volume the camera is in. */
  pick(lamps: Lamp[], cam: THREE.Camera, dt: number, vol: number) {
    this.c.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(this.f); this.f.y *= 0.3; const cx = this.c.x + this.f.x * 5, cy = this.c.y + this.f.y * 5, cz = this.c.z + this.f.z * 5; const cand: { l: Lamp; s: number }[] = [];
    if (this.enabled) for (const l of lamps) { if (l.on < 0.05 || l.range < 4) continue; const dx = l.pos.x - cx, dy = l.pos.y - cy, dz = l.pos.z - cz, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 1600 || (l.room >= 0 && l.room !== vol) || (l.room === -2 && vol >= 0)) continue; const lum = Math.max(l.color.r, l.color.g, l.color.b) * l.on * (l.headlamp ? 0.10 : 1); cand.push({ l, s: lum / Math.max(d2, 3) * (l.slot >= 0 ? (l.slot < 4 ? 1.5 : 1.25) : 1) }); }
    cand.sort((a, b) => b.s - a.s); const near = cand.slice(0, 4).map(c => c.l), far = cand.slice(4, 16).map(c => c.l); const seat = (from: number, n: number, want: Lamp[]) => { const free: number[] = []; const set = new Set(want); for (let i = from; i < from + n; i++) { const l = this.slots[i]; if (l && set.has(l)) set.delete(l); else { if (l && l.slot === i) l.slot = -1; this.slots[i] = null; free.push(i); } } for (const l of set) { const i = free.pop()!; this.fade[i] = l.slot >= 0 || this.frame < 3 ? 1 : 0; if (l.slot >= 0 && this.slots[l.slot] === l) this.slots[l.slot] = null; this.slots[i] = l; l.slot = i; this.fresh[i] = 1; } };
    seat(0, 4, near); seat(4, 12, far); const any = this.enabled && cand.length > 0, A = !this.half || this.frame < 4 || this.frame % 2 === 0, B = !this.half || this.frame < 4 || this.frame % 2 === 1; let row = -1; for (let i = 4; i < 16; i++) if (this.slots[i] && this.fresh[i]) { row = (i - 4) >> 2; break; } if (B) this.row = row >= 0 ? row : (this.row + 1) % 3; (this.b.shadow as any).setRow(this.row); for (let i = 0; i < 16; i++) { const l = this.slots[i]; if (i < 4 ? A : B && (i - 4) >> 2 === this.row) this.fresh[i] = 0; this.fade[i] = l && !this.fresh[i] ? Math.min(1, this.fade[i] + dt * 2.5) : this.fresh[i] ? this.fade[i] : 0; G.uLampInf.value[i].w = this.fresh[i] ? 0 : this.fade[i]; if (l) l.slot = i; }
    (this.a.shadow as any).needsUpdate = any && A; (this.b.shadow as any).needsUpdate = any && B; if (any) this.frame++;
  }
  /** Detailed groups that lamp maps leave out: always (they bring a light stand-in), or only in the small slots. */
  skip: THREE.Object3D[] = []; skipSmall: THREE.Object3D[] = []; private put = new Map<THREE.Object3D, boolean>();
  hideHeavy(small: boolean) { for (const o of small ? [...this.skip, ...this.skipSmall] : this.skip) { if (!this.put.has(o)) this.put.set(o, o.visible); o.visible = false; } }
  restore() { SHADOW_LAMP.visible = SHADOW_ONLY.visible = false; for (const [o, v] of this.put) o.visible = v; this.put.clear(); }
  bind(grey: THREE.Texture) { G.uShadowNear.value = (this.a.shadow.map as any)?.depthTexture ?? grey; G.uShadowFar.value = (this.b.shadow.map as any)?.depthTexture ?? grey; }
}
const _down = new THREE.Vector3(0, -1, 0);
