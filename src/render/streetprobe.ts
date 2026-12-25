import * as THREE from 'three';
import { G } from './globals';
import { draw, pass } from './fsq';

const S = 256, M = 7;
/**
 * Reflections of the street itself. One face of a small cube map is rendered around the player per frame, filtered into
 * a chain of roughness levels and faded into the map that cars, glass, metal and wet ground reflect when nothing
 * closer is on screen. This is rasterised, not ray traced.
 */
export class StreetProbe {
  private src: THREE.WebGLCubeRenderTarget[]; private cam = new THREE.CubeCamera(0.3, 260, new THREE.WebGLCubeRenderTarget(1)); private out: THREE.WebGLCubeRenderTarget; private filt: THREE.RawShaderMaterial; private face = 0; private cur = 0; private blend = 0; private pos = [new THREE.Vector3(), new THREE.Vector3()]; private at = new THREE.Vector3(1e9, 0, 0); on = 0; hide: THREE.Object3D[] = []; every = 1; private n = 0;
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene) {
    const mk = () => new THREE.WebGLCubeRenderTarget(S * 2, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.src = [mk(), mk()];
    this.out = new THREE.WebGLCubeRenderTarget(S, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false }); for (let i = 0; i < M; i++) (this.out.texture.mipmaps as any).push({ width: S >> i, height: S >> i }); (this.out.texture as any).mipmapsAutoUpdate = false;
    this.cam.coordinateSystem = r.coordinateSystem; this.cam.updateCoordinateSystem();
    this.filt = pass(`in vec2 vUv; out vec4 o; uniform samplerCube uC; uniform int uF; uniform float uR, uA; const float PI = 3.14159265;
      vec3 dirOf(vec2 p){ return normalize(uF == 0 ? vec3(1.0, -p.y, -p.x) : uF == 1 ? vec3(-1.0, -p.y, p.x) : uF == 2 ? vec3(p.x, 1.0, p.y) : uF == 3 ? vec3(p.x, -1.0, -p.y) : uF == 4 ? vec3(p.x, -p.y, 1.0) : vec3(-p.x, -p.y, -1.0)); }
      void main(){ vec3 N = dirOf(vUv * 2.0 - 1.0); if (uR < 0.01) { o = vec4(min(textureLod(uC, N, 0.7).rgb, vec3(24.0)), uA); return; }
        vec3 T = normalize(cross(abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), N)), B = cross(N, T); vec3 s = vec3(0.0); float w = 0.0, a = uR * uR; const int K = 40;
        for (int i = 0; i < K; i++) { float u = (float(i) + 0.5) / float(K), v = fract(float(i) * 0.61803399); float c = sqrt((1.0 - u) / (1.0 + (a * a - 1.0) * u)), q = sqrt(1.0 - c * c), f = 2.0 * PI * v; vec3 H = T * cos(f) * q + B * sin(f) * q + N * c; vec3 L = 2.0 * dot(N, H) * H - N; float nl = dot(N, L); if (nl <= 0.0) continue;
          float d = a * a / (PI * pow(c * c * (a * a - 1.0) + 1.0, 2.0)); float pdf = d * 0.25 + 1e-4; float lod = 0.5 * log2(1.0 / (float(K) * pdf) / (4.0 * PI / (6.0 * ${(S * S * 4).toFixed(1)}))) + 1.0; s += min(textureLod(uC, L, max(lod, 0.0)).rgb, vec3(24.0)) * nl; w += nl; }
        o = vec4(s / max(w, 1e-4), uA); }`, { uC: { value: null }, uF: { value: 0 }, uR: { value: 0 }, uA: { value: 1 } }, {}, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation } as any);
  }
  private shoot(k: number, f: number) {
    const r = this.r, c = this.cam.children[f] as THREE.PerspectiveCamera, t = this.src[k]; this.cam.position.copy(this.pos[k]); this.cam.updateMatrixWorld(true); const v = this.hide.map(o => o.visible); this.hide.forEach(o => o.visible = false); const sh = r.shadowMap.autoUpdate, sp = G.uSplitSun.value, cp = _p.copy(G.uCamPos.value); r.shadowMap.autoUpdate = false; G.uSplitSun.value = 0; G.uCapture.value = 1; G.uCamPos.value.copy(this.pos[k]); c.layers.set(0);
    t.texture.generateMipmaps = f === 5; r.setRenderTarget(t, f); r.setClearColor(0, 1); r.clear(); r.render(this.scene, c); r.setRenderTarget(null); r.setClearColor(0, 0);
    G.uCamPos.value.copy(cp); G.uCapture.value = 0; G.uSplitSun.value = sp; r.shadowMap.autoUpdate = sh; this.hide.forEach((o, i) => o.visible = v[i]);
  }
  private filter(k: number, a: number) { const U = this.filt.uniforms, ac = this.r.autoClear; this.r.autoClear = false; U.uC.value = this.src[k].texture; U.uA.value = a; for (let m = 0; m < M; m++) { U.uR.value = 1 - Math.sqrt(1 - m / (M - 1)); for (let f = 0; f < 6; f++) { U.uF.value = f; drawMip(this.r, this.filt, this.out, f, m); } } this.r.setRenderTarget(null); this.r.autoClear = ac; }
  /** outside: the camera is not in an interior light volume. */
  update(cam: THREE.Vector3, outside: boolean, enabled: boolean) {
    if (!enabled || !outside) { if (this.on) { this.on = 0; this.at.set(1e9, 0, 0); G.uStreet.value = 0; } return false; }
    const place = (k: number) => this.pos[k].set(cam.x, Math.max(1.7, cam.y), cam.z);
    if (this.at.distanceTo(cam) > 40) { place(this.cur); for (let f = 0; f < 6; f++) this.shoot(this.cur, f); this.filter(this.cur, 1); this.at.copy(this.pos[this.cur]); this.cur ^= 1; this.face = 0; this.blend = 0; place(this.cur); }
    else if (this.n++ % this.every === 0) {
      this.shoot(this.cur, this.face); if (this.blend > 0) { this.filter(this.cur ^ 1, 1 / this.blend); this.blend--; this.at.lerp(this.pos[this.cur ^ 1], 1 / (this.blend + 1)); }
      if (++this.face > 5) { this.face = 0; this.cur ^= 1; this.blend = 5; place(this.cur); }
    }
    this.on = 1; G.uEnvRoom.value = this.out.texture; G.uEnvLod.value.y = M - 1; G.uRoomPos.value.copy(this.at); G.uRoomVol.value = -1; G.uStreet.value = 1; return true;
  }
}
const _p = new THREE.Vector3();
const drawMip = (r: THREE.WebGLRenderer, m: THREE.Material, t: THREE.WebGLCubeRenderTarget, f: number, mip: number) => { const z = S >> mip; t.viewport.set(0, 0, z, z); t.scissor.set(0, 0, z, z); draw(r, m, t as any, f, mip); };
