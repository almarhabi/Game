import * as THREE from 'three';
import type { Assets } from '../core/assets';
import { hook } from '../render/patch';

/**
 * Rooms behind glass. Each of the 34 rooms was modelled, furnished and path traced offline (tools/rooms), then stored as colour
 * plus depth seen from a point in front of the window. The shader walks the view ray through that depth, so shelves, chairs and
 * people shift against each other as you pass, at the cost of one quad per window.
 */
const LAYER: Record<number, number> = { 0: 0, 20: 0, 1: 1, 21: 1, 3: 2, 4: 3, 6: 3, 16: 3, 5: 4, 11: 4, 22: 4, 28: 4, 7: 5, 8: 6, 14: 7, 9: 8, 10: 9, 12: 10, 23: 10, 13: 11, 15: 12, 17: 13, 18: 14, 19: 15, 29: 16, 30: 17, 31: 18 };
/** Window kind for a shop sign: 10 + room layer. */
export const shopKind = (sign: number) => 10 + (LAYER[sign] ?? 0);
export const ROOM_LAYERS = 34;

const windowHook = {
  key: 'window7', vertexPars: 'attribute vec4 aA; attribute vec4 aB; varying vec4 vA; varying vec4 vB;', vertex: 'vA = aA; vB = aB;',
  pars: /* glsl */`varying vec4 vA; varying vec4 vB; uniform float uHour; uniform highp sampler2DArray tRoomC; uniform highp sampler2DArray tRoomD; uniform vec2 uRoomQ;
    vec3 h3(float n){ return fract(sin(vec3(n, n + 1.7, n + 3.1)) * vec3(43758.5453, 22578.145, 19642.349)); }
    vec3 neonHue(float h){ return h < 0.2 ? vec3(1.0, 0.07, 0.34) : h < 0.4 ? vec3(0.05, 0.72, 1.0) : h < 0.6 ? vec3(1.0, 0.5, 0.08) : h < 0.8 ? vec3(0.55, 0.14, 1.0) : vec3(0.08, 1.0, 0.58); }
    // o: entry point on the opening (x from the middle, y from the floor), d: direction, R: room width, height, depth, distance of the baked viewpoint
    vec4 room(vec3 o, vec3 d, vec4 R, float layer, float foot, float dither){
      vec2 m = d.xy / d.z; vec2 half_ = vec2(R.x * 0.5, R.y * 0.5); vec2 P = vec2(o.x, o.y - half_.y); float c = R.w;
      vec2 wz = (sign(m) * half_ - P) / (abs(m) + 1e-4) * vec2(1.0); wz = max((half_ - P * sign(m)) / max(abs(m), vec2(1e-4)), 0.0); float zE = min(R.z, min(wz.x, wz.y)); float sE = c / (c + zE), sB = c / (c + R.z);
      vec2 a = P, b = m * c; // image point for ray parameter s: a * s + b * (1 - s), a straight line
      float N = uRoomQ.x, ds = (1.0 - sE) / N, s = 1.0 - ds * dither, s0 = 1.0, hit = sE; float th = 0.0; vec2 inv = 0.5 / half_;
      for (float i = 0.0; i < N; i += 1.0) { vec2 u = (a * s + b * (1.0 - s)) * inv + 0.5; float dm = textureLod(tRoomD, vec3(u, layer), 0.0).r * (1.0 - sB) + sB; float gap = dm - s;
        if (gap >= 0.0 && gap < 0.030 + ds * 1.5) { // refine between the last free sample and this one
          float lo = s0, hi = s; for (int k = 0; k < 5; k++) { float md = 0.5 * (lo + hi); vec2 v = (a * md + b * (1.0 - md)) * inv + 0.5; float dq = textureLod(tRoomD, vec3(v, layer), 0.0).r * (1.0 - sB) + sB; if (dq >= md) hi = md; else lo = md; } hit = hi; break; }
        s0 = s; s = max(s - ds, sE); }
      vec2 uv = (a * hit + b * (1.0 - hit)) * inv + 0.5; float z = c / hit - c; float px = foot * (1.0 + z / max(length(vViewPosition), 0.4)) * hit * 2048.0 / R.x; vec3 L = textureLod(tRoomC, vec3(clamp(vec2(uv.x, 1.0 - uv.y), 0.001, 0.999), layer), clamp(log2(max(px, 1e-3)) - 0.35, 0.0, 8.0)).rgb; L = L / (1.0 - 0.92 * min(L, vec3(1.0))); return vec4(L, z); }`,
  // vA = (x, y inside the pane in metres, pane width, pane height), vB = (seed, kind, depth, tint)
  surface: /* glsl */`{
    vec3 Nw = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz); vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), Nw)); vec3 rdw = normalize(wpos - cameraPosition); vec3 d = vec3(dot(rdw, T), rdw.y, -dot(rdw, Nw)); d.z = max(d.z, 0.02);
    float kind = floor(vB.y + 0.5); float seed = floor(vB.x * 64.0 + 0.5) / 64.0; vec3 h = h3(seed), h2 = h3(seed + 9.3), h4 = h3(seed + 23.7); float W = vA.z, H = vA.w; vec2 p = vA.xy; float fw = max(fwidth(vA.x), fwidth(vA.y)); vec3 hue = neonHue(h4.x);
    float hr = uHour, on, gain, flip = 1.0; vec4 R; vec3 o, dd = d; float layer; float dith = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + mod(uFrame, 64.0) * 0.61803398875); vec3 tone = vec3(1.0);
    if (kind > 9.5) { // shop: the room is stretched to the bay
      R = vec4(6.0, 3.3, 6.5, 6.0); layer = kind - 10.0; float sx = 5.9 / W, sy = min(1.0, 3.22 / H); o = vec3((p.x - W * 0.5) * sx, 0.02 + p.y * sy, 0.0); dd.x *= sx; dd.y *= sy; flip = h.x < 0.5 ? -1.0 : 1.0; on = step(7.5, hr) + step(hr, 1.0); gain = 0.17; if (layer == 11.0 || layer == 9.0) gain *= 0.8; flip = 1.0; }
    else if (kind == 2.0) { // offices: a row of rooms along the ribbon
      R = vec4(6.0, 3.0, 7.0, 6.0); float n = max(1.0, floor(W / 6.0 + 0.5)), cw = W / n, id = min(floor(p.x / cw), n - 1.0), sx = 5.96 / cw; vec3 hc = h3(seed + id * 5.7); layer = 28.0 + min(floor(hc.x * 6.0), 5.0); o = vec3((p.x - (id + 0.5) * cw) * sx, (H > 2.2 ? 0.06 : 0.78) + p.y * min(1.0, 2.1 / H * (H > 2.2 ? 1.35 : 1.0)), 0.0); dd.x *= sx; flip = hc.y < 0.5 ? -1.0 : 1.0; on = mix(0.055, 1.0, step(hr > 17.0 && hr < 23.0 ? 0.42 : 0.72, hc.z)) * max(uNight, 0.25); float gv = fract(hc.x * 13.7); gain = 0.028 + 0.150 * gv * gv; float tk = fract(hc.z * 23.0); tone = tk < 0.36 ? vec3(1.12, 0.84, 0.58) : tk < 0.60 ? vec3(1.0, 0.96, 0.90) : tk < 0.80 ? vec3(0.80, 0.95, 1.12) : mix(neonHue(hc.y), vec3(1.0), 0.28); seed += id * 3.17; h2 = h3(seed + 9.3); h4 = h3(seed + 23.7); W = cw; p.x = mod(p.x, cw); }
    else { // homes: one room per window, opening placed somewhere along its wall
      R = vec4(4.6, 2.8, 4.6, 4.6); layer = 19.0 + min(floor(h.y * 9.0), 8.0); float sx = min(1.0, 4.5 / W), y0 = H > 1.95 ? 0.05 : min(0.92, 2.7 - H); o = vec3((p.x - W * 0.5) * sx + (h.x - 0.5) * (4.4 - W * sx), y0 + p.y * min(1.0, 2.7 / H), 0.0); dd.x *= sx; flip = h2.y < 0.5 ? -1.0 : 1.0; on = step(1.0 - mix(0.10, 0.72, smoothstep(17.0, 19.5, hr) * (1.0 - smoothstep(22.8, 24.0, hr) * 0.6)), h.z) * uNight; gain = 0.08 + 0.12 * h2.x; tone = mix(vec3(1.0, 0.93, 0.82), vec3(0.86, 0.95, 1.06), step(0.6, h2.z)); if (h4.z > 0.80) tone = mix(hue, vec3(1.0), 0.30) * 1.1; }
    o.x *= flip; dd.x *= flip; vec4 rm = room(o, dd, R, layer, fw, dith); vec3 im = rm.rgb; if (kind < 9.5) { float lum = dot(im, vec3(0.2126, 0.7152, 0.0722)); im = mix(im, vec3(lum), 0.35 * step(0.80, h4.z)) * tone; im *= mix(1.0, 0.45 + 0.75 * smoothstep(0.0, 0.5, lum), 0.7); }
    float win = exp(-rm.w * 0.55); vec3 dayL = mix(vec3(dot(uSkyAmb, vec3(0.30, 0.55, 0.15))), uSkyAmb, 0.4) * vec3(1.05, 1.0, 0.92); vec3 L = im * (gain * on + 0.0015) + im * dayL * 0.17 * win;
    vec3 dif = vec3(0.010);
    if (kind < 2.5 && fw < 0.10) { float yb = kind < 0.5 ? (H > 1.95 ? 0.05 : min(0.92, 2.7 - H)) : (H > 2.2 ? 0.06 : 0.78), sf = fw * 1.1 + 0.003; vec3 E = tone * gain * on + uSkyAmb * 0.004, h5 = h3(seed + 41.3);
      // somebody at the window, shifting from foot to foot
      if (h5.x < 0.17 && on > 0.5) { vec2 q = p + d.xy / d.z * (0.45 + 0.8 * h5.y); q.x -= W * (0.22 + 0.56 * h5.z); q.y += yb; float t = uTime * 0.45 + seed * 5.0; q.x -= 0.018 * sin(t) * smoothstep(0.6, 1.5, q.y); vec2 e = (q - vec2(0.010 * sin(t * 1.7), 1.615)) / vec2(0.082, 0.115); float hd = (length(e) - 1.0) * 0.085, scarf = step(0.5, h4.y); hd = min(hd, mix(1.0, max(abs(q.x) - 0.105 - 0.10 * smoothstep(1.62, 1.40, q.y), abs(q.y - 1.50) - 0.12) , scarf)); float nk = max(abs(q.x) - 0.052, abs(q.y - 1.49) - 0.07), w = 0.075 + 0.150 * smoothstep(1.475, 1.36, q.y) - 0.035 * smoothstep(1.30, 1.02, q.y), bd = max(abs(q.x) - w, q.y - 1.47); float arm = max(abs(abs(q.x) - 0.235 - 0.03 * smoothstep(1.35, 1.0, q.y)) - 0.043, max(q.y - 1.38, 0.86 - q.y)); float mk = 1.0 - smoothstep(-sf, sf, min(min(hd, nk), min(bd, arm))); vec3 cl = q.y > 1.47 && scarf < 0.5 ? vec3(0.26, 0.16, 0.11) : h5.z < 0.4 ? vec3(0.62, 0.60, 0.56) : h5.z < 0.7 ? vec3(0.05) : h4 * 0.35; float rim = smoothstep(0.035, 0.0, abs(min(hd, bd))); L = mix(L, cl * E * (0.16 + 0.30 * rim), mk); dif = mix(dif, cl * 0.35, mk); }
      // what stands on the sill, or on the desk pushed against the glass
      vec2 q = p + d.xy / d.z * 0.24; float ds = kind > 1.5 && H > 2.2 ? 0.70 : 0.0; if (ds > 0.0 && h5.y > 0.35) { float top = 1.0 - smoothstep(0.016, 0.016 + sf, abs(q.y - ds + 0.016)); L = mix(L, vec3(0.30, 0.22, 0.15) * E * 0.30, top); dif = mix(dif, vec3(0.10, 0.07, 0.05), top); }
      float ci = floor(q.x / 0.46); vec3 k = h3(seed * 1.7 + ci * 7.31 + 3.0); vec2 u = vec2((fract(q.x / 0.46) - 0.5) * 0.46, q.y - ds); if ((ds < 0.01 || h5.y > 0.35) && u.y > -0.01 && u.y < 0.62 && ci >= 0.0 && ci < floor(W / 0.46)) { float m = 1.0; vec3 c = vec3(0.03); vec3 glow = vec3(0.0);
        if (k.x < 0.26) { float pot = max(abs(u.x) - 0.050 - 0.22 * u.y * 0.3, abs(u.y - 0.055) - 0.055); float an = atan(u.x, u.y - 0.10), r = length(u - vec2(0.0, 0.10)); float lf = r - (0.10 + 0.16 * k.y) * (0.45 + 0.55 * pow(abs(sin(an * (3.0 + floor(k.z * 3.0)) + k.y * 6.0)), 0.6)) * step(-1.7, an) * step(an, 1.7); m = min(pot, lf); c = lf < pot ? vec3(0.05, 0.13, 0.035) * (0.6 + 0.8 * k.z) : mix(vec3(0.30, 0.12, 0.06), vec3(0.55), step(0.5, k.y)); }
        else if (k.x < (kind > 1.5 ? 0.62 : 0.34)) { float sc = max(abs(u.x) - 0.215, abs(u.y - 0.285) - 0.135), st = min(max(abs(u.x) - 0.022, abs(u.y - 0.09) - 0.09), max(abs(u.x) - 0.10, abs(u.y - 0.006) - 0.008)); m = min(sc, st); c = vec3(0.022); glow = mix(vec3(0.25, 0.6, 1.0), tone, 0.3) * 0.020 * smoothstep(0.012, 0.0, abs(sc)) * step(0.3, k.z); }
        else if (k.x < 0.72) { float r0 = floor(u.y / 0.034), wj = 0.075 + 0.05 * fract(k.y * (r0 + 3.0) * 7.7); m = max(abs(u.x + 0.03 * (fract(k.z * (r0 + 1.0) * 5.3) - 0.5)) - wj, abs(u.y - 0.10 * (0.4 + k.y)) - 0.10 * (0.4 + k.y)); c = h3(k.x * 91.0 + r0) * 0.42 + 0.03; }
        else if (k.x < 0.82) { float sh = max(abs(u.x) - 0.075 - 0.10 * (0.40 - u.y), abs(u.y - 0.325) - 0.075), st = min(max(abs(u.x) - 0.007, abs(u.y - 0.14) - 0.14), max(abs(u.x) - 0.055, abs(u.y - 0.01) - 0.012)); m = min(sh, st); c = vec3(0.06); glow = sh < st ? vec3(1.0, 0.66, 0.34) * 0.17 * uNight * step(0.35, k.y) * (1.0 - 1.6 * abs(u.y - 0.31)) : vec3(0.0); }
        float a = 1.0 - smoothstep(-sf * 0.5, sf, m); L = mix(L, c * E * 0.55 + glow, a); dif = mix(dif, c * 0.5, a); } }
    if (kind < 0.5) { // curtains and blinds hang a hand's width behind the pane
      vec2 c = p + d.xy / d.z * 0.10; vec3 E = vec3(gain * on) * tone * 0.55 + uSkyAmb * 0.05; float op = h2.z < 0.14 ? 1.0 : h2.z < 0.45 ? 0.40 : 0.12;
      if (h4.y < 0.25) { float dn = H * (0.10 + 0.6 * h4.x); if (p.y > H - dn) { float s = fract(c.y / 0.05), bl = clamp(fw * 14.0, 0.0, 1.0); float sl = mix(smoothstep(0.22, 0.30, s), 0.72, bl); vec3 bc = vec3(0.70, 0.66, 0.58) * mix(0.75 + 0.35 * s, 0.9, bl); L = mix(L, bc * E * 0.30, sl); dif = bc * 0.45 * sl; } }
      else if (h4.y < 0.80) { float e = min(c.x, W - c.x) / (W * 0.5); float wv = sin(c.x * 41.0 + sin(c.y * 1.1 + h.x * 5.0) * 0.8 + h.y * 6.0) + 0.45 * sin(c.x * 93.0 + h.z * 9.0 + c.y * 0.4); float cov = smoothstep(op + 0.012, op - 0.004, e + 0.010 * wv); float fold = mix(0.68 + 0.20 * wv, 0.72, clamp(fw * 14.0, 0.0, 1.0)); vec3 cc = mix(vec3(0.70, 0.65, 0.57), mix(vec3(0.40, 0.28, 0.21), h4 * 0.5 + 0.08, h.y), step(0.4, h2.x)); float sheer = step(0.6, h.x) * step(op, 0.9); L = mix(L, cc * fold * E * mix(0.42, 0.75, sheer), cov * mix(1.0, 0.72, sheer)); dif = mix(dif, cc * fold * 0.5, cov); } }
    else if (kind == 2.0 && h2.x > 0.32) { float id = floor(p.x / 1.5); float dn = H * (0.08 + 0.72 * fract(h2.y * 7.0 + id * 0.37)); if (h2.x > 0.80) { float vq = fract(p.x / 0.09), sl = mix(smoothstep(0.12, 0.2, vq) * (1.0 - smoothstep(0.80, 0.88, vq)), 0.7, clamp(fw * 14.0, 0.0, 1.0)) * step(0.35, fract(h2.y * 5.0 + id * 0.618)); L = mix(L, vec3(0.58, 0.55, 0.50) * (0.7 + 0.5 * vq) * (tone * gain * on * 0.32 + uSkyAmb * 0.03), 0.92 * sl); dif = vec3(0.26) * sl; } else if (p.y > H - dn) { float s = mix(step(0.25, fract(p.y * 20.0)), 0.75, clamp(fw * 24.0, 0.0, 1.0)); L = mix(L, vec3(0.62) * (tone * gain * on * 0.35 + uSkyAmb * 0.03), 0.8 * s); dif = vec3(0.30) * s; } }
    if (kind == 4.0) { // prayer hall: amber light through a pierced screen of eight-pointed stars
      vec2 g8 = p / 0.34, c8 = abs(fract(g8) - 0.5); float st = min(max(c8.x, c8.y), (c8.x + c8.y) * 0.7071); float bars = smoothstep(0.012, 0.0, abs(st - 0.27)) + smoothstep(0.014, 0.0, abs(max(c8.x, c8.y) - 0.5) - 0.012) + smoothstep(0.010, 0.0, abs(c8.x - c8.y)) * step(0.27, st); float aa = clamp(fw * 40.0, 0.0, 1.0); bars = mix(clamp(bars, 0.0, 1.0), 0.32, aa); float glow = 0.55 + 0.45 * smoothstep(0.0, H, p.y); L = vec3(1.0, 0.70, 0.36) * 0.085 * glow * uNight * (1.0 - bars) + uSkyAmb * 0.03; dif = vec3(0.16, 0.10, 0.06) * bars; }
    gF0 = kind > 9.5 ? 0.075 : kind == 2.0 ? 0.20 + 0.10 * h2.z : 0.10 + 0.05 * h2.z; float tintv = vB.w; vec3 tc = mix(vec3(0.92, 0.96, 0.94), vec3(0.36, 0.44, 0.47), tintv); totalEmissiveRadiance += L * tc; diffuseColor.rgb = dif * tc; metalnessFactor = 0.0;
    // the pane itself: dust, dried runs along the edges, drops and trails in the rain
    vec2 g = abs(Nw.x) > 0.5 ? wpos.zy : wpos.xy; float gd = texture2D(uNoise, g * 0.7).r, run = texture2D(uNoise, vec2(g.x * 3.1, g.y * 0.11)).g; float edge = exp(-min(min(p.x, W - p.x), min(p.y, H - p.y)) * 16.0); float dirt = smoothstep(0.42, 0.9, gd) * 0.6 + smoothstep(0.55, 0.85, run) * 0.5 + edge * 0.7; roughnessFactor = 0.02 + 0.05 * gd * gd + 0.10 * edge; diffuseColor.rgb += vec3(0.055, 0.050, 0.042) * dirt; vec2 bump = (texture2D(uNoise, wpos.xy * 0.11 + wpos.z * 0.07).rg - 0.5) * 0.012;
    float nearK = clamp(1.4 - fw * 160.0, 0.0, 1.0) * uRain * step(kind, 9.0); if (nearK > 0.01) { for (int k = 0; k < 2; k++) { float sc = k == 0 ? 34.0 : 15.0; vec2 q = g * sc; vec2 c = floor(q), f = fract(q) - 0.5; vec2 r = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453); f -= (r - 0.5) * 0.6; float rr = 0.12 + 0.18 * r.x; float l = length(f * vec2(1.0, 0.8)); float in_ = step(0.55, r.y) * smoothstep(rr, rr * 0.7, l); bump += in_ * f / rr * 0.55 * nearK; } }
    normal = normalize(normal + (viewMatrix * vec4(T * bump.x + vec3(0.0, bump.y, 0.0), 0.0)).xyz);
  }`,
};
export const RoomQ = { value: new THREE.Vector2(28, 0) };
export function windowMaterial(hour: { value: number }, as: Assets) {
  const px = () => { const t = new THREE.DataArrayTexture(new Uint8Array([60, 54, 46, 255]), 1, 1, 1); t.needsUpdate = true; return t; }; const C: { value: THREE.Texture } = { value: px() }, D: { value: THREE.Texture } = { value: px() };
  as.rooms().then(([c, d]) => { C.value = c; D.value = d; }).catch(e => console.warn('rooms', e));
  const win = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0 }); win.defines = { ...win.defines, NO_WET: '' }; hook(win, windowHook, { uHour: hour, tRoomC: C, tRoomD: D, uRoomQ: RoomQ }); win.name = 'window'; return win;
}
