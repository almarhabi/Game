import * as THREE from 'three';
import { G, MAX_VOLUMES } from './globals';
import { draw, pass, rt } from './fsq';

/** Top-down height capture of the static city: drives rain occlusion, puddles and the sky-visibility bake. */
export function bakeHeight(r: THREE.WebGLRenderer, scene: THREE.Scene, rect: { x0: number; z0: number; x1: number; z1: number }, size: number, layer: number) {
  const w = rect.x1 - rect.x0, d = rect.z1 - rect.z0; const top = 120;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 1, top + 20); cam.position.set((rect.x0 + rect.x1) / 2, top, (rect.z0 + rect.z1) / 2); cam.up.set(0, 0, -1); cam.lookAt(cam.position.x, 0, cam.position.z); cam.layers.set(layer); cam.updateMatrixWorld(true);
  const t = rt(size, size, THREE.FloatType, THREE.RedFormat, THREE.NearestFilter, { depthBuffer: true });
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `varying float vY; void main(){ vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelMatrix * p; vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }`, fragmentShader: `varying float vY; void main(){ gl_FragColor = vec4(vY); }` });
  m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => 'height';
  const bg = scene.background; scene.background = null; scene.overrideMaterial = m; const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setClearColor(0x000000, 0); const s = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
  r.setRenderTarget(t); r.clear(); r.render(scene, cam); r.setRenderTarget(null); scene.overrideMaterial = null; scene.background = bg; r.setClearColor(cc, ca); r.shadowMap.autoUpdate = s;
  // image rows run bottom-up = +z → flip so v grows with z
  const f = rt(size, size, THREE.FloatType, THREE.RedFormat, THREE.NearestFilter); const fm = pass(`in vec2 vUv; out vec4 o; uniform sampler2D t; void main(){ o = textureLod(t, vec2(vUv.x, 1.0 - vUv.y), 0.0); }`, { t: { value: t.texture } }); draw(r, fm, f); r.setRenderTarget(null); t.dispose(); fm.dispose(); m.dispose();
  G.uHeightTex.value = f.texture; G.uHeightRect.value.set(rect.x0, rect.z0, 1 / w, 1 / d); return f;
}

/** Directional sky visibility (SH-L1) in a 3D texture; gives street canyons and overhangs real large-scale occlusion. */
export function bakeVisibility(r: THREE.WebGLRenderer, min: THREE.Vector3, size: THREE.Vector3, nx: number, ny: number, nz: number) {
  const t = new THREE.WebGL3DRenderTarget(nx, nz, ny, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const m = pass(`in vec2 vUv; out vec4 o; uniform sampler2D uH; uniform vec4 uHR; uniform vec3 uMin, uSize; uniform float uY;
    float H(vec2 p){ vec2 u = (p - uHR.xy) * uHR.zw; if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) return 0.0; return textureLod(uH, u, 0.0).r; }
    void main(){ vec3 p = uMin + vec3(vUv.x, uY, vUv.y) * uSize; vec4 s = vec4(0.0); const int N = 72; float inside = step(p.y + 0.6, H(p.xz)); p.y += inside * 0.5;
      for (int i = 0; i < N; i++) { float z = (float(i) + 0.5) / float(N); float a = float(i) * 2.39996323; float q = sqrt(1.0 - z * z); vec3 d = vec3(cos(a) * q, z, sin(a) * q); float vis = 1.0; float st = 1.1;
        for (int k = 0; k < 26; k++) { vec3 x = p + d * st; if (x.y > 70.0) break; float h = H(x.xz); if (h > x.y && h > p.y + 0.4) { vis = 0.0; break; } st *= 1.19; st += 0.25; }
        s += vis * vec4(1.0, d) * vec4(1.0, 2.0, 2.0, 2.0); }
      s /= float(N); // clamped-cosine projection of the visible sky, normalised so an open horizon gives 1 facing up
      o = vec4(clamp(s.x * 0.62, 0.0, 1.0), clamp(s.y * 0.5 * 0.55 + 0.5, 0.0, 1.0), clamp(s.z * 0.38 * 0.5 + 0.5, 0.0, 1.0), clamp(s.w * 0.5 * 0.55 + 0.5, 0.0, 1.0)); }`,
    { uH: G.uHeightTex, uHR: G.uHeightRect, uMin: { value: min }, uSize: { value: size }, uY: { value: 0 } });
  for (let k = 0; k < ny; k++) { m.uniforms.uY.value = (k + 0.5) / ny; draw(r, m, t as any, k); }
  r.setRenderTarget(null); m.dispose(); G.uVisTex.value = t.texture; G.uVisMin.value.copy(min); G.uVisSize.value.copy(size); 
  // texture axes are (x, z, y): handled by the swizzle in skyVis()
  return t;
}

export interface Volume { name: string; box: THREE.Box3; probes: THREE.Vector3; ambientDay: THREE.Vector3; lampAmbient: THREE.Vector3; center: THREE.Vector3; lampOn: number }

/** Interior volumes with GPU-baked SH-L1 irradiance probes, refreshed continuously so lamps, curtains and the sun bounce for real. */
export class Interiors {
  list: Volume[] = []; active = -1; private cubeRT: THREE.WebGLCubeRenderTarget; private cubeCam: THREE.CubeCamera; private t: THREE.WebGL3DRenderTarget | null = null; private i = 0; private passes = 0;
  private proj: THREE.RawShaderMaterial; private res = new THREE.Vector3(); private roomCube: THREE.WebGLCubeRenderTarget; private roomCam: THREE.CubeCamera; private pm: THREE.PMREMGenerator; private env: any = null; private envFace = 0; private envCool = 0;
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene) {
    this.cubeRT = new THREE.WebGLCubeRenderTarget(16, { type: THREE.HalfFloatType, generateMipmaps: false }); this.cubeCam = new THREE.CubeCamera(0.05, 400, this.cubeRT);
    this.roomCube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.roomCam = new THREE.CubeCamera(0.05, 400, this.roomCube); this.pm = new THREE.PMREMGenerator(r);
    this.proj = pass(`in vec2 vUv; out vec4 o; uniform samplerCube uC; uniform int uB; const float S = 16.0;
      void main(){ vec3 a = vec3(0.0); float W = 0.0; for (int f = 0; f < 6; f++) for (float y = 0.5; y < S; y += 1.0) for (float x = 0.5; x < S; x += 1.0) { vec2 p = vec2(x, y) / S * 2.0 - 1.0;
        vec3 d = f == 0 ? vec3(1.0, p.y, p.x) : f == 1 ? vec3(-1.0, p.y, p.x) : f == 2 ? vec3(p.x, 1.0, p.y) : f == 3 ? vec3(p.x, -1.0, p.y) : f == 4 ? vec3(p.x, p.y, 1.0) : vec3(p.x, p.y, -1.0);
        float l2 = dot(d, d); float w = 1.0 / (l2 * sqrt(l2)); d *= inversesqrt(l2); W += w; vec3 c = min(textureLod(uC, d, 0.0).rgb, vec3(60.0));
        a += c * w * (uB == 0 ? 1.0 : uB == 1 ? d.x : uB == 2 ? d.y : d.z); }
        a *= 12.566370614 / W; o = vec4(uB == 0 ? a * 0.25 : a * 0.5, 1.0); }`, { uC: { value: this.cubeRT.texture }, uB: { value: 0 } });
  }
  add(name: string, box: THREE.Box3, center: THREE.Vector3, lampAmbient = new THREE.Vector3(0.12, 0.11, 0.09)) {
    const s = box.getSize(new THREE.Vector3()); const v: Volume = { name, box, center, probes: new THREE.Vector3(Math.max(2, Math.round(s.x / 1.6)), 3, Math.max(2, Math.round(s.z / 1.6))), ambientDay: new THREE.Vector3(0.02, 0.02, 0.02), lampAmbient, lampOn: 1 };
    this.list.push(v); const i = this.list.length - 1; if (i >= MAX_VOLUMES) throw new Error('too many volumes'); G.uVolMin.value[i].copy(box.min); G.uVolMax.value[i].copy(box.max); G.uVolCount.value = this.list.length; return i;
  }
  at(p: THREE.Vector3) { for (let i = 0; i < this.list.length; i++) if (this.list[i].box.containsPoint(p)) return i; return -1; }
  activate(i: number) {
    if (i === this.active) return; this.active = i; const v = this.list[i]; this.t?.dispose(); const p = this.res.copy(v.probes);
    this.t = new THREE.WebGL3DRenderTarget(p.x, p.y, p.z * 4, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    G.uProbeTex.value = this.t.texture; G.uProbeRes.value.copy(p); const m = 0.25; G.uProbeMin.value.copy(v.box.min).addScalar(m); G.uProbeMax.value.copy(v.box.max).addScalar(-m); G.uProbeVol.value = -1; G.uRoomVol.value = -1; this.i = 0; this.passes = 0; this.envFace = 0;
  }
  private camPos = new THREE.Vector3();
  /** Updates up to n probes; the volume switches on once a full pass exists. */
  update(n: number, hide: THREE.Object3D[], sunLum: number) {
    for (let k = 0; k < this.list.length; k++) { const v = this.list[k]; const d = sunLum * 0.0045; G.uVolAmbient.value[k].set(d, d * 0.95, d * 0.85).addScaledVector(v.lampAmbient, v.lampOn); }
    if (this.active < 0 || !this.t) return; const v = this.list[this.active], R = this.res, total = R.x * R.y * R.z, vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false);
    const sh = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = false; const split = G.uSplitSun.value; G.uSplitSun.value = 0; G.uCapture.value = 1;
    if (this.passes === 0) n = Math.max(n, 6); const a = G.uProbeMin.value, b = G.uProbeMax.value;
    for (let q = 0; q < n; q++) {
      const ix = this.i % R.x, iy = Math.floor(this.i / R.x) % R.y, iz = Math.floor(this.i / (R.x * R.y));
      this.camPos.set(a.x + (b.x - a.x) * ix / (R.x - 1), a.y + 0.15 + (b.y - a.y - 0.35) * iy / (R.y - 1), a.z + (b.z - a.z) * iz / (R.z - 1));
      this.cubeCam.position.copy(this.camPos); this.cubeCam.updateMatrixWorld(true); this.cubeCam.update(this.r, this.scene);
      for (let B = 0; B < 4; B++) { this.proj.uniforms.uB.value = B; const T: any = this.t; T.viewport.set(ix, iy, 1, 1); T.scissorTest = false; const ac = this.r.autoClear; this.r.autoClear = false; draw(this.r, this.proj, T, iz + B * R.z); this.r.autoClear = ac; }
      if (++this.i >= total) { this.i = 0; this.passes++; G.uProbeVol.value = this.active; }
    }
    if (this.envCool-- <= 0 && this.passes > 0) { // one full room reflection capture every now and then
      this.envCool = this.passes < 3 ? 20 : 90; this.roomCam.position.copy(v.center); this.roomCam.updateMatrixWorld(true); this.roomCam.update(this.r, this.scene); this.env = this.pm.fromCubemap(this.roomCube.texture, this.env); G.uEnvRoom.value = this.env.texture; G.uEnvLod.value.y = this.env.texture.mipmaps.length - 1; G.uRoomPos.value.copy(v.center); G.uRoomVol.value = this.active;
    }
    G.uSplitSun.value = split; G.uCapture.value = 0; this.r.shadowMap.autoUpdate = sh; hide.forEach((o, i) => o.visible = vis[i]); this.r.setRenderTarget(null);
  }
  get ready() { return this.passes > 0; }
}
