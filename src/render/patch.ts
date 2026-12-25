import * as THREE from 'three';
import { G } from './globals';
import { GLSL_COMMON, GLSL_FOG, GLSL_INDIRECT, GLSL_PROBE, GLSL_WET } from './glsl';

/**
 * Rewires three.js' built-in PBR materials onto our own light transport:
 *  - sun with 4 cascades + contact-hardening filtering
 *  - a world-space light grid instead of per-light uniforms
 *  - G-buffer outputs so indirect light, reflections and ray tracing happen in a deferred pass
 * Every GLTF material gets this automatically.
 */
export function installPatches() {
  const C = THREE.ShaderChunk as Record<string, string>;

  // --- outputs -------------------------------------------------------------------------------
  C.clipping_planes_pars_fragment += /* glsl */`
layout(location = 1) out highp vec4 gNormal;   // oct normal xy, roughness, flags
layout(location = 2) out highp vec4 gAlbedo;   // sqrt diffuse albedo, material ao
layout(location = 3) out highp vec4 gSpec;     // sqrt F0, clearcoat
layout(location = 4) out highp vec4 gSun;      // unshadowed sun light (ray traced mode), shadow map term
uniform float uObjFlag;
vec2 octEnc(vec3 n){ n /= (abs(n.x) + abs(n.y) + abs(n.z)); vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); return e; }
#ifdef STANDARD
#if !defined(FWD) && !defined(NO_SHADOW)
#define LAMP_SH
#endif
${GLSL_COMMON}
${GLSL_WET}
uniform float uSplitSun, uNight, uCapture; uniform vec3 uSkyAmb;
${GLSL_PROBE}
#ifdef FWD
${GLSL_INDIRECT}
${GLSL_FOG}
#ifdef GLASS
uniform sampler2D tPaneD, tPaneC; uniform mat4 uPaneP; uniform float uPaneOn;
/** Reflection of what is on screen in a pane of glass: marches the depth buffer, returns colour and confidence. */
vec4 paneTrace(vec3 p, vec3 r){
  if (uPaneOn < 0.5) return vec4(0.0); vec3 P = (viewMatrix * vec4(p, 1.0)).xyz, D = mat3(viewMatrix) * r; float st = 0.25 * (0.6 + 0.8 * ign(gl_FragCoord.xy)), pt = 0.0; const int N = 22;
  for (int i = 0; i < N; i++) { vec3 q = P + D * st; if (q.z > -0.1) return vec4(0.0); vec4 c = uPaneP * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5; if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
    float z = -q.z, s = textureLod(tPaneD, uv, 0.0).x, dz = z - s; float th = 0.25 + (st - pt) * 1.5 * max(abs(D.z), 0.25);
    if (dz > 0.0 && dz < th) { float a = pt, b = st; for (int k = 0; k < 5; k++) { float m = 0.5 * (a + b); vec3 g = P + D * m; vec4 e = uPaneP * vec4(g, 1.0); if (-g.z > textureLod(tPaneD, e.xy / e.w * 0.5 + 0.5, 0.0).x) b = m; else a = m; } vec4 e = uPaneP * vec4(P + D * b, 1.0); uv = e.xy / e.w * 0.5 + 0.5; vec2 f = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - uv); return vec4(min(textureLod(tPaneC, uv, 0.0).rgb, vec3(mix(30.0, 3.0, uNight))), f.x * f.y); }
    pt = st; st = st * 1.24 + 0.12; }
  return vec4(0.0); }
#endif
#endif
vec3 wpos, wnrm; float gH = -1.0, gPool = 0.0; /* relief of the ground 0..1 and how much water gathers there */ float gLeaf = 1.0; /* 0 where foliage is wood */ float gF0 = 0.0; /* mirror strength of coated glass, 0 = ordinary surface */ float matAO = 1.0; vec4 sunOut = vec4(0.0);
#endif
`;
  C.clipping_planes_fragment += /* glsl */`
#ifdef STANDARD
  wpos = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
#endif
`;
  { const D = '#ifndef MB\n#ifdef STANDARD\n#define MB , uMip.x\n#else\n#define MB\n#endif\n#endif\n'; C.map_fragment = D + C.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv MB )'); C.normal_fragment_maps = D + C.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', 'texture2D( normalMap, vNormalMapUv MB )'); }
  // ARM texture: one fetch for occlusion, roughness and metalness
  C.roughnessmap_fragment = /* glsl */`
float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
  #ifdef STANDARD
  vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv, uMip.x );
  #else
  vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
  #endif
  roughnessFactor *= texelRoughness.g;
  #ifdef USE_ARM
    matAO = texelRoughness.r;
  #endif
#endif
`;
  C.metalnessmap_fragment = /* glsl */`
float metalnessFactor = metalness;
#if defined(USE_ARM) && defined(USE_ROUGHNESSMAP)
  metalnessFactor *= texelRoughness.b;
#elif defined(USE_METALNESSMAP)
  metalnessFactor *= texture2D( metalnessMap, vMetalnessMapUv ).b;
#endif
`;
  C.aomap_fragment = '';
  // keep leaf coverage constant in distant mips, in the main pass and in shadow maps
  C.alphatest_fragment = `#if defined(USE_ALPHATEST) && defined(USE_MAP)
  { vec2 ts = vec2(textureSize(map, 0)); vec2 dx = dFdx(vMapUv * ts), dy = dFdy(vMapUv * ts); float lod = max(0.0, 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8))); diffuseColor.a *= 1.0 + min(lod, 7.0) * 0.32; }
#endif
` + C.alphatest_fragment;
  // VAO: the vertex colour is baked ambient occlusion, not a tint
  C.color_pars_vertex += '\n#ifdef VAO\nvarying vec3 vInst;\n#endif\n'; C.color_pars_fragment += '\n#ifdef VAO\nvarying vec3 vInst;\n#endif\n';
  C.color_vertex = '#ifdef VAO\n vInst = vec3(1.0);\n#endif\n' + C.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', '#ifdef VAO\n vInst = instanceColor.rgb;\n#else\n vColor.rgb *= instanceColor.rgb;\n#endif');
  C.color_fragment = '#ifdef VAO\n matAO *= vColor.r; diffuseColor.rgb *= vInst;\n#else\n' + C.color_fragment + '\n#endif';

  // --- wetness, macro variation; runs right before the BRDF inputs are built ----------------------
  C.lights_physical_fragment = /* glsl */`
  wnrm = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  #ifdef USE_AOMAP
    matAO = mix(1.0, texture2D( aoMap, vAoMapUv ).r, aoMapIntensity);
  #endif
  #ifdef MACRO
  {
    vec3 an = abs(wnrm); vec2 mp = an.y > 0.6 ? wpos.xz : (an.x > an.z ? wpos.zy : wpos.xy);
    float m1 = texture2D(uNoise, mp * 0.021).r, m2 = texture2D(uNoise, mp * 0.113 + 0.37).g;
    float mv = (m1 - 0.5) * 0.9 + (m2 - 0.5) * 0.6;
    diffuseColor.rgb *= 1.0 + mv * MACRO;
    roughnessFactor = clamp(roughnessFactor - mv * 0.12, 0.03, 1.0);
  }
  #endif
  #ifndef NO_WET
  if (uWet > 0.001) {
    float expo = rainExposure(wpos + wnrm * 0.12);
    if (expo > 0.0) {
      vec3 gn = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);
      float up = clamp(gn.y, 0.0, 1.0);
      float w = uWet * expo * mix(0.55 + 0.45 * texture2D(uNoise, vec2(wpos.x + wpos.z, wpos.y * 0.15) * 0.31).b, 1.0, up);
      #ifdef CLOTH
      w *= 0.4; // cloth takes the water in: darker, hardly shinier
      #endif
      float por = clamp((roughnessFactor - 0.25) * 1.6, 0.0, 1.0) * (1.0 - metalnessFactor);
      diffuseColor.rgb *= mix(1.0, 0.42, w * por);
      roughnessFactor = mix(roughnessFactor, max(0.075, roughnessFactor * mix(0.38, 0.2, up)), w * mix(0.55, 1.0, up));
      #ifdef PUDDLE
      if (up > 0.9) {
        float n1 = texture2D(uNoise, wpos.xz * 0.031).r, n2 = texture2D(uNoise, wpos.xz * 0.19 + 0.21).g;
        float h = n1 * 0.76 + n2 * 0.20 + (texture2D(uNoise, wpos.xz * 1.3 + 0.4).b - 0.5) * 0.075 + (texture2D(uNoise, wpos.zx * 7.1).r - 0.5) * 0.055;
        float edge = 1.0 - uPuddle * 0.62; float pd = smoothstep(edge - 0.02, edge + 0.075, h);
        if (gH >= 0.0) { float level = clamp((h + gPool - edge + 0.15) / 0.26, 0.0, 1.0); pd = smoothstep(-0.10, 0.07, level * 1.32 - gH - 0.12); } // water rises through the joints and stones
        pd *= expo;
        vec3 fl = vec3(0.0, 1.0, 0.0);
        if (uRain > 0.01) { float fade = exp(-length(vViewPosition) * 0.045); fl.xz += ripples(wpos.xz) * uRain * 0.075 * fade * mix(0.12, 1.0, pd); }
        fl = normalize(fl);
        wnrm = normalize(mix(wnrm, fl, max(pd * 0.97, w * 0.62)));
        normal = normalize((viewMatrix * vec4(wnrm, 0.0)).xyz);
        roughnessFactor = mix(roughnessFactor, 0.035, pd);
        diffuseColor.rgb *= mix(1.0, 0.62, pd);
      }
      #endif
    }
  }
  #endif
` + C.lights_physical_fragment + '\n#ifdef STANDARD\n if (gF0 > 0.0) { material.specularColor = vec3(gF0); material.specularColorBlended = vec3(gF0); }\n#endif\n';

  // --- direct light ----------------------------------------------------------------------------
  C.lights_fragment_begin = /* glsl */`
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
  geometryClearcoatNormal = clearcoatNormal;
#endif
#ifdef STANDARD
  float dotNVms = saturate( dot( geometryNormal, geometryViewDir ) );
  material.dfg = textureLod( dfgLUT, vec2( material.roughness, dotNVms ), 0.0 ).rg;
  float EssMs = material.dfg.x + material.dfg.y;
  material.multiScatteringCompensation = 1.0 + material.specularColorBlended * ( 1.0 / EssMs - 1.0 );
#ifdef GLASS
  int rVol = volumeAt(wpos + wnrm * 0.6); // a pane belongs to the side it is seen from
#else
  int rVol = volumeAt(wpos + wnrm * 0.02);
#endif
  IncidentLight directLight; directLight.visible = true;
  {
    vec3 gnw = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);
    float ndl = dot(wnrm, uSunDir);
    float vis = 1.0;
    #ifdef FOLIAGE
      float lit = 1.0;
    #else
      float lit = step(0.0, ndl);
    #endif
    if (lit > 0.0 && max(uSunColor.r, uSunColor.b) > 1e-5) {
      #ifndef NO_SHADOW
        vis = sunShadow(wpos, dot(gnw, uSunDir) > 0.0 ? gnw : -gnw, gl_FragCoord.xy);
      #endif
      directLight.direction = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
      directLight.color = uSunColor;
      ReflectedLight sl = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, sl );
      #ifdef FOLIAGE
        // thin-leaf transmission
        float tr = (clamp(-ndl, 0.0, 1.0) * 0.65 + 0.12) * gLeaf;
        sl.directDiffuse += uSunColor * material.diffuseContribution * vec3(1.05, 1.15, 0.45) * tr * RECIPROCAL_PI;
      #endif
      vec3 sc = sl.directDiffuse + sl.directSpecular;
      #ifdef USE_CLEARCOAT
        sc += clearcoatSpecularDirect * material.clearcoat; clearcoatSpecularDirect = vec3(0.0);
      #endif
      if (uSplitSun > 0.5) sunOut = vec4(sc, vis); else reflectedLight.directDiffuse += sc * vis;
    }
  }
  {
    ivec2 cell; int id;
    #ifdef LAMP_SH
      lampN = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz); if (dot(lampN, cameraPosition - wpos) < 0.0) lampN = -lampN;
    #endif
    if (gridCell(wpos, cell)) for (int k = 0; k < 24; k++) {
      if (!gridLight(cell, k, id)) break;
      vec3 Lw; vec3 col = evalLight(id, wpos, rVol, Lw);
      if (max(col.r, max(col.g, col.b)) < 1e-6) continue;
      directLight.direction = normalize((viewMatrix * vec4(Lw, 0.0)).xyz); directLight.color = col;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  }
  #ifdef FWD
  {
    vec3 V = normalize(cameraPosition - wpos); vec3 R = reflect(-V, wnrm);
    vec3 E = indirectIrradiance(wpos, wnrm, rVol);
    vec2 ab = envBRDF(material.roughness, max(dot(wnrm, V), 0.001));
    reflectedLight.indirectDiffuse += E * RECIPROCAL_PI * material.diffuseContribution * matAO;
    vec3 Lr = indirectRadiance(wpos, R, material.roughness, rVol);
#ifdef GLASS
    { vec4 sr = paneTrace(wpos, R); Lr = mix(Lr, sr.rgb, sr.a); }
#endif
    reflectedLight.indirectSpecular += Lr * (material.specularColorBlended * ab.x + ab.y);
  }
  #endif
#endif
`;
  C.lights_fragment_maps = '';
  C.lights_fragment_end = '';
  // our shadows do not need any of three's varyings or samplers
  C.shadowmap_pars_fragment = ''; C.shadowmap_pars_vertex = ''; C.shadowmap_vertex = '';
  C.envmap_physical_pars_fragment = '';

  // --- final outputs -----------------------------------------------------------------------------
  C.opaque_fragment = /* glsl */`
#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );
gSun = vec4(0.0);
#ifdef STANDARD
  #ifdef FWD
    { vec3 rd = wpos - cameraPosition; float t = length(rd); rd /= t; float T = fogT(cameraPosition, rd, t); float cover = 1.0;
  #ifdef GLASS // a pane reflects at full strength however clear it is; only its tint is weighted by the opacity. Two faces reflect, so the pane counts double.
      float Fg = 0.04 + 0.96 * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 5.0); Fg = 2.0 * Fg / (1.0 + Fg); gl_FragColor.rgb = (totalDiffuse + totalEmissiveRadiance) * diffuseColor.a + totalSpecular * mix(1.9, 1.0, Fg); cover = 1.0 - (1.0 - diffuseColor.a) * (1.0 - Fg); gl_FragColor.a = cover;
  #endif
      gl_FragColor.rgb = gl_FragColor.rgb * T + fogInscatter(rd) * (1.0 - T) * cover * (volumeAt(cameraPosition) >= 0 ? 0.0 : 1.0); }
    gNormal = gAlbedo = gSpec = vec4(0.0);
  #else
    float coatOut = 0.0;
    #ifdef USE_CLEARCOAT
      coatOut = material.clearcoat;
    #endif
    gNormal = vec4(octEnc(wnrm), material.roughness, uObjFlag);
    gAlbedo = vec4(sqrt(clamp(material.diffuseContribution, 0.0, 1.0)), matAO);
    gSpec = vec4(sqrt(clamp(material.specularColorBlended, 0.0, 1.0)), coatOut);
    gSun = sunOut;
    if (uCapture > 0.5) { // environment/probe captures have no deferred pass: add a cheap bounce here
      vec3 E = rVol >= 0 ? volIrradiance(rVol, wpos, wnrm) : mix(uGroundBounce, uSkyAmb, 0.5 + 0.5 * wnrm.y) * 0.75;
      gl_FragColor.rgb += E * RECIPROCAL_PI * (material.diffuseContribution + material.specularColorBlended * 0.6) * matAO; }
  #endif
#else
  gNormal = gAlbedo = gSpec = vec4(0.0);
#endif
`;
  C.fog_fragment = ''; C.premultiplied_alpha_fragment = '#if defined( PREMULTIPLIED_ALPHA ) && ! defined( GLASS )\n gl_FragColor.rgb *= gl_FragColor.a;\n#endif';

  // --- uniforms ----------------------------------------------------------------------------------
  const base = function (this: any, shader: any) {
    Object.assign(shader.uniforms, G);
    const fl = this.userData.flagU ?? FLAG_WORLD; shader.uniforms.uObjFlag = typeof fl === 'number' ? { value: fl } : fl;
    const cu = this.userData.customUniforms; if (cu) Object.assign(shader.uniforms, cu);
    const h = this.userData.hooks;
    if (h) {
      if (h.vertexPars) shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + h.vertexPars);
      if (h.vertex) shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + h.vertex);
      if (h.vertexEnd) shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n' + h.vertexEnd);
      if (h.pars) shader.fragmentShader = shader.fragmentShader.replace('void main() {', h.pars + '\nvoid main() {');
      if (h.surface) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', h.surface + '\n#include <lights_physical_fragment>');
    }
  };
  THREE.Material.prototype.onBeforeCompile = base as any;
  THREE.Material.prototype.customProgramCacheKey = function (this: any) { return this.userData.hooks ? this.userData.hooks.key : ''; };
}

export const FLAG_WORLD = { value: 0 };
/** Surfaces that move rigidly with the player's vehicle; TAA reprojects these with the vehicle motion. */
export const FLAG_VEHICLE = { value: 1 };
/** Characters etc: excluded from ray traced self-shadowing (they are not in the BVH). */
export const FLAG_DYNAMIC = { value: 2 };

export interface SurfaceHooks { key: string; vertexPars?: string; vertex?: string; vertexEnd?: string; pars?: string; surface?: string }

/** Marks a material as transparent-forward: it shades its own indirect light. */
export function forward<T extends THREE.Material>(m: T): T { m.defines = { ...(m.defines ?? {}), FWD: '' }; m.transparent = true; return m; }
export function hook<T extends THREE.Material>(m: T, h: SurfaceHooks, u?: Record<string, THREE.IUniform>): T {
  m.userData.hooks = h; if (u) m.userData.customUniforms = u; return m;
}
