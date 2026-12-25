import { GLSL_CITY } from './citygi';
import { CASCADES, MAX_VOLUMES } from './globals';

/** Declarations + helpers for direct lighting. Included in every lit fragment shader and in the volumetric/RT passes. */
export const GLSL_COMMON = /* glsl */`
#ifndef PI
#define PI 3.141592653589793
#endif
uniform float uTime; uniform float uFrame; uniform vec4 uRes; uniform vec3 uCamPos; uniform vec2 uMip;
uniform vec3 uSunDir; uniform vec3 uSunColor;
uniform highp sampler2D uShadowNear; uniform highp sampler2D uShadowFar;
uniform mat4 uShadowMat[${CASCADES}]; uniform vec4 uShadowInfo[${CASCADES}]; uniform vec2 uShadowTaps;
uniform highp sampler2D uLightTex; uniform highp usampler2D uGridTex; uniform vec4 uGridInfo;
uniform vec3 uVolMin[${MAX_VOLUMES}]; uniform vec3 uVolMax[${MAX_VOLUMES}]; uniform int uVolCount;
uniform sampler2D uNoise;

float ign(vec2 p){ p += 5.588238 * mod(uFrame, 64.0); return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 vogel(int i, float n, float phi){ float r = sqrt((float(i) + 0.5) / n); float t = float(i) * 2.39996323 + phi; return r * vec2(cos(t), sin(t)); }

float shadowTexel(int c, vec2 uv){
  // each atlas holds two cascades side by side
  vec2 a = vec2((uv.x + float(c & 1)) * 0.5, uv.y);
#ifdef RT_PASS // the ray pass is at the 16-sampler limit: it only reads the two wide cascades
  return textureLod(uShadowFar, a, 0.0).r;
#else
  return c < 2 ? textureLod(uShadowNear, a, 0.0).r : textureLod(uShadowFar, a, 0.0).r;
#endif
}
float cascadeShadow(int c, vec3 wp, float phi){
  vec4 h = uShadowMat[c] * vec4(wp, 1.0); vec3 sc = h.xyz;
  vec4 inf = uShadowInfo[c];
  float texelUV = inf.w;            // one texel in uv units of the cascade
  float worldToUV = texelUV / inf.x;
  float z = sc.z;
  float range = inf.y;
  float search = clamp(5.0 * worldToUV * 0.05, texelUV * 1.5, texelUV * 24.0);
  // blocker search
  float bSum = 0.0, bN = 0.0;
  int nb = int(uShadowTaps.x);
  for (int i = 0; i < nb; i++) {
    vec2 o = vogel(i, float(nb), phi) * search;
    float d = shadowTexel(c, clamp(sc.xy + o, texelUV, 1.0 - texelUV));
    if (d < z) { bSum += d; bN += 1.0; }
  }
  if (bN < 0.5) return 1.0;
  float dist = (z - bSum / bN) * range;                 // metres between occluder and receiver
  float pen = clamp(dist * 0.0105 * worldToUV, texelUV * 1.1, search * 1.6);
  float s = 0.0; int n = int(uShadowTaps.y);
  for (int i = 0; i < n; i++) {
    vec2 o = vogel(i, float(n), phi) * pen;
    s += step(z, shadowTexel(c, clamp(sc.xy + o, texelUV, 1.0 - texelUV)));
  }
  return s / float(n);
}
float sunShadow(vec3 wp, vec3 n, vec2 frag){
  float phi = ign(frag) * 6.2831853;
  float ndl = clamp(dot(n, uSunDir), 0.0, 1.0);
  for (int c = 0; c < ${CASCADES}; c++) {
    vec4 inf = uShadowInfo[c];
    vec3 p = wp + n * inf.x * (1.2 + 2.2 * (1.0 - ndl)) + uSunDir * inf.x * 1.2;
    vec3 sc = (uShadowMat[c] * vec4(p, 1.0)).xyz;
    vec2 e = abs(sc.xy - 0.5);
    float m = max(e.x, e.y);
    if (m < 0.485 && sc.z > 0.0 && sc.z < 1.0) {
      // dithered cascade cross-fade
      if (c < ${CASCADES - 1} && m > 0.45 && fract(phi * 7.31) < (m - 0.45) / 0.035) continue;
      return cascadeShadow(c, p, phi);
    }
  }
  return 1.0;
}
/** Cheap single tap, for volumetrics and ray hits. */
float sunShadow1(vec3 wp){
#ifdef RT_PASS
  for (int c = 2; c < ${CASCADES}; c++) {
#else
  for (int c = 0; c < ${CASCADES}; c++) {
#endif
    vec3 sc = (uShadowMat[c] * vec4(wp + uSunDir * uShadowInfo[c].x * 2.5, 1.0)).xyz;
    vec2 e = abs(sc.xy - 0.5);
    if (max(e.x, e.y) < 0.49 && sc.z > 0.0 && sc.z < 1.0) return step(sc.z, shadowTexel(c, sc.xy));
  }
  return 1.0;
}
uniform vec3 uVolBound[2];
int volumeAt(vec3 p){
  if (any(lessThan(p, uVolBound[0])) || any(greaterThan(p, uVolBound[1]))) return -1;
  for (int i = 0; i < uVolCount; i++) if (all(greaterThan(p, uVolMin[i])) && all(lessThan(p, uVolMax[i]))) return i;
  return -1;
}
/** Fetches the k-th light affecting p. Returns false when the list ends. */
bool gridLight(ivec2 cell, int k, out int id){
  uvec4 t = texelFetch(uGridTex, ivec2(cell.x * 6 + (k >> 2), cell.y), 0);
  int j = k & 3; uint v = j == 0 ? t.x : j == 1 ? t.y : j == 2 ? t.z : t.w;
  id = int(v) - 1; return v > 0u;
}
bool gridCell(vec3 p, out ivec2 cell){
  cell = ivec2(floor((p.xz - uGridInfo.xy) / uGridInfo.z)); int n = int(uGridInfo.w);
  return cell.x >= 0 && cell.y >= 0 && cell.x < n && cell.y < n;
}
#if defined(LAMP_SH) || defined(LAMP_SH1)
uniform mat4 uLampMat[16]; uniform vec4 uLampInf[16]; uniform vec2 uLampRes; const float z_bias = 0.004; vec3 lampN = vec3(0.0);
float lampTexel(int s, vec2 uv){ if (s < 4) return textureLod(uShadowNear, (vec2(s & 1, s >> 1) + uv) * 0.5, 0.0).r; int k = s - 4; return textureLod(uShadowFar, (vec2(k & 3, k >> 2) + uv) / vec2(4.0, 3.0), 0.0).r; }
/** Shadow of one lamp: blocker search, then a penumbra that widens with distance from the blocker. */
float lampShadow(int s, vec3 p, float dist){
  vec4 inf = uLampInf[s]; if (inf.w < 0.01) return 1.0; float tx = s < 4 ? uLampRes.x : uLampRes.y; vec4 h = uLampMat[s] * vec4(p + lampN * (0.014 + dist * inf.z * tx * 1.7), 1.0); if (h.w < inf.x) return 1.0; vec2 uv = h.xy / h.w; vec2 e = abs(uv - 0.5); float m = max(e.x, e.y); if (m > 0.496) return 1.0;
  float z = h.w - 0.012 - z_bias * h.w, n = inf.x, f = inf.y, phi = ign(gl_FragCoord.xy) * 6.2831853, lo = tx * 1.2, hi = 1.0 - lo; float sr = clamp(0.16 / (h.w * inf.z), tx * 2.0, 0.045); float bs = 0.0, bn = 0.0; int nb = int(uShadowTaps.x);
  for (int i = 0; i < nb; i++) { float d = lampTexel(s, clamp(uv + vogel(i, float(nb), phi) * sr, lo, hi)); d = n * f / (f - d * (f - n)); if (d < z) { bs += d; bn += 1.0; } }
  if (bn < 0.5) return 1.0; bs /= bn; float pen = clamp((z - bs) / bs * 0.11 / (h.w * inf.z), tx * 1.1, sr * 1.3); float k = 0.0; int nt = int(uShadowTaps.y);
  for (int i = 0; i < nt; i++) { float d = lampTexel(s, clamp(uv + vogel(i, float(nt), phi) * pen, lo, hi)); k += step(z, n * f / (f - d * (f - n))); }
  return mix(1.0, k / float(nt), inf.w * smoothstep(0.496, 0.44, m)); }
#endif
/** Irradiance direction + colour of light id at p. vol = interior volume of the receiver. */
vec3 evalLight(int id, vec3 p, int vol, out vec3 L){
  vec4 a = texelFetch(uLightTex, ivec2(0, id), 0), b = texelFetch(uLightTex, ivec2(1, id), 0), c = texelFetch(uLightTex, ivec2(2, id), 0), d = texelFetch(uLightTex, ivec2(3, id), 0);
  vec3 v = a.xyz - p; float d2 = dot(v, v); L = v * inversesqrt(max(d2, 1e-6));
  int bx = int(d.x); if (bx >= 0 && bx != vol) return vec3(0.0); if (bx == -2 && vol >= 0) return vec3(0.0);
  float f = d2 / (a.w * a.w); f = clamp(1.0 - f * f, 0.0, 1.0); f *= f / max(d2, d.y);
  float ca = dot(-L, c.xyz); f *= smoothstep(b.w, c.w, ca);
  if (d.z > 0.5) { // car headlamp: flat cut-off, wide spread
    vec3 r = normalize(cross(c.xyz, vec3(0.,1.,0.))); vec3 u = cross(r, c.xyz);
    float el = dot(-L, u), az = dot(-L, r);
    f *= smoothstep(0.012, -0.03, el) * exp(-az * az * 5.0) * smoothstep(-0.55, -0.08, el);
  }
#ifdef LAMP_SH1
  if (d.w > 0.5) { int s = int(d.w + 0.5) - 1; vec4 inf = uLampInf[s], h = uLampMat[s] * vec4(p, 1.0); if (inf.w > 0.01 && h.w > inf.x) { vec2 uv = h.xy / h.w; vec2 e = abs(uv - 0.5); if (max(e.x, e.y) < 0.49) { float q = lampTexel(s, uv), n = inf.x, r = inf.y; f *= mix(1.0, step(h.w - 0.05, n * r / (r - q * (r - n))), inf.w); } } }
#endif
#ifdef LAMP_SH
  if (d.w > 0.5 && f * max(b.r, max(b.g, b.b)) > 1e-5) f *= lampShadow(int(d.w + 0.5) - 1, p, sqrt(d2));
#endif
  return b.rgb * f;
}
`;

export const GLSL_PROBE = /* glsl */`
uniform highp sampler3D uProbeTex; uniform vec4 uVolPrb[${MAX_VOLUMES}]; uniform vec3 uProbeDim;
uniform vec3 uVolAmbient[${MAX_VOLUMES}]; uniform vec3 uGroundBounce;
/** SH-L1 irradiance of one interior volume; every volume owns a block of slices in the atlas, so light never leaks through walls. */
void probeSH(int v, vec3 p, out vec3 c0, out vec3 c1, out vec3 c2, out vec3 c3){
  vec3 mn = uVolMin[v] + 0.25, mx = uVolMax[v] - 0.25; vec3 t = clamp((p - mn) / (mx - mn), 0.0, 1.0); vec4 r = uVolPrb[v];
  vec2 xy = (t.xy * (r.xy - 1.0) + 0.5) / uProbeDim.xy; float z = t.z * (r.z - 1.0) + 0.5 + r.w; float d = 1.0 / uProbeDim.z;
  c0 = textureLod(uProbeTex, vec3(xy, z * d), 0.0).rgb; c1 = textureLod(uProbeTex, vec3(xy, (z + r.z) * d), 0.0).rgb; c2 = textureLod(uProbeTex, vec3(xy, (z + 2.0 * r.z) * d), 0.0).rgb; c3 = textureLod(uProbeTex, vec3(xy, (z + 3.0 * r.z) * d), 0.0).rgb;
}
vec3 volIrradiance(int v, vec3 p, vec3 n){
  if (uVolPrb[v].w < 0.0) return uVolAmbient[v];
  vec3 c0, c1, c2, c3; probeSH(v, p + n * 0.18, c0, c1, c2, c3); return max(c0 + c1 * n.x + c2 * n.y + c3 * n.z, c0 * 0.08);
}
`;

/** Indirect light: sky + visibility volume + interior probes. Used by the deferred pass and by forward transparents. */
export const GLSL_INDIRECT = GLSL_CITY + /* glsl */`
uniform samplerCube uEnvSky; uniform samplerCube uEnvRoom; uniform vec2 uEnvLod; uniform vec3 uRoomPos; uniform int uRoomVol; uniform float uEnvScale, uStreet;
uniform highp sampler3D uVisTex; uniform vec3 uVisMin; uniform vec3 uVisSize;
vec3 envSky(vec3 d, float r){ return textureLod(uEnvSky, d, uEnvLod.x * r * (2.0 - r)).rgb * uEnvScale; }
vec3 envRoom(vec3 d, float r){ return textureLod(uEnvRoom, d, uEnvLod.y * r * (2.0 - r)).rgb; }
vec4 skyVis(vec3 p){
  vec3 t = (p - uVisMin) / uVisSize;
  float edge = smoothstep(0.0, 0.03, min(min(t.x, t.z), min(1.0 - t.x, 1.0 - t.z)));
  vec4 v = textureLod(uVisTex, clamp(t.xzy, 0.0, 1.0), 0.0); v = vec4(v.x, v.yzw * 2.0 - 1.0);
  v = mix(vec4(1.0, 0.0, 0.0, 0.0), v, edge * step(t.y, 1.0)); return v;
}
float skyVisN(vec4 v, vec3 n){ return clamp(v.x + dot(v.yzw, n) , 0.03, 1.0); }
vec3 indirectIrradiance(vec3 p, vec3 n, int vol){
  if (vol >= 0) return volIrradiance(vol, p, n);
  float v = skyVisN(skyVis(p + n * 1.2), n);
  vec3 sky = envSky(n, 1.0) * PI;
  return sky * v + uGroundBounce * (1.0 - v) * (0.55 + 0.45 * clamp(-n.y + 0.5, 0.0, 1.0)) * (1.0 - 0.9 * cityIn(p)) + cityLight(p + n * 1.6, n);
}
vec3 indirectRadiance(vec3 p, vec3 r, float rough, int vol){
  if (vol >= 0) {
#ifdef RT_PASS
    return volIrradiance(vol, p, r) / PI;
#else
    if (vol != uRoomVol) return volIrradiance(vol, p, r) / PI;
    vec3 a = (uVolMin[vol] - p) / r, b = (uVolMax[vol] - p) / r; vec3 m = max(a, b); float t = min(m.x, min(m.y, m.z));
    vec3 q = p + r * t - uRoomPos;
    return envRoom(normalize(q), rough);
#endif
  }
  float v = skyVisN(skyVis(p + r * 2.0), r);
  vec3 s = envSky(r, rough);
  s = mix(mix(uGroundBounce, cityLight(p + r * 2.0, r), cityIn(p)) / PI, s, smoothstep(0.05, 0.75, v));
#ifndef RT_PASS
  if (uStreet > 0.0) { // the street around the viewer, with the parallax of a canyon some 30 m wide
    vec3 h = vec3(17.0, 60.0, 17.0), c = vec3(uRoomPos.x, 59.9, uRoomPos.z), q = clamp(p, c - h * 0.98, c + h * 0.98), a = (c - h - q) / r, b = (c + h - q) / r, m = max(a, b); float t = min(m.x, min(m.y, m.z));
    s = mix(s, envRoom(normalize(q + r * t - uRoomPos), rough), uStreet * exp(-max(distance(p, uRoomPos) - 30.0, 0.0) * 0.011));
  }
#endif
  return s;
}
vec2 envBRDF(float rough, float nv){
  vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022), c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = rough * c0 + c1; float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; return vec2(-1.04, 1.04) * a + r.zw;
}
`;

export const GLSL_FOG = /* glsl */`
uniform vec4 uFog;
/** Analytic exponential height fog along a view ray. x: transmittance */
float fogT(vec3 ro, vec3 rd, float t){
  float b = uFog.y; float k = rd.y * b; float base = uFog.x * exp(-max(ro.y, 0.0) * b);
  float od = abs(k * t) < 1e-3 ? base * t : base * (1.0 - exp(-clamp(k * t, -40.0, 40.0))) / k;
  return exp(-min(od, 20.0));
}
vec3 fogInscatter(vec3 rd){
  float mu = max(dot(rd, uSunDir), 0.0);
  vec3 sky = textureLod(uEnvSky, normalize(vec3(rd.x, 0.07 + max(rd.y, 0.0) * 0.5, rd.z)), 1.6).rgb * uEnvScale;
  return sky * uFog.w + uSunColor * (0.004 * pow(mu, 8.0)) + uFog.z * mix(vec3(0.0050, 0.0021, 0.0027), vec3(0.0012, 0.0033, 0.0046), smoothstep(-0.5, 0.7, rd.x * 0.6 + rd.z * 0.5)) * exp(-max(rd.y, 0.0) * 3.5);
}
`;

export const GLSL_WET = /* glsl */`
uniform highp sampler2D uHeightTex; uniform vec4 uHeightRect; uniform float uWet, uPuddle, uRain;
float rainExposure(vec3 wp){
  vec2 uv = (wp.xz - uHeightRect.xy) * uHeightRect.zw;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 1.0;
  float e = 1.4 * uHeightRect.z; float s = 0.0;
  s += step(textureLod(uHeightTex, uv, 0.0).r, wp.y + 0.35);
  s += step(textureLod(uHeightTex, uv + vec2(e, 0.3 * e), 0.0).r, wp.y + 0.35);
  s += step(textureLod(uHeightTex, uv + vec2(-0.4 * e, e), 0.0).r, wp.y + 0.35);
  s += step(textureLod(uHeightTex, uv - vec2(e, e) * 0.7, 0.0).r, wp.y + 0.35);
  return s * 0.25;
}
vec2 rippleLayer(vec2 p, float t){
  vec2 c = floor(p), f = fract(p) - 0.5; vec2 h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453);
  float ph = fract(t + h.x * 7.0); vec2 o = f - (h - 0.5) * 0.55; float d = length(o);
  float w = d - ph * 0.42; float a = sin(w * 62.0) * exp(-w * w * 900.0) * (1.0 - ph) * (1.0 - ph);
  return o / max(d, 1e-3) * a;
}
vec2 ripples(vec2 p){ return rippleLayer(p * 3.1, uTime * 1.35) + rippleLayer(p * 4.3 + 17.3, uTime * 1.6 + 0.4) + rippleLayer(p * 5.9 + 5.1, uTime * 1.9 + 0.7); }
`;
