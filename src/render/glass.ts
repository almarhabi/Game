import * as THREE from 'three';
import { hook } from './patch';

/** Copy of the lit scene, bound for refraction through wet glass (updated only while it rains). */
export const SceneCopy = { tScene: { value: null as THREE.Texture | null }, uSceneOn: { value: 0 }, uWipe: { value: new THREE.Vector4(0, 0, 0, 0) }, uSpeed: { value: 0 } };

/** Rain on glass: beads and runners that refract the scene behind them. Wipers clear their own arcs on the windscreen. */
export function glassHook<T extends THREE.Material>(m: T, kind: 'car' | 'window'): T {
  m.defines = { ...(m.defines ?? {}), GLASS: '' }; m.premultipliedAlpha = true;
  return hook(m, {
    key: 'glass' + kind, vertexPars: 'varying vec3 vObj; varying vec3 vObjN;', vertex: 'vObj = position; vObjN = normal;',
    pars: /* glsl */`varying vec3 vObj; varying vec3 vObjN; uniform sampler2D tScene; uniform float uSceneOn, uSpeed; uniform vec4 uWipe; vec4 gRain = vec4(0.0);
      vec2 dh(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
      vec3 beads(vec2 p, float s, float dens){ vec2 q = p * s, c = floor(q), f = fract(q) - 0.5; vec2 h = dh(c); float life = fract(h.x * 9.0 + uTime * (0.03 + 0.05 * h.y)); float r = (0.12 + 0.24 * h.y) * smoothstep(0.0, 0.25, life) * step(h.x, dens); vec2 d = f - (h - 0.5) * 0.5; float l = length(d); float k = 1.0 - smoothstep(r * 0.75, r, l); return vec3(d / max(r, 0.02) * k, k); }
      vec3 runner(vec2 p, float s, float v){ vec2 q = p * vec2(s, s * 0.22); q.y += uTime * v * (0.6 + dh(vec2(floor(q.x), 3.0)).x); vec2 c = floor(q), f = fract(q) - 0.5; vec2 h = dh(c + 7.0); float wob = sin((q.y + h.x * 6.0) * 5.0) * 0.12; float x = f.x - (h.x - 0.5) * 0.5 - wob; float y = f.y + 0.25; float hd = 1.0 - smoothstep(0.05, 0.11, length(vec2(x, y * 4.0 * 0.5))); float tr = (1.0 - smoothstep(0.02, 0.05, abs(x))) * smoothstep(-0.25, 0.5, f.y) * 0.5; float k = max(hd, tr) * step(h.y, 0.55); return vec3(vec2(x * 9.0, y * 1.5) * k, k); }`,
    surface: /* glsl */`
      if (uRain > 0.01) { float ex = rainExposure(wpos + vec3(0.0, 0.05, 0.0)); 
        ${kind === 'car' ? 'vec2 gp = abs(vObjN.x) > 0.75 ? vObj.zy : vec2(vObj.x, length(vObj.yz)); ex = 1.0; float sl = 0.35 + uSpeed * 0.06; if (abs(vObjN.x) > 0.75) gp.x += uTime * uSpeed * 0.01; else if (vObj.z < 0.0) gp.y -= uTime * uSpeed * 0.02;' : 'vec2 gp = abs(vObjN.x) > abs(vObjN.z) ? vObj.zy : vObj.xy; float sl = 0.35;'}
        vec3 b = beads(gp, 90.0, 0.75) + beads(gp + 3.3, 48.0, 0.45); vec3 rn = runner(gp, 26.0, sl); b = mix(b, rn, rn.z);
        ${kind === 'car' ? `if (vObj.z < 0.1 && vObj.z > -1.6 && abs(vObjN.x) < 0.7) { // windscreen: cleared by the wipers, refills between strokes
          vec2 a = vObj.xz - vec2(-0.03, -1.22), c = vObj.xz - vec2(0.62, -1.16); float w1 = step(length(a), 0.62) * step(0.0, -a.x + 0.05), w2 = step(length(c), 0.58) * step(0.0, -c.x + 0.05); float wd = max(w1, w2); b *= 1.0 - wd * uWipe.x; }` : ''}
        b *= ex * uRain; gRain = vec4(b, 1.0);
        if (uSceneOn > 0.5 && b.z > 0.02) { vec2 suv = gl_FragCoord.xy * uRes.zw; vec3 sc = textureLod(tScene, clamp(suv - b.xy * 0.055, 0.002, 0.998), 0.0).rgb; totalEmissiveRadiance += sc * 0.92; diffuseColor.rgb = vec3(0.0); diffuseColor.a = mix(diffuseColor.a, 1.0, clamp(b.z, 0.0, 1.0)); normal = normalize(normal + vec3(b.xy * 0.5, 0.0)); }
      }`,
  }, SceneCopy as any);
}
