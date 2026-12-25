import * as THREE from 'three';
import { FLAG_VEHICLE, forward, hook } from '../render/patch';
import type { Assets } from '../core/assets';
import { glassHook } from '../render/glass';
import { carAtlas } from '../sim/carkit';

export const PAINTS: { name: string; c: number; m: number; r: number }[] = [
  { name: 'Pearl white', c: 0xe4e2db, m: 0.0, r: 0.42 }, { name: 'Desert silver', c: 0xa3a19b, m: 0.75, r: 0.36 }, { name: 'Obsidian', c: 0x0a0b0d, m: 0.35, r: 0.4 }, { name: 'Graphite', c: 0x33363a, m: 0.7, r: 0.38 },
  { name: 'Red Sea blue', c: 0x0c2a55, m: 0.55, r: 0.38 }, { name: 'Garnet', c: 0x5c0a10, m: 0.5, r: 0.38 }, { name: 'Champagne', c: 0x9c8a6b, m: 0.65, r: 0.38 }, { name: 'Palm green', c: 0x12382b, m: 0.5, r: 0.38 },
];
/** Livery colours seen in the streets: far bolder than what the showroom sells. */
export const STREET_PAINT = [0xd6b10a, 0x8c0f16, 0x0b0c0f, 0x0b0c0f, 0x2a2d32, 0x2a2d32, 0x0c5b63, 0xb8430c, 0x3b1a63, 0x3d4a2c, 0xd9d7cf, 0x8f9294, 0x17324f, 0x6b2a12, 0xa8a08c, 0xc2185b, 0x101a2c, 0x5f6468];
export const ACCENT = `vec3 accent(float y){ float i = floor(y * 8.0); return i < 1.0 ? vec3(0.03, 0.72, 1.0) : i < 2.0 ? vec3(1.0, 0.06, 0.36) : i < 3.0 ? vec3(1.0, 0.48, 0.04) : i < 4.0 ? vec3(0.50, 0.12, 1.0) : i < 5.0 ? vec3(0.06, 1.0, 0.50) : i < 6.0 ? vec3(1.0, 0.92, 0.75) : vec3(0.0); }`;
/** Metallic flakes under the clearcoat, liveries, road film, scratches, rust and rain beading on wax. vS = (fittings, accent, livery, wear); a car without it is a clean one-colour car. */
const paintHook = {
  key: 'paint2', vertexPars: 'attribute vec4 aS; varying vec4 vS; varying vec3 vObj; varying vec3 vObjN;', vertex: 'vObj = position; vObjN = normal; vS = aS;', pars: `varying vec4 vS; varying vec3 vObj; varying vec3 vObjN; uniform float uDirt; uniform sampler2D tAt;
    vec2 dh(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
    vec3 beadsP(vec2 p, float s, float dens){ vec2 q = p * s, c = floor(q), f = fract(q) - 0.5; vec2 h = dh(c); float r = (0.14 + 0.28 * h.y) * step(h.x, dens); vec2 d = f - (h - 0.5) * 0.4; float l = length(d); float k = 1.0 - smoothstep(r * 0.8, r, l); return vec3(d / max(r, 0.02) * k, k); }
    ${ACCENT}`,
  surface: /* glsl */`{
    vec3 fp = vObj * 900.0; vec3 h = fract(sin(vec3(dot(floor(fp), vec3(12.99, 78.2, 37.7)), dot(floor(fp), vec3(39.3, 11.1, 83.2)), dot(floor(fp), vec3(73.1, 52.2, 9.15)))) * 43758.5) - 0.5;
    float dist = length(vViewPosition), near = exp(-dist * 0.35), px = max(fwidth(vObj.y), fwidth(vObj.z)); float side = smoothstep(0.55, 0.7, abs(vObjN.x)), upf = smoothstep(0.5, 0.8, vObjN.y);
    float n = texture2D(uNoise, vObj.xz * 0.9 + vObj.y * 0.7 + vS.w).r * 0.6 + texture2D(uNoise, vObj.zy * 2.7 + vS.w).g * 0.4;
    float coatCut = 0.0;
    if (vS.x > 0.0) { // street cars: livery by number
      float lv = floor(vS.z * 10.0), w = vS.w; metalnessFactor = mix(0.05, 0.75, step(0.45, fract(w * 7.7))); vec3 ac = accent(vS.y); vec3 c2 = lv < 5.0 ? vec3(0.018, 0.019, 0.022) : mix(vec3(0.55, 0.53, 0.48), ac * 0.5 + 0.02, step(0.5, fract(w * 3.1))); vec3 base = diffuseColor.rgb; float e = px * 0.8 + 0.001; float m = 0.0, line = 0.0;
      if (lv < 1.0) { float y = 0.60 + 0.045 * smoothstep(-1.4, 1.6, vObj.z); m = 1.0 - smoothstep(y - e, y + e, vObj.y); line = 1.0 - smoothstep(0.006, 0.006 + e, abs(vObj.y - y - 0.022)); }
      else if (lv < 2.0) { m = upf * step(abs(abs(vObj.x) - 0.24), 0.13); line = upf * (1.0 - smoothstep(0.008, 0.008 + e, abs(abs(vObj.x) - 0.40))); }
      else if (lv < 3.0) { float q = vObj.z * 0.82 + vObj.y * 1.1; m = side * step(0.10, q) * step(q, 0.62); line = side * (step(0.66, q) * step(q, 0.71) + step(0.75, q) * step(q, 0.77)); }
      else if (lv < 4.0) { vec3 g = floor(vObj * vec3(9.0, 13.0, 9.0)); float a = fract(sin(dot(floor(g * 0.5), vec3(12.9, 78.2, 37.7)) + w * 40.0) * 43758.5), b = fract(sin(dot(g, vec3(39.3, 11.1, 83.2))) * 43758.5); m = step(0.62, a * 0.65 + b * 0.35); base = mix(base, base * 0.45, step(0.5, fract(a * 5.0 + b * 0.4))); coatCut = 0.6; }
      else if (lv < 5.0) { m = step(0.98, vObj.y); }
      else if (lv < 6.0) { vec2 k = floor(vec2(vObj.z, vObj.y - 0.74) / 0.055); float band = side * step(0.0, vObj.y - 0.74) * step(vObj.y - 0.74, 0.11); m = band * mod(k.x + k.y, 2.0); c2 = vec3(0.012); line = side * (1.0 - smoothstep(0.004, 0.004 + e, abs(vObj.y - 0.735))) ; ac = vec3(0.05); }
      else if (lv < 7.0) { float d = side * step(-0.62, vObj.z) * step(vObj.z, 0.42) * step(vObj.x * sign(w - 0.5), 0.0); m = d; c2 = mix(vec3(0.20, 0.205, 0.21), vec3(0.30, 0.08, 0.05), step(0.5, fract(w * 9.0))); float hood = upf * step(vObj.z, -1.05); m = max(m, hood * step(0.5, fract(w * 5.0))); coatCut = m * 0.8; }
      diffuseColor.rgb = mix(base, c2, m); diffuseColor.rgb = mix(diffuseColor.rgb, ac * 0.55 + 0.03, clamp(line, 0.0, 1.0)); metalnessFactor *= 1.0 - m * 0.7; roughnessFactor = mix(roughnessFactor, 0.55, m * 0.7);
      if (side > 0.5 && fract(w * 17.0) > 0.45) { vec2 d = vec2(vObj.z * -sign(vObj.x), vObj.y); vec2 q = (d - vec2(0.18 * -sign(vObj.x), 0.62)) / vec2(0.62, 0.31) + 0.5; q.y -= 0.22; if (q.x > 0.01 && q.x < 0.99 && q.y > 0.01 && q.y < 0.99) { float id = lv >= 5.0 && lv < 6.0 ? 0.0 : 2.0 + floor(fract(w * 23.0) * 5.99); vec2 tl = vec2(mod(id, 4.0), 1.0 - floor(id / 4.0)) * vec2(0.25, 0.125) + vec2(0.0, 0.25); float t = texture2D(tAt, tl + q * vec2(0.25, 0.125)).r; vec3 ink = dot(diffuseColor.rgb, vec3(0.33)) > 0.12 ? vec3(0.012) : mix(vec3(0.75, 0.73, 0.68), ac * 0.8 + 0.1, step(0.6, fract(w * 31.0))); t *= 0.72 + 0.28 * smoothstep(0.35, 0.5, n); diffuseColor.rgb = mix(diffuseColor.rgb, ink, t); metalnessFactor *= 1.0 - t; } }
      // knocks and age: chipped edges, long scratches, rust working up from the sills
      float n5 = texture2D(uNoise, vObj.zy * vec2(1.3, 9.0) + vObj.x + w).b, n6 = texture2D(uNoise, vObj.zy * 7.0 + vObj.x * 5.0 + w).a; float sc = (1.0 - smoothstep(0.004, 0.016, abs(n5 - 0.5))) * step(0.60, texture2D(uNoise, vObj.zy * 0.8 + w).r) * smoothstep(0.25, 0.8, w) * near * 2.0; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.42, 0.43), clamp(sc, 0.0, 0.7)); float ru = smoothstep(0.62, 0.72, n6 * 0.6 + n * 0.4 + (0.42 - vObj.y) * 0.5) * smoothstep(0.70, 1.0, w); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.10, 0.035, 0.012), vec3(0.24, 0.09, 0.03), n5), ru); metalnessFactor *= 1.0 - ru; roughnessFactor = mix(roughnessFactor, 0.9, ru); coatCut = max(coatCut, ru); }
    { float fl = clamp(1.35 - px * 1100.0, 0.0, 1.0); normal = normalize(normal + h * 0.20 * near * fl * metalnessFactor); roughnessFactor = clamp(roughnessFactor + (1.0 - fl) * 0.05 * metalnessFactor, 0.0, 1.0); } // single flakes only while a pixel can hold one; beyond that they widen the highlight
    // road film: thick on the sills, fanned out behind the wheels, washed into runs by the rain
    float k = uDirt * (vS.x > 0.0 ? 0.55 + vS.w * 0.9 : 1.0); float run = texture2D(uNoise, vec2(vObj.z * 3.1 + vObj.x, vObj.y * 0.22)).b; float d = clamp((0.62 - vObj.y) * 1.3 + (n - 0.55) * 0.9 + (run - 0.5) * 0.5 * side, 0.0, 1.0) * k; d = max(d, k * 0.14 * n); d = clamp(d, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.36, 0.29, 0.21), vec3(0.09, 0.08, 0.075), uWet * 0.7), d * 0.75); metalnessFactor *= 1.0 - d * 0.8; roughnessFactor = mix(roughnessFactor, mix(0.85, 0.5, uWet), d); roughnessFactor = max(roughnessFactor, coatCut * 0.6);
    // water stands in beads on the panels
    if (uWet > 0.05 && dist < 16.0) { vec2 bp = side > 0.5 ? vObj.zy : abs(vObjN.y) > 0.5 ? vObj.xz : vObj.xy; float f = clamp(1.7 - px * 560.0, 0.0, 1.0), f2 = clamp(1.6 - px * 290.0, 0.0, 1.0); roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.17), uWet * (1.0 - f2) * 0.7); vec3 b = beadsP(bp, 64.0, 0.75) * f + beadsP(bp + 5.1, 31.0, 0.35 + 0.2 * upf) * f2; f = f2; if (side > 0.5) { vec2 q = vec2(bp.x * 22.0, bp.y * 3.2 + uTime * 0.10 * (0.4 + dh(vec2(floor(bp.x * 22.0), 2.0)).x)); vec2 c = floor(q), g = fract(q) - 0.5; vec2 hh = dh(c + 3.0); float xx = g.x - (hh.x - 0.5) * 0.5 - 0.08 * sin(q.y * 6.0 + hh.x * 9.0); float tr = (1.0 - smoothstep(0.03, 0.08, abs(xx))) * step(hh.y, 0.4) * smoothstep(-0.45, 0.4, g.y); b = mix(b, vec3(xx * 9.0, 0.0, 1.0) * tr, tr); } b *= f * uWet; normal = normalize(normal + vec3(b.xy * 0.36, 0.0)); roughnessFactor = mix(roughnessFactor, 0.10, clamp(b.z, 0.0, 1.0) * 0.8); diffuseColor.rgb *= 1.0 - 0.25 * clamp(b.z, 0.0, 1.0); }
  }`,
};
/** Side glass of the cars in the street: the cabin behind it is traced in the shader, with seats, dash, screens and whoever is driving. */
export const cabinHook = (cab0: THREE.Vector4, cab1: THREE.Vector4) => ({ hook: {
  key: 'cabin2', vertexPars: 'attribute vec4 aS; attribute vec4 aL; varying vec4 vS; varying vec4 vL; varying vec3 vObj; varying vec3 vObjN; varying vec3 vCam;', vertex: 'vObj = position; vObjN = normal; vS = aS; vL = aL; { mat4 im = modelMatrix;\n#ifdef USE_INSTANCING\nim = modelMatrix * instanceMatrix;\n#endif\nvCam = (inverse(im) * vec4(cameraPosition, 1.0)).xyz; }',
  pars: `varying vec4 vS; varying vec4 vL; varying vec3 vObj; varying vec3 vObjN; varying vec3 vCam; uniform vec4 uCab0, uCab1; ${ACCENT}
    vec2 dh(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
    vec3 beadsP(vec2 p, float s, float dens){ vec2 q = p * s, c = floor(q), f = fract(q) - 0.5; vec2 h = dh(c); float r = (0.14 + 0.28 * h.y) * step(h.x, dens); vec2 d = f - (h - 0.5) * 0.4; float l = length(d); float k = 1.0 - smoothstep(r * 0.8, r, l); return vec3(d / max(r, 0.02) * k, k); }
    bool hB(vec3 o, vec3 inv, vec3 a, vec3 b, inout float t, inout vec3 n){ vec3 u = (a - o) * inv, v = (b - o) * inv; vec3 lo = min(u, v), hi = max(u, v); float tn = max(lo.x, max(lo.y, lo.z)), tf = min(hi.x, min(hi.y, hi.z)); if (tn >= tf || tn <= 0.0 || tn >= t) return false; t = tn; n = lo.x >= lo.y && lo.x >= lo.z ? vec3(-sign(inv.x), 0.0, 0.0) : lo.y >= lo.z ? vec3(0.0, -sign(inv.y), 0.0) : vec3(0.0, 0.0, -sign(inv.z)); return true; }
    bool hE(vec3 o, vec3 d, vec3 c, vec3 r, inout float t, inout vec3 n){ vec3 p = (o - c) / r, q = d / r; float a = dot(q, q), b = dot(p, q), k = dot(p, p) - 1.0, D = b * b - a * k; if (D < 0.0) return false; float s = (-b - sqrt(D)) / a; if (s <= 0.0 || s >= t) return false; t = s; n = normalize((p + q * s) / r); return true; }`,
  surface: /* glsl */`{
    float dist = length(vViewPosition); vec3 b = vec3(0.0); if (uWet > 0.05 && dist < 14.0) { vec2 bp = abs(vObjN.x) > 0.6 ? vObj.zy : vObj.xz; float px = max(fwidth(bp.x), fwidth(bp.y)); b = (beadsP(bp, 70.0, 0.7) * clamp(1.7 - px * 600.0, 0.0, 1.0) + beadsP(bp + 2.2, 34.0, 0.4) * clamp(1.6 - px * 300.0, 0.0, 1.0)) * uWet; }
    if (dist < 48.0) { vec3 d = normalize(vObj - vCam); d.xy += b.xy * 0.35; d = normalize(d); d += step(abs(d), vec3(1e-4)) * 2e-4; vec3 inv = 1.0 / d, p = vObj + d * 0.004; float hw = uCab0.x * 0.94, y0 = uCab0.y, y1 = uCab0.z, zf = uCab0.w, zr = uCab1.x, s1 = uCab1.y, s2 = uCab1.z, fl = uCab1.w; vec3 lo = vec3(-hw, fl, zf - 0.1), hi = vec3(hw, y1, zr + 0.1);
      vec3 tm = max((lo - p) * inv, (hi - p) * inv); float t = min(tm.x, min(tm.y, tm.z)); vec3 q = p + d * t; vec3 n = t == tm.x ? vec3(-sign(d.x), 0.0, 0.0) : t == tm.y ? vec3(0.0, -sign(d.y), 0.0) : vec3(0.0, 0.0, -sign(d.z)); vec3 ac = accent(vS.y); if (dot(ac, vec3(1.0)) < 0.01) ac = vec3(0.10, 0.45, 0.9); vec3 trim = mix(vec3(0.05), mix(vec3(0.16, 0.10, 0.07), vec3(0.22, 0.21, 0.19), step(0.5, fract(vS.w * 11.0))), step(0.35, fract(vS.w * 5.3))); vec3 col = trim * 0.7, emi = vec3(0.0); float open = 0.0;
      if (abs(n.y) > 0.5) col = n.y > 0.0 ? vec3(0.02) : trim * 1.4 + 0.02; else if (q.y > y0 + 0.02) { open = 1.0; // the window on the far side: blurred city lights
float az = atan(d.x, d.z); vec3 far_ = mix(vec3(1.0, 0.52, 0.28), vec3(0.32, 0.55, 1.0), 0.5 + 0.5 * sin(az * 3.0 + vS.w * 17.0)); emi = uSkyAmb * 0.06 + far_ * (0.004 + 0.012 * exp(-pow((d.y - 0.02) * 6.0, 2.0)) * (0.5 + 0.5 * sin(az * 9.0 + vS.w * 40.0))) * uNight; } else if (abs(n.x) > 0.5) { emi = ac * 0.05 * exp(-abs(q.y - y0 + 0.07) * 90.0) * uNight; col = mix(trim, vec3(0.02), step(0.09, abs(q.y - y0 + 0.16))); }
      vec3 nn; int obj = 0; float tw = t;
      if (hB(p, inv, vec3(-hw, fl, zf - 0.2), vec3(hw, y0 + 0.01, zf + 0.42), t, nn)) { obj = 1; n = nn; vec3 s = p + d * t; col = vec3(0.028); if (nn.z > 0.5) { float c1 = step(abs(s.x + 0.36), 0.17) * step(abs(s.y - y0 + 0.10), 0.055), c2 = step(abs(s.x), 0.13) * step(abs(s.y - y0 + 0.13), 0.075); float g = 0.45 + 0.55 * step(0.45, dh(floor(s.xy * vec2(60.0, 90.0))).x); emi = (c1 * vec3(0.25, 0.75, 1.0) + c2 * mix(ac, vec3(0.7, 0.85, 1.0), 0.4)) * g * 0.22; } emi += ac * 0.10 * exp(-abs(s.y - y0 + 0.035) * 120.0) * step(0.5, nn.z); }
      for (int i = 0; i < 2; i++) { float x = i == 0 ? -0.36 : 0.36; if (hB(p, inv, vec3(x - 0.235, fl + 0.2, s1), vec3(x + 0.235, y0 + 0.20, s1 + 0.13), t, nn)) { obj = 2; n = nn; vec3 s = p + d * t; col = trim * (0.8 + 0.35 * step(0.02, abs(fract((s.x - x) / 0.09) - 0.5))) * (0.55 + 0.45 * smoothstep(0.235, 0.17, abs(s.x - x))); } if (hB(p, inv, vec3(x - 0.12, y0 + 0.23, s1 + 0.03), vec3(x + 0.12, min(y0 + 0.40, y1 - 0.06), s1 + 0.12), t, nn)) { obj = 2; n = nn; col = trim * 0.9; } }
      if (hB(p, inv, vec3(-hw + 0.08, fl, s2), vec3(hw - 0.08, y0 + 0.12, s2 + 0.18), t, nn)) { obj = 2; n = nn; col = trim * 0.8; }
      { float tz = (zf + 0.60 - p.z) * inv.z; if (tz > 0.0 && tz < t) { vec2 s = (p + d * tz).xy - vec2(-0.36, y0 - 0.02); float l = length(s); if (abs(l - 0.165) < 0.014 || (l < 0.16 && abs(s.y) < 0.018) || l < 0.05) { t = tz; obj = 1; n = vec3(0.0, 0.0, -sign(d.z)); col = vec3(0.02); emi = vec3(0.0); } } }
      float ppl = vL.w < 0.5 ? 1.0 : 0.0; for (int i = 0; i < 2; i++) { if (i == 1 && fract(vS.w * 29.0) < 0.6) break; if (ppl < 0.5) break; float x = i == 0 ? -0.36 : 0.36, hs = fract(vS.w * 41.0 + float(i) * 0.37); vec3 cl = hs < 0.4 ? vec3(0.55, 0.53, 0.49) : hs < 0.7 ? vec3(0.03) : vec3(0.10, 0.14, 0.22); float hY = min(y0 + 0.30, y1 - 0.15);
        if (hE(p, d, vec3(x, y0 - 0.06, s1 - 0.10), vec3(0.225, 0.27, 0.14), t, nn)) { obj = 3; n = nn; col = cl; emi = vec3(0.0); } if (hE(p, d, vec3(x, hY, s1 - 0.11), vec3(0.078, 0.112, 0.098), t, nn)) { obj = 3; n = nn; col = vec3(0.27, 0.16, 0.10); emi = vec3(0.0); } if (hE(p, d, vec3(x, hY + 0.035, s1 - 0.085), vec3(0.096, 0.098, 0.105), t, nn)) { obj = 3; n = nn; col = hs < 0.25 ? vec3(0.50, 0.12, 0.10) : hs < 0.4 ? vec3(0.6) : vec3(0.02); emi = vec3(0.0); } if (i == 0) for (int k = 0; k < 2; k++) if (hE(p, d, vec3(x + (k == 0 ? -0.19 : 0.19), y0 - 0.05, zf + 0.60 + (s1 - 0.1 - zf - 0.60) * 0.45), vec3(0.05, 0.055, (s1 - 0.1 - zf - 0.60) * 0.55), t, nn)) { obj = 3; n = nn; col = cl; emi = vec3(0.0); } }
      q = p + d * t; vec3 E = uSkyAmb * 0.05 + ac * uNight * 0.012 / (0.35 + q.y + y1 - 2.0 * y0 + 0.5) + vec3(0.25, 0.7, 1.0) * uNight * ppl * 0.012 * max(0.0, -n.z * 0.7 + 0.3) / (0.4 + max(0.0, q.z - zf - 0.4)); vec3 L = open > 0.5 && obj == 0 ? emi : col * E + emi * mix(0.35, 1.0, ppl) * mix(1.0, 0.12, step(0.5, vL.w) * step(0.4, vS.w)); totalEmissiveRadiance += L * 0.62; diffuseColor.rgb = (open > 0.5 && obj == 0 ? vec3(0.004) : col * 0.20) + 0.002; }
    normal = normalize(normal + vec3(b.xy * 0.45, 0.0)); }`,
}, u: { uCab0: { value: cab0 }, uCab1: { value: cab1 } } });
export interface CarLights { head: { value: number }; tail: { value: number }; brake: { value: number }; indL: { value: number }; indR: { value: number }; reverse: { value: number } }
export const newLights = (): CarLights => ({ head: { value: 0 }, tail: { value: 0 }, brake: { value: 0 }, indL: { value: 0 }, indR: { value: 0 }, reverse: { value: 0 } });
/** emissive follows the lights of this vehicle; left/right is told apart by object-space x, brake segments sit higher */
const lampHook = (kind: 'head' | 'tail' | 'ind') => ({
  key: 'lamp' + kind, vertexPars: 'varying vec3 vObj;', vertex: 'vObj = position;', pars: 'varying vec3 vObj; uniform float uHead, uTail, uBrake, uIndL, uIndR;',
  surface: kind === 'head' ? 'totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * uHead * (0.35 + 0.65 * pow(clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0));' : kind === 'tail' ? 'totalEmissiveRadiance += vec3(1.0, 0.03, 0.015) * (uTail * 0.55 + uBrake * 3.4);' : 'totalEmissiveRadiance += vec3(1.0, 0.36, 0.02) * (vObj.x < 0.0 ? uIndL : uIndR) * 5.0;',
});
export type CarSkin = Record<string, THREE.Material>;
/** Builds the material set of one vehicle. `player` cars get see-through glass and a textured cabin. */
export function carSkin(as: Assets, paint: { c: number; m: number; r: number }, L: CarLights, o: { player?: boolean; dirt?: number; seat?: number } = {}): CarSkin {
  const S = (p: THREE.MeshStandardMaterialParameters, d: any = {}) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...p }); m.defines = { ...m.defines, VAO: '', NO_WET: '', ...d }; return m; };
  const P = (p: THREE.MeshPhysicalMaterialParameters) => { const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, ...p }); m.defines = { ...m.defines, VAO: '', NO_WET: '' }; return m; };
  const LU = { uHead: L.head, uTail: L.tail, uBrake: L.brake, uIndL: L.indL, uIndR: L.indR };
  const tex = (n: string, size: number, color: number, nrm = 1, rough = 1) => { const m = as.pbr(n, size, { color, nrm, plain: n === 'leather', roughness: rough, metalness: 0, vertexColors: true, defs: { VAO: '', NO_WET: '' } }); return m; };
  const k: CarSkin = {
    paint: hook(P({ color: paint.c, metalness: paint.m, roughness: paint.r, clearcoat: 1, clearcoatRoughness: 0.03 }), paintHook, { uDirt: { value: o.dirt ?? 0.25 }, tAt: { value: carAtlas() } }),
    chrome: S({ color: 0xc9ccd0, metalness: 1, roughness: 0.1 }), black: S({ color: 0x0b0b0c, metalness: 0, roughness: 0.22 }), plastic: S({ color: 0x151516, metalness: 0, roughness: 0.68 }), mesh: S({ color: 0x0d0d0e, metalness: 0.2, roughness: 0.5 }),
    tyre: S({ color: 0x17171a, metalness: 0, roughness: 0.86 }), rim: S({ color: 0xa6a8ab, metalness: 1, roughness: 0.27 }), disc: S({ color: 0x8b8c8e, metalness: 1, roughness: 0.4 }), caliper: S({ color: 0x55100f, metalness: 0.1, roughness: 0.4 }), under: S({ color: 0x0c0c0c, metalness: 0, roughness: 0.95 }),
    headlight: hook(S({ color: 0xd8dade, metalness: 1, roughness: 0.14 }), lampHook('head'), LU), lampinner: S({ color: 0xb9bcc0, metalness: 1, roughness: 0.22 }), tail: hook(P({ color: 0x5e0306, metalness: 0, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 }), lampHook('tail'), LU), indicator: hook(P({ color: 0x9c4a08, metalness: 0, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 }), lampHook('ind'), LU),
    plate: S({ color: 0xe8e8e4, metalness: 0, roughness: 0.4 }),
  };
  for (const n of ['tex_body', 'tex_lights', 'tex_bottom', 'tex_wheel']) k[n] = null as any;
  if (o.player) {
    const lc = o.seat ?? 0x8a7a66;
    k.glass = glassHook(forward(new THREE.MeshStandardMaterial({ color: 0x0c1210, roughness: 0.02, metalness: 0, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })), 'car'); k.lens = glassHook(forward(new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.03, metalness: 0, opacity: 0.1, depthWrite: false })), 'car');
    k.leather = tex('leather', 0.55, lc, 1.2, 1.05); k.seat = tex('leather', 0.55, lc, 1.2, 1.05); k.dash = tex('leather', 0.22, 0x232324, 0.55, 1.5); k.steer = tex('leather', 0.22, 0x19191a, 0.5, 1.05); k.doorcard = tex('leather', 0.3, 0x3a3734, 0.6, 1.4); k.carpet = tex('carpet', 0.4, 0x4a4744, 1); k.headliner = tex('cotton', 0.3, 0xcfc8bd, 0.6); k.gloss = S({ color: 0x08080a, roughness: 0.12, metalness: 0 }); k.gauge = S({ color: 0x020202, roughness: 0.25, metalness: 0 });
  } else { k.glass = P({ color: 0x04070a, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }); k.lens = S({ color: 0x111214, metalness: 0, roughness: 0.05 }); for (const n of ['leather', 'seat', 'dash', 'steer', 'doorcard', 'carpet', 'headliner', 'gloss', 'gauge']) k[n] = k.plastic; }
  if (o.player) for (const m of Object.values(k)) if (m) m.userData.flagU = FLAG_VEHICLE;
  return k;
}
/** Applies a skin to a loaded car by material name. Textured parts keep their maps. */
export function applySkin(root: THREE.Object3D, k: CarSkin, player: boolean) {
  root.traverse((o: any) => {
    if (!o.isMesh) return; const n = o.material.name as string; let m = k[n];
    if (!m) { const s = o.material as THREE.MeshStandardMaterial; const p = n === 'tex_body' ? new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.04 }) : new THREE.MeshStandardMaterial(); p.map = s.map; p.normalMap = s.normalMap; p.roughnessMap = s.roughnessMap; p.metalnessMap = s.metalnessMap; p.vertexColors = !!o.geometry.attributes.color; p.defines = { ...p.defines, VAO: '', NO_WET: '' }; p.name = n; if (player) p.userData.flagU = FLAG_VEHICLE; m = k[n] = p; }
    o.material = m; o.castShadow = n !== 'glass' && n !== 'lens'; o.layers.set(m.transparent ? 1 : 0); if (m.transparent) o.renderOrder = 5;
  });
}
