import * as THREE from 'three';
import type { Assets } from '../core/assets';

/** Two arrays of scanned surfaces (tools/surfaces.py). Walls store paint relative to its own average plus a paint mask, so any colour can be laid over real chipped plaster. */
export const SurfU: Record<string, { value: THREE.Texture }> = { tSurfC: { value: null as any }, tSurfN: { value: null as any } };
export function loadSurfaces(as: Assets) {
  const px = (c: number[]) => { const t = new THREE.DataArrayTexture(new Uint8Array(c), 1, 1, 1); t.needsUpdate = true; return t; }; SurfU.tSurfC.value = px([150, 145, 138, 255]); SurfU.tSurfN.value = px([128, 128, 128, 235]);
  as.array('surf_c', true).then(t => { SurfU.tSurfC.value = t; }); as.array('surf_n', false).then(t => { SurfU.tSurfN.value = t; });
}
export const SURF_PARS = /* glsl */`
uniform highp sampler2DArray tSurfC; uniform highp sampler2DArray tSurfN;
struct Scan { vec3 c; vec2 n; float h, a; };
Scan scan(vec2 uv, float l, vec2 dx, vec2 dy){ dx *= uMip.y; dy *= uMip.y; vec4 N = textureGrad(tSurfN, vec3(uv, l), dx, dy); Scan s; s.c = textureGrad(tSurfC, vec3(uv, l), dx, dy).rgb; s.n = N.xy * 2.0 - 1.0; s.h = N.z; s.a = N.w; return s; }
Scan mixS(Scan a, Scan b, float k){ a.c = mix(a.c, b.c, k); a.n = mix(a.n, b.n, k); a.h = mix(a.h, b.h, k); a.a = mix(a.a, b.a, k); return a; }
vec2 h22(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
// the same scan without its tile showing: two shifted copies, blended where they agree in height
Scan scanV(vec2 uv, float l, vec2 dx, vec2 dy, float idx){ float k = idx * 8.0, i = floor(k), f = k - i; vec2 oa = sin(vec2(3.0, 7.0) * i), ob = sin(vec2(3.0, 7.0) * (i + 1.0)); Scan a = scan(uv + oa, l, dx, dy), b = scan(uv + ob, l, dx, dy); return mixS(a, b, smoothstep(0.35, 0.65, f + (b.h - a.h) * 0.35)); }
`;
const SEL = `vec3 bv = floor(vColor.rgb * 255.0 + 0.5); float bid = fract(sin(dot(bv, vec3(12.9898, 78.233, 37.719))) * 43758.5453), bid2 = fract(bid * 57.31), bid3 = fract(bid * 311.7);`;

/**
 * Façades. mode: paint = coloured plaster over scans, conc = bare concrete, stone = cladding that only gets dirty, kept = clean and cared for.
 */
export type WallMode = 'paint' | 'conc' | 'stone' | 'kept';
export const wallHook = (mode: WallMode = 'stone', extra = '') => ({ key: 'wall5' + mode + extra, pars: '#define wnrmG normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz)\n' + (mode === 'stone' ? '' : SURF_PARS), surface: /* glsl */`if (volumeAt(wpos + wnrmG * 0.12) < 0) {
  vec3 wn = wnrmG; bool vx = abs(wn.x) > abs(wn.z); vec2 hz = vx ? vec2(wpos.z, wpos.y) : vec2(wpos.x, wpos.y); vec3 Tw = vx ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0); float up = abs(wn.y), wl = 1.0 - smoothstep(0.3, 0.6, up); float pxw = max(max(fwidth(hz.x), fwidth(hz.y)), 1e-4), nr = clamp(1.3 - pxw * 40.0, 0.0, 1.0); float pl = floor((vx ? wpos.x : wpos.z) * 0.13); ${SEL}
  float n0 = texture2D(uNoise, hz * 0.021 + pl * 0.17).r, n1 = texture2D(uNoise, hz * 0.083 + pl * 0.31).g, n2 = texture2D(uNoise, hz * 0.37).b, n3 = texture2D(uNoise, hz * 1.63).a;
  float dampv = smoothstep(0.42, 0.72, n0 * 0.6 + n1 * 0.4), low = exp(-max(wpos.y - 0.2, 0.0) * 0.42); vec2 bn = vec2(0.0); float soot = 0.0;
  // cast or rendered in bays; every bay starts the scan somewhere else, so nothing repeats
  vec2 js = vec2(3.72, 3.3), jb = floor(hz / js), jf = fract(hz / js) * js; vec2 je = min(jf, js - jf); float jm = min(je.x, je.y);
  ${mode === 'stone' ? '' : /* glsl */`if (wl > 0.5) { vec2 dx = dFdx(hz), dy = dFdy(hz), off = h22(jb + pl * 7.0);
    vec3 own = diffuse * vColor.rgb * textureLod(map, vMapUv, 12.0).rgb; float ownL = dot(own, vec3(0.2126, 0.7152, 0.0722));
    ${mode === 'conc' ? /* glsl */`float la = bid < 0.62 ? 8.0 : bid < 0.82 ? 9.0 : 8.0; float sa = la > 8.5 ? 0.42 : 0.30; Scan A = scan((la > 8.5 ? hz : hz + off * 5.0) * sa, la, dx * sa, dy * sa); float g = dot(A.c, vec3(0.333)); vec3 col = mix(vec3(g), A.c, 0.55) * (la > 8.5 ? 0.85 : 2.1) * mix(vec3(1.0), own / max(ownL, 1e-3), 0.6); bn += A.n * 1.25; roughnessFactor = 0.86 - 0.12 * A.h; matAO *= smoothstep(-0.15, 0.35, A.h);`
    : /* glsl */`float la = ${mode === 'kept' ? '7.0' : 'bid < 0.34 ? 7.0 : bid < 0.62 ? 5.0 : bid < 0.80 ? 6.0 : 3.0'}, lb = bid2 < 0.30 ? 4.0 : bid2 < 0.55 ? 2.0 : bid2 < 0.80 ? 1.0 : 0.0; float sa = 0.36, sb = 0.38;
    Scan A = scan(hz * sa + off, la, dx * sa, dy * sa); vec3 paintA = own * mix(vec3(1.0), A.c / 0.36, 0.85); vec3 col = mix(A.c * 0.75, paintA, A.a); vec2 nn = A.n; float ht = A.h, bare = 1.0 - A.a;
    ${mode === 'kept' ? '' : /* glsl */`float dmg = n0 * 0.40 + n1 * 0.36 + n2 * 0.24 + 0.10 * low + (bid3 - 0.5) * 0.12 + 0.05 * dampv; float wb = smoothstep(0.50, 0.70, dmg);
    if (wb > 0.001) { Scan B = scan(hz * sb + off.yx, lb, dx * sb, dy * sb); float b = 1.0 - B.a, t = mix(1.02, 0.30, wb), bb = smoothstep(t - 0.10, t + 0.10, b); vec3 pb = own * mix(vec3(1.0), B.c / 0.36, 0.85) * mix(vec3(1.0), vec3(0.90, 0.86, 0.80), wb); vec3 bc = B.c * 0.72; col = mix(col, pb, wb * (1.0 - b)); col = mix(col, bc, bb); nn = mix(nn, B.n, max(wb, bb)); ht = mix(ht, B.h, max(wb, bb)); bare = mix(bare, bb, wb); }`}
    bn += nn * 1.35; roughnessFactor = mix(0.74, 0.93, bare) - 0.06 * ht; matAO *= smoothstep(-0.25, 0.30, ht);`}
    diffuseColor.rgb = col; float grain = dot(texture2D(map, vMapUv * 2.7).rgb, vec3(0.333)) / max(dot(textureLod(map, vMapUv, 12.0).rgb, vec3(0.333)), 1e-3); diffuseColor.rgb *= mix(1.0, clamp(grain, 0.5, 1.6), 0.5 * nr); }
  `}
  float jn = (1.0 - smoothstep(0.006, 0.012 + pxw * 0.5, jm)) * clamp(0.02 / pxw, 0.0, 1.0) * wl * ${mode === 'kept' ? '0.0' : '1.0'}; diffuseColor.rgb *= 1.0 - 0.62 * jn; bn += (je.x < je.y ? vec2(jf.x < js.x * 0.5 ? -1.0 : 1.0, 0.0) : vec2(0.0, jf.y < js.y * 0.5 ? -1.0 : 1.0)) * smoothstep(0.03, 0.010, jm) * 0.5 * wl;
  // run-off below every joint and ledge: thin runs of different length, not clouds
  float r1 = texture2D(uNoise, vec2(hz.x * 1.9, jb.y * 0.37 + pl * 0.13)).r, r2 = texture2D(uNoise, vec2(hz.x * 7.3, jb.y * 0.71)).g; float dl = js.y - jf.y; float run = smoothstep(0.46, 0.74, r1 * 0.65 + r2 * 0.35) * exp(-dl * mix(2.6, 0.5, r1)) * (0.4 + 0.6 * dampv); float base = exp(-max(wpos.y - 0.12, 0.0) * 2.1) * (0.45 + 0.55 * n2);
  // rust weeping from old fixings
  vec2 rc = floor(hz / vec2(1.9, 3.3)); vec2 rh = h2r(rc + pl); vec2 rp = hz - (rc + vec2(0.15 + 0.7 * rh.x, 0.95)) * vec2(1.9, 3.3); float rl = 0.5 + 1.6 * rh.y; float rw = (0.010 + 0.022 * rh.x) * (1.0 + 0.9 * n3); float rs = step(0.62, rh.y) * smoothstep(rw, rw * 0.15, abs(rp.x + (n2 - 0.5) * 0.03)) * smoothstep(-rl, -rl * 0.05, rp.y) * step(rp.y, 0.0) * (0.6 + 0.4 * r2) * wl * ${mode === 'kept' ? '0.0' : '1.0'}; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.60, 0.27, 0.10), rs * 0.85);
  float d = clamp(run * 0.70 + base * 0.60 + dampv * 0.10, 0.0, 0.85) * wl * ${mode === 'kept' ? '0.35' : '1.0'}; diffuseColor.rgb *= mix(vec3(1.0), vec3(0.36, 0.33, 0.29), d); roughnessFactor = clamp(roughnessFactor + d * 0.06 - 0.14 * dampv * uWet, 0.05, 1.0);
  bn *= clamp(1.25 - pxw * 14.0, 0.25, 1.0); normal = normalize(normal + (viewMatrix * vec4(Tw * bn.x + vec3(0.0, bn.y, 0.0), 0.0)).xyz * wl);
  ${extra}
}`.replace(/h2r\(/g, mode === 'stone' ? 'h2s(' : 'h22('), ...(mode === 'stone' ? { pars: '#define wnrmG normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz)\nvec2 h2s(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }\n' } : {}) });

/** Pavements: a different scanned paving on every block, with parallax close by and joints that fill with dirt, moss and water. */
const pave = (key: string, prom: boolean) => ({
  key, pars: SURF_PARS + /* glsl */`
    vec2 relief(vec2 q, float sc, float l, float depth, vec2 dx, vec2 dy, float k){ vec3 V = normalize(cameraPosition - wpos); if (k < 0.02 || V.y < 0.06) return q; vec2 st = -V.xz / max(V.y, 0.22) * depth * k; const float N = 14.0; float j = ign(gl_FragCoord.xy), hp = 1.0, tp = 0.0; for (float i = 0.0; i < N; i += 1.0) { float t = (i + j) / N; float h = textureGrad(tSurfN, vec3((q + st * t) * sc, l), dx, dy).z; if (h >= 1.0 - t) { float a = h - (1.0 - t), b = (1.0 - tp) - hp; return q + st * mix(t, tp, clamp(a / max(a + b, 1e-4), 0.0, 1.0)); } hp = h; tp = t; } return q + st; }`,
  surface: /* glsl */`{ float px = max(fwidth(wpos.x), fwidth(wpos.z)), nr = clamp(1.4 - px * 30.0, 0.0, 1.0); vec2 q = wpos.xz;
    float bx = step(-154.0, q.x) + step(-40.0, q.x) + step(60.0, q.x) + step(160.0, q.x), bz = step(-180.0, q.y) + step(-90.0, q.y) + step(0.0, q.y) + step(90.0, q.y) + step(180.0, q.y); float hb = fract(sin(bx * 12.9898 + bz * 78.233) * 43758.5453);
    float l = ${prom ? 'abs(fract(q.y / 9.6) - 0.5) < 0.06 || q.x < -183.4 || q.x > -167.2 ? 17.0 : 14.0' : 'hb < 0.30 ? 11.0 : hb < 0.52 ? 14.0 : hb < 0.72 ? 15.0 : hb < 0.88 ? 16.0 : 17.0'}; float sc = l < 11.5 ? 0.47 : l < 14.5 ? 0.52 : l < 15.5 ? 0.50 : l < 16.5 ? 0.46 : 0.50; float dep = l < 11.5 ? 0.012 : l < 14.5 ? 0.016 : l > 15.5 && l < 16.5 ? 0.013 : 0.009; vec2 dx = dFdx(q) * sc, dy = dFdy(q) * sc;
    vec2 p = relief(q, sc, l, dep, dx, dy, clamp(1.6 - px * 190.0, 0.0, 1.0)); Scan S = scan(p * sc, l, dx, dy); { vec3 av = textureLod(tSurfC, vec3(0.5, 0.5, l), 12.0).rgb; S.c = av * mix(vec3(1.0), S.c / max(av, vec3(0.01)), l < 14.5 ? 0.52 : 0.72); } float g = dot(S.c, vec3(0.333)); vec3 col = mix(vec3(g), S.c, l < 11.5 ? 0.45 : l > 15.5 && l < 16.5 ? 0.85 : 0.8) * (l < 11.5 ? vec3(1.02, 0.98, 0.93) : l > 15.5 && l < 16.5 ? vec3(1.20, 1.16, 1.10) : l > 16.5 ? vec3(1.5) : l > 14.5 && l < 15.5 ? vec3(1.25) : vec3(0.95));
    float a = texture2D(uNoise, q * 0.09).r, b = texture2D(uNoise, q * 0.47 + 0.3).g, c = texture2D(uNoise, q * 2.3).b; float joint = smoothstep(0.42, 0.18, S.h);
    col *= 0.82 + 0.36 * smoothstep(0.30, 0.70, a * 0.6 + b * 0.4); col = mix(col, vec3(0.055, 0.048, 0.038), joint * 0.55); float moss = joint * smoothstep(0.50, 0.66, a * 0.5 + c * 0.5); col = mix(col, vec3(0.045, 0.070, 0.022), moss * 0.7);
    float oil = smoothstep(0.66, 0.70, texture2D(uNoise, q * 0.31 + 0.7).a * 0.86 + c * 0.14); col *= 1.0 - 0.5 * oil; roughnessFactor = mix(S.a, 0.35, oil * 0.7); 
    vec2 g2 = q * 2.1, gi = floor(g2); vec2 gh = h22(gi); float gum = step(0.55, gh.x) * (1.0 - smoothstep(0.022, 0.034 + px * 2.0, length(fract(g2) - 0.2 - gh * 0.6) * (0.8 + 0.5 * c))) * nr; col = mix(col, vec3(0.05, 0.048, 0.045), gum * 0.8); 
    ${prom ? 'col *= l > 16.5 ? vec3(0.95) : vec3(1.34, 1.24, 1.08);' : ''} diffuseColor.rgb = col; matAO = smoothstep(-0.2, 0.45, S.h); gH = clamp(S.h * 0.8 + 0.1, 0.0, 1.0); normal = normalize(normalize(nonPerturbedNormal) + (viewMatrix * vec4(S.n.x, 0.0, S.n.y, 0.0)).xyz * 1.15 * clamp(1.2 - px * 12.0, 0.2, 1.0)); }`,
});
export const paveHook = pave('pave3', false);
/** The corniche: big sawn slabs with bands of dark and light setts. */
export const promHook = pave('prom3', true);

/** Road surface: scanned aggregate, resurfaced strips and cut-outs, wheel tracks, oil, and paint that wears off the stones first. */
export const roadHook = {
  key: 'road2', vertexPars: 'attribute vec4 aA; attribute vec4 aB; varying vec4 vA; varying vec4 vB;', vertex: 'vA = aA; vB = aB;', pars: SURF_PARS + /* glsl */`varying vec4 vA; varying vec4 vB;
    float ln(float x, float c, float w){ float d = abs(x - c) - w * 0.5; float f = fwidth(x) * 0.8 + 0.002; return 1.0 - smoothstep(-f, f, d); }
    float seg(float x, float a, float b){ float f = fwidth(x) * 0.8 + 0.002; return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x)); }
    vec2 relief(vec2 q, float sc, float l, float depth, vec2 dx, vec2 dy, float k){ vec3 V = normalize(cameraPosition - wpos); if (k < 0.02 || V.y < 0.06) return q; vec2 st = -V.xz / max(V.y, 0.22) * depth * k; const float N = 14.0; float j = ign(gl_FragCoord.xy), hp = 1.0, tp = 0.0; for (float i = 0.0; i < N; i += 1.0) { float t = (i + j) / N; float h = textureGrad(tSurfN, vec3((q + st * t) * sc, l), dx, dy).z; if (h >= 1.0 - t) { float a = h - (1.0 - t), b = (1.0 - tp) - hp; return q + st * mix(t, tp, clamp(a / max(a + b, 1e-4), 0.0, 1.0)); } hp = h; tp = t; } return q + st; }
    // cell pattern: distance to the nearest edge, offset from the cell's middle, and a number for the cell
    vec4 cells(vec2 p){ vec2 n = floor(p), f = p - n, mg = vec2(0.0), mr = vec2(8.0); float md = 8.0, ed = 8.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), r = g + h22(mod(n + g, 512.0)) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } } for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = mg + vec2(float(i), float(j)), r = g + h22(mod(n + g, 512.0)) - f, e = r - mr; if (dot(e, e) > 1e-5) ed = min(ed, dot(0.5 * (mr + r), normalize(e))); } return vec4(ed, mr, h22(mod(n + mg, 512.0) + 0.37).x); }`,
  // vA = (lateral from centre, distance along, length, kind), vB = (half width, lanes per side, median half width, crosswalk flags)
  surface: /* glsl */`{
    float flg = floor(vB.w + 0.5); float pk = step(3.5, flg); flg -= pk * 4.0; float s = vA.x, t = vA.y, L = vA.z; float kind = vA.w; float hw = vB.x, lanes = vB.y, med = vB.z; float as = abs(s); float lw = (hw - med - 0.35) / max(lanes, 1.0); float px = max(fwidth(wpos.x), fwidth(wpos.z)), nr = clamp(1.4 - px * 30.0, 0.0, 1.0);
    float n1 = texture2D(uNoise, wpos.xz * 0.43).r, n2 = texture2D(uNoise, wpos.xz * 1.9).g, n3 = texture2D(uNoise, wpos.xz * 0.017).b; vec2 q = wpos.xz, wob = (vec2(n1, n2) - 0.5) * 0.05;
    vec2 dx = dFdx(q), dy = dFdy(q); float s1 = 0.46, s2 = 0.36; q = relief(q, s1, 12.0, 0.011, dx * s1, dy * s1, clamp(1.6 - px * 210.0, 0.0, 1.0)); Scan S = scanV(q * s1, 12.0, dx * s1, dy * s1, texture2D(uNoise, q * 0.013).r); S.c *= 0.95;
    // resurfaced cut-outs with a poured tar edge
    vec2 pc = vec2(s, t) / vec2(3.4, 9.1), pi_ = floor(pc); vec2 ph = h22(pi_ + floor(wpos.xz / 90.0)); vec2 pr = (fract(pc) - 0.5) * vec2(3.4, 9.1) + wob, pe = vec2(0.5 + ph.x * 1.0, 0.8 + ph.y * 3.0); vec2 pd2 = abs(pr) - pe; float sd = max(pd2.x, pd2.y); float has = step(0.60, fract(ph.x * 7.31 + ph.y * 3.7)); float ins = has * (1.0 - smoothstep(-0.004, 0.004 + px, sd)); float tarE = has * (1.0 - smoothstep(0.013 + 0.020 * n2, 0.020 + 0.020 * n2 + px, abs(sd + (n1 - 0.5) * 0.03)));
    if (ins > 0.01) { Scan P = scan(q * s2 + ph, 13.0, dx * s2, dy * s2); P.c *= mix(0.22, 0.42, ph.y); P.h = mix(S.h, P.h, 0.45) + 0.02; S = mixS(S, P, ins); }
    vec3 base = S.c; roughnessFactor = clamp(S.a * 1.02, 0.4, 1.0); float h = S.h; vec3 paint = vec3(0.0); float pa = 0.0; float dark = 0.0, trk = 0.0;
    base *= 0.86 + 0.28 * n3; vec2 sn = vec2(0.0);
    // the single stones of the mix, once a pixel is small enough to hold them: grey, rust-coloured and pale chips set in bitumen
    float ns = clamp(1.7 - px * 330.0, 0.0, 1.0); if (ns > 0.01) { vec4 v = cells(q * 118.0); float dome = smoothstep(0.02, 0.22, v.x), w = v.w; vec3 st = w < 0.55 ? vec3(0.62 + w * 0.6) : w < 0.78 ? vec3(1.30, 1.22, 1.12) : w < 0.90 ? vec3(1.22, 0.92, 0.72) : vec3(2.1, 2.05, 1.95); float up = smoothstep(0.15, 0.55, S.h + (w - 0.5) * 0.5); vec3 c = mix(vec3(0.34), st, dome * up); base *= mix(vec3(1.0), c, ns * (1.0 - 0.55 * ins) * 0.85); sn -= v.yz * dome * up * 0.75 * ns; roughnessFactor = clamp(roughnessFactor - 0.16 * ns * up * dome * step(0.90, w), 0.2, 1.0); h = mix(h, clamp(h + 0.25 * (dome * up - 0.5), 0.0, 1.0), ns); }
    // crazing: where the road has carried too much, the surface breaks into plates
    float cz = smoothstep(0.56, 0.68, texture2D(uNoise, wpos.xz * 0.047 + 0.21).g * 0.72 + n1 * 0.28) * (1.0 - ins) * clamp(1.5 - px * 55.0, 0.0, 1.0); if (cz > 0.01) { vec4 v = cells(wpos.xz * 5.2 + (vec2(n2, n1) - 0.5) * 0.9); float cr = 1.0 - smoothstep(0.012, 0.030 + px * 4.0, v.x + (n2 - 0.5) * 0.02); float lip = 1.0 - smoothstep(0.03, 0.10, v.x); base *= mix(1.0, 0.10, cr * cz) * (1.0 - 0.18 * lip * cz) * mix(1.0, 0.86 + 0.28 * v.w, cz); h = mix(h, 0.05, cr * cz); sn += normalize(v.yz + 1e-4) * lip * cz * 0.35; }
    if (kind > 0.5) {
      float x = as - med; float li = floor(x / lw); float f = fract(x / lw); 
      dark = (exp(-pow((f - 0.27) * 9.0, 2.0)) + exp(-pow((f - 0.73) * 9.0, 2.0))) * step(li, lanes - 0.5) * step(0.0, x); trk = dark; float oil = exp(-pow((f - 0.5) * 8.0, 2.0)) * smoothstep(0.45, 0.75, n1 * 0.7 + n2 * 0.3) * step(li, lanes - 0.5);
      float brakeZone = smoothstep(26.0, 6.0, min(t, L - t)); base *= 1.0 - dark * (0.14 + 0.18 * brakeZone) - oil * 0.30; roughnessFactor -= dark * 0.10 + oil * 0.16;
      { float sk = texture2D(uNoise, vec2(s * 0.9, floor(t / 17.0) * 0.37)).r; float st = fract(t / 17.0 + n3); float sm = smoothstep(0.62, 0.66, sk) * smoothstep(0.0, 0.10, st) * smoothstep(0.62, 0.3, st) * step(0.2, dark); base *= 1.0 - 0.45 * sm * (0.6 + 0.4 * S.h); }
      float inner = seg(t, 6.6, L - 6.6);
      if (lanes > 1.5) for (int k = 1; k < 4; k++) { if (float(k) >= lanes) break; float dash = pk > 0.5 ? step(8.0, min(t, L - t)) * max(step(fract(t / 1.2), 0.55), 0.0) : step(fract(t / 9.0), 0.36); pa = max(pa, ln(x, lw * float(k), 0.13) * dash * inner); }
      if (pk > 0.5) { float ty = mod(t - 15.0 + 3.05, 6.1) - 3.05; pa = max(pa, ln(ty, 0.0, 0.10) * seg(x, lw - 0.1, lw + 1.1) * seg(t, 11.5, L - 11.5)); }
      paint = vec3(0.74, 0.73, 0.70); if (med < 0.05) { float c = max(ln(s, 0.11, 0.11), ln(s, -0.11, 0.11)) * inner; if (c > pa) { pa = c; paint = vec3(0.74, 0.48, 0.07); } }
      float edge = ln(as, hw - 0.52, 0.12) * inner; pa = max(pa, edge);
      // stop line on the approach side, zebra crossing beyond it (traffic keeps right)
      float dEnd = s > 0.0 ? L - t : t; bool near = s > 0.0 ? flg >= 2.0 : mod(flg, 2.0) >= 1.0; float e0 = t < L * 0.5 ? t : L - t; bool cw = t < L * 0.5 ? mod(flg, 2.0) >= 1.0 : flg >= 2.0;
      if (near) pa = max(pa, seg(dEnd, 5.6, 6.0) * seg(x, 0.12, hw - med - 0.3));
      if (cw) pa = max(pa, seg(e0, 1.2, 4.6) * step(fract(s / 1.1), 0.5) * seg(as, med + 0.1, hw - 0.4));
      if (near && lanes > 1.5) { float a = dEnd - 10.0; float cx = (f - 0.5) * lw; float shaft = seg(a, 0.0, 2.2) * ln(cx, 0.0, 0.14); float hd = seg(a, -1.1, 0.0) * step(abs(cx), (a + 1.1) * 0.36); pa = max(pa, max(shaft, hd) * step(li, lanes - 0.5 - pk) * step(0.0, x)); }
    } else if (kind < -0.5) { float bay = fract(t / 2.7); pa = seg(s, 0.1, 5.0) * ln(bay * 2.7, 1.35, 0.11); paint = vec3(0.72); }
    // thermoplastic paint: whole in the hollows, scrubbed off the stones, crazed where it is old
    float old = clamp(texture2D(uNoise, q * 0.11 + 0.4).r * 0.7 + n2 * 0.3 + dark * 0.22, 0.0, 1.0); float T = mix(1.15, 0.30, smoothstep(0.38, 0.80, old)); float keep = 1.0 - smoothstep(T - 0.10, T + 0.10, h); keep *= 1.0 - tarE; pa *= keep; float rl = dot(S.c, vec3(0.333)) / 0.11; vec3 pc3 = paint * mix(0.62, 0.95, clamp(rl * 0.6, 0.0, 1.0)) * (1.0 - 0.22 * dark) * (0.86 + 0.2 * n2); base = mix(base, pc3, pa * 0.94); roughnessFactor = mix(roughnessFactor, 0.58, pa * 0.8);
    base = mix(base, vec3(0.012), tarE * 0.9); roughnessFactor = mix(roughnessFactor, 0.32, tarE);
    { float tw = abs(texture2D(uNoise, vec2(t * 0.021, floor(s * 0.4) * 0.37)).r - 0.5) * 5.0; float tar = (1.0 - smoothstep(0.022, 0.030 + px, abs(fract(s * 0.27 + tw * 0.25) - 0.5) / 0.27 + n2 * 0.012)) * smoothstep(0.48, 0.52, texture2D(uNoise, vec2(t * 0.013, floor(s * 0.27 + tw * 0.25) * 0.31)).a) * step(0.5, abs(kind)); base = mix(base, vec3(0.012), tar * 0.88); roughnessFactor = mix(roughnessFactor, 0.30, tar); h = mix(h, 0.7, tar);
      if (kind > 0.5) { float gt = mod(t, 21.0), gs = hw - as; float ing = step(0.10, gs) * step(gs, 0.52) * step(9.6, gt) * step(gt, 10.45); float slot = step(0.45, fract((gt - 9.6) / 0.071)) * step(0.14, gs) * step(gs, 0.48); base = mix(base, mix(vec3(0.09, 0.085, 0.08), vec3(0.002), mix(0.5, slot, nr)), ing); roughnessFactor = mix(roughnessFactor, 0.5, ing); h = mix(h, 0.95, ing); }
      vec2 mc = vec2(s, t) / vec2(7.0, 23.0), mi = floor(mc), mh = h22(mi + 3.0); vec2 md = (fract(mc) - 0.25 - mh * 0.5) * vec2(7.0, 23.0); float mr = length(md); float ml = step(0.45, fract(mh.x * 9.1)) * step(0.5, kind); float disc = ml * (1.0 - smoothstep(0.31, 0.314 + px, mr)), ring = ml * (1.0 - smoothstep(0.010, 0.014 + px, abs(mr - 0.33))); vec2 mg = fract(md / 0.055) - 0.5; float stud = smoothstep(0.32, 0.24, max(abs(mg.x), abs(mg.y))) * nr; base = mix(base, vec3(0.075, 0.072, 0.068) * (0.5 + 0.7 * stud) * (0.7 + 0.6 * n2), disc); base = mix(base, vec3(0.006), ring); roughnessFactor = mix(roughnessFactor, 0.42, disc); h = mix(h, 0.35 + 0.5 * stud, disc); }
    // the channel along the kerb: a cast concrete tray, dished, with an open joint every metre
    float gsd = hw - as; float tray = step(0.5, kind) * (1.0 - smoothstep(0.300, 0.304 + px, gsd)); if (tray > 0.01) { vec2 tu = vec2(t, s) * 0.55 + 0.37; Scan G = scan(tu, 8.0, vec2(dFdx(t), dFdx(s)) * 0.55, vec2(dFdy(t), dFdy(s)) * 0.55); float tj = abs(fract(t) - 0.5); vec3 gc = vec3(dot(G.c, vec3(0.333))) * vec3(1.02, 1.0, 0.94) * 1.35 * (0.8 + 0.4 * h22(vec2(floor(t + 0.5), 5.0)).x) * mix(0.42, 1.0, smoothstep(0.02, 0.24, gsd + (n1 - 0.5) * 0.16)); gc *= 1.0 - 0.9 * smoothstep(0.4925, 0.4965, tj) * clamp(0.02 / px, 0.0, 1.0); float grate = step(0.10, gsd) * step(9.6, mod(t, 21.0)) * step(mod(t, 21.0), 10.45); tray *= 1.0 - grate; base = mix(base, gc, tray); roughnessFactor = mix(roughnessFactor, G.a, tray); h = mix(h, 0.03 + G.h * 0.34, tray); sn = mix(sn, G.n * 0.14 * clamp(1.0 - px * 60.0, 0.0, 1.0), tray); } base = mix(base, vec3(0.012), step(0.5, kind) * (1.0 - smoothstep(0.004, 0.008 + px, abs(gsd - 0.309))) * 0.9);
    float gut = smoothstep(1.3, 0.05, hw - as) * step(0.1, abs(kind)); float dust = smoothstep(0.7, 0.0, hw - as) * smoothstep(0.35, 0.7, n1 * 0.6 + n2 * 0.4) * step(0.1, abs(kind)); base = mix(base, vec3(0.16, 0.135, 0.10), dust * 0.55 * (1.0 - S.h * 0.5));
    diffuseColor.rgb = base; matAO = smoothstep(-0.4, 0.45, S.h); gH = clamp(h, 0.0, 1.0); gPool = gut * 0.16 + trk * 0.035; normal = normalize(normalize(nonPerturbedNormal) + (viewMatrix * vec4(S.n.x, 0.0, S.n.y, 0.0)).xyz * (1.0 - 0.5 * pa) * (1.0 - 0.92 * tray) * 1.1 * clamp(1.2 - px * 12.0, 0.2, 1.0) + (viewMatrix * vec4(sn.x, 0.0, sn.y, 0.0)).xyz * (1.0 - 0.6 * pa) * (1.0 - tarE));
  }`,
};

/** Soil and thatch under the lawns, following the same dry patches as the blades. */
export const lawnHook = { key: 'lawn', surface: `{ float a = texture2D(uNoise, wpos.xz * 0.11).r, b = texture2D(uNoise, wpos.xz * 0.9).g; float g = dot(diffuseColor.rgb, vec3(0.333)); vec3 c = mix(vec3(0.62, 1.0, 0.30), vec3(1.25, 1.0, 0.52), smoothstep(0.48, 0.74, a * 0.65 + b * 0.35)); diffuseColor.rgb = clamp(g * 1.5, 0.02, 0.12) * c; roughnessFactor = 0.95; }` };
