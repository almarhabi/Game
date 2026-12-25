import * as THREE from 'three';
import type { Assets } from '../core/assets';
import { forward, hook } from '../render/patch';
import { glassHook } from '../render/glass';

const K = 1.275; // vertex tints are stored at 200/255
/** Weathering for façades: rain streaks, rising splash dirt and sun-bleached tops. */
const wallHook = (extra = '') => ({ key: 'wall' + extra, surface: /* glsl */`{
  vec2 hz = abs(wnrmG.x) > abs(wnrmG.z) ? vec2(wpos.z, wpos.y) : vec2(wpos.x, wpos.y);
  float st = texture2D(uNoise, vec2(hz.x * 0.55, hz.y * 0.028)).r * 0.65 + texture2D(uNoise, vec2(hz.x * 1.9, hz.y * 0.05)).g * 0.35;
  float blot = texture2D(uNoise, hz * 0.06).b; float streak = smoothstep(0.52, 0.86, st) * smoothstep(0.25, 0.75, blot);
  float base = exp(-max(wpos.y - 0.12, 0.0) * 1.7) * (0.35 + 0.65 * texture2D(uNoise, hz * 0.31).a);
  float up = abs(wnrmG.y); float d = clamp(streak * 0.34 + base * 0.5, 0.0, 0.7) * (1.0 - up);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.55, 0.46), d); roughnessFactor = clamp(roughnessFactor + d * 0.15, 0.0, 1.0);
  ${extra}
}`, pars: '#define wnrmG normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz)\n' });

/** Road surface: polished wheel tracks, patches, oil and worn paint, all from road coordinates. */
const roadHook = {
  key: 'road', vertexPars: 'attribute vec4 aA; attribute vec4 aB; varying vec4 vA; varying vec4 vB;', vertex: 'vA = aA; vB = aB;', pars: /* glsl */`varying vec4 vA; varying vec4 vB;
    float ln(float x, float c, float w){ float d = abs(x - c) - w * 0.5; float f = fwidth(x) * 0.8 + 0.002; return 1.0 - smoothstep(-f, f, d); }
    float seg(float x, float a, float b){ float f = fwidth(x) * 0.8 + 0.002; return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x)); }`,
  // vA = (lateral from centre, distance along, length, kind), vB = (half width, lanes per side, median half width, crosswalk flags)
  surface: /* glsl */`{
    float flg = floor(vB.w + 0.5); float s = vA.x, t = vA.y, L = vA.z; float kind = vA.w; float hw = vB.x, lanes = vB.y, med = vB.z; float as = abs(s); float lw = (hw - med - 0.35) / max(lanes, 1.0);
    float n1 = texture2D(uNoise, wpos.xz * 0.43).r, n2 = texture2D(uNoise, wpos.xz * 1.9).g, n3 = texture2D(uNoise, wpos.xz * 0.017).b; vec3 paint = vec3(0.0); float pa = 0.0; float dark = 0.0;
    if (kind > 0.5) {
      float x = as - med; float li = floor(x / lw); float f = fract(x / lw); 
      dark = (exp(-pow((f - 0.27) * 9.0, 2.0)) + exp(-pow((f - 0.73) * 9.0, 2.0))) * step(li, lanes - 0.5) * step(0.0, x); float oil = exp(-pow((f - 0.5) * 8.0, 2.0)) * smoothstep(0.35, 0.75, n1) * step(li, lanes - 0.5);
      float brakeZone = smoothstep(26.0, 6.0, min(t, L - t)); diffuseColor.rgb *= 1.0 - dark * (0.10 + 0.14 * brakeZone) - oil * 0.16; roughnessFactor -= dark * 0.10 + oil * 0.12;
      float inner = seg(t, 6.6, L - 6.6);
      if (lanes > 1.5) for (int k = 1; k < 4; k++) { if (float(k) >= lanes) break; float dash = step(fract(t / 9.0), 0.36); pa = max(pa, ln(x, lw * float(k), 0.13) * dash * inner); }
      paint = vec3(0.80); if (med < 0.05) { float c = max(ln(s, 0.11, 0.11), ln(s, -0.11, 0.11)) * inner; if (c > pa) { pa = c; paint = vec3(0.80, 0.56, 0.10); } }
      float edge = ln(as, hw - 0.32, 0.12) * inner; pa = max(pa, edge);
      // stop line on the approach side, zebra crossing beyond it (traffic keeps right)
      float dEnd = s > 0.0 ? L - t : t; bool near = s > 0.0 ? flg >= 2.0 : mod(flg, 2.0) >= 1.0; float e0 = t < L * 0.5 ? t : L - t; bool cw = t < L * 0.5 ? mod(flg, 2.0) >= 1.0 : flg >= 2.0;
      if (near) pa = max(pa, seg(dEnd, 5.6, 6.0) * seg(x, 0.12, hw - med - 0.3));
      if (cw) pa = max(pa, seg(e0, 1.2, 4.6) * step(fract(s / 1.1), 0.5) * seg(as, med + 0.1, hw - 0.4));
      if (near && lanes > 1.5) { float a = dEnd - 10.0; float cx = (f - 0.5) * lw; float shaft = seg(a, 0.0, 2.2) * ln(cx, 0.0, 0.14); float hd = seg(a, -1.1, 0.0) * step(abs(cx), (a + 1.1) * 0.36); pa = max(pa, max(shaft, hd) * step(li, lanes - 0.5) * step(0.0, x)); }
    } else if (kind < -0.5) { float bay = fract(t / 2.7); pa = seg(s, 0.1, 5.0) * ln(bay * 2.7, 1.35, 0.11); paint = vec3(0.78); }
    float patch_ = smoothstep(0.66, 0.68, texture2D(uNoise, floor(wpos.xz / vec2(3.1, 5.7)) * 0.137 + 0.5).a) * smoothstep(0.62, 0.7, n3); diffuseColor.rgb *= 1.0 - patch_ * 0.28;
    vec2 rp = mat2(0.78, 0.62, -0.62, 0.78) * wpos.xz; float gr = dot(texture2D(map, rp * 0.9).rgb, vec3(0.333)); float wh = texture2D(uNoise, rp * 0.13).r * 0.55 + n1 * 0.45; float wear = smoothstep(0.20, 0.62, wh * 0.75 + (gr - 0.12) * 1.1 + 0.10 - dark * 0.16); pa *= mix(0.45, 0.94, wear); diffuseColor.rgb = mix(diffuseColor.rgb, paint * (0.72 + 0.28 * n2), pa); roughnessFactor = mix(roughnessFactor, 0.5, pa * 0.8);
    float dust = smoothstep(0.9, 0.0, hw - as) * (0.4 + 0.6 * n1) * step(0.1, abs(kind)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.29, 0.22), dust * 0.4);
  }`,
};
const curbHook = { key: 'curb', surface: /* glsl */`{ float al = abs(wnrmC.x) > 0.5 ? wpos.z : wpos.x; if (abs(wnrmC.y) > 0.5) al = vColor.r > 0.79 ? wpos.x : wpos.z; float k = step(fract(al * 0.5), 0.5); float n = texture2D(uNoise, wpos.xz * 1.7 + wpos.y).r; float w = smoothstep(0.24, 0.6, n * 0.7 + texture2D(uNoise, wpos.zx * 0.31).g * 0.4); vec3 p = mix(vec3(0.045), vec3(0.72, 0.70, 0.66), k); diffuseColor.rgb = mix(diffuseColor.rgb * 0.9, p, w * 0.88); roughnessFactor = mix(roughnessFactor, 0.55, w * 0.7); }`, pars: '#define wnrmC normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz)\n' };

/** Windows are single quads whose rooms are ray-traced behind the glass (interior mapping): curtains, furniture, lamps at night. */
const windowHook = {
  key: 'window', vertexPars: 'attribute vec4 aA; attribute vec4 aB; varying vec4 vA; varying vec4 vB;', vertex: 'vA = aA; vB = aB;',
  pars: /* glsl */`varying vec4 vA; varying vec4 vB; uniform float uHour; vec3 h3(float n){ return fract(sin(vec3(n, n + 1.7, n + 3.1)) * vec3(43758.5453, 22578.145, 19642.349)); }
    float bx(vec2 p, vec2 c, vec2 h){ vec2 d = abs(p - c) - h; return step(max(d.x, d.y), 0.0); }`,
  // vA = (x, y inside the pane in metres, pane width, pane height), vB = (seed, kind, depth, tint)
  surface: /* glsl */`{
    vec3 Nw = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz); vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), Nw)); vec3 rdw = normalize(wpos - cameraPosition); vec3 d = vec3(dot(rdw, T), rdw.y, -dot(rdw, Nw)); d.z = max(d.z, 1e-3);
    float kind = vB.y; vec3 h = h3(vB.x), h2 = h3(vB.x + 9.3); float W = vA.z, H = vA.w; vec3 p = vec3(vA.xy, 0.0);
    vec3 lo = vec3(-0.7 - h.x * 0.8, kind == 1.0 ? -0.1 : kind == 2.0 ? -0.25 : -0.95, 0.0), hi = vec3(W + 0.6 + h.y, H + (kind == 1.0 ? 0.5 : 0.45), vB.z);
    vec3 inv = 1.0 / d; vec3 tm = max((lo - p) * inv, (hi - p) * inv); float t = min(tm.x, min(tm.y, tm.z)); vec3 q = p + d * t; vec3 rc = (q - lo) / (hi - lo);
    vec3 wallc = mix(vec3(0.74, 0.68, 0.58), mix(vec3(0.62, 0.66, 0.66), vec3(0.80, 0.77, 0.72), h.z), h.x); vec3 col; float fl = 0.0;
    if (t == tm.z) { col = wallc; if (kind == 0.0) { col = mix(col, vec3(0.20, 0.13, 0.08), bx(rc.xy, vec2(0.72 - h2.x * 0.5, 0.36), vec2(0.13, 0.36))); float art = bx(rc.xy, vec2(0.25 + h2.x * 0.4, 0.62), vec2(0.12, 0.10)); col = mix(col, mix(vec3(0.5, 0.36, 0.2), h2 * 0.6, 0.6), art); float sofa = bx(rc.xy, vec2(0.4 + h2.y * 0.2, 0.12), vec2(0.28, 0.13)); col = mix(col, mix(vec3(0.24, 0.2, 0.17), h2.zxy * 0.5, 0.4), sofa); } }
    else if (t == tm.y) { fl = d.y < 0.0 ? 1.0 : 0.0; col = fl > 0.5 ? mix(vec3(0.42, 0.36, 0.30), vec3(0.24, 0.15, 0.09), step(0.5, h2.z)) : vec3(0.84); if (fl > 0.5 && kind == 0.0) col = mix(col, mix(vec3(0.35, 0.08, 0.07), vec3(0.4, 0.33, 0.25), h2.x), bx(rc.xz, vec2(0.5), vec2(0.3))); }
    else col = wallc * 0.92;
    if (kind == 1.0) { // shop: shelves full of goods along the walls
      vec2 g = t == tm.z ? vec2(q.x, q.y) : vec2(q.z, q.y); if (fl < 0.5 && t != tm.y && q.y < 2.25) { vec2 c = floor(g / vec2(0.105, 0.36)); vec3 pc = h3(dot(c, vec2(12.7, 71.3)) + vB.x); vec3 pr = h3(floor(c.x / 7.0) * 3.3 + c.y * 17.0 + vB.x); vec2 f = fract(g / vec2(0.105, 0.36)); float shelf = step(f.y, 0.09); float item = step(f.y, 0.55 + 0.35 * pr.y) * step(0.08, f.x); col = mix(vec3(0.10), mix(vec3(dot(pr, vec3(0.33))), mix(pr, pc, 0.18), 0.5) * 0.6 + 0.05, item); col = mix(col, vec3(0.62), shelf); } else if (fl > 0.5) col = vec3(0.60, 0.58, 0.54);
      // gondola in the middle
      float tz = (vB.z * 0.42 - p.z) * inv.z; vec3 g2 = p + d * tz; if (tz > 0.0 && tz < t && g2.y < 1.35 && g2.x > lo.x + 0.9 && g2.x < hi.x - 0.9) { vec2 c = floor(g2.xy / vec2(0.12, 0.34)); vec3 pr = h3(floor(c.x / 5.0) * 5.3 + c.y * 11.0 + vB.x * 1.3); vec2 f = fract(g2.xy / vec2(0.12, 0.34)); col = mix(vec3(0.09), mix(vec3(dot(pr, vec3(0.33))), pr, 0.5) * 0.6 + 0.05, step(f.y, 0.75) * step(0.1, f.x)); col = mix(col, vec3(0.7), step(f.y, 0.08)); q = g2; t = tz; } }
    if (kind == 2.0) { float cel = fl < 0.5 && t == tm.y ? 1.0 : 0.0; col = mix(vec3(0.5, 0.5, 0.49) * (0.8 + 0.4 * h.x), vec3(0.85), cel); }
    if (kind == 1.0) { float fd = smoothstep(24.0, 80.0, length(vViewPosition)); if (t != tm.y || q.y < 1.4) col = mix(col, vec3(0.30, 0.27, 0.24), fd * 0.8); } float lampOn; float hr = uHour; float ev = kind == 1.0 ? step(7.5, hr) * step(hr, 24.0) + step(hr, 1.0) : kind == 2.0 ? (h.z > (hr > 17.0 && hr < 22.0 ? 0.72 : 0.9) ? 1.0 : 0.0) * uNight : step(1.0 - mix(0.12, 0.62, smoothstep(17.0, 19.5, hr) * (1.0 - smoothstep(22.8, 24.0, hr) * 0.75)), h.z) * max(uNight, 0.0);
    lampOn = clamp(ev, 0.0, 1.0); vec3 lc = kind == 1.0 ? vec3(1.0, 0.96, 0.88) : mix(vec3(1.0, 0.72, 0.42), vec3(0.92, 0.95, 1.0), step(0.68, h2.y)); vec3 lp = vec3((lo.x + hi.x) * 0.5, hi.y - 0.25, vB.z * 0.5); vec3 lv = lp - q; float il = 1.0 / (1.0 + dot(lv, lv) * 0.42);
    float bright = kind == 1.0 ? 0.055 : 0.035 + 0.05 * h2.x; vec3 E = lc * il * bright * lampOn; if (kind == 1.0) E += lc * 0.012 * lampOn;
    if (t == tm.y && fl < 0.5) { float g = kind == 0.0 ? length(q.xz - lp.xz) - 0.16 : max(abs(fract(q.x / 1.6) - 0.5) * 1.6 - 0.32, abs(fract(q.z / 2.0) - 0.5) * 2.0 - 0.3); E += lc * step(g, 0.0) * lampOn * (kind == 1.0 ? 0.32 : 0.3); }
    E += uSkyAmb * 0.11 * exp(-q.z * 0.55) * (fl > 0.5 ? 1.3 : 0.8); vec3 L = col * E;
    // curtains / blinds just behind the pane
    vec3 dif = vec3(0.012); if (kind == 0.0) { float op = h2.z < 0.22 ? 1.0 : h2.z < 0.62 ? 0.42 : 0.12; vec2 c = p.xy + d.xy * inv.z * 0.10; float e = min(c.x, W - c.x) / (W * 0.5); float cov = step(e, op + 0.012 * sin(c.y * 3.0 + h.x * 9.0)); float fold = 0.72 + 0.28 * sin(c.x * 46.0 + sin(c.y * 1.3) * 0.7 + h.y * 6.0); vec3 cc = mix(vec3(0.74, 0.69, 0.60), mix(vec3(0.42, 0.30, 0.22), vec3(0.55, 0.57, 0.55), h.y), step(0.5, h2.x)); if (cov > 0.5) { L = cc * fold * (E * 0.18 + lc * bright * 0.16 * lampOn); dif = cc * fold * 0.5; } }
    if (kind == 2.0 && h2.x > 0.45) { float dn = H * (0.2 + 0.6 * h2.y); if (p.y > H - dn) { float s = fract(p.y * 18.0); L = mix(L, vec3(0.6) * E * 0.5, 0.75 * step(0.25, s)); dif = vec3(0.30) * step(0.25, s); } }
    float tintv = vB.w; vec3 tc = mix(vec3(0.90, 0.95, 0.93), vec3(0.32, 0.40, 0.43), tintv); totalEmissiveRadiance += L * tc; diffuseColor.rgb = dif * tc; metalnessFactor = 0.0; float gd = texture2D(uNoise, (abs(Nw.x) > 0.5 ? wpos.zy : wpos.xy) * 0.7).r; roughnessFactor = 0.02 + 0.05 * gd * gd; diffuseColor.rgb += vec3(0.05, 0.045, 0.038) * smoothstep(0.4, 0.9, gd);
    normal = normalize(normal + (viewMatrix * vec4((texture2D(uNoise, wpos.xy * 0.11 + wpos.z * 0.07).rgb - 0.5) * 0.012, 0.0)).xyz);
  }`,
};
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
  const win = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0 }); win.defines = { ...win.defines, NO_WET: '' }; hook(win, windowHook, { uHour: Hour }); win.name = 'window'; M.window = win;
  M.glass = glassHook(forward(new THREE.MeshStandardMaterial({ color: 0x1a2422, roughness: 0.03, metalness: 0, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })), 'window'); M.glasst = glassHook(forward(new THREE.MeshStandardMaterial({ color: 0x16201f, roughness: 0.03, metalness: 0, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })), 'window'); M.glass.name = 'glass'; M.glasst.name = 'glasst';
  return M;
}
/** Emissive glow of street furniture, one shared control for the whole city. */
export function glowMat(c: number, u: { value: number }, k: number) { const m = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, vertexColors: true }); m.defines = { ...m.defines, NO_WET: '' }; const col = new THREE.Color(c); return hook(m, { key: 'glow', pars: 'uniform float uGlow; uniform vec3 uGlowC;', surface: 'totalEmissiveRadiance += uGlowC * uGlow * (0.4 + 0.6 * clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0));' }, { uGlow: u, uGlowC: { value: new THREE.Vector3(col.r, col.g, col.b).multiplyScalar(k) } }); }
