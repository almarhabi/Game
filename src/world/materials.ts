import * as THREE from 'three';
import type { Assets } from '../core/assets';
import { forward, hook } from '../render/patch';
import { glassHook } from '../render/glass';
import { windowMaterial } from './windows';

const K = 1.275; // vertex tints are stored at 200/255
/** Weathering for façades: cast joints, damp, run-off, rust, cracks and paint coming away from the concrete. */
export const wallHook = (extra = '', kept = 0) => ({ key: 'wall4' + extra + kept, surface: /* glsl */`if (volumeAt(wpos + wnrmG * 0.12) < 0) {
  vec3 wn = wnrmG; bool vx = abs(wn.x) > abs(wn.z); vec2 hz = vx ? vec2(wpos.z, wpos.y) : vec2(wpos.x, wpos.y); vec3 Tw = vx ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0); float up = abs(wn.y), wl = 1.0 - smoothstep(0.3, 0.6, up); float pxw = max(max(fwidth(hz.x), fwidth(hz.y)), 1e-4), nr = clamp(1.3 - pxw * 40.0, 0.0, 1.0); float pl = floor((vx ? wpos.x : wpos.z) * 0.13);
  float n0 = texture2D(uNoise, hz * 0.021 + pl * 0.17).r, n1 = texture2D(uNoise, hz * 0.083 + pl * 0.31).g, n2 = texture2D(uNoise, hz * 0.37).b, n3 = texture2D(uNoise, hz * 1.63).a, n4 = texture2D(uNoise, hz * 5.1).r;
  float st = texture2D(uNoise, vec2(hz.x * 0.55, hz.y * 0.028)).r * 0.6 + texture2D(uNoise, vec2(hz.x * 2.3, hz.y * 0.06)).g * 0.4;
  float dampv = smoothstep(0.42, 0.72, n0 * 0.6 + n1 * 0.4); float streak = smoothstep(0.50, 0.78, st) * (0.25 + 0.75 * dampv);
  float base = exp(-max(wpos.y - 0.12, 0.0) * 1.3) * (0.35 + 0.65 * n2); vec2 bn = vec2(0.0);
  // paint has let go in patches: chipped edge, bare grey render underneath
  float pm = n1 * 0.46 + n2 * 0.30 + n3 * 0.17 + n4 * 0.07; float th = 0.605 - 0.05 * dampv - 0.09 * exp(-max(wpos.y - 0.2, 0.0) * 0.7); float peel = smoothstep(th - 0.002 - pxw * 0.4, th + 0.006 + pxw * 0.4, pm) * wl; peel *= ${kept ? '0.0' : '1.0'}; vec3 bare = vec3(0.235, 0.225, 0.205) * (0.62 + 0.75 * n3) * (0.8 + 0.4 * n4); float lip = smoothstep(0.022, 0.0, abs(pm - th)) * wl * nr * ${kept ? '0.0' : '1.0'}; vec2 dg = vec2(dFdx(pm), dFdy(pm)); diffuseColor.rgb = mix(diffuseColor.rgb, bare, peel * 0.9); diffuseColor.rgb *= 1.0 - lip * 0.35; roughnessFactor = mix(roughnessFactor, 0.93, peel);
  // panel joints
  vec2 js = vec2(3.72, 3.3), jf = fract(hz / js) * js; vec2 je = min(jf, js - jf); float jm = min(je.x, je.y); float jn = (1.0 - smoothstep(0.006, 0.012 + pxw * 0.5, jm)) * clamp(0.02 / pxw, 0.0, 1.0) * wl; diffuseColor.rgb *= 1.0 - 0.62 * jn; bn += (je.x < je.y ? vec2(jf.x < js.x * 0.5 ? -1.0 : 1.0, 0.0) : vec2(0.0, jf.y < js.y * 0.5 ? -1.0 : 1.0)) * smoothstep(0.03, 0.010, jm) * 0.5 * wl;
  // hairline cracks
  float cz = smoothstep(0.50, 0.66, texture2D(uNoise, hz * 0.047 + 0.37).b); float cr = abs(texture2D(uNoise, hz * 0.19 + n3 * 0.012).g - 0.5); float ck = (1.0 - smoothstep(0.0012, 0.0045, cr)) * cz * wl * nr; diffuseColor.rgb *= 1.0 - 0.7 * ck;
  // rust weeping from old fixings
  vec2 rc = floor(hz / vec2(1.9, 3.3)); vec2 rh = fract(sin(vec2(dot(rc, vec2(12.9, 78.2)), dot(rc, vec2(39.3, 11.1))) + pl) * 43758.5); vec2 rp = hz - (rc + vec2(0.15 + 0.7 * rh.x, 0.95)) * vec2(1.9, 3.3); float rl = 0.7 + 2.0 * rh.y; float rw = (0.022 + 0.05 * rh.x) * (1.0 + 0.6 * n3); float rs = step(0.55, rh.y) * smoothstep(rw, rw * 0.2, abs(rp.x + (n2 - 0.5) * 0.05)) * smoothstep(-rl, -rl * 0.15, rp.y) * step(rp.y, 0.0) * wl * ${kept ? '0.0' : '1.0'}; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.30, 0.12), rs * 0.8);
  float d = clamp(streak * 0.62 + base * 0.55 + dampv * 0.18, 0.0, 0.85) * wl * ${kept ? '0.35' : '1.0'}; diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.38, 0.33), d); diffuseColor.rgb *= 0.84 + 0.32 * n2; roughnessFactor = clamp(roughnessFactor + d * 0.12 - 0.14 * dampv * uWet, 0.05, 1.0);
  normal = normalize(normal + (viewMatrix * vec4(Tw * bn.x + vec3(0.0, bn.y, 0.0), 0.0)).xyz * nr); normal = normalize(normal + vec3(dg, 0.0) * lip * 14.0);
  ${extra}
}`, pars: '#define wnrmG normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz)\n' });

/** Road surface: polished wheel tracks, patches, oil and worn paint, all from road coordinates. */
const roadHook = {
  key: 'road', vertexPars: 'attribute vec4 aA; attribute vec4 aB; varying vec4 vA; varying vec4 vB;', vertex: 'vA = aA; vB = aB;', pars: /* glsl */`varying vec4 vA; varying vec4 vB;
    float ln(float x, float c, float w){ float d = abs(x - c) - w * 0.5; float f = fwidth(x) * 0.8 + 0.002; return 1.0 - smoothstep(-f, f, d); }
    float seg(float x, float a, float b){ float f = fwidth(x) * 0.8 + 0.002; return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x)); }`,
  // vA = (lateral from centre, distance along, length, kind), vB = (half width, lanes per side, median half width, crosswalk flags)
  surface: /* glsl */`{
    float flg = floor(vB.w + 0.5); float pk = step(3.5, flg); flg -= pk * 4.0; float s = vA.x, t = vA.y, L = vA.z; float kind = vA.w; float hw = vB.x, lanes = vB.y, med = vB.z; float as = abs(s); float lw = (hw - med - 0.35) / max(lanes, 1.0);
    float n1 = texture2D(uNoise, wpos.xz * 0.43).r, n2 = texture2D(uNoise, wpos.xz * 1.9).g, n3 = texture2D(uNoise, wpos.xz * 0.017).b; vec3 paint = vec3(0.0); float pa = 0.0; float dark = 0.0;
    if (kind > 0.5) {
      float x = as - med; float li = floor(x / lw); float f = fract(x / lw); 
      dark = (exp(-pow((f - 0.27) * 9.0, 2.0)) + exp(-pow((f - 0.73) * 9.0, 2.0))) * step(li, lanes - 0.5) * step(0.0, x); float oil = exp(-pow((f - 0.5) * 8.0, 2.0)) * smoothstep(0.35, 0.75, n1) * step(li, lanes - 0.5);
      float brakeZone = smoothstep(26.0, 6.0, min(t, L - t)); diffuseColor.rgb *= 1.0 - dark * (0.10 + 0.14 * brakeZone) - oil * 0.16; roughnessFactor -= dark * 0.10 + oil * 0.12;
      float inner = seg(t, 6.6, L - 6.6);
      if (lanes > 1.5) for (int k = 1; k < 4; k++) { if (float(k) >= lanes) break; float dash = pk > 0.5 ? step(8.0, min(t, L - t)) * max(step(fract(t / 1.2), 0.55), 0.0) : step(fract(t / 9.0), 0.36); pa = max(pa, ln(x, lw * float(k), 0.13) * dash * inner); }
      if (pk > 0.5) { float ty = mod(t - 15.0 + 3.05, 6.1) - 3.05; pa = max(pa, ln(ty, 0.0, 0.10) * seg(x, lw - 0.1, lw + 1.1) * seg(t, 11.5, L - 11.5)); }
      paint = vec3(0.80); if (med < 0.05) { float c = max(ln(s, 0.11, 0.11), ln(s, -0.11, 0.11)) * inner; if (c > pa) { pa = c; paint = vec3(0.80, 0.56, 0.10); } }
      float edge = ln(as, hw - 0.32, 0.12) * inner; pa = max(pa, edge);
      // stop line on the approach side, zebra crossing beyond it (traffic keeps right)
      float dEnd = s > 0.0 ? L - t : t; bool near = s > 0.0 ? flg >= 2.0 : mod(flg, 2.0) >= 1.0; float e0 = t < L * 0.5 ? t : L - t; bool cw = t < L * 0.5 ? mod(flg, 2.0) >= 1.0 : flg >= 2.0;
      if (near) pa = max(pa, seg(dEnd, 5.6, 6.0) * seg(x, 0.12, hw - med - 0.3));
      if (cw) pa = max(pa, seg(e0, 1.2, 4.6) * step(fract(s / 1.1), 0.5) * seg(as, med + 0.1, hw - 0.4));
      if (near && lanes > 1.5) { float a = dEnd - 10.0; float cx = (f - 0.5) * lw; float shaft = seg(a, 0.0, 2.2) * ln(cx, 0.0, 0.14); float hd = seg(a, -1.1, 0.0) * step(abs(cx), (a + 1.1) * 0.36); pa = max(pa, max(shaft, hd) * step(li, lanes - 0.5 - pk) * step(0.0, x)); }
    } else if (kind < -0.5) { float bay = fract(t / 2.7); pa = seg(s, 0.1, 5.0) * ln(bay * 2.7, 1.35, 0.11); paint = vec3(0.78); }
    float patch_ = smoothstep(0.66, 0.68, texture2D(uNoise, floor(wpos.xz / vec2(3.1, 5.7)) * 0.137 + 0.5).a) * smoothstep(0.62, 0.7, n3); diffuseColor.rgb *= 1.0 - patch_ * 0.28;
    vec2 rp = mat2(0.78, 0.62, -0.62, 0.78) * wpos.xz; float gr = dot(texture2D(map, rp * 0.9).rgb, vec3(0.333)); float wh = texture2D(uNoise, rp * 0.13).r * 0.55 + n1 * 0.45; float wear = smoothstep(0.20, 0.62, wh * 0.75 + (gr - 0.12) * 1.1 + 0.10 - dark * 0.16); pa *= mix(0.45, 0.94, wear); diffuseColor.rgb = mix(diffuseColor.rgb, paint * (0.72 + 0.28 * n2), pa); roughnessFactor = mix(roughnessFactor, 0.5, pa * 0.8);
    { // alligator cracking, sealed joints, gutter grates and grime along the kerb
      float px = max(fwidth(wpos.x), fwidth(wpos.z)), nr = clamp(1.4 - px * 30.0, 0.0, 1.0); vec2 q = wpos.xz + (vec2(n1, texture2D(uNoise, wpos.zx * 0.41).b) - 0.5) * 0.5; float zone = smoothstep(0.50, 0.64, texture2D(uNoise, wpos.xz * 0.031 + 0.21).g);
      vec2 cg = q / 0.42, ci = floor(cg), cf = cg - ci; float d1 = 9.0, d2 = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y); vec2 h = fract(sin(vec2(dot(ci + o, vec2(127.1, 311.7)), dot(ci + o, vec2(269.5, 183.3)))) * 43758.5453); float dd = length(o + h - cf); if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd; } float cr = (1.0 - smoothstep(0.015, 0.06, d2 - d1)) * zone * nr; diffuseColor.rgb *= 1.0 - 0.72 * cr; roughnessFactor = mix(roughnessFactor, 0.95, cr);
      float tw = abs(texture2D(uNoise, vec2(t * 0.021, floor(s * 0.4) * 0.37)).r - 0.5) * 5.0; float tar = (1.0 - smoothstep(0.035, 0.05 + px, abs(fract(s * 0.27 + tw * 0.25) - 0.5) / 0.27)) * smoothstep(0.48, 0.56, texture2D(uNoise, vec2(t * 0.013, floor(s * 0.27 + tw * 0.25) * 0.31)).a) * step(0.5, abs(kind)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), tar * 0.88); roughnessFactor = mix(roughnessFactor, 0.28, tar);
      if (kind > 0.5) { float gt = mod(t, 21.0), gs = hw - as; float ing = step(0.10, gs) * step(gs, 0.52) * step(9.6, gt) * step(gt, 10.45); float slot = step(0.45, fract((gt - 9.6) / 0.071)) * step(0.14, gs) * step(gs, 0.48); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.09, 0.085, 0.08), vec3(0.002), mix(0.5, slot, nr)), ing); roughnessFactor = mix(roughnessFactor, 0.5, ing); }
      float gum = smoothstep(0.022 + px, 0.012, length(fract(wpos.xz * 1.3 + n1 * 0.2) - 0.5) / 1.3 - 0.01) * step(0.7, fract(sin(dot(floor(wpos.xz * 1.3 + n1 * 0.2), vec2(12.9, 78.2))) * 43758.5)); diffuseColor.rgb *= 1.0 - gum * 0.35 * nr; }
    float dust = smoothstep(0.9, 0.0, hw - as) * (0.4 + 0.6 * n1) * step(0.1, abs(kind)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.29, 0.22), dust * 0.4);
  }`,
};
const curbHook = { key: 'curb', surface: /* glsl */`{ float al = abs(wnrmC.x) > 0.5 ? wpos.z : wpos.x; if (abs(wnrmC.y) > 0.5) al = vColor.r > 0.79 ? wpos.x : wpos.z; float k = step(fract(al * 0.5), 0.5); float n = texture2D(uNoise, wpos.xz * 1.7 + wpos.y).r; float w = smoothstep(0.24, 0.6, n * 0.7 + texture2D(uNoise, wpos.zx * 0.31).g * 0.4); vec3 p = mix(vec3(0.045), vec3(0.72, 0.70, 0.66), k); diffuseColor.rgb = mix(diffuseColor.rgb * 0.9, p, w * 0.88); roughnessFactor = mix(roughnessFactor, 0.55, w * 0.7); }`, pars: '#define wnrmC normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz)\n' };

export const Hour = { value: 12 };

export function cityMaterials(as: Assets): Record<string, THREE.Material> {
  const M: Record<string, THREE.Material> = {}; const C = (c: number | THREE.Color, k = K) => new THREE.Color(c).multiplyScalar(k);
  const tex = (n: string, set: string, size: number, o: any = {}) => { const { color = 0xffffff, h, u, ...r } = o; const m = as.pbr(set, size, { color: C(color), vertexColors: true, ...r }); m.name = n; if (h) hook(m, h, u); M[n] = m; return m; };
  const flat = (n: string, c: number, rough: number, metal = 0, d: any = {}) => { const m = new THREE.MeshStandardMaterial({ color: C(c), roughness: rough, metalness: metal, vertexColors: true }); m.defines = { ...m.defines, ...d }; m.name = n; M[n] = m; return m; };
  const W = wallHook(), mac = { MACRO: '0.24' };
  tex('road', 'asphalt', 3.2, { h: roadHook, defs: { MACRO: '0.30', PUDDLE: '' }, color: 0x86847f }); tex('pavers', 'pavers', 2.2, { defs: { MACRO: '0.34', PUDDLE: '' }, color: 0xd8d0c4 }); tex('promenade', 'promenade', 2.6, { defs: { MACRO: '0.22', PUDDLE: '' } }); tex('granite', 'granite', 1.6, { defs: { MACRO: '0.2', PUDDLE: '' } });
  tex('curb', 'concrete', 1.5, { h: curbHook, defs: mac }); tex('concrete', 'concrete', 2.4, { h: W, defs: mac }); tex('roof', 'roof', 3, { defs: { MACRO: '0.4', PUDDLE: '' } }); tex('sand', 'sand', 2.6, { defs: { MACRO: '0.3' } }); tex('dirt', 'dirt', 2, { defs: { MACRO: '0.3' } }); tex('grass', 'grass', 2.2, { defs: { MACRO: '0.35' }, color: 0xaab487 }); tex('wetsand', 'wetsand', 2.5, { defs: { MACRO: '0.3' } });
  tex('render', 'render_beige', 2.4, { h: W, defs: mac }); tex('plaster', 'plaster', 2.6, { h: W, defs: mac }); tex('stucco', 'stucco', 2.2, { h: W, defs: mac }); tex('limestone', 'limestone', 2.0, { h: W, defs: mac }); tex('travertine', 'travertine', 1.8, { h: W, defs: { MACRO: '0.16' } }); tex('blocks', 'blocks', 2.0, { h: W, defs: mac }); tex('marblew', 'marble_white', 2.4, { h: W, defs: { MACRO: '0.1' } }); tex('marbleb', 'marble_black', 2.0, { defs: { MACRO: '0.1' } }); tex('shutter', 'shutter', 1.6, { h: W });
  tex('wood', 'walnut', 1.2, {}); tex('oak', 'oak', 1.2, {}); tex('brushed', 'brushed', 0.8, {});
  tex('roshan', 'walnut', 1.0, { color: 0xb08a66, h: { key: 'roshan', surface: `{ vec2 g = abs(normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz).x) > 0.5 ? wpos.zy : wpos.xy; vec2 c = fract(g / 0.09) - 0.5; float a = max(abs(c.x + c.y), abs(c.x - c.y)); float hole = smoothstep(0.30, 0.24, a); float solid = step(0.79, vColor.g) ; hole *= 1.0 - solid; diffuseColor.rgb *= 1.0 - hole * 0.94; roughnessFactor = mix(roughnessFactor, 1.0, hole); }` } });
  flat('metalw', 0xd8d6d0, 0.45, 0.1); flat('metald', 0x24262a, 0.42, 0.5); flat('bronze', 0x5a4632, 0.38, 0.85); flat('alu', 0xb4b7ba, 0.32, 0.95); flat('white', 0xe6e3dc, 0.6); flat('dark', 0x101113, 0.5); flat('rubber', 0x151515, 0.9); flat('red', 0x8e1512, 0.45); flat('yellow', 0xc79a1c, 0.5); flat('green', 0x1d5a38, 0.5); flat('blue', 0x123f78, 0.45); flat('gold', 0xc89b4a, 0.24, 1);
  M.window = windowMaterial(Hour);
  M.glass = glassHook(forward(new THREE.MeshStandardMaterial({ color: 0x1a2422, roughness: 0.03, metalness: 0, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })), 'window'); M.glasst = glassHook(forward(new THREE.MeshStandardMaterial({ color: 0x16201f, roughness: 0.03, metalness: 0, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })), 'window'); M.glass.name = 'glass'; M.glasst.name = 'glasst';
  return M;
}
/** Emissive glow of street furniture, one shared control for the whole city. */
export function glowMat(c: number, u: { value: number }, k: number) { const m = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, vertexColors: true }); m.defines = { ...m.defines, NO_WET: '' }; const col = new THREE.Color(c); return hook(m, { key: 'glow', pars: 'uniform float uGlow; uniform vec3 uGlowC;', surface: 'totalEmissiveRadiance += uGlowC * uGlow * (0.4 + 0.6 * clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0));' }, { uGlow: u, uGlowC: { value: new THREE.Vector3(col.r, col.g, col.b).multiplyScalar(k) } }); }
