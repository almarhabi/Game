import * as THREE from 'three';
import { MeshBVH, MeshBVHUniformStruct, BVHShaderGLSL, CENTER } from 'three-mesh-bvh';
import { GLSL_COMMON, GLSL_INDIRECT, GLSL_PROBE } from './glsl';
import { REC, SSR_FN, TRACE_COMMON } from './post.glsl';
import { draw, pass, rt } from './fsq';
import { G } from './globals';

export interface RayTracer { ready: boolean; reflection: any; gi: any; shadow: any; resize(w: number, h: number): void; render(r: THREE.WebGLRenderer, U: any, frame: number, reset: boolean, vpNoJ: THREE.Matrix4): void }
export interface RTCar { kind: number; m: THREE.Matrix4; color: THREE.Color }
export interface RTBox { min: THREE.Vector3; max: THREE.Vector3; color: THREE.Color; on: boolean }
const CARS = 6, BOXES = 10, W = 4096;

const TRACE = `layout(location = 0) out vec4 oG; layout(location = 1) out vec4 oR; layout(location = 2) out vec4 oS; in vec2 vUv;
uniform sampler2D tHalf, tHist;\n#define RT_PASS\n` + GLSL_COMMON + REC + GLSL_PROBE + GLSL_INDIRECT + TRACE_COMMON + SSR_FN + BVHShaderGLSL.common_functions + BVHShaderGLSL.bvh_struct_definitions + BVHShaderGLSL.bvh_ray_functions + /* glsl */`
uniform float uNight; uniform vec3 uSkyAmb; uniform BVH bvh; uniform usampler2D tTint; uniform sampler2D tMat;
uniform int uCarN; uniform mat4 uCarInv[${CARS}]; uniform vec4 uCarOff[${CARS}]; uniform vec3 uCarMin[${CARS}], uCarMax[${CARS}], uCarCol[${CARS}];
uniform int uBoxN; uniform vec3 uBoxMin[${BOXES}], uBoxMax[${BOXES}], uBoxCol[${BOXES}];
uint hs; float rnd(){ hs = hs * 747796405u + 2891336453u; uint w = ((hs >> ((hs >> 28u) + 4u)) ^ hs) * 277803737u; w = (w >> 22u) ^ w; return float(w) / 4294967296.0; }
bool slab(vec3 o, vec3 id, vec3 a, vec3 b, out float t0, out vec3 n){ vec3 p = (a - o) * id, q = (b - o) * id; vec3 mn = min(p, q), mx = max(p, q); t0 = max(mn.x, max(mn.y, mn.z)); float t1 = min(mx.x, min(mx.y, mx.z)); n = -sign(id) * step(vec3(t0 - 1e-5), mn); return t1 > max(t0, 0.0); }
/** outgoing radiance of a hit point: sun through the shadow maps, nearby lamps, probe/sky ambient, own emission */
vec3 shade(vec3 P, vec3 N, vec3 rd, vec3 alb, vec3 emi, int type){
  int v = volumeAt(P + N * 0.03);
  if (type == 1) { float F = 0.04 + 0.96 * pow(1.0 - clamp(dot(-rd, N), 0.0, 1.0), 5.0); vec2 g = abs(N.x) > 0.5 ? P.zy : P.xy; vec2 c = floor(g / vec2(2.4, 3.3)); vec2 h = fract(sin(vec2(dot(c, vec2(12.9898, 78.233)), dot(c, vec2(39.346, 11.135)))) * 43758.5453); return envSky(reflect(rd, N), 0.05) * F + uSkyAmb * 0.012 + mix(vec3(1.0, 0.68, 0.36), vec3(0.85, 0.93, 1.0), step(0.6, h.y)) * step(0.62, h.x) * uNight * 0.04; }
  if (type == 2) { vec3 R = reflect(rd, N); return alb * indirectRadiance(P, R, 0.25, v) + emi; }
  vec3 L = vec3(0.0); float nl = dot(N, uSunDir); if (nl > 0.0) L += uSunColor * nl * sunShadow1(P + N * 0.04);
  ivec2 cell; int id; if (gridCell(P, cell)) for (int k = 0; k < 5; k++) { if (!gridLight(cell, k, id)) break; vec3 Lw; vec3 c = evalLight(id, P, v, Lw); L += c * max(dot(N, Lw), 0.0); }
  L += indirectIrradiance(P, N, v); return alb * L / PI + emi; }
void main(){
  oG = vec4(0.0); oR = vec4(0.0); oS = vec4(1.0); vec4 h = textureLod(tHalf, vUv, 0.0); if (h.x > 9e4) return; ivec2 px = ivec2(gl_FragCoord.xy); hs = uint(px.x) * 1973u + uint(px.y) * 9277u + uint(uFrame) * 26699u; rnd();
  vec2 xuv = vUv; float bz = 1e9; for (int i = 0; i < 4; i++) { ivec2 q = px * 2 + ivec2(i & 1, i >> 1); float e = abs(linZ(texelFetch(tDepth, q, 0).r) - h.x); if (e < bz) { bz = e; xuv = (vec2(q) + 0.5) * uTexel; } }
  vec3 Pv = viewPosZ(xuv, h.x); vec3 P = (uViewInv * vec4(Pv, 1.0)).xyz; vec3 N = octDec(h.yz); vec3 V = normalize(uCamPos - P); float eps = 0.004 + h.x * 0.0012; vec3 Po = P + N * eps + V * eps * 0.5; int vol = volumeAt(P + N * 0.03);
  float br = ign(gl_FragCoord.xy), b2 = ign(gl_FragCoord.yx + 47.3);
  for (int k = 0; k < 3; k++) {
    vec3 rd; float tm; bool anyHit = false;
    if (k == 0) { if (max(uSunColor.r, uSunColor.b) <= 1e-5 || dot(N, uSunDir) <= 0.0 || h.x > 220.0) { continue; } float a = 6.2831853 * br, r = sqrt(b2) * 0.0060; mat3 B = basis(uSunDir); rd = normalize(uSunDir + (B[0] * cos(a) + B[1] * sin(a)) * r); tm = 260.0; anyHit = true; }
    else if (k == 1) { float u = rnd(), a = 6.2831853 * rnd(); float r = sqrt(u); mat3 B = basis(N); rd = normalize(B * vec3(r * cos(a), r * sin(a), sqrt(1.0 - u))); tm = 160.0; }
    else { if (h.w > 0.55) continue; vec3 Hn = N; if (h.w > 0.05) { mat3 B = basis(N); Hn = B * ggxVNDF(V * B, h.w * h.w, vec2(rnd() * 0.85, rnd())); } rd = reflect(-V, Hn); if (dot(rd, N) <= 0.0) rd = reflect(-V, N); if (dot(rd, N) <= 0.0) rd = normalize(rd + N * (0.01 - dot(rd, N))); tm = 600.0; }
    float best = tm; int hitObj = -9; uvec4 fi = uvec4(0u); vec3 fn = vec3(0.0, 1.0, 0.0), bc = vec3(0.0); float sd = 1.0; vec3 idr = 1.0 / rd;
    for (int i = 0; i < uBoxN; i++) { float t0; vec3 n; if (slab(Po, idr, uBoxMin[i], uBoxMax[i], t0, n) && t0 > 0.0 && t0 < best) { best = t0; fn = n; hitObj = 100 + i; } }
    // object -1 is the static city, the rest are moving cars traced in their own space
    for (int c = -1; c < uCarN; c++) { if (anyHit && hitObj > -9) break; vec3 o = Po, d = rd; if (c >= 0) { o = (uCarInv[c] * vec4(Po, 1.0)).xyz; d = mat3(uCarInv[c]) * rd; float t0; vec3 n; if (!slab(o, 1.0 / d, uCarMin[c], uCarMax[c], t0, n) || t0 > best) continue; o += uCarOff[c].xyz; }
      int sp = 0; uint stack[40]; stack[0] = 0u;
      while (sp > -1 && sp < 39) { uint ni = stack[sp]; sp--; float bd; if (!intersectsBVHNodeBounds(o, d, bvh.bvhBounds, ni, bd) || bd > best) continue; uvec2 inf = uTexelFetch1D(bvh.bvhContents, ni).xy;
        if ((inf.x & 0xffff0000u) != 0u) { float dd = best; if (intersectTriangles(bvh.position, bvh.index, inf.y, inf.x & 0xffffu, o, d, best, fi, fn, bc, sd, dd)) { hitObj = c; if (anyHit) break; } }
        else { uint l = ni + 1u, r = ni + inf.y; bool lr = d[inf.x & 0xffffu] >= 0.0; sp++; stack[sp] = lr ? r : l; sp++; stack[sp] = lr ? l : r; } } }
    if (k == 0) { oS = vec4(hitObj > -9 ? 0.0 : 1.0, 0.0, 0.0, 1.0); continue; }
    vec3 L; vec3 Ph = Po + rd * best;
    if (hitObj <= -9) { L = envSky(rd, k == 1 ? 0.3 : h.w * 0.5); if (rd.y < 0.0) { float t = (Po.y + 1.55) / -rd.y; vec3 q = Po + rd * t; if (q.x < -184.0) { vec3 R = vec3(rd.x, -rd.y, rd.z); float F = 0.02 + 0.98 * pow(1.0 - clamp(-rd.y, 0.0, 1.0), 5.0); L = envSky(R, 0.12) * F + uSkyAmb * vec3(0.012, 0.03, 0.04); } else L = uGroundBounce / PI; } if (vol >= 0 && k == 1) L = min(L, vec3(30.0)); }
    else {
      vec3 alb, emi = vec3(0.0); int type = 0;
      if (hitObj >= 100) { alb = uBoxCol[hitObj - 100]; }
      else { if (dot(fn, hitObj >= 0 ? mat3(uCarInv[hitObj]) * rd : rd) > 0.0) fn = -fn; if (hitObj >= 0) fn = normalize(transpose(mat3(uCarInv[hitObj])) * fn); uvec4 tt = uTexelFetch1D(tTint, fi.x); int mi = int(tt.a); vec4 m0 = texelFetch(tMat, ivec2(mi, 0), 0), m1 = texelFetch(tMat, ivec2(mi, 1), 0); alb = m0.rgb * vec3(tt.rgb) / 255.0; type = int(m0.a); emi = m1.rgb * (k == 1 ? m1.a : 1.0); if (type == 3) { alb = uCarCol[max(hitObj, 0)]; type = 0; } }
      L = shade(Ph, fn, rd, alb, emi, type); if (k == 2 && hitObj >= 0) L += envSky(reflect(rd, fn), 0.1) * (0.04 + 0.5 * pow(1.0 - abs(dot(rd, fn)), 5.0));
    }
    if (k == 1) { L = min(L, vec3(40.0)); oG = vec4(L * PI, 1.0); }
    else {
      // hits that are visible on screen reuse last frame's fully textured shading; the screen march adds foliage and people, which are not in the BVH
      if (hitObj > -9) { vec4 c = uProj * uView * vec4(Ph, 1.0); if (c.w > 0.0) { vec2 u = c.xy / c.w * 0.5 + 0.5; if (all(greaterThan(u, vec2(0.005))) && all(lessThan(u, vec2(0.995)))) { float z = textureLod(tHalf, u, 0.0).x; if (abs(z - c.w) < 0.02 * c.w + 0.03) { vec2 e = smoothstep(vec2(0.0), vec2(0.04), u) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - u); L = mix(L, histAt(u), e.x * e.y); } } } }
      vec2 q; float cf; vec3 rv = (uView * vec4(rd, 0.0)).xyz; if (ssTrace(Pv + (uView * vec4(N, 0.0)).xyz * 0.01 * h.x * 0.25, rv, br * 0.9 + 0.1, min(best, 60.0), q, cf)) { vec3 w = (uViewInv * vec4(viewPosZ(q, textureLod(tHalf, q, 0.0).x), 1.0)).xyz; if (distance(w, Po) < best * 0.97) L = mix(L, histAt(q), cf); }
      float f = smoothstep(0.55, 0.42, h.w); oR = vec4(min(L, vec3(150.0)) * f, f); }
  }
}`;

const TEMPORAL = `layout(location = 0) out vec4 oG; layout(location = 1) out vec4 oR; layout(location = 2) out vec4 oS; in vec2 vUv; uniform sampler2D tHalf, tG, tR, tS, hG, hR, hS; uniform float uReset;\n` + REC + /* glsl */`
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(tHalf, 0) - 1; vec4 h = texelFetch(tHalf, p, 0); vec4 g = texelFetch(tG, p, 0), r = texelFetch(tR, p, 0); float s = texelFetch(tS, p, 0).r; if (h.x > 9e4) { oG = vec4(0.0); oR = vec4(0.0); oS = vec4(1.0, 1e5, 0.0, 0.0); return; }
  vec3 w = (uViewInv * vec4(viewPosZ(vUv, h.x), 1.0)).xyz; float fl = texelFetch(tNormal, p * 2, 0).a; if (fl > 0.5 && fl < 1.5) w = (uObjDelta * vec4(w, 1.0)).xyz; vec4 c = uPrevVP * vec4(w, 1.0); vec2 u = c.xy / c.w * 0.5 + 0.5; vec4 ps = textureLod(hS, u, 0.0); vec4 pg = textureLod(hG, u, 0.0), pr = textureLod(hR, u, 0.0);
  bool ok = uReset < 0.5 && all(greaterThan(u, vec2(0.0))) && all(lessThan(u, vec2(1.0))) && abs(ps.g - c.w) < 0.05 * c.w + 0.02; float n = ok ? min(ps.b + 1.0, 60.0) : 1.0;
  vec4 m1 = vec4(0.0), m2 = vec4(0.0); float s1 = 0.0, s2 = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 q = clamp(p + ivec2(x, y) * 2, ivec2(0), m); vec4 a = texelFetch(tR, q, 0); a.rgb /= 1.0 + max(a.r, max(a.g, a.b)); m1 += a; m2 += a * a; float t = texelFetch(tS, q, 0).r; s1 += t; s2 += t * t; } m1 /= 9.0; vec4 sg = sqrt(max(m2 / 9.0 - m1 * m1, 0.0)); s1 /= 9.0; s2 = sqrt(max(s2 / 9.0 - s1 * s1, 0.0));
  if (ok) { pr.rgb /= 1.0 + max(pr.r, max(pr.g, pr.b)); pr = clamp(pr, m1 - sg * 1.6 - 0.002, m1 + sg * 1.6 + 0.002); pr.rgb /= max(1.0 - max(pr.r, max(pr.g, pr.b)), 1e-3); float sp = length((vUv - u) / (uTexel * 2.0)); g = mix(pg, g, max(1.0 / n, 0.035)); r = mix(pr, r, max(1.0 / n, h.w < 0.04 ? 0.35 : mix(0.09, 0.2, clamp(sp * 0.05, 0.0, 1.0)))); s = mix(clamp(ps.r, s1 - s2 * 1.2 - 0.02, s1 + s2 * 1.2 + 0.02), s, max(1.0 / n, 0.09)); }
  oG = g; oR = r; oS = vec4(s, h.x, n, 1.0); }`;

const ATROUS = `layout(location = 0) out vec4 oG; layout(location = 1) out vec4 oR; layout(location = 2) out vec4 oS; in vec2 vUv; uniform sampler2D tHalf, tG, tR, tS; uniform float uStep;\n` + REC + /* glsl */`
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(tHalf, 0) - 1; vec4 h = texelFetch(tHalf, p, 0); vec4 g0 = texelFetch(tG, p, 0), r0 = texelFetch(tR, p, 0), s0 = texelFetch(tS, p, 0); if (h.x > 9e4) { oG = g0; oR = r0; oS = s0; return; } vec3 N = octDec(h.yz); vec3 P = viewPosZ(vUv, h.x); vec3 Nv = normalize((uView * vec4(N, 0.0)).xyz);
  vec4 g = g0, r = r0; float s = s0.r, wg = 1.0, wr = 1.0, ws = 1.0; float lg = dot(g0.rgb, vec3(0.3, 0.6, 0.1)); float k = mix(3.0, 1.0, clamp(s0.b / 20.0, 0.0, 1.0)); float rr = clamp((h.w - 0.04) * 14.0, 0.0, 1.0); float t0 = 1.0 / (1.0 + max(r.r, max(r.g, r.b))); r *= t0; wr = t0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if (x == 0 && y == 0) continue; ivec2 o = ivec2(x, y) * int(uStep); ivec2 q = p + o; if (any(lessThan(q, ivec2(0))) || any(greaterThan(q, m))) continue; vec4 e = texelFetch(tHalf, q, 0); vec3 Q = viewPosZ((vec2(q) + 0.5) / vec2(m + 1), e.x); float pl = abs(dot(Q - P, Nv)); float w = exp(-pl / (0.01 * h.x + 0.005)) * pow(max(dot(octDec(e.yz), N), 0.0), 32.0) * ((x == 0 || y == 0) ? 0.7 : 0.45);
    vec4 a = texelFetch(tG, q, 0); float dl = abs(dot(a.rgb, vec3(0.3, 0.6, 0.1)) - lg) / (lg * 1.5 * k + 0.02); float w1 = w * exp(-dl) * step(0.5, a.a); g += a * w1; wg += w1;
    if (uStep < 5.0) { vec4 b = texelFetch(tR, q, 0); float w2 = w * rr * exp(-abs(e.w - h.w) * 20.0) / (1.0 + max(b.r, max(b.g, b.b))); r += b * w2; wr += w2; } if (uStep < 2.5) { float w3 = w * 0.75; s += texelFetch(tS, q, 0).r * w3; ws += w3; } }
  oG = g / wg; oR = r / wr; oS = vec4(s / ws, s0.gba); }`;

const mrt3 = (w: number, h: number) => { const t = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { count: 3, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }); t.textures[2].type = THREE.FloatType; return t; };

/** Real ray tracing in a fragment shader: rays walk a bounding volume hierarchy holding the city, its interiors and the cars. */
export class BVHTracer implements RayTracer {
  ready = false; reflection: any = null; gi: any = null; shadow: any = null; tris = 0; buildMs = 0; private U: any; private trace!: THREE.RawShaderMaterial; private temp!: THREE.RawShaderMaterial; private atr!: THREE.RawShaderMaterial; private raw!: THREE.WebGLRenderTarget; private hist!: THREE.WebGLRenderTarget[]; private ping!: THREE.WebGLRenderTarget[]; private i = 0; private w = 2; private h = 2; private rows: THREE.Material[] = []; private table!: Float32Array; private tmat!: THREE.DataTexture; kindOff: number[] = []; kindBox: THREE.Box3[] = []; cars: () => RTCar[] = () => []; boxes: () => RTBox[] = () => []; struct = new MeshBVHUniformStruct();
  constructor(private r: THREE.WebGLRenderer) {}
  /** Average linear albedo of a texture, read from its smallest mips. */
  private avg(t: THREE.Texture) { const m = pass('in vec2 vUv; out vec4 o; uniform sampler2D tIn; void main(){ vec3 s = vec3(0.0); for (int i = 0; i < 64; i++) s += textureLod(tIn, (vec2(i % 8, i / 8) + 0.5) / 8.0, 4.0).rgb; o = vec4(s / 64.0, 1.0); }', { tIn: { value: t } }); const T = rt(1, 1, THREE.FloatType); draw(this.r, m, T); const b = new Float32Array(4); this.r.readRenderTargetPixels(T, 0, 0, 1, 1, b); T.dispose(); m.dispose(); return new THREE.Color(b[0], b[1], b[2]); }
  async build(roots: THREE.Object3D[], kinds: { root: THREE.Object3D }[], progress: (s: string) => Promise<void>) {
    const t0 = performance.now(); await progress('Collecting geometry for ray tracing'); const list: { g: THREE.BufferGeometry; m: THREE.Matrix4; row: number }[] = []; const row = (m: THREE.Material) => { let i = this.rows.indexOf(m); if (i < 0) { i = this.rows.length; this.rows.push(m); } return Math.min(i, 255); }; let nv = 0, ni = 0; const add = (g: THREE.BufferGeometry, m: THREE.Matrix4, mat: THREE.Material) => { nv += g.attributes.position.count; ni += (g.index ?? g.attributes.position).count; list.push({ g, m, row: row(mat) }); };
    const walk = (o: any) => { if (o.userData.dyn || o.name === 'blades' || o.name === 'fountain' || o.name === 'shadowproxy' || o.name === 'sea' || o.name === 'mirror' || o.name === 'traffic' || o.name === 'carshadow' || o.name === 'crowd') return; if (o.isMesh && !o.material.transparent && !(o.material.alphaTest > 0) && !o.isSkinnedMesh) { o.updateWorldMatrix(true, false); if (o.isInstancedMesh) { const T = (o.geometry.index ?? o.geometry.attributes.position).count / 3; if (o.userData.rt || (!/palm|shrub|grass|pot|ac|tree|bush/.test(o.name) && T * o.count < 40000 && !o.lodNear)) for (let i = 0; i < o.count; i++) { const x = new THREE.Matrix4(); o.getMatrixAt(i, x); add(o.geometry, x.premultiply(o.matrixWorld), o.material); } } else add(o.geometry, o.matrixWorld, o.material); } for (const c of o.children) walk(c); };
    for (const r of roots) walk(r); kinds.forEach((k, i) => { const y = -300 - i * 30; this.kindOff[i] = y; k.root.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(k.root); this.kindBox[i] = b; k.root.traverse((o: any) => { if (o.isMesh && !/^glass$|lens/.test(o.material.name)) add(o.geometry, new THREE.Matrix4().makeTranslation(0, y, 0).multiply(o.matrixWorld), o.material); }); });
    const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni), tint = new Uint8Array(Math.ceil(nv / W) * W * 4); let v0 = 0, i0 = 0; const v = new THREE.Vector3(); let n = 0;
    for (const { g, m, row } of list) { const P = g.attributes.position, C = g.attributes.color, I = g.index; const flip = m.determinant() < 0; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P as any, i).applyMatrix4(m); const k = v0 + i; pos[k * 3] = v.x; pos[k * 3 + 1] = v.y; pos[k * 3 + 2] = v.z; tint[k * 4] = C ? C.getX(i) * 255 : 255; tint[k * 4 + 1] = C ? C.getY(i) * 255 : 255; tint[k * 4 + 2] = C ? C.getZ(i) * 255 : 255; tint[k * 4 + 3] = row; } const N = I ? I.count : P.count; for (let i = 0; i < N; i++) idx[i0 + i] = v0 + (I ? I.getX(i) : i); if (flip) for (let i = 0; i < N; i += 3) { const a = idx[i0 + i]; idx[i0 + i] = idx[i0 + i + 1]; idx[i0 + i + 1] = a; } v0 += P.count; i0 += N; if (++n % 200 === 0) await progress('Collecting geometry for ray tracing'); }
    this.tris = ni / 3; await progress(`Building a ray tracing BVH over ${(this.tris / 1000).toFixed(0)}k triangles`); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); const bvh = new MeshBVH(geo, { strategy: CENTER, maxLeafSize: 6, maxDepth: 56 } as any); this.struct.updateFrom(bvh);
    // tint texture must share the row length used by the BVH textures' own 1D addressing
    const tt = new THREE.DataTexture(tint, W, tint.length / 4 / W, THREE.RGBAIntegerFormat, THREE.UnsignedByteType); tt.internalFormat = 'RGBA8UI'; tt.minFilter = tt.magFilter = THREE.NearestFilter; tt.needsUpdate = true;
    this.table = new Float32Array(256 * 2 * 4); this.rows.forEach((m: any, i) => { if (i > 255) return; const c = (m.color as THREE.Color)?.clone() ?? new THREE.Color(0.5, 0.5, 0.5); if (m.map) c.multiply(this.avg(m.map)); let type = 0; if (/^(window|tower)$/.test(m.name)) type = 1; else if ((m.metalness ?? 0) > 0.6 && !m.roughnessMap && m.roughness < 0.45) type = 2; if (/^paint(\.\d+)?$/.test(m.name)) type = 3; if (m.name === 'glass') { type = 1; } this.table.set([c.r, c.g, c.b, type], i * 4); });
    this.tmat = new THREE.DataTexture(this.table, 256, 2, THREE.RGBAFormat, THREE.FloatType); this.tmat.needsUpdate = true;
    this.U = { bvh: { value: this.struct }, tTint: { value: tt }, tMat: { value: this.tmat }, uCarN: { value: 0 }, uCarInv: { value: Array.from({ length: CARS }, () => new THREE.Matrix4()) }, uCarOff: { value: Array.from({ length: CARS }, () => new THREE.Vector4()) }, uCarMin: { value: Array.from({ length: CARS }, () => new THREE.Vector3()) }, uCarMax: { value: Array.from({ length: CARS }, () => new THREE.Vector3()) }, uCarCol: { value: Array.from({ length: CARS }, () => new THREE.Vector3()) }, uBoxN: { value: 0 }, uBoxMin: { value: Array.from({ length: BOXES }, () => new THREE.Vector3()) }, uBoxMax: { value: Array.from({ length: BOXES }, () => new THREE.Vector3()) }, uBoxCol: { value: Array.from({ length: BOXES }, () => new THREE.Vector3()) } };
    this.buildMs = performance.now() - t0; this.ready = true; if (this.w > 2) this.resize(this.w, this.h);
  }
  private emissive() { this.rows.forEach((m: any, i) => { if (i > 255) return; const u = m.userData?.customUniforms, o = 1024 + i * 4; if (u?.uGlow && u.uGlowC) { const g = u.uGlow.value, c = u.uGlowC.value; this.table[o] = c.x * g; this.table[o + 1] = c.y * g; this.table[o + 2] = c.z * g; this.table[o + 3] = m.userData.area ? 1 : 0; } else if (/^r?sign$/.test(m.name) || m.userData?.signGlow) { const g = m.userData.signGlow?.value ?? 0; this.table[o] = this.table[i * 4] * g; this.table[o + 1] = this.table[i * 4 + 1] * g; this.table[o + 2] = this.table[i * 4 + 2] * g; this.table[o + 3] = 1; } }); this.tmat.needsUpdate = true; }
  resize(w: number, h: number) { this.w = w; this.h = h; if (!this.ready) return; [this.raw, ...(this.hist ?? []), ...(this.ping ?? [])].forEach(t => t?.dispose()); this.raw = mrt3(w, h); this.hist = [mrt3(w, h), mrt3(w, h)]; this.ping = [mrt3(w, h), mrt3(w, h)]; }
  render(r: THREE.WebGLRenderer, U: any, frame: number, reset: boolean) {
    if (!this.trace) { this.trace = pass(TRACE, { ...G, ...U, ...this.U }); const n = () => ({ value: null as any }); this.temp = pass(TEMPORAL, { ...U, tG: n(), tR: n(), tS: n(), hG: n(), hR: n(), hS: n(), uReset: { value: 1 } }); this.atr = pass(ATROUS, { ...U, tG: n(), tR: n(), tS: n(), uStep: { value: 1 } }); if (!this.raw || this.raw.width !== this.w) this.resize(this.w, this.h); reset = true; }
    if (frame % 8 === 0 || reset) this.emissive(); const cs = this.cars(); const X = this.U; X.uCarN.value = Math.min(CARS, cs.length); for (let i = 0; i < X.uCarN.value; i++) { const c = cs[i], b = this.kindBox[c.kind]; X.uCarInv.value[i].copy(c.m).invert(); X.uCarOff.value[i].set(0, this.kindOff[c.kind], 0, 0); X.uCarMin.value[i].copy(b.min); X.uCarMax.value[i].copy(b.max); X.uCarCol.value[i].set(c.color.r, c.color.g, c.color.b); }
    const bs = this.boxes().filter(b => b.on).slice(0, BOXES); X.uBoxN.value = bs.length; bs.forEach((b, i) => { X.uBoxMin.value[i].copy(b.min); X.uBoxMax.value[i].copy(b.max); X.uBoxCol.value[i].set(b.color.r, b.color.g, b.color.b); });
    draw(r, this.trace, this.raw); const t = this.temp.uniforms, h = this.hist[this.i], d = this.hist[1 - this.i]; const set = (u: any, s: THREE.WebGLRenderTarget, p = 't') => { u[p + 'G'].value = s.textures[0]; u[p + 'R'].value = s.textures[1]; u[p + 'S'].value = s.textures[2]; }; set(t, this.raw); set(t, h, 'h'); t.uReset.value = reset ? 1 : 0; draw(r, this.temp, d); this.i = 1 - this.i;
    let src = d; const a = this.atr.uniforms; [1, 2, 4, 8].forEach((s, k) => { const o = this.ping[k & 1]; set(a, src); a.uStep.value = s; draw(r, this.atr, o); src = o; }); this.gi = src.textures[0]; this.reflection = src.textures[1]; this.shadow = src.textures[2];
  }
}
