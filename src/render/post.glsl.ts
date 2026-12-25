import { GLSL_CITY } from './citygi';
import { GLSL_COMMON, GLSL_FOG, GLSL_INDIRECT, GLSL_PROBE } from './glsl';

export const REC = /* glsl */`
uniform sampler2D tDepth, tNormal, tAlbedo, tSpec; uniform mat4 uProjInv, uViewInv, uView, uProj, uPrevVP, uObjDelta; uniform vec2 uTexel; uniform vec2 uNF;
vec3 octDec(vec2 e){ vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); return normalize(n); }
float linZ(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x)); }
vec3 viewPosZ(vec2 uv, float z){ vec4 c = uProjInv * vec4(uv * 2.0 - 1.0, 1.0, 1.0); vec3 v = c.xyz / c.w; return v * (z / -v.z); }
vec3 worldPos(vec2 uv, float d){ vec4 p = uProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return (uViewInv * vec4(p.xyz / p.w, 1.0)).xyz; }
`;
const H = `in vec2 vUv; out vec4 o;\n`;

/** Half-res G-buffer: view depth, octahedral normal, roughness (coat roughness where a clearcoat exists). */
export const DOWN_FRAG = H + REC + /* glsl */`uniform float uFrame;
void main(){ ivec2 f = ivec2(gl_FragCoord.xy) * 2; ivec2 b = f; float best = 0.0; bool far = ((int(gl_FragCoord.x) + int(gl_FragCoord.y)) & 1) == 0; best = far ? 0.0 : 2.0;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { float d = texelFetch(tDepth, f + ivec2(x, y), 0).r; if (far ? d > best : d < best) { best = d; b = f + ivec2(x, y); } }
  vec4 n = texelFetch(tNormal, b, 0); vec4 s = texelFetch(tSpec, b, 0); float sky = best >= 1.0 ? 1.0 : 0.0;
  o = vec4(sky > 0.5 ? 1e5 : linZ(best), n.xy, s.a > 0.5 ? 0.02 : n.z); }`;

/** Ground-truth style horizon AO on the half-res buffer. */
export const AO_FRAG = H + REC + /* glsl */`uniform sampler2D tHalf; uniform float uFrame, uAORadius; uniform int uAODirs, uAOSteps;
#define PI 3.14159265
float ign(vec2 p){ p += 5.588238 * mod(uFrame, 64.0); return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){ vec4 h = textureLod(tHalf, vUv, 0.0); if (h.x > 9e4) { o = vec4(1.0); return; }
  vec3 P = viewPosZ(vUv, h.x); vec3 N = normalize((uView * vec4(octDec(h.yz), 0.0)).xyz); vec3 V = normalize(-P);
  float rpx = uAORadius * uProj[1][1] * 0.5 / h.x; rpx = clamp(rpx, 0.004, 0.22); float asp = uTexel.y / uTexel.x; float n1 = ign(gl_FragCoord.xy), n2 = ign(gl_FragCoord.yx + 71.3); float vis = 0.0;
  for (int i = 0; i < uAODirs; i++) { float phi = (float(i) + n1) * PI / float(uAODirs); vec2 om = vec2(cos(phi), sin(phi)); vec3 dv = vec3(om, 0.0);
    vec3 orth = dv - dot(dv, V) * V; vec3 ax = normalize(cross(dv, V)); vec3 pn = N - ax * dot(N, ax); float pl = length(pn); float sg = sign(dot(orth, pn)); float cn = clamp(dot(pn, V) / max(pl, 1e-4), 0.0, 1.0); float nn = sg * acos(cn);
    float hv[2];
    for (int s = 0; s < 2; s++) { float side = s == 0 ? -1.0 : 1.0; float lo = cos(nn + side * PI * 0.5); float hc = lo;
      for (int j = 0; j < uAOSteps; j++) { float t = (float(j) + n2 + 0.02) / float(uAOSteps); t = t * t + 0.004; vec2 uv = vUv + om * side * t * rpx * vec2(1.0 / asp, 1.0); if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
        float z = textureLod(tHalf, uv, 0.0).x; vec3 S = viewPosZ(uv, z) - P; float d = length(S); float c = dot(S / d, V); float w = clamp(1.0 - d / uAORadius, 0.0, 1.0); w = smoothstep(0.0, 0.5, w); hc = max(hc, mix(lo, c, w)); }
      hv[s] = acos(clamp(hc, -1.0, 1.0)); }
    float h0 = nn + max(-hv[0] - nn, -PI * 0.5), h1 = nn + min(hv[1] - nn, PI * 0.5);
    vis += pl * 0.25 * ((cn + 2.0 * h0 * sin(nn) - cos(2.0 * h0 - nn)) + (cn + 2.0 * h1 * sin(nn) - cos(2.0 * h1 - nn))); }
  o = vec4(clamp(vis / float(uAODirs), 0.0, 1.0), h.x, 0.0, 1.0); }`;

export const AO_BLUR = H + /* glsl */`uniform sampler2D tIn; uniform vec2 uDir;
void main(){ vec2 c = textureLod(tIn, vUv, 0.0).rg; float s = c.x, w = 1.0; for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec2 t = textureLod(tIn, vUv + uDir * float(i), 0.0).rg; float k = exp(-float(i * i) * 0.12) * step(abs(t.y - c.y), 0.04 * c.y + 0.02); s += t.x * k; w += k; } o = vec4(s / w, c.y, 0.0, 1.0); }`;

export const TRACE_COMMON = /* glsl */`
vec3 ggxVNDF(vec3 V, float a, vec2 u){ vec3 h = normalize(vec3(a * V.xy, V.z)); float l = h.x * h.x + h.y * h.y; vec3 T1 = l > 1e-7 ? vec3(-h.y, h.x, 0.0) / sqrt(l) : vec3(1.0, 0.0, 0.0); vec3 T2 = cross(h, T1); float r = sqrt(u.x), p = 6.2831853 * u.y; float t1 = r * cos(p), t2 = r * sin(p); float s = 0.5 * (1.0 + h.z); t2 = (1.0 - s) * sqrt(1.0 - t1 * t1) + s * t2; vec3 n = t1 * T1 + t2 * T2 + sqrt(max(0.0, 1.0 - t1 * t1 - t2 * t2)) * h; return normalize(vec3(a * n.xy, max(0.0, n.z))); }
mat3 basis(vec3 n){ float s = n.z >= 0.0 ? 1.0 : -1.0; float a = -1.0 / (s + n.z), b = n.x * n.y * a; return mat3(vec3(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3(b, s + n.y * n.y * a, -n.y), n); }
`;

/** Screen-space part of the reflection trace. Returns hit uv + confidence. */
export const SSR_FN = /* glsl */`
uniform int uSSRSteps;
bool ssTrace(vec3 P, vec3 R, float jit, float maxD, out vec2 huv, out float conf){
  conf = 0.0; float rl = R.z > 0.0 ? min(maxD, (-P.z - 0.05) / R.z * 0.98) : maxD; if (rl < 0.02) return false; vec3 E = P + R * rl;
  vec4 a = uProj * vec4(P, 1.0), b = uProj * vec4(E, 1.0); float k0 = 1.0 / a.w, k1 = 1.0 / b.w; vec2 s0 = a.xy * k0 * 0.5 + 0.5, s1 = b.xy * k1 * 0.5 + 0.5; vec2 dl = s1 - s0;
  // clip to screen
  float c = 1.0; if (s1.x < 0.0) c = min(c, (0.0 - s0.x) / dl.x); if (s1.x > 1.0) c = min(c, (1.0 - s0.x) / dl.x); if (s1.y < 0.0) c = min(c, (0.0 - s0.y) / dl.y); if (s1.y > 1.0) c = min(c, (1.0 - s0.y) / dl.y); c = clamp(c, 0.0, 1.0);
  float N = float(uSSRSteps); float prev = 0.0; float pz = -P.z;
  for (int i = 0; i < uSSRSteps; i++) { float t = (float(i) + jit) / N; t = c * t * mix(t, 1.0, 0.45); vec2 uv = s0 + dl * t; float z = 1.0 / mix(k0, k1, t); float sz = textureLod(tHalf, uv, 0.0).x; float dz = z - sz; float th = 0.12 + abs(z - pz) * 1.4 + z * 0.012;
    if (dz > 0.012 * z * 0.4 + 0.01 && dz < th) { float lo = prev, hi = t; for (int k = 0; k < 5; k++) { float m = 0.5 * (lo + hi); vec2 q = s0 + dl * m; float mz = 1.0 / mix(k0, k1, m); if (mz > textureLod(tHalf, q, 0.0).x) hi = m; else lo = m; }
      huv = s0 + dl * hi; float fz = 1.0 / mix(k0, k1, hi); if (abs(fz - textureLod(tHalf, huv, 0.0).x) > 0.10 + fz * 0.010 + abs(z - pz) * 0.12) /* passed behind something thin */ { prev = t; pz = z; continue; }
      vec2 e = smoothstep(vec2(0.0), vec2(0.06), huv) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - huv); conf = e.x * e.y; return conf > 0.0; }
    prev = t; pz = z; }
  return false; }
vec3 histAt(vec2 huv){ float z = textureLod(tHalf, huv, 0.0).x; vec3 w = (uViewInv * vec4(viewPosZ(huv, min(z, 5e3)), 1.0)).xyz; vec4 p = uPrevVP * vec4(w, 1.0); vec2 u = p.xy / p.w * 0.5 + 0.5; if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) u = huv; return min(textureLod(tHist, u, 0.0).rgb, vec3(120.0)); }
`;

export const REFL_FRAG = H + `uniform sampler2D tHalf, tHist, tExpo, tGround; uniform mat4 uGroundVP; uniform float uGroundOn;\n` + GLSL_COMMON + REC + TRACE_COMMON + SSR_FN + /* glsl */`
void main(){ vec4 h = textureLod(tHalf, vUv, 0.0); if (h.x > 9e4 || h.w > 0.5) { o = vec4(0.0); return; }
  vec3 P = viewPosZ(vUv, h.x); vec3 N = normalize((uView * vec4(octDec(h.yz), 0.0)).xyz); vec3 V = normalize(-P); vec2 u = vec2(ign(gl_FragCoord.xy), ign(gl_FragCoord.yx + 113.7));
  float a = h.w * h.w; vec3 Hn = N; if (h.w > 0.07) { mat3 B = basis(N); Hn = B * ggxVNDF(V * B, a, u * vec2(mix(0.45, 0.8, smoothstep(0.12, 0.32, h.w)), 1.0)); } vec3 R = reflect(-V, Hn); if (dot(R, N) <= 0.0) R = reflect(-V, N);
  vec4 base = vec4(0.0); if (uGroundOn > 0.5) { vec3 Nw = octDec(h.yz); if (Nw.y > 0.8) { vec3 Pw = (uViewInv * vec4(P, 1.0)).xyz; bool sea = Pw.y < -0.7 && Pw.x < -184.0; if (sea || abs(Pw.y - 0.08) < 0.22) { vec3 Rw = (uViewInv * vec4(R, 0.0)).xyz; Rw.y = max(Rw.y, 0.004); vec4 g = uGroundVP * vec4(Pw + Rw * (sea ? 600.0 : 15.0), 1.0); vec2 gu = g.xy / g.w * 0.5 + 0.5; vec2 ed = smoothstep(vec2(-0.06), vec2(0.03), gu) * smoothstep(vec2(-0.06), vec2(0.03), 1.0 - gu); float gk = ed.x * ed.y * step(0.0, g.w); if (gk > 0.0) { vec3 gc = textureLod(tGround, clamp(gu, 0.0, 1.0), sea ? 1.2 : h.w * 7.0).rgb; float e2 = max(textureLod(tExpo, vec2(0.5), 0.0).r, 0.012), pk2 = max(gc.r, max(gc.g, gc.b)) * e2, m2 = mix(60.0, 8.0, smoothstep(0.06, 0.3, h.w)); if (pk2 > m2) gc *= m2 / pk2; gk *= smoothstep(0.5, 0.34, h.w); base = vec4(gc * gk, gk); } } } }
  vec2 q; float c; if (ssTrace(P + N * 0.01 * h.x * 0.25, R, u.x * 0.9 + 0.1, 60.0, q, c)) { c *= smoothstep(0.5, 0.36, h.w); float uExp = max(textureLod(tExpo, vec2(0.5), 0.0).r, 0.012); vec3 hc = histAt(q); float pk = max(hc.r, max(hc.g, hc.b)) * uExp, mxp = mix(40.0, 5.0, smoothstep(0.05, 0.22, h.w)); /* one lucky ray on a rough wet slab must not outshine its neighbours */ if (pk > mxp) hc *= mxp / pk; o = vec4(hc * c, c) + base * (1.0 - c); } else o = base; }`;

export const REFL_BLUR = H + /* glsl */`uniform sampler2D tIn, tHalf, tExpo; uniform vec2 uTexel; uniform float uSpread, uFrame;
float ign(vec2 p){ p += 5.588238 * mod(uFrame, 64.0); return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){ float uExp = max(textureLod(tExpo, vec2(0.5), 0.0).r, 0.012); vec4 h = textureLod(tHalf, vUv, 0.0); vec4 c = textureLod(tIn, vUv, 0.0); if (h.w > 0.5 || h.x > 9e4) { o = c; return; } float r = clamp(h.w * 15.0 - 0.3, 0.6, 3.4) * mix(1.0, uSpread, smoothstep(0.06, 0.2, h.w)), rot = ign(gl_FragCoord.xy) * 6.283 * step(1.5, uSpread); vec4 s = c; float w = 1.0; float lc = 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * uExp); s *= lc; w = lc;
  for (int i = 0; i < 8; i++) { float a = float(i) * 2.399963 + rot; vec2 q = vUv + vec2(cos(a), sin(a)) * sqrt(float(i) + 1.0) * 0.6 * r * uTexel; vec4 g = textureLod(tHalf, q, 0.0); float k = step(abs(g.x - h.x), 0.05 * h.x) * exp(-dot(g.yz - h.yz, g.yz - h.yz) * 60.0); vec4 t = textureLod(tIn, q, 0.0); k *= 1.0 / (1.0 + max(t.r, max(t.g, t.b)) * uExp); s += t * k; w += k; } o = s / w; }`;

/** Ray-marched participating media: sun shafts through the cascades + glow around lamps. */
export const VOL_FRAG = H + `#define LAMP_SH1\nuniform sampler2D tHalf;\n` + GLSL_COMMON + REC + GLSL_CITY + /* glsl */`
uniform int uVolSteps; uniform float uMie, uRoomDust; uniform vec3 uAmbFog;
float hgp(float m, float g){ float k = 1.0 + g * g - 2.0 * g * m; return (1.0 - g * g) / (12.566 * k * sqrt(k)); }
void main(){ float z = min(textureLod(tHalf, vUv, 0.0).x, 1e4); vec3 vp = viewPosZ(vUv, 1.0); vec3 rd = (uViewInv * vec4(vp, 0.0)).xyz; float len = length(rd); rd /= len; float D = min(z * len, 140.0);
  vec3 L = vec3(0.0); float T = 1.0; float prev = 0.0; float j = ign(gl_FragCoord.xy); int cv = volumeAt(uCamPos); float mu = dot(rd, uSunDir); float ph = mix(hgp(mu, 0.72), hgp(mu, -0.1), 0.35);
  for (int i = 0; i < uVolSteps; i++) { float a = (float(i) + 1.0) / float(uVolSteps); float x1 = a * a * D; float dt = x1 - prev; float x = prev + dt * j; prev = x1; vec3 p = uCamPos + rd * x;
    int v = volumeAt(p); float den = v >= 0 ? uRoomDust * (cv >= 0 ? 1.0 : 0.12) : uMie * exp(-max(p.y, 0.0) * 0.045); float e = den;
    vec3 S = uSunColor * sunShadow1(p) * ph + (v >= 0 ? vec3(0.0) : uAmbFog + cityHaze(p) * 0.035);
    ivec2 cell; int id; if (gridCell(p, cell)) for (int k = 0; k < 5; k++) { if (!gridLight(cell, k, id)) break; vec3 Lw; vec3 c = evalLight(id, p, v, Lw); S += min(c, vec3(6.0)) * hgp(dot(rd, Lw), 0.45) * 2.2; }
    float st = exp(-e * dt); L += T * S * (1.0 - st); T *= st; }
  o = vec4(L, T); }`;

/** Depth-aware smoothing of the marched light: turns the per-pixel jitter into a clean gradient. */
export const VOL_BLUR = H + /* glsl */`uniform sampler2D tIn, tHalf; uniform vec2 uDir;
void main(){ float z = min(textureLod(tHalf, vUv, 0.0).x, 200.0); vec4 s = vec4(0.0); float w = 0.0; for (int i = -4; i <= 4; i++) { vec2 q = vUv + uDir * float(i); float zz = min(textureLod(tHalf, q, 0.0).x, 200.0); float k = exp(-float(i * i) * 0.09) * exp(-abs(zz - z) / (0.12 * z + 0.4)); s += textureLod(tIn, q, 0.0) * k; w += k; } o = s / w; }`;
/** Horizontal lens streak from the brightest lights. */
export const STREAK = H + /* glsl */`uniform sampler2D tIn; uniform float uW;
void main(){ vec3 s = vec3(0.0); float w = 0.0; for (int i = -20; i <= 20; i++) { float a = abs(float(i)) / 20.0; float x = sign(float(i)) * a * a * uW; float k = pow(1.0 - a, 2.0) + 0.02; vec3 c = textureLod(tIn, vUv + vec2(x, 0.0), 0.0).rgb; c = max(c - 1.6, 0.0); c = c / (1.0 + 0.12 * max(c.r, max(c.g, c.b))); s += c * k; w += k; } o = vec4(s / w, 1.0); }`;

export const COMPOSITE_FRAG = H + `uniform sampler2D tColor, tSun, tHalf, tAO, tRefl, tVol, tGI; uniform float uUseAO, uUseRefl, uUseVol, uUseGI, uUseRTS;\n` + GLSL_COMMON.replace('uniform sampler2D uNoise;', '') + REC + GLSL_PROBE + GLSL_INDIRECT + GLSL_FOG + /* glsl */`
/** depth/normal aware 2x2 upsample weights */
void upW(vec2 uv, float z, vec3 n, out ivec2 b, out vec4 w){ vec2 hs = vec2(textureSize(tHalf, 0)); vec2 p = uv * hs - 0.5; b = ivec2(floor(p)); vec2 f = fract(p); w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) + 0.002;
  for (int i = 0; i < 4; i++) { vec4 h = texelFetch(tHalf, clamp(b + ivec2(i & 1, i >> 1), ivec2(0), ivec2(hs) - 1), 0); float k = exp(-abs(h.x - z) / (0.02 * z + 0.01)) * (0.05 + pow(max(dot(octDec(h.yz), n), 0.0), 12.0)) + 1e-5; w[i] *= k; } w /= w.x + w.y + w.z + w.w; }
vec4 up(sampler2D t, ivec2 b, vec4 w){ ivec2 m = textureSize(t, 0) - 1; return texelFetch(t, clamp(b, ivec2(0), m), 0) * w.x + texelFetch(t, clamp(b + ivec2(1, 0), ivec2(0), m), 0) * w.y + texelFetch(t, clamp(b + ivec2(0, 1), ivec2(0), m), 0) * w.z + texelFetch(t, clamp(b + ivec2(1, 1), ivec2(0), m), 0) * w.w; }
void main(){ ivec2 px = ivec2(gl_FragCoord.xy); float d = texelFetch(tDepth, px, 0).r; vec3 c = texelFetch(tColor, px, 0).rgb;
  vec3 vp = viewPosZ(vUv, 1.0); vec3 rd = (uViewInv * vec4(vp, 0.0)).xyz; float len = length(rd); rd /= len;
  if (d < 1.0) {
    float z = linZ(d); vec3 wp = uCamPos + rd * z * len; int vol = volumeAt(wp); vec4 gn = texelFetch(tNormal, px, 0); vec3 N = octDec(gn.xy); float rough = gn.z; vec4 ga = texelFetch(tAlbedo, px, 0), gs = texelFetch(tSpec, px, 0); vec3 alb = ga.rgb * ga.rgb, F0 = gs.rgb * gs.rgb; float mao = ga.a, coat = gs.a;
    if (gs.r + gs.g + gs.b + ga.r + ga.g + ga.b > 0.0) {
    vec3 V = -rd; float nv = max(dot(N, V), 0.001); vec3 R = reflect(rd, N); vol = volumeAt(wp + N * 0.03);
    ivec2 b; vec4 w; upW(vUv, z, N, b, w);
    float ao = uUseAO > 0.5 ? up(tAO, b, w).r : 1.0; float aoM = min(ao, mao);
    vec3 E = indirectIrradiance(wp, N, vol); 
    if (uUseGI > 0.5) { vec4 gi = up(tGI, b, w); E = mix(E * ao, gi.rgb, gi.a); ao = mix(ao, 1.0, gi.a); aoM = mao; }
    // coloured multi-bounce occlusion (Jimenez et al.)
    vec3 A = 2.0404 * alb - 0.3324, B = -4.7951 * alb + 0.6417, C = 2.7552 * alb + 0.6903; vec3 mb = max(vec3(aoM), ((aoM * A + B) * aoM + C) * aoM);
    c += alb / PI * E * mb;
    vec4 rf = vec4(0.0); if (uUseRefl > 0.5) rf = up(tRefl, b, w);
    float so = clamp(pow(nv + aoM, exp2(-16.0 * rough - 1.0)) - 1.0 + aoM, 0.0, 1.0);
    vec2 ab = envBRDF(rough, nv); vec3 W = F0 * ab.x + ab.y;
    vec3 Le = indirectRadiance(wp, normalize(mix(R, N, rough * rough * rough * rough)), rough, vol) * so;
    if (coat > 0.05) { float Fc = (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * coat; vec3 Lc = indirectRadiance(wp, R, 0.03, vol) * mix(so, 1.0, 0.3); Lc = Lc * (1.0 - rf.a) + rf.rgb; c = c * (1.0 - Fc) + W * Le * (1.0 - Fc) + Fc * Lc; }
    else c += W * (Le * (1.0 - rf.a) + rf.rgb);
    if (uUseRTS > 0.5) { vec4 s = texelFetch(tSun, px, 0); if (s.r + s.g + s.b > 0.0) { float rs = up(tAO, b, w).r; c += s.rgb * min(rs, s.a); } }
    }
    vec3 ro = uCamPos; float t = z * len; if (volumeAt(uCamPos) < 0 || vol < 0) { float T = fogT(ro, rd, t); c = c * T + fogInscatter(rd) * (1.0 - T); }
  }
  if (uUseVol > 0.5) { vec4 v = textureLod(tVol, vUv, 0.0); c = c * v.a + v.rgb; }
  o = vec4(max(c, vec3(0.0)), 1.0); gl_FragDepth = d; }`;

export const TAA_FRAG = H + REC + /* glsl */`uniform sampler2D tColor, tHist, tExpo; uniform vec2 uJit; uniform float uReset, uFeedback;
vec3 toY(vec3 c){ return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); } vec3 frY(vec3 c){ float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
vec3 tm(vec3 c){ return c / (1.0 + max(c.r, max(c.g, c.b))); } vec3 itm(vec3 c){ return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3); }
vec3 cat(sampler2D t, vec2 uv){ vec2 sz = vec2(textureSize(t, 0)); vec2 p = uv * sz, c = floor(p - 0.5) + 0.5, f = p - c; vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f); vec2 w12 = w1 + w2, t0 = (c - 1.0) / sz, t3 = (c + 2.0) / sz, t12 = (c + w2 / w12) / sz;
  vec4 r = vec4(textureLod(t, vec2(t12.x, t0.y), 0.0).rgb, 1.0) * (w12.x * w0.y) + vec4(textureLod(t, vec2(t0.x, t12.y), 0.0).rgb, 1.0) * (w0.x * w12.y) + vec4(textureLod(t, t12, 0.0).rgb, 1.0) * (w12.x * w12.y) + vec4(textureLod(t, vec2(t3.x, t12.y), 0.0).rgb, 1.0) * (w3.x * w12.y) + vec4(textureLod(t, vec2(t12.x, t3.y), 0.0).rgb, 1.0) * (w12.x * w3.y); return max(r.rgb / r.a, 0.0); }
// The scene may be drawn smaller than the canvas. Every frame its samples land somewhere else inside the output pixels, and the history gathers them at full size.
void main(){ vec2 inS = vec2(textureSize(tColor, 0)), outS = vec2(textureSize(tHist, 0)); ivec2 m = ivec2(inS) - 1; vec2 P = vUv * inS; ivec2 p = clamp(ivec2(floor(P + uJit)), ivec2(0), m); float up = max(outS.x / inS.x, 1.0), kw = 2.0 * up * up; float e = max(textureLod(tExpo, vec2(0.5), 0.0).r, 0.012);
  vec3 m1 = vec3(0.0), m2 = vec3(0.0); float bd = 2.0; ivec2 bp = p; vec3 cs = vec3(0.0); float cw = 1e-4, near = 1e3;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 q = clamp(p + ivec2(x, y), ivec2(0), m); vec3 s = toY(tm(texelFetch(tColor, q, 0).rgb * e)); m1 += s; m2 += s * s; float d = texelFetch(tDepth, q, 0).r; if (d < bd) { bd = d; bp = q; } vec2 of = vec2(p + ivec2(x, y)) + 0.5 - uJit - P; float d2 = dot(of, of); near = min(near, d2); float w = exp(-d2 * kw) + 1e-4; cs += s * w; cw += w; }
  vec3 cur = cs / cw; if (uReset > 0.5) { o = vec4(max(itm(max(frY(cur), 0.0)) / e, 0.0), 1.0); return; }
  vec2 uv = (vec2(bp) + 0.5) * uTexel; vec3 w = worldPos(uv, bd); float fl = texelFetch(tNormal, bp, 0).a; if (fl > 0.5 && fl < 1.5) w = (uObjDelta * vec4(w, 1.0)).xyz; vec4 pp = uPrevVP * vec4(w, 1.0); vec2 huv = pp.xy / pp.w * 0.5 + 0.5; vec2 vel = uv - uJit * uTexel - huv; huv = vUv - vel;
  vec3 mu = m1 / 9.0, sg = sqrt(max(m2 / 9.0 - mu * mu, 0.0)); if (any(lessThan(huv, vec2(0.0))) || any(greaterThan(huv, vec2(1.0)))) { o = vec4(itm(frY(cur)) / e, 1.0); return; }
  vec3 h = toY(tm(cat(tHist, huv) * e)); float sp = length(vel * outS); float g = fl > 1.5 ? 0.8 : mix(mix(1.35, 1.7, clamp(up - 1.0, 0.0, 1.0)), 0.85, clamp(sp * 0.08, 0.0, 1.0)); vec3 ex = sg * g + 1e-5; vec3 dv = h - mu; vec3 a = abs(dv / ex); float mx = max(a.x, max(a.y, a.z)); if (mx > 1.0) h = mu + dv / mx;
  float k = mix(uFeedback, 0.82, clamp(sp * 0.03, 0.0, 1.0)); if (fl > 1.5) k = min(k, 0.7); /* walkers and traffic carry no velocity: keep their history short */ k = 1.0 - (1.0 - k) * mix(1.0, clamp(exp(-near * kw) * 1.6, 0.18, 1.0), step(1.02, up)); /* a sample far from this output pixel says little about it */ vec3 r = mix(cur, h, k); o = vec4(max(itm(max(frY(r), 0.0)) / e, 0.0), 1.0); }`;

export const LUM_FRAG = H + `uniform sampler2D tIn; void main(){ vec2 p = vUv; float s = 0.0; for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) { vec3 c = textureLod(tIn, p + (vec2(x, y) - 1.0) * vec2(0.005, 0.007), 0.0).rgb; s += clamp(log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-6)), -16.0, 8.0); } vec2 q = vUv - 0.5; float w = exp(-dot(q, q) * 5.0) + 0.08; o = vec4(s / 9.0 * w, w, 0.0, 1.0); }`;
export const ADAPT_FRAG = H + `uniform sampler2D tIn, tPrev; uniform float uDt, uReset, uBias; void main(){ vec2 a = textureLod(tIn, vec2(0.5), 10.0).rg; float l = a.x / max(a.y, 1e-5); 
  // keep nights dark and noons bright: only part of the range is compensated
  float ev = clamp(l, -14.0, 6.0); float key = 0.18 * exp2(clamp((ev + 1.0) * 0.16, -1.75, 0.35)); float t = key / exp2(ev) * exp2(uBias); t = clamp(t, 0.012, 420.0); float p = textureLod(tPrev, vec2(0.5), 0.0).r; float sp = t < p ? 2.6 : 1.15; float r = uReset > 0.5 || p <= 0.0 ? t : exp2(mix(log2(p), log2(t), 1.0 - exp(-uDt * sp))); o = vec4(r, 0.0, 0.0, 1.0); }`;

/** Large-scale brightness of the picture in stops, edge-aware, for local exposure: the eye (and a phone camera) opens up in the shade and closes against the sky. */
export const LOCAL_DOWN = H + `uniform sampler2D tIn, tE; uniform vec2 uTexel; void main(){ float e = textureLod(tE, vec2(0.5), 0.0).r, s = 0.0; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec3 c = textureLod(tIn, vUv + (vec2(x, y) - 1.5) * 2.0 * uTexel, 0.0).rgb * e; s += clamp(log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5)), -12.0, 6.0); } o = vec4(s / 16.0); }`;
export const LOCAL_BLUR = H + `uniform sampler2D tIn; uniform vec2 uDir; void main(){ float c = textureLod(tIn, vUv, 0.0).r, s = c, w = 1.0; for (int i = 1; i <= 9; i++) { float x = float(i) * (1.0 + float(i) * 0.12), g = exp(-float(i * i) * 0.022); for (int k = -1; k <= 1; k += 2) { float t = textureLod(tIn, clamp(vUv + uDir * x * float(k), 0.0, 1.0), 0.0).r, d = t - c; float q = g * exp(-d * d * 0.14); s += t * q; w += q; } } o = vec4(s / w); }`;

export const BLOOM_DOWN = H + `uniform sampler2D tIn, tE; uniform vec2 uTexel; uniform float uFirst; vec3 S(vec2 d){ vec3 c = textureLod(tIn, vUv + d * uTexel, 0.0).rgb; if (uFirst > 0.5) { c *= textureLod(tE, vec2(0.5), 0.0).r; c = min(c, vec3(60.0)); } return c; }
void main(){ vec3 a = S(vec2(-1, -1)), b = S(vec2(1, -1)), c = S(vec2(-1, 1)), d = S(vec2(1, 1)), e = S(vec2(0)); vec3 f = S(vec2(-2, 0)), g = S(vec2(2, 0)), h = S(vec2(0, 2)), i = S(vec2(0, -2)); vec3 r;
  if (uFirst > 0.5) { float s = 0.0; r = vec3(0.0); 
    #define K(x, k) { float w = k / (1.0 + max(x.r, max(x.g, x.b))); r += x * w; s += w; }
    K(a, .125) K(b, .125) K(c, .125) K(d, .125) K(e, .2) K(f, .075) K(g, .075) K(h, .075) K(i, .075) r /= s; } else r = (a + b + c + d) * 0.125 + e * 0.2 + (f + g + h + i) * 0.075; o = vec4(r, 1.0); }`;
export const BLOOM_UP = H + `uniform sampler2D tIn; uniform vec2 uTexel; uniform float uK; void main(){ vec3 s = vec3(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += textureLod(tIn, vUv + vec2(x, y) * uTexel, 0.0).rgb * float((2 - abs(x)) * (2 - abs(y))); o = vec4(s / 16.0, uK); }`;

export const FINAL_FRAG = H + /* glsl */`uniform sampler2D tIn, tBloom, tE, tStreak, tLocal; uniform vec2 uTexel, uLocal; uniform float uTime, uGrain, uVig, uSharp, uBloom, uFade, uCA; uniform vec3 uTint; uniform float uSat, uContrast, uWetLens, uNeo;
// AgX (Troy Sobotka), minimal fit by Benjamin Wrensch
vec3 agx(vec3 v){ const mat3 M = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104); v = M * v; v = clamp(log2(max(v, 1e-10)), -12.47393, 4.026069); v = (v + 12.47393) / (4.026069 + 12.47393); vec3 x2 = v * v, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232; }
vec3 agxOut(vec3 v){ const mat3 M = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116); return M * v; }
vec3 lin(vec2 u){ vec3 c = textureLod(tIn, u, 0.0).rgb; return c; }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){ float E = textureLod(tE, vec2(0.5), 0.0).r; vec2 q = vUv - 0.5; vec2 ca = q * dot(q, q) * uCA;
  vec3 c = lin(vUv); if (uCA > 0.0) { c.r = lin(vUv - ca).r; c.b = lin(vUv + ca).b; }
  if (uSharp > 0.0) { vec3 n = lin(vUv + vec2(0, uTexel.y)), s = lin(vUv - vec2(0, uTexel.y)), e = lin(vUv + vec2(uTexel.x, 0)), w = lin(vUv - vec2(uTexel.x, 0)); vec3 k = 1.0 / (1.0 + c * E); vec3 mn = min(c, min(min(n, s), min(e, w))) * E, mx = max(c, max(max(n, s), max(e, w))) * E; mn = mn / (1.0 + mn); mx = mx / (1.0 + mx); vec3 a = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0)); vec3 wt = a * -uSharp * 0.2; c = max((c + (n + s + e + w) * wt) / (1.0 + 4.0 * wt), 0.0); }
  c *= E; { float b = textureLod(tLocal, vUv, 0.0).r, d = b + 2.3; c *= exp2(d < 0.0 ? max(d, -5.0) * -uLocal.x : min(d, 5.0) * -uLocal.y); }
  vec3 b = textureLod(tBloom, vUv, 0.0).rgb; c = mix(c, b * mix(vec3(1.0), vec3(1.10, 0.97, 0.98), uNeo), uBloom); { vec3 k = textureLod(tStreak, vUv, 0.0).rgb; float kl = dot(k, vec3(0.3, 0.5, 0.2)); c += mix(k, kl * vec3(0.35, 0.75, 1.5), 0.45) * 0.16 * uNeo; } c *= 1.0 - uVig * dot(q, q) * 1.1; c *= uTint;
  vec3 v = agx(c); float l = dot(v, vec3(0.2126, 0.7152, 0.0722)); v = pow(max(v, 0.0), vec3(uContrast)); v = l + uSat * (v - l); v = agxOut(v); v = mix(v, v * v * (3.0 - 2.0 * clamp(v, 0.0, 1.0)), 0.36 * uNeo); { float l2 = dot(v, vec3(0.2126, 0.7152, 0.0722)); vec3 sh = vec3(-0.012, 0.010, 0.030), hi = vec3(0.028, -0.012, 0.022); v += uNeo * (sh * (1.0 - smoothstep(0.0, 0.42, l2)) * smoothstep(0.0, 0.06, l2) + hi * smoothstep(0.35, 0.9, l2) * (1.0 - smoothstep(0.92, 1.0, l2))); float mx = max(v.r, max(v.g, v.b)), mn = min(v.r, min(v.g, v.b)); v = mix(vec3(l2), v, 1.0 + uNeo * 0.30 * (1.0 - (mx - mn))); } v = clamp(v, 0.0, 1.0);
  float g = hash(gl_FragCoord.xy + fract(uTime) * 517.0) - 0.5; v += g * uGrain * (1.0 - 0.6 * l) + (hash(gl_FragCoord.yx + 7.0) - 0.5) / 255.0; o = vec4(v * uFade, 1.0); }`;
