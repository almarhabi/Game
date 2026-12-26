import * as THREE from 'three';
import { G, MAX_VOLUMES } from './globals';
import { FloatRT } from './caps';
import { draw, pass, rt } from './fsq';

export interface Footprint { x0: number; z0: number; x1: number; z1: number }
/** Shared by the bakes: a column of the city is solid between its underside (0 inside buildings) and its top. */
export const GLSL_COLUMN = `uniform sampler2D uH, uB; uniform vec4 uHR;
    vec2 col(vec2 p){ vec2 u = (p - uHR.xy) * uHR.zw; if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) return vec2(0.0); return vec2(textureLod(uH, u, 0.0).r, textureLod(uB, u, 0.0).r); }\n`;
export const Under = { value: null as THREE.Texture | null };

/** Top-down height capture of the static city: drives rain occlusion, puddles and the sky-visibility bake. */
export function bakeHeight(r: THREE.WebGLRenderer, scene: THREE.Scene, rect: { x0: number; z0: number; x1: number; z1: number }, size: number, layer: number, solid: Footprint[] = []) {
  const w = rect.x1 - rect.x0, d = rect.z1 - rect.z0; const top = 120;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 1, top + 20); cam.position.set((rect.x0 + rect.x1) / 2, top, (rect.z0 + rect.z1) / 2); cam.up.set(0, 0, -1); cam.lookAt(cam.position.x, 0, cam.position.z); cam.layers.set(layer); cam.updateMatrixWorld(true);
  const t = rt(size, size, FloatRT, THREE.RedFormat, THREE.NearestFilter, { depthBuffer: true });
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `varying float vY; void main(){ vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelMatrix * p; vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }`, fragmentShader: `varying float vY; void main(){ gl_FragColor = vec4(vY); }` });
  m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => 'height';
  const bg = scene.background; scene.background = null; scene.overrideMaterial = m; const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setClearColor(0x000000, 0); const s = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
  r.setRenderTarget(t); r.clear(); r.render(scene, cam);
  // the same city from just above head height, looking up: where a roof hangs over open ground
  const up = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.05, 60); up.position.set(cam.position.x, 2.05, cam.position.z); up.up.set(0, 0, 1); up.lookAt(cam.position.x, 100, cam.position.z); up.layers.set(layer); up.updateMatrixWorld(true);
  const t2 = rt(size >> 1, size >> 1, FloatRT, THREE.RedFormat, THREE.NearestFilter, { depthBuffer: true }); r.setClearColor(0xffffff, 1); r.setRenderTarget(t2); r.clear(); r.render(scene, up); r.setRenderTarget(null); scene.overrideMaterial = null; scene.background = bg; r.setClearColor(cc, ca); r.shadowMap.autoUpdate = s;
  // image rows run bottom-up = +z → flip so v grows with z
  const f = rt(size, size, FloatRT, THREE.RedFormat, THREE.NearestFilter); const fm = pass(`in vec2 vUv; out vec4 o; uniform sampler2D t; void main(){ o = textureLod(t, vec2(vUv.x, 1.0 - vUv.y), 0.0); }`, { t: { value: t.texture } }); draw(r, fm, f); r.setRenderTarget(null); t.dispose(); fm.dispose(); m.dispose();
  const g = rt(size >> 1, size >> 1, FloatRT, THREE.RedFormat, THREE.NearestFilter), n = Math.min(solid.length, 120); const um = pass(`in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec4 uS[120]; uniform int uN; uniform vec4 uR; void main(){ vec2 q = uR.xy + vUv * uR.zw; float b = textureLod(t, vUv, 0.0).r; if (b < 2.4) b = 0.0; for (int i = 0; i < uN; i++) if (all(greaterThan(q, uS[i].xy)) && all(lessThan(q, uS[i].zw))) b = 0.0; o = vec4(b); }`, { t: { value: t2.texture }, uN: { value: n }, uR: { value: new THREE.Vector4(rect.x0, rect.z0, w, d) }, uS: { value: Array.from({ length: 120 }, (_, i) => i < n ? new THREE.Vector4(solid[i].x0, solid[i].z0, solid[i].x1, solid[i].z1) : new THREE.Vector4()) } }); draw(r, um, g); r.setRenderTarget(null); t2.dispose(); um.dispose(); Under.value = g.texture;
  G.uHeightTex.value = f.texture; G.uHeightRect.value.set(rect.x0, rect.z0, 1 / w, 1 / d); return f;
}

/** Directional sky visibility (SH-L1) in a 3D texture; gives street canyons and overhangs real large-scale occlusion. */
export function bakeVisibility(r: THREE.WebGLRenderer, min: THREE.Vector3, size: THREE.Vector3, nx: number, ny: number, nz: number) {
  const t = new THREE.WebGL3DRenderTarget(nx, nz, ny, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const m = pass(`in vec2 vUv; out vec4 o; uniform vec3 uMin, uSize; uniform float uY; ${GLSL_COLUMN}
    void main(){ vec3 p = uMin + vec3(vUv.x, uY, vUv.y) * uSize; vec4 s = vec4(0.0); const int N = 72; vec2 c0 = col(p.xz); float inside = c0.x > p.y + 0.6 && c0.y < p.y ? 1.0 : 0.0; p.y += inside * 0.5;
      for (int i = 0; i < N; i++) { float z = (float(i) + 0.5) / float(N); float a = float(i) * 2.39996323; float q = sqrt(1.0 - z * z); vec3 d = vec3(cos(a) * q, z, sin(a) * q); float vis = 1.0; float st = 0.9, py = p.y;
        for (int k = 0; k < 28; k++) { vec3 x = p + d * st; if (py > 70.0) break; vec2 h = col(x.xz); if (h.x > max(py, p.y + 0.4) && h.y < x.y) { vis = 0.0; break; } py = x.y; st *= 1.19; st += 0.22; }
        s += vis * vec4(1.0, d) * vec4(1.0, 2.0, 2.0, 2.0); }
      s /= float(N); // clamped-cosine projection of the visible sky, normalised so an open horizon gives 1 facing up
      o = vec4(clamp(s.x * 0.62, 0.0, 1.0), clamp(s.y * 0.5 * 0.55 + 0.5, 0.0, 1.0), clamp(s.z * 0.38 * 0.5 + 0.5, 0.0, 1.0), clamp(s.w * 0.5 * 0.55 + 0.5, 0.0, 1.0)); }`,
    { uH: G.uHeightTex, uB: Under, uHR: G.uHeightRect, uMin: { value: min }, uSize: { value: size }, uY: { value: 0 } });
  for (let k = 0; k < ny; k++) { m.uniforms.uY.value = (k + 0.5) / ny; draw(r, m, t as any, k); }
  r.setRenderTarget(null); m.dispose(); G.uVisTex.value = t.texture; G.uVisMin.value.copy(min); G.uVisSize.value.copy(size); 
  // texture axes are (x, z, y): handled by the swizzle in skyVis()
  return t;
}

export interface Volume { name: string; box: THREE.Box3; res: THREE.Vector3; z: number; center: THREE.Vector3; amb: THREE.Vector3; passes: number; i: number; dirty: number; near: number[] }

/** Interior volumes with GPU-baked SH-L1 irradiance probes. Rooms are re-lit when a lamp, door, curtain or the sun changes, and idle otherwise. */
export class Interiors {
  list: Volume[] = []; current = -1; hide: THREE.Object3D[] = []; private cubeRT: THREE.WebGLCubeRenderTarget; private cubeCam: THREE.CubeCamera; private t: THREE.WebGL3DRenderTarget | null = null;
  private proj: THREE.RawShaderMaterial; private roomCube: THREE.WebGLCubeRenderTarget; private roomCam: THREE.CubeCamera; private pm: THREE.PMREMGenerator; private env: any = null; private envCool = 0; private envVol = -1;
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene) {
    this.cubeRT = new THREE.WebGLCubeRenderTarget(16, { type: THREE.HalfFloatType, generateMipmaps: false }); this.cubeCam = new THREE.CubeCamera(0.05, 70, this.cubeRT);
    this.roomCube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.roomCam = new THREE.CubeCamera(0.05, 300, this.roomCube); this.pm = new THREE.PMREMGenerator(r);
    this.proj = pass(`in vec2 vUv; out vec4 o; uniform samplerCube uC; uniform int uB; const float S = 16.0;
      void main(){ vec3 a = vec3(0.0); float W = 0.0; for (int f = 0; f < 6; f++) for (float y = 0.5; y < S; y += 1.0) for (float x = 0.5; x < S; x += 1.0) { vec2 p = vec2(x, y) / S * 2.0 - 1.0;
        vec3 d = f == 0 ? vec3(1.0, p.y, p.x) : f == 1 ? vec3(-1.0, p.y, p.x) : f == 2 ? vec3(p.x, 1.0, p.y) : f == 3 ? vec3(p.x, -1.0, p.y) : f == 4 ? vec3(p.x, p.y, 1.0) : vec3(p.x, p.y, -1.0);
        float l2 = dot(d, d); float w = 1.0 / (l2 * sqrt(l2)); d *= inversesqrt(l2); W += w; vec3 c = min(textureLod(uC, d, 0.0).rgb, vec3(60.0));
        a += c * w * (uB == 0 ? 1.0 : uB == 1 ? d.x : uB == 2 ? d.y : d.z); }
        a *= 12.566370614 / W; o = vec4(uB == 0 ? a * 0.25 : a * 0.5, 1.0); }`, { uC: { value: this.cubeRT.texture }, uB: { value: 0 } });
  }
  add(name: string, box: THREE.Box3, center?: THREE.Vector3, step = 1.6) {
    const s = box.getSize(new THREE.Vector3()), n = (d: number) => Math.min(8, Math.max(2, Math.round(d / step))); const i = this.list.length; if (i >= MAX_VOLUMES) throw new Error('too many volumes');
    this.list.push({ name, box, center: center ?? box.getCenter(new THREE.Vector3()), res: new THREE.Vector3(n(s.x), Math.min(6, Math.max(3, Math.round(s.y / 1.8))), n(s.z)), z: 0, amb: new THREE.Vector3(0.02, 0.018, 0.015), passes: 0, i: 0, dirty: 3, near: [] });
    G.uVolMin.value[i].copy(box.min); G.uVolMax.value[i].copy(box.max); G.uVolAmbient.value[i].copy(this.list[i].amb); G.uVolCount.value = this.list.length; G.uVolBound.value[0].min(box.min); G.uVolBound.value[1].max(box.max); return i;
  }
  /** Allocates the probe atlas once all rooms are known. */
  seal() {
    let z = 0; for (const v of this.list) { v.z = z; z += v.res.z * 4; } this.t = new THREE.WebGL3DRenderTarget(8, 6, z, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    G.uProbeTex.value = this.t.texture; G.uProbeDim.value.set(8, 6, z); this.list.forEach((v, i) => { G.uVolPrb.value[i].set(v.res.x, v.res.y, v.res.z, -1); v.near = this.list.map((w, k) => ({ k, d: w.box.distanceToPoint(v.center) - (w === v ? 9 : 0) })).filter(o => o.d < 7).sort((a, b) => a.d - b.d).map(o => o.k); });
  }
  /** The street probe has borrowed the room reflection slot: capture the room afresh on the way in. */
  forget() { this.envVol = -1; }
  at(p: THREE.Vector3) { for (let i = 0; i < this.list.length; i++) if (this.list[i].box.containsPoint(p)) return i; return -1; }
  /** Ask for fresh bounces: in one room and its neighbours, or everywhere. */
  touch(i = -1, n = 2) { for (const k of i < 0 ? this.list.keys() : this.list[i].near) this.list[k].dirty = Math.max(this.list[k].dirty, n); this.envCool = Math.min(this.envCool, 12); }
  /** Refreshes up to n probes near p; cheap to call every frame. */
  update(n: number, p: THREE.Vector3) {
    if (!this.t) return 0; let cur = this.at(p); this.current = cur; let first = cur; if (first < 0) { let bd = 30; this.list.forEach((v, i) => { const d = v.box.distanceToPoint(p); if (d < bd) { bd = d; first = i; } }); } if (first < 0) return 0;
    const order = [...this.list[first].near]; const job = () => order.find(k => this.list[k].passes === 0) ?? order.find(k => this.list[k].dirty > 0) ?? -1;
    const jobs = job() >= 0 || (cur >= 0 && (this.envVol !== cur || this.envCool >= 0)); if (!jobs) { return 0; } const vis = this.hide.map(o => o.visible); this.hide.forEach(o => o.visible = false); const sh = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = false; const split = G.uSplitSun.value; G.uSplitSun.value = 0; G.uCapture.value = 1; const ac = this.r.autoClear; let done = 0;
    for (let q = 0; q < n; q++) {
      const k = job(); if (k < 0) break; const v = this.list[k], R = v.res, total = R.x * R.y * R.z, a = v.box.min, b = v.box.max, m = 0.25; const ix = v.i % R.x, iy = Math.floor(v.i / R.x) % R.y, iz = Math.floor(v.i / (R.x * R.y)); const L = (lo: number, hi: number, i: number, N: number) => lo + m + (hi - lo - 2 * m) * i / (N - 1);
      this.cubeCam.position.set(L(a.x, b.x, ix, R.x), L(a.y, b.y, iy, R.y), L(a.z, b.z, iz, R.z)); this.cubeCam.updateMatrixWorld(true); this.cubeCam.update(this.r, this.scene); done++;
      this.r.autoClear = false; const T: any = this.t; for (let B = 0; B < 4; B++) { this.proj.uniforms.uB.value = B; T.viewport.set(ix, iy, 1, 1); draw(this.r, this.proj, T, v.z + B * R.z + iz); } this.r.autoClear = ac;
      if (++v.i >= total) { v.i = 0; v.passes++; v.dirty = Math.max(0, v.dirty - 1); G.uVolPrb.value[k].w = v.z; if (k === cur) this.envCool = Math.min(this.envCool, 1); }
    }
    if (cur >= 0 && this.list[cur].passes > 0 && (this.envVol !== cur || (this.envCool >= 0 && --this.envCool < 0))) { this.envVol = cur; const v = this.list[cur]; this.roomCam.position.copy(v.center); this.roomCam.updateMatrixWorld(true); this.roomCam.update(this.r, this.scene); this.env = this.pm.fromCubemap(this.roomCube.texture, this.env); G.uEnvRoom.value = this.env.texture; G.uEnvLod.value.y = this.env.texture.mipmaps.length - 1; G.uRoomPos.value.copy(v.center); G.uRoomVol.value = cur; this.envCool = v.dirty > 0 ? 40 : -1; }
    if (this.envCool <= -2) this.envCool = -1; G.uSplitSun.value = split; G.uCapture.value = 0; this.r.shadowMap.autoUpdate = sh; this.hide.forEach((o, i) => o.visible = vis[i]); this.r.setRenderTarget(null); return done;
  }
  get ready() { return this.list.every(v => v.passes > 0); }
}
