import * as THREE from 'three';
import { G } from './globals';
import { draw, pass, rt } from './fsq';
import { BITS, CAPS, bitsOut } from './caps';

const ATMO = /* glsl */`
#define PI 3.141592653589793
uniform vec3 uSun; uniform vec3 uMoon; uniform float uHaze; uniform vec3 uSunE; uniform vec3 uMoonE;
const float RG = 6360.0, RT = 6440.0;
const vec3 BR = vec3(5.802, 13.558, 33.1) * 1e-3; const vec3 BO = vec3(0.650, 1.881, 0.085) * 1e-3;
float rsi(vec3 o, vec3 d, float r){ float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c; return h < 0.0 ? -1.0 : -b + sqrt(h); }
float rsiN(vec3 o, vec3 d, float r){ float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c; return h < 0.0 ? -1.0 : -b - sqrt(h); }
vec3 dens(float h){ return vec3(exp(-h / 8.0), exp(-h / 1.2) * uHaze, max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
vec3 ext(vec3 d){ return BR * d.x + vec3(4.4e-3) * d.y + BO * d.z; }
vec3 transmit(vec3 o, vec3 d){
  float g = rsiN(o, d, RG); if (g > 0.0) return vec3(0.0);
  float t = rsi(o, d, RT), s = 0.0; vec3 od = vec3(0.0);
  for (int i = 0; i < 10; i++) { float a = (float(i) + 0.5) / 10.0; float x = a * a * t; float w = 2.0 * a * t / 10.0; od += ext(dens(length(o + d * x) - RG)) * w; }
  return exp(-od);
}
float hg(float m, float g){ float k = 1.0 + g * g - 2.0 * g * m; return (1.0 - g * g) / (4.0 * PI * k * sqrt(k)); }
/** Sky radiance along d plus the transmittance to the end of the segment. */
vec3 scatter(vec3 o, vec3 d, float tmax, int N, out vec3 T){
  float t = rsi(o, d, RT); float g = rsiN(o, d, RG); if (g > 0.0) t = g; t = min(t, tmax);
  T = vec3(1.0); vec3 L = vec3(0.0); float mu = dot(d, uSun), mm = dot(d, uMoon);
  float pr = 3.0 / (16.0 * PI) * (1.0 + mu * mu), pm = mix(hg(mu, 0.76), hg(mu, 0.3), 0.35);
  float pr2 = 3.0 / (16.0 * PI) * (1.0 + mm * mm), pm2 = hg(mm, 0.7);
  float prev = 0.0;
  for (int i = 0; i < N; i++) {
    float a = (float(i) + 1.0) / float(N); float x1 = a * a * t; float dt = x1 - prev; float x = prev + dt * 0.45; prev = x1;
    vec3 p = o + d * x; float h = length(p) - RG; vec3 de = dens(max(h, 0.0));
    vec3 e = ext(de); vec3 st = exp(-e * dt);
    vec3 sr = BR * de.x, sm = vec3(3.996e-3) * de.y;
    vec3 ts = transmit(p, uSun); float up = dot(normalize(p), uSun);
    vec3 ms = uSunE * (sr + sm) * 0.055 * smoothstep(-0.18, 0.35, up) * mix(vec3(1.0, 0.72, 0.6), vec3(1.0), smoothstep(-0.1, 0.3, up));
    vec3 S = uSunE * ts * (sr * pr + sm * pm) + ms;
    S += uMoonE * smoothstep(-0.05, 0.1, uMoon.y) * (sr * (pr2 + 0.05) + sm * pm2);
    L += T * (S - S * st) / max(e, vec3(1e-7)); T *= st;
  }
  return L;
}
`;

const NOISE3 = /* glsl */`
in vec2 vUv; out vec4 o; uniform float uZ; uniform float uN;
vec3 h3(vec3 p, float per){ p = mod(p, per); p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
float worley(vec3 p, float f){ p *= f; vec3 c = floor(p), w = fract(p); float d = 1.0;
  for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++) { vec3 g = vec3(x,y,z); vec3 r = g + h3(c + g, f) - w; d = min(d, dot(r, r)); } return 1.0 - sqrt(min(d, 1.0)); }
float gn(vec3 p, float f){ p *= f; vec3 i = floor(p), w = fract(p), u = w*w*w*(w*(w*6.0-15.0)+10.0);
  #define GR(o) dot(h3(i + o, f) * 2.0 - 1.0, w - o)
  return mix(mix(mix(GR(vec3(0,0,0)), GR(vec3(1,0,0)), u.x), mix(GR(vec3(0,1,0)), GR(vec3(1,1,0)), u.x), u.y), mix(mix(GR(vec3(0,0,1)), GR(vec3(1,0,1)), u.x), mix(GR(vec3(0,1,1)), GR(vec3(1,1,1)), u.x), u.y), u.z); }
void main(){ vec3 p = vec3(vUv, uZ);
  float pf = 0.0, a = 0.5; float f = 4.0; for (int i=0;i<4;i++){ pf += gn(p, f) * a; a *= 0.5; f *= 2.0; } pf = clamp(pf * 1.3 + 0.5, 0.0, 1.0);
  float w1 = worley(p, 4.0) * 0.625 + worley(p, 8.0) * 0.25 + worley(p, 16.0) * 0.125;
  float w2 = worley(p, 8.0) * 0.625 + worley(p, 16.0) * 0.25 + worley(p, 24.0) * 0.125;
  float pw = clamp((pf - (w1 * -1.0 + 1.0) * 0.55) / (1.0 - (1.0 - w1) * 0.55), 0.0, 1.0);
  o = vec4(pw, w1, w2, worley(p, 16.0) * 0.6 + worley(p, 24.0) * 0.4); }`;

const SKY_FRAG = /* glsl */`
in vec2 vUv; out vec4 o;
${ATMO}
uniform sampler3D uCloudN; uniform sampler2D uNoise2; uniform float uCover, uCloudDensity, uT, uHigh; uniform vec2 uWindOff; uniform int uSteps; uniform vec3 uGroundC; uniform float uCityGlow, uNightB;
const float C0 = 1.35, C1 = 3.6;
float cden(vec3 p, bool detail){
  float h = (length(p) - RG - C0) / (C1 - C0); if (h < 0.0 || h > 1.0) return 0.0;
  vec2 q = p.xz + uWindOff;
  float wx = textureLod(uNoise2, q * 0.0105, 0.0).r * 0.65 + textureLod(uNoise2, q * 0.031 + 0.4, 0.0).g * 0.35;
  float cov = clamp((wx - (1.0 - uCover)) / max(uCover, 0.05) * 1.7, 0.0, 1.0);
  if (cov <= 0.0) return 0.0;
  float prof = smoothstep(0.0, 0.12, h) * smoothstep(1.0, mix(0.25, 0.7, cov), h);
  float n = textureLod(uCloudN, vec3(q.x, h * 1.6, q.y) * vec3(0.16, 0.35, 0.16), 0.0).r;
  float d = clamp((n * prof - (1.0 - cov * 0.92)) / (cov * 0.92 + 1e-3), 0.0, 1.0);
  if (detail && d > 0.0) { vec3 w = textureLod(uCloudN, vec3(q.x, h * 2.3, q.y) * vec3(0.83, 0.55, 0.83), 0.0).gba; float e = w.x * 0.5 + w.y * 0.3 + w.z * 0.2; d = clamp((d - (1.0 - e) * 0.42) / 0.62, 0.0, 1.0); }
  return d * uCloudDensity;
}
/** Clouds after dark: a deck lit only from below, by the city under it. */
float fbn(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * textureLod(uNoise2, p, 0.0)[i & 3]; p = mat2(0.80, 0.60, -0.60, 0.80) * p * 2.07 + 0.137; a *= 0.52; } return s / 0.96; }
vec4 deck(vec3 d, vec3 glow){
  vec2 q = d.xz / (d.y + 0.20) * 0.105 + uWindOff * 0.0016; q += (vec2(fbn(q * 0.6 + 0.31), fbn(q * 0.6 + 0.77)) - 0.5) * 0.11; float n = clamp((fbn(q) - 0.5) * 2.6 + 0.5, 0.0, 1.0); vec2 h = normalize(d.xz + 1e-5) * 0.016; float a = clamp((fbn(q + h) - 0.5) * 2.6 + 0.5, 0.0, 1.0), b = clamp((fbn(q - h * 2.0) - 0.5) * 2.6 + 0.5, 0.0, 1.0);
  float lo = 1.0 - uCover * 1.08, c = smoothstep(lo - 0.04, lo + 0.30, n); float relief = clamp(0.5 + (n - a) * 2.4 + (n - b) * 1.5, 0.0, 1.0); float thick = smoothstep(lo, 1.0, n);
  float hz = exp(-d.y * 2.6); float warm = fbn(d.xz / (d.y + 0.30) * 0.055 + 0.5); vec3 col = glow * mix(vec3(0.72, 0.86, 1.25), vec3(1.45, 0.80, 1.05), smoothstep(0.40, 0.62, warm)) * (0.05 + 2.1 * relief * relief) * (0.55 + 0.85 * hz) * mix(1.0, 0.70, thick); return vec4(col, c * smoothstep(0.0, 0.05, d.y) * 0.96); }
void main(){
  float phi = (vUv.x - 0.5) * 2.0 * PI; float v = (vUv.y - 0.5) * 2.0; float el = sign(v) * v * v * PI * 0.5;   // denser rows near the horizon
  vec3 d = vec3(cos(el) * cos(phi), sin(el), cos(el) * sin(phi));
  vec3 org = vec3(0.0, RG + 0.02, 0.0);
  if (d.y < 0.0) { // ground half: used by environment lighting only
    vec3 hz = normalize(vec3(d.x, 0.006, d.z)); vec3 T; vec3 L = scatter(org, hz, 1e9, 10, T);
    o = vec4(mix(L, uGroundC, smoothstep(0.0, 0.05, -d.y)), 0.0); return; }
  vec3 T; vec3 L = scatter(org, d, 1e9, 20, T);
  float az = smoothstep(-0.5, 0.7, d.x * 0.6 + d.z * 0.5), inl = mix(0.42, 1.0, smoothstep(-0.95, 0.1, d.x / max(length(d.xz), 1e-3)));
  L += (mix(vec3(1.0, 0.47, 0.38), vec3(0.26, 0.52, 0.78), az) * inl * 1.05 * exp(-d.y * 5.2) + vec3(0.055, 0.085, 0.15)) * uCityGlow + vec3(0.22, 0.40, 0.9) * uNightB;
  float trans = 1.0;
  float hw = textureLod(uNoise2, d.xz / (d.y + 0.12) * vec2(0.05, 0.16) + uWindOff * 0.0012, 0.0).r; float hw2 = textureLod(uNoise2, d.xz / (d.y + 0.12) * vec2(0.21, 0.45) + 0.3, 0.0).g;
  float cir = smoothstep(0.52, 0.95, hw * 0.7 + hw2 * 0.3) * uHigh * smoothstep(0.02, 0.25, d.y);
  if (cir > 0.0) { vec3 ts = transmit(vec3(0.0, RG + 8.0, 0.0), uSun); float mu = dot(d, uSun);
    vec3 cc = uSunE * ts * (hg(mu, 0.7) * 0.9 + 0.055) + L * 0.7; L = mix(L, cc, cir * 0.55); trans *= 1.0 - cir * 0.5; }
  if (uCityGlow > 1e-5) { vec4 k = deck(d, mix(vec3(1.0, 0.56, 0.40), vec3(0.40, 0.58, 0.84), az * 0.85) * uCityGlow * mix(0.55, 1.0, inl)); L = mix(L, k.rgb, k.a); trans *= 1.0 - k.a; }
  else if (uCover > 0.02 && d.y > 0.004) {
    float t0 = rsi(org, d, RG + C0), t1 = rsi(org, d, RG + C1); float far = 60.0;
    if (t0 < far) {
      t1 = min(t1, t0 + 14.0); int N = uSteps; float dt = (t1 - t0) / float(N);
      float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float mu = dot(d, uSun); float ph = mix(hg(mu, 0.8), hg(mu, -0.25), 0.32) * 1.3; float mum = dot(d, uMoon);
      vec3 sunT = transmit(vec3(0.0, RG + 2.5, 0.0), uSun) * uSunE; vec3 TT; vec3 amb = scatter(vec3(0.0, RG + 3.0, 0.0), normalize(vec3(-uSun.x * 0.3, 1.0, -uSun.z * 0.3)), 1e9, 6, TT) * 1.15 + uSunE * 0.012 * smoothstep(-0.1, 0.4, uSun.y) ;
      vec3 under = mix(vec3(1.0, 0.44, 0.46), vec3(0.42, 0.52, 0.86), smoothstep(-0.5, 0.7, d.x * 0.6 + d.z * 0.5)) * uCityGlow * (1.1 + 2.2 * exp(-d.y * 3.0));
      vec3 S = vec3(0.0); float tr = 1.0; float tA = 0.0, tW = 0.0;
      for (int i = 0; i < N; i++) {
        float t = t0 + (float(i) + j) * dt; vec3 p = org + d * t; float de = cden(p, true);
        if (de > 0.001) {
          float od = 0.0; float ls = 0.11; vec3 q = p; for (int k = 0; k < 5; k++) { q += uSun * ls; od += cden(q, k < 2) * ls; ls *= 1.75; }
          float h = clamp((length(p) - RG - C0) / (C1 - C0), 0.0, 1.0); float sg = de * 22.0;
          float beer = max(exp(-od * 22.0), exp(-od * 5.0) * 0.32); float pw = 1.0 - exp(-od * 44.0 - 0.25);
          vec3 li = sunT * beer * mix(1.0, pw, 0.45) * ph * 3.2 + amb * (0.35 + 0.65 * h) + under * pow(1.0 - h, 2.5) * exp(-de * 1.2) + uMoonE * max(uMoon.y, 0.0) * exp(-od * 8.0) * (hg(mum, 0.6) + 0.1) * 1.5;
          float st = exp(-sg * dt); S += tr * li * (1.0 - st) * 0.92; tA += t * tr * (1.0 - st); tW += tr * (1.0 - st); tr *= st; if (tr < 0.01) break; } }
      if (tW > 0.001) { float tm = tA / tW; vec3 Tc; vec3 Li = scatter(org, d, tm, 6, Tc); float fade = 1.0 - smoothstep(22.0, far, tm);
        vec3 cl = S * Tc + Li * (1.0 - tr); L = mix(L, L * tr + cl, fade); trans *= mix(1.0, tr, fade); } } }
  o = vec4(L, trans);
}`;

const DOME_VERT = /* glsl */`varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`;
export const SKY_LOOKUP = /* glsl */`
vec2 skyUV(vec3 d){ float el = asin(clamp(d.y, -1.0, 1.0)); float v = sign(el) * sqrt(abs(el) / 1.5707963); return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, v * 0.5 + 0.5); }
vec4 skyTex(sampler2D a, sampler2D b, float k, vec3 d){ vec2 u = skyUV(d); return mix(textureLod(a, u, 0.0), textureLod(b, u, 0.0), k); }
`;
const DOME_FRAG = /* glsl */`
varying vec3 vD; uniform sampler2D uA, uB; uniform float uK, uDisc, uStars; uniform vec3 uSun, uMoon, uSunC, uMoonP;
layout(location = 1) out highp vec4 g1; layout(location = 2) out highp vec4 g2; layout(location = 3) out highp vec4 g3; layout(location = 4) out highp vec4 g4;
${SKY_LOOKUP}
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main(){ vec3 d = normalize(vD); vec4 s = skyTex(uA, uB, uK, d); vec3 c = s.rgb;
  if (uDisc > 0.5 && d.y > -0.01) {
    float m = dot(d, uSun); float r = acos(clamp(m, -1.0, 1.0)) / 0.00545; if (r < 1.0) { float l = sqrt(1.0 - r * r); c += uSunC * 900.0 * s.a * s.a * (0.4 + 0.6 * l); }
    c += uSunC * s.a * 0.9 * exp(-r * 0.28);
    float mm = acos(clamp(dot(d, uMoon), -1.0, 1.0)) / 0.0068;
    if (mm < 1.0) { vec3 x = normalize(cross(vec3(0,1,0), uMoon)), y = cross(uMoon, x); vec2 q = vec2(dot(d, x), dot(d, y)) / 0.0068; vec3 n = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
      float ph = clamp(dot(n, normalize(uMoonP)), 0.0, 1.0); float mar = 0.72 + 0.28 * sin(q.x * 5.0 + 1.3) * sin(q.y * 4.0 + 0.6) + 0.1 * sin(q.x * 17.0) * sin(q.y * 15.0); c += vec3(1.0, 0.95, 0.86) * 0.02 * ph * mar * s.a * smoothstep(1.0, 0.94, mm); }
    if (uStars > 0.0 && d.y > 0.0) { vec3 q = d * 190.0; vec3 i = floor(q); float h = hash(i); if (h > 0.9945) { vec3 f = fract(q) - 0.5; float b = smoothstep(0.38, 0.0, length(f)); c += mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), fract(h * 991.0)) * b * b * uStars * s.a * (h - 0.994) * 0.35 * smoothstep(0.0, 0.3, d.y); } }
  }
  gl_FragColor = vec4(clamp(c, 0.0, 2.0e4), 1.0); g1 = g2 = g3 = g4 = vec4(0.0); }`;

export class Sky {
  sunDir = new THREE.Vector3(); moonDir = new THREE.Vector3(); sunColor = new THREE.Color(); skyLum = 1;
  cover = 0.25; density = 1; haze = 1.4; high = 0.6; wind = new THREE.Vector2();
  dome: THREE.Mesh; domeEnv: THREE.Mesh; envScene = new THREE.Scene();
  private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private w: THREE.WebGLRenderTarget;
  private mat: THREE.RawShaderMaterial; private tile = 0; private tiles = 16; private k = 1; private pm: THREE.PMREMGenerator;
  private cube: THREE.WebGLCubeRenderTarget; private cubeCam: THREE.CubeCamera; env: THREE.WebGLRenderTarget | null = null;
  private first = true; private noise3: THREE.WebGL3DRenderTarget; envDirty = false;
  constructor(private r: THREE.WebGLRenderer, private W = 2048, steps = 40) {
    const H = W / 2; const mk = () => rt(W, H, THREE.HalfFloatType, THREE.RGBAFormat, THREE.LinearFilter, { wrapS: THREE.RepeatWrapping });
    this.a = mk(); this.b = mk(); this.w = mk();
    const N = 64; this.noise3 = new THREE.WebGL3DRenderTarget(N, N, N, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.noise3.texture.wrapS = this.noise3.texture.wrapT = (this.noise3.texture as any).wrapR = THREE.RepeatWrapping;
    const nm = pass(NOISE3, { uZ: { value: 0 }, uN: { value: N } });
    for (let z = 0; z < N; z++) { nm.uniforms.uZ.value = (z + 0.5) / N; draw(r, nm, this.noise3 as any, z); } nm.dispose();
    const U = this.U = {
      uSun: { value: this.sunDir }, uMoon: { value: this.moonDir }, uHaze: { value: 1 }, uSunE: { value: new THREE.Vector3(128, 124, 118) }, uMoonE: { value: new THREE.Vector3(0.75, 0.9, 1.2).multiplyScalar(0.0011) },
      uCloudN: { value: this.noise3.texture }, uNoise2: G.uNoise, uCover: { value: 0 }, uCloudDensity: { value: 1 }, uT: { value: 0 }, uHigh: { value: 0.5 }, uWindOff: { value: this.wind }, uSteps: { value: steps }, uGroundC: { value: new THREE.Vector3(3, 2.8, 2.4) }, uNightB: { value: 0 }, uCityGlow: { value: 0 },
    };
    this.mat = pass(SKY_FRAG, U);
    const du = { uA: { value: this.a.texture }, uB: { value: this.b.texture }, uK: { value: 1 }, uDisc: { value: 1 }, uStars: { value: 0 }, uSun: U.uSun, uMoon: U.uMoon, uSunC: { value: new THREE.Color() }, uMoonP: { value: new THREE.Vector3(0.5, 0.2, 0.7) } }; this.du = du;
    const dm = new THREE.ShaderMaterial({ vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, uniforms: du, side: THREE.BackSide, depthWrite: false }); dm.onBeforeCompile = () => {}; dm.customProgramCacheKey = () => 'dome';
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), dm); this.dome.frustumCulled = false; this.dome.renderOrder = 1000; this.dome.name = 'sky';
    const em = new THREE.ShaderMaterial({ vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, uniforms: { ...du, uDisc: { value: 0 } }, side: THREE.BackSide, depthWrite: false }); em.onBeforeCompile = () => {}; em.customProgramCacheKey = () => 'dome';
    this.domeEnv = new THREE.Mesh(this.dome.geometry, em); this.domeEnv.frustumCulled = false; this.envScene.add(this.domeEnv);
    this.cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.cubeCam = new THREE.CubeCamera(0.1, 10, this.cube);
    this.pm = new THREE.PMREMGenerator(r);
  }
  private U: any; private du: any;

  /** Transmittance of sunlight to the ground on the CPU, matching the shader. */
  static transmittance(y: number, haze: number, out: THREE.Color) {
    const RG = 6360, RT = 6440, o = RG + 0.02; const b = o * y, disc = b * b - o * o + RT * RT; const t = -b + Math.sqrt(disc);
    const g = b * b - o * o + RG * RG; if (y < 0 && g > 0) return out.setRGB(0, 0, 0);
    let r = 0, gg = 0, bb = 0; const N = 24;
    for (let i = 0; i < N; i++) { const a = (i + 0.5) / N, x = a * a * t, w = 2 * a * t / N; const h = Math.sqrt(o * o + 2 * x * o * y + x * x) - RG;
      const dr = Math.exp(-h / 8), dm = Math.exp(-h / 1.2) * haze, dz = Math.max(0, 1 - Math.abs(h - 25) / 15);
      r += (5.802e-3 * dr + 4.4e-3 * dm + 0.65e-3 * dz) * w; gg += (13.558e-3 * dr + 4.4e-3 * dm + 1.881e-3 * dz) * w; bb += (33.1e-3 * dr + 4.4e-3 * dm + 0.085e-3 * dz) * w; }
    return out.setRGB(Math.exp(-r), Math.exp(-gg), Math.exp(-bb));
  }

  /** hour: 0-24 local solar time. Latitude of Jeddah, 21.5° N. */
  setTime(hour: number, day = 80) {
    const lat = 21.5 * Math.PI / 180, dec = 23.44 * Math.PI / 180 * Math.sin((day - 81) / 365 * 2 * Math.PI), H = (hour - 12) / 12 * Math.PI;
    const alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
    const e = -Math.cos(dec) * Math.sin(H), n = Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(H);
    // world: +x east, -z north
    this.sunDir.set(e, Math.sin(alt), -n).normalize();
    this.moonDir.set(-e * 0.92 + 0.2, Math.max(0.35, Math.abs(this.sunDir.y)) * (this.sunDir.y < 0.05 ? 1 : -1), n * 0.7 + 0.35).normalize();
    const T = Sky.transmittance(this.sunDir.y, this.haze, this.sunColor); const E = this.U.uSunE.value; T.r *= E.x; T.g *= E.y; T.b *= E.z;
    // horizon cut
    const cut = THREE.MathUtils.smoothstep(this.sunDir.y, -0.012, 0.012); T.multiplyScalar(cut);
  }

  update(dt: number, full = false) { this.ambientPoll();
    const U = this.U; U.uHaze.value = this.haze; U.uCover.value = this.cover; U.uCloudDensity.value = this.density; U.uHigh.value = this.high;
    const night = THREE.MathUtils.smoothstep(-this.sunDir.y, 0.02, 0.16); G.uNight.value = night; U.uNightB.value = 2.2e-5 + night * 3.2e-4; U.uCityGlow.value = 0.0026 * night * (0.6 + this.cover);
    this.du.uStars.value = THREE.MathUtils.smoothstep(-this.sunDir.y, 0.08, 0.25) * 0.55;
    // direct light: sun by day, moon by night, attenuated by the cloud deck
    const cloudT = 1 - 0.93 * THREE.MathUtils.smoothstep(this.cover * this.density, 0.42, 0.85);
    this.du.uSunC.value.copy(this.sunColor);
    if (this.sunDir.y > -0.012) { G.uSunDir.value.copy(this.sunDir); G.uSunColor.value.copy(this.sunColor).multiplyScalar(cloudT); }
    else { G.uSunDir.value.copy(this.moonDir); const k = THREE.MathUtils.smoothstep(-this.sunDir.y, 0.02, 0.12) * cloudT * 0.0; /* the city outshines the moon a hundredfold; skipping it saves four shadow maps a frame */ G.uSunColor.value.setRGB(0.75 * k, 0.9 * k, 1.2 * k); }
    U.uGroundC.value.set(G.uGroundBounce.value.x, G.uGroundBounce.value.y, G.uGroundBounce.value.z).multiplyScalar(1 / Math.PI);
    const n = full || this.first ? this.tiles : 1;
    for (let i = 0; i < n; i++) {
      const h = this.w.height / this.tiles; this.w.scissorTest = true; this.w.scissor.set(0, this.tile * h, this.w.width, h); this.w.viewport.set(0, 0, this.w.width, this.w.height);
      draw(this.r, this.mat, this.w);
      if (++this.tile === this.tiles) { this.tile = 0; const t = this.a; this.a = this.b; this.b = this.w; this.w = t; this.k = this.first ? 1 : 0; this.envDirty = true; if (this.first || full) { this.k = 1; } }
    }
    this.k = Math.min(1, this.k + (1 / this.tiles)); this.first = false;
    this.du.uA.value = this.a.texture; this.du.uB.value = this.b.texture; this.du.uK.value = this.k;
    if (this.envDirty) { this.envDirty = false; this.ambient(full); this.updateEnv(); }
  }
  /** Cosine-weighted irradiance of the upper hemisphere (sky + clouds), read back without stalling except on the first frame. */
  private ambRT = rt(1, 1, BITS.type, BITS.format, THREE.NearestFilter, BITS.opt); private ambM = pass(bitsOut(`in vec2 vUv; out vec4 o; uniform sampler2D tS; ${SKY_LOOKUP}
    void main(){ vec3 s = vec3(0.0); for (int i = 0; i < 96; i++) { float u = (float(i) + 0.5) / 96.0, a = float(i) * 2.39996323; float r = sqrt(u); vec3 d = vec3(cos(a) * r, sqrt(1.0 - u), sin(a) * r); s += min(textureLod(tS, skyUV(d), 0.0).rgb, vec3(60.0)); } o = vec4(s / 96.0 * 3.14159265, 1.0); }`), { tS: { value: null } }); private ambBuf = new Float32Array(4); private ambBusy = false; private ambFirst = true;
  private setAmb() { const b = this.ambBuf; if (!(b[0] >= 0)) return; const a = G.uSkyAmb.value; a.set(b[0], b[1], b[2]); const s = G.uSunColor.value, y = Math.max(G.uSunDir.value.y, 0); G.uGroundBounce.value.set((s.r * y + a.x) * 0.21, (s.g * y + a.y) * 0.19, (s.b * y + a.z) * 0.16); }
  private ambient(sync: boolean) {
    this.ambM.uniforms.tS.value = this.b.texture; draw(this.r, this.ambM, this.ambRT);
    if (sync || this.ambFirst) { this.ambFirst = false; if (CAPS.float) this.r.readRenderTargetPixels(this.ambRT, 0, 0, 1, 1, this.ambBuf); else { const g = this.readBits(); g.readPixels(0, 0, 1, 1, g.RGBA_INTEGER, g.UNSIGNED_INT, this.ambBits); this.r.setRenderTarget(null); } this.setAmb(); }
    else if (!CAPS.float) this.ambientBits();
    else if (!this.ambBusy) { this.ambBusy = true; this.r.readRenderTargetPixelsAsync(this.ambRT, 0, 0, 1, 1, this.ambBuf).then(() => { this.ambBusy = false; this.setAmb(); }).catch(() => { this.ambBusy = false; }); }
  }
  /* three reads back floats only; the integer copy of the same bits is fetched by hand, through a buffer so that nothing waits for the GPU */
  private ambBits = new Uint32Array(this.ambBuf.buffer); private pbo: WebGLBuffer | null = null; private fence: WebGLSync | null = null;
  private readBits() { const g = this.r.getContext() as WebGL2RenderingContext; this.r.setRenderTarget(this.ambRT); return g; }
  private ambientBits() { if (this.fence) return; const g = this.readBits(); this.pbo ??= g.createBuffer(); g.bindBuffer(g.PIXEL_PACK_BUFFER, this.pbo); g.bufferData(g.PIXEL_PACK_BUFFER, 16, g.STREAM_READ); g.readPixels(0, 0, 1, 1, g.RGBA_INTEGER, g.UNSIGNED_INT, 0); g.bindBuffer(g.PIXEL_PACK_BUFFER, null); this.r.setRenderTarget(null); this.fence = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); }
  /** Picks the reading up in a later frame, once the GPU has got that far. */
  private ambientPoll() { if (!this.fence) return; const g = this.r.getContext() as WebGL2RenderingContext, s = g.clientWaitSync(this.fence, 0, 0); if (s === g.TIMEOUT_EXPIRED) return; g.deleteSync(this.fence); this.fence = null; if (s === g.WAIT_FAILED) return; g.bindBuffer(g.PIXEL_PACK_BUFFER, this.pbo); g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, this.ambBits); g.bindBuffer(g.PIXEL_PACK_BUFFER, null); this.setAmb(); }
  updateEnv() {
    const k = this.du.uK.value; this.du.uK.value = 1;
    const s = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = false;
    this.cubeCam.update(this.r, this.envScene); this.r.shadowMap.autoUpdate = s;
    this.env = this.pm.fromCubemap(this.cube.texture, this.env as any) as any; const tex = (this.env as any).texture; G.uEnvSky.value = tex; G.uEnvLod.value.x = tex.mipmaps.length - 1;
    this.du.uK.value = k; this.r.setRenderTarget(null);
  }
}
