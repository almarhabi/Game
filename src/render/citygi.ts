import * as THREE from 'three';
import { G } from './globals';
import { draw, pass, rt } from './fsq';
import { GLSL_COLUMN, Under } from './volumes';
import type { Lamp } from './lights';

/**
 * First bounce of every street lamp, shop and neon sign, baked into a volume over the whole city.
 * L0 is the light arriving at a point from all sides, L1 the side most of it comes from. Buildings block it.
 */
export const CITY = { min: [-176, 0, -216] as const, size: [392, 42, 432] as const, n: [98, 14, 108] as const };
export function bakeCityLight(lamps: Lamp[], roofs: { x0: number; z0: number; x1: number; z1: number; top: number }[]) {
  const [NX, NY, NZ] = CITY.n, [mx, my, mz] = CITY.min, dx = CITY.size[0] / NX, dy = CITY.size[1] / NY, dz = CITY.size[2] / NZ; const A = new Float32Array(NX * NY * NZ * 4), B = new Float32Array(NX * NY * NZ * 4);
  // roof heights on a 2 m raster, for shadow tests
  const HN = CITY.size[0] / 2, HM = CITY.size[2] / 2, H = new Float32Array(HN * HM); for (const r of roofs) for (let z = Math.max(0, Math.ceil((r.z0 - mz) / 2)); z < Math.min(HM, (r.z1 - mz) / 2); z++) for (let x = Math.max(0, Math.ceil((r.x0 - mx) / 2)); x < Math.min(HN, (r.x1 - mx) / 2); x++) H[z * HN + x] = Math.max(H[z * HN + x], r.top);
  const solid = (x: number, y: number, z: number) => { const a = Math.floor((x - mx) / 2), b = Math.floor((z - mz) / 2); return a >= 0 && b >= 0 && a < HN && b < HM && H[b * HN + a] > y; };
  const R = 30, inside = new Uint8Array(NX * NY * NZ); for (let k = 0, i = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let x = 0; x < NX; x++, i++) inside[i] = solid(mx + (x + 0.5) * dx, my + (j + 0.5) * dy, mz + (k + 0.5) * dz) ? 1 : 0;
  for (const l of lamps) { if (l.room >= 0) continue; const e = (l.color.r + l.color.g + l.color.b) / 3; if (e < 0.05) continue; const down = l.outer > -0.9 && l.dir.y < -0.5, up = l.outer > -0.9 && l.dir.y > 0.5; const px = l.pos.x, py = down ? 0.4 : up ? l.pos.y + 4 : l.pos.y, pz = l.pos.z, K = down ? 0.20 : up ? 0.12 : 0.34;
    const i0 = Math.max(0, Math.floor((px - R - mx) / dx)), i1 = Math.min(NX - 1, Math.floor((px + R - mx) / dx)), k0 = Math.max(0, Math.floor((pz - R - mz) / dz)), k1 = Math.min(NZ - 1, Math.floor((pz + R - mz) / dz));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const x = mx + (i + 0.5) * dx, z = mz + (k + 0.5) * dz, h2 = (x - px) ** 2 + (z - pz) ** 2; if (h2 > R * R) continue; const w = (1 - h2 / (R * R)) ** 2; for (let j = 0; j < NY; j++) { const o = (k * NY + j) * NX + i; if (inside[o]) continue; const y = my + (j + 0.5) * dy, vx = px - x, vy = py - y, vz = pz - z, d2 = h2 + vy * vy; let vis = 1; if (d2 > 60) for (const t of [0.3, 0.55, 0.8]) if (solid(x + vx * t, y + vy * t, z + vz * t)) vis -= 0.34; if (vis <= 0.05) continue; const g = K * w * vis / (d2 + 14), q = o * 4, D = 1 / Math.sqrt(d2 + 1); A[q] += l.color.r * g; A[q + 1] += l.color.g * g; A[q + 2] += l.color.b * g; const s = e * g; B[q] += vx * D * s; B[q + 1] += vy * D * s; B[q + 2] += vz * D * s; B[q + 3] += s; } } }
  // cells inside buildings borrow from their neighbours, so walls do not pick up black when the volume is filtered
  for (let pass = 0; pass < 2; pass++) { const src = A.slice(), sb = B.slice(), was = inside.slice(); for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const o = (k * NY + j) * NX + i; if (!was[o]) continue; let n = 0; const a = [0, 0, 0], b = [0, 0, 0, 0]; for (const [p, r] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const u = i + p, v = k + r; if (u < 0 || v < 0 || u >= NX || v >= NZ) continue; const c = (v * NY + j) * NX + u; if (was[c]) continue; n++; for (let e = 0; e < 3; e++) a[e] += src[c * 4 + e]; for (let e = 0; e < 4; e++) b[e] += sb[c * 4 + e]; } if (n) { for (let e = 0; e < 3; e++) A[o * 4 + e] = a[e] / n; for (let e = 0; e < 4; e++) B[o * 4 + e] = b[e] / n; inside[o] = 0; } } }
  const ha = new Uint16Array(A.length), hb = new Uint16Array(B.length), F = THREE.DataUtils.toHalfFloat; for (let i = 0; i < A.length; i += 4) { const s = Math.max(B[i + 3], 1e-6); for (let e = 0; e < 3; e++) { ha[i + e] = F(Math.min(A[i + e], 60)); hb[i + e] = F(THREE.MathUtils.clamp(B[i + e] / s, -1, 1)); } ha[i + 3] = hb[i + 3] = F(1); }
  // stored as x, y, z
  const mk = (d: Uint16Array) => { const t = new THREE.Data3DTexture(d, NX, NY, NZ * 2); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; }; /* both halves live in one texture: the composite pass is at the 16-sampler limit of most GPUs */ const both = new Uint16Array(ha.length * 2); both.set(ha); both.set(hb, ha.length); Night.value = mk(both);
}
const Night = { value: null as THREE.Data3DTexture | null };
const f = (v: number) => v.toFixed(1);
const MAP = `vec3 cityT(vec3 p){ return (p - vec3(${CITY.min.map(f).join()})) / vec3(${CITY.size.map(f).join()}); }\nvec3 cityZ(vec3 t, float h){ return vec3(t.xy, (clamp(t.z, ${(0.5 / CITY.n[2]).toFixed(6)}, ${(1 - 0.5 / CITY.n[2]).toFixed(6)}) + h) * 0.5); }\n`;

/**
 * Light that has already bounced off the city: sun and sky from pavements and façades by day, the lamp volume above by night.
 * Rays are marched through the height map of the city (not through its triangles), a few slices per frame, and every
 * cycle reads the previous one, so light keeps travelling from wall to wall.
 */
export class CityBounce {
  private vol: THREE.WebGL3DRenderTarget[]; private slab: THREE.WebGLRenderTarget; private m: THREE.RawShaderMaterial; private c: THREE.RawShaderMaterial; private cur = 0; private z = 0; private sun = new THREE.Vector3(); private col = new THREE.Vector3(-9, 0, 0); private K = 4; private calm = 0;
  constructor(private r: THREE.WebGLRenderer) {
    const [NX, NY, NZ] = CITY.n; const mk = () => new THREE.WebGL3DRenderTarget(NX, NY, NZ * 2, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }); this.vol = [mk(), mk()];
    this.slab = new THREE.WebGLRenderTarget(NX, NY * this.K, { count: 2, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
    this.m = pass(`layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oB; in vec2 vUv; uniform highp sampler3D uPrev, uNightV, uVisTex; uniform vec3 uVisMin, uVisSize, uSunDir, uSunColor, uSkyAmb; uniform float uZ, uNightK, uFeed; ${GLSL_COLUMN} ${MAP}
      bool inside(vec3 p){ vec2 c = col(p.xz); return c.x > p.y + 0.2 && c.y < p.y; }
      float sunVis(vec3 p){ float st = 0.8, py = p.y; for (int k = 0; k < 16; k++) { vec3 x = p + uSunDir * st; if (py > 70.0) break; vec2 h = col(x.xz); if (h.x > py && h.y < x.y) return 0.0; py = x.y; st = st * 1.26 + 0.5; } return 1.0; }
      void main(){ ivec2 g = ivec2(gl_FragCoord.xy); int k = g.y / ${NY}; vec3 cell = vec3(float(g.x), float(g.y - k * ${NY}), uZ + float(k)); vec3 p = vec3(${CITY.min.map(f).join()}) + (cell + 0.5) / vec3(${CITY.n.map(f).join()}) * vec3(${CITY.size.map(f).join()});
        if (inside(p)) { bool ok = false; for (int i = 0; i < 16 && !ok; i++) { float a = float(i) * 0.7853982, q = i < 8 ? 2.4 : 4.6; vec3 t = p + vec3(cos(a) * q, 0.0, sin(a) * q); if (!inside(t)) { p = t; ok = true; } } if (!ok) p.y = col(p.xz).x + 0.6; }
        vec3 S = vec3(0.0); vec3 L1 = vec3(0.0); const int N = 40; float rot = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 6.2831853; bool sunUp = uSunColor.r + uSunColor.b > 1e-4;
        for (int i = 0; i < N; i++) { float y = 1.0 - 2.0 * (float(i) + 0.5) / float(N); float a = float(i) * 2.39996323 + rot, q = sqrt(1.0 - y * y); vec3 d = vec3(cos(a) * q, y, sin(a) * q); float st = 0.5, py = p.y, pt = 0.0; vec3 L = vec3(0.0);
          for (int j = 0; j < 22; j++) { vec3 x = p + d * st; if (py > 75.0 || st > 150.0) break; vec2 h = col(x.xz); vec3 n = vec3(0.0), hp = x, al = vec3(0.0);
            if (x.y < 0.16) { float t = (p.y - 0.16) / max(-d.y, 1e-3); hp = p + d * t; n = vec3(0.0, 1.0, 0.0); al = hp.x < -184.0 ? vec3(0.02, 0.05, 0.06) : vec3(0.27, 0.25, 0.225); }
            else if (h.x > min(py, x.y) && h.y < max(py, x.y)) { vec3 m = p + d * mix(pt, st, 0.5); if (py > h.x - 0.05 && d.y < 0.0) { n = vec3(0.0, 1.0, 0.0); al = vec3(0.34, 0.32, 0.29); hp = p + d * ((p.y - h.x) / max(-d.y, 1e-3)); } else if (py < h.y + 0.05 && h.y > 0.0) { n = vec3(0.0, -1.0, 0.0); al = vec3(0.35, 0.33, 0.31); }
              else { vec2 e = vec2(col(x.xz + vec2(1.6, 0.0)).x - col(x.xz - vec2(1.6, 0.0)).x, col(x.xz + vec2(0.0, 1.6)).x - col(x.xz - vec2(0.0, 1.6)).x); vec2 w = dot(e, e) > 0.2 ? -normalize(e) : -normalize(d.xz + 1e-4); if (dot(w, d.xz) > 0.0) w = -normalize(d.xz + 1e-4); n = vec3(w.x, 0.0, w.y); al = vec3(0.43, 0.385, 0.33); hp = p + d * pt; } }
            if (al.r > 0.0) { vec3 s = hp + n * 0.35; float nl = max(dot(n, uSunDir), 0.0); vec3 E = vec3(0.0); if (sunUp && nl > 0.0) E += uSunColor * nl * sunVis(s); vec3 vt = (s + n * 1.0 - uVisMin) / uVisSize; vec4 v = textureLod(uVisTex, clamp(vt.xzy, 0.0, 1.0), 0.0); E += uSkyAmb * clamp(v.x + dot(v.yzw * 2.0 - 1.0, n), 0.0, 1.0);
              vec3 ct = cityT(s + n * 1.6); if (uFeed > 0.0 && ct.y < 1.0) { vec3 a0 = textureLod(uPrev, cityZ(ct, 0.0), 0.0).rgb, b0 = textureLod(uPrev, cityZ(ct, 1.0), 0.0).rgb; E += a0 * max(0.04, 1.0 + 1.6 * dot(b0, n)) * uFeed; } L = al * E / 3.14159265; break; }
            py = x.y; pt = st; st = st * 1.21 + 0.35; }
          S += L; L1 += d * dot(L, vec3(0.3333)); }
        S /= float(N); L1 /= float(N); vec3 A = S * 3.14159265; float w = dot(A, vec3(0.3333)); vec3 B = L1 * 3.14159265;
        vec3 t = (cell + 0.5) / vec3(${CITY.n.map(f).join()}); vec3 na = textureLod(uNightV, cityZ(t, 0.0), 0.0).rgb * vec3(0.78, 0.92, 1.18) * uNightK, nb = textureLod(uNightV, cityZ(t, 1.0), 0.0).rgb; float nw = dot(na, vec3(0.3333)); A += na; B += nb * nw; oA = vec4(A, 1.0); oB = vec4(clamp(B / max(w + nw, 1e-7), -1.0, 1.0), 1.0); }`,
      { uPrev: { value: null }, uNightV: Night, uVisTex: G.uVisTex, uVisMin: G.uVisMin, uVisSize: G.uVisSize, uSunDir: G.uSunDir, uSunColor: G.uSunColor, uSkyAmb: G.uSkyAmb, uH: G.uHeightTex, uB: Under, uHR: G.uHeightRect, uZ: { value: 0 }, uNightK: { value: 0 }, uFeed: { value: 0 } });
    this.c = pass(`in vec2 vUv; out vec4 o; uniform sampler2D tIn; uniform int uO; void main(){ o = texelFetch(tIn, ivec2(gl_FragCoord.xy) + ivec2(0, uO), 0); }`, { tIn: { value: null }, uO: { value: 0 } });
  }
  private slices(n: number) {
    const r = this.r, [, NY, NZ] = CITY.n; const U = this.m.uniforms; U.uNightK.value = G.uNight.value * 0.26;
    while (n > 0) { const k = Math.min(this.K, NZ - this.z); U.uPrev.value = this.vol[this.cur].texture; U.uZ.value = this.z; draw(r, this.m, this.slab); for (let h = 0; h < 2; h++) { this.c.uniforms.tIn.value = this.slab.textures[h]; for (let i = 0; i < k; i++) { this.c.uniforms.uO.value = i * NY; draw(r, this.c, this.vol[this.cur ^ 1] as any, this.z + i + h * NZ); } } n -= k; if ((this.z += k) >= NZ) { this.z = 0; this.cur ^= 1; U.uFeed.value = 0.9; G.uCityA.value = this.vol[this.cur].texture as any; } }
    r.setRenderTarget(null);
  }
  update() {
    if (!Night.value || !G.uVisTex.value || !Under.value) return; const c = G.uSunColor.value, s = G.uSunDir.value, NZ = CITY.n[2]; G.uCityK.value = 1; const lum = Math.log2(c.r + c.b + G.uSkyAmb.value.z + 1e-3), jump = s.dot(this.sun) < 0.995 || Math.abs(lum - this.col.x) > 0.6;
    if (jump || c.r + c.b > 1e-4) this.calm = 0; if (jump) { this.z = 0; this.slices(NZ); this.slices(NZ); } else if (this.calm < NZ * 3) { this.slices(this.K); this.calm += this.K; } /* after dark nothing moves the light: a few rounds of bounces and it is settled */ if (jump || this.z === 0) { this.sun.copy(s); this.col.x = lum; }
  }
}
export const GLSL_CITY = /* glsl */`
uniform highp sampler3D uCityA; uniform float uCityK, uCityH;
${MAP}
vec3 cityS(vec3 t, float h){ return textureLod(uCityA, cityZ(t, h), 0.0).rgb; }
vec3 cityLight(vec3 p, vec3 n){ vec3 t = cityT(p); if (uCityK <= 0.0 || t.y > 1.0) return vec3(0.0); vec3 a = cityS(t, 0.0), b = cityS(t, 1.0); float top = smoothstep(1.0, 0.75, t.y); return a * uCityK * top * max(0.04, 1.0 + 1.6 * dot(b, n)); }
/** 1 where the volume above knows the bounced light, 0 outside the city. */
float cityIn(vec3 p){ vec3 t = cityT(p); return uCityK * smoothstep(1.0, 0.75, t.y) * step(0.0, min(t.x, t.z)) * step(max(t.x, t.z), 1.0); }
/** Damp sea air scatters the blue end more: the glow over the streets is cooler than the lamps that feed it. */
vec3 hazeTone(vec3 c){ return mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.55) * vec3(0.80, 0.98, 1.42); }
vec3 cityHaze(vec3 p){ vec3 t = cityT(p); return t.y > 1.0 || uCityH <= 0.0 ? vec3(0.0) : hazeTone(cityS(t, 0.0)) * uCityH * smoothstep(1.0, 0.6, t.y); }
`;
