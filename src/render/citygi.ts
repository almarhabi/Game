import * as THREE from 'three';
import { G } from './globals';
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
  const mk = (d: Uint16Array) => { const t = new THREE.Data3DTexture(d, NX, NY, NZ * 2); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; }; /* both halves live in one texture: the composite pass is at the 16-sampler limit of most GPUs */ const both = new Uint16Array(ha.length * 2); both.set(ha); both.set(hb, ha.length); G.uCityA.value = mk(both);
}
const f = (v: number) => v.toFixed(1);
export const GLSL_CITY = /* glsl */`
uniform highp sampler3D uCityA; uniform float uCityK, uCityH;
vec3 cityS(vec3 t, float h){ float z = clamp(t.z, ${(0.5 / CITY.n[2]).toFixed(6)}, ${(1 - 0.5 / CITY.n[2]).toFixed(6)}); return textureLod(uCityA, vec3(t.xy, (z + h) * 0.5), 0.0).rgb; }
vec3 cityT(vec3 p){ return (p - vec3(${CITY.min.map(f).join()})) / vec3(${CITY.size.map(f).join()}); }
vec3 cityLight(vec3 p, vec3 n){ vec3 t = cityT(p); if (uCityK <= 0.0 || t.y > 1.0) return vec3(0.0); vec3 a = cityS(t, 0.0), b = cityS(t, 1.0); float top = smoothstep(1.0, 0.75, t.y); return a * vec3(0.78, 0.92, 1.18) * uCityK * top * max(0.04, 1.0 + 1.6 * dot(b, n)); }
vec3 cityHaze(vec3 p){ vec3 t = cityT(p); return t.y > 1.0 ? vec3(0.0) : cityS(t, 0.0) * uCityH * smoothstep(1.0, 0.6, t.y); }
`;
