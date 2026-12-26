import * as THREE from 'three';
import type { Assets } from '../core/assets';
import { lawnHook } from './surface';
import { forward, hook } from '../render/patch';
import { glassHook } from '../render/glass';
import { windowMaterial } from './windows';
import { loadSurfaces, paveHook, promHook, roadHook, SURF_PARS, SurfU, wallHook, type WallMode } from './surface';

const K = 1.275; // vertex tints are stored at 200/255
/** Kerbstones: single castings a metre long with open joints, chipped arrises, worn road paint, tyre rubs and a dirt line at the foot. */
const curbHook = { key: 'curb2', pars: '#define wnrmC normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz)\n' + SURF_PARS, surface: /* glsl */`{ vec3 wn = wnrmC; float up = smoothstep(0.25, 0.95, wn.y); bool ax = abs(wn.y) > 0.4 ? vColor.r > 0.79 : abs(wn.x) < 0.5; float al = ax ? wpos.x : wpos.z, cr = ax ? wpos.z : wpos.x; vec2 uv = vec2(al, mix(wpos.y, cr, step(0.5, up))); float px = max(fwidth(al), 1e-4), nr = clamp(1.4 - px * 60.0, 0.0, 1.0); float id = floor(al), f = al - id, jd = min(f, 1.0 - f); vec2 sh = h22(vec2(mod(id, 512.0), floor(cr * 0.2)));
  float n1 = texture2D(uNoise, uv * 1.7 + sh).r, n2 = texture2D(uNoise, uv * 6.3 + sh.yx).g, n3 = texture2D(uNoise, wpos.zx * 0.043).b; vec2 q = uv * 0.62 + sh * 3.0; Scan A = scan(q, 8.0, dFdx(uv) * 0.62, dFdy(uv) * 0.62); vec3 col = mix(vec3(dot(A.c, vec3(0.333))), A.c, 0.5) * 1.75 * (0.80 + 0.40 * sh.x) * vec3(1.02, 1.0, 0.95);
  float edge = 4.0 * up * (1.0 - up), chip = smoothstep(0.60, 0.66, n1 * 0.55 + n2 * 0.45 + 0.13 * edge + 0.10 * smoothstep(0.05, 0.0, jd)); col = mix(col, vec3(0.26, 0.235, 0.20) * (0.6 + 0.8 * n2), chip * 0.8);
  // paint: whole streets are striped, others only carry the bare stone
  float on = step(0.42, texture2D(uNoise, floor(wpos.xz / 74.0) * 0.137 + 0.31).r), pk = mod(id, 2.0); vec3 pc = mix(vec3(0.030, 0.030, 0.033), n3 > 0.52 ? vec3(0.60, 0.40, 0.045) : vec3(0.66, 0.64, 0.60), pk); float wear = smoothstep(0.34, 0.52, n1 * 0.6 + n2 * 0.3 + A.h * 0.25 - 0.14 * edge); float pa = on * wear * (1.0 - chip) * smoothstep(0.004, 0.012, jd); col = mix(col, pc * (0.72 + 0.45 * A.h), pa * 0.93); roughnessFactor = mix(clamp(A.a * 0.95, 0.5, 1.0), 0.52, pa);
  float rub = smoothstep(0.55, 0.70, texture2D(uNoise, vec2(al * 0.55, wpos.y * 5.0)).b) * smoothstep(0.02, 0.06, wpos.y) * (1.0 - up * 0.7); col = mix(col, vec3(0.018), rub * 0.62); roughnessFactor = mix(roughnessFactor, 0.45, rub * 0.6);
  float foot = exp(-max(wpos.y, 0.0) * 34.0) * (1.0 - step(0.5, up)); col = mix(col, vec3(0.045, 0.038, 0.030), foot * (0.55 + 0.4 * n2)); float j = 1.0 - smoothstep(0.0035, 0.0055 + px * 0.6, jd); col = mix(col, vec3(0.012, 0.011, 0.010), j * 0.92 * clamp(0.02 / px, 0.0, 1.0)); matAO *= 1.0 - 0.5 * foot;
  diffuseColor.rgb = col; vec3 T = ax ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0), B = up > 0.5 ? (ax ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)) : vec3(0.0, 1.0, 0.0); vec2 bn = A.n * 0.9 + vec2((f < 0.5 ? -1.0 : 1.0) * smoothstep(0.014, 0.003, jd) * 0.8, 0.0); normal = normalize(normal + (viewMatrix * vec4(T * bn.x + B * bn.y, 0.0)).xyz * nr); }` };

export const Hour = { value: 12 };

export function cityMaterials(as: Assets): Record<string, THREE.Material> {
  const M: Record<string, THREE.Material> = {}; const C = (c: number | THREE.Color, k = K) => new THREE.Color(c).multiplyScalar(k);
  const tex = (n: string, set: string, size: number, o: any = {}) => { const { color = 0xffffff, h, u, ...r } = o; const m = as.pbr(set, size, { color: C(color), vertexColors: true, ...r }); m.name = n; if (h) hook(m, h, u); M[n] = m; return m; };
  const flat = (n: string, c: number, rough: number, metal = 0, d: any = {}) => { const m = new THREE.MeshStandardMaterial({ color: C(c), roughness: rough, metalness: metal, vertexColors: true }); m.defines = { ...m.defines, ...d }; m.name = n; M[n] = m; return m; };
  loadSurfaces(as); const W = wallHook('stone'), mac = { MACRO: '0.12' }; const wall = (m: WallMode) => ({ h: wallHook(m), u: SurfU });
  tex('road', 'asphalt', 3.2, { h: roadHook, u: SurfU, defs: { PUDDLE: '' }, color: 0x86847f }); tex('pavers', 'pavers', 2.2, { h: paveHook, u: SurfU, defs: { PUDDLE: '' }, color: 0xd8d0c4 }); tex('promenade', 'promenade', 2.6, { h: promHook, u: SurfU, defs: { PUDDLE: '' }, color: 0xd8d0c4 }); tex('granite', 'granite', 1.6, { defs: { MACRO: '0.2', PUDDLE: '' } });
  tex('curb', 'concrete', 1.5, { h: curbHook, u: SurfU }); tex('concrete', 'concrete', 2.4, { ...wall('conc'), defs: mac }); tex('roof', 'roof', 3, { defs: { MACRO: '0.4', PUDDLE: '' } }); tex('sand', 'sand', 2.6, { defs: { MACRO: '0.3' } }); tex('dirt', 'dirt', 2, { defs: { MACRO: '0.3' } }); tex('grass', 'grass', 2.2, { h: lawnHook, defs: { MACRO: '0.35' }, color: 0xaab487 }); tex('wetsand', 'wetsand', 2.5, { defs: { MACRO: '0.3' } });
  tex('render', 'render_beige', 2.4, { ...wall('paint'), defs: mac }); tex('plaster', 'plaster', 2.6, { ...wall('paint'), defs: mac }); tex('stucco', 'stucco', 2.2, { ...wall('paint'), defs: mac }); tex('limestone', 'limestone', 2.0, { h: W, defs: mac }); tex('travertine', 'travertine', 1.8, { h: W, defs: { MACRO: '0.16' } }); tex('blocks', 'blocks', 2.0, { h: W, defs: mac }); tex('marblew', 'marble_white', 2.4, { h: W, defs: { MACRO: '0.1' } }); tex('marbleb', 'marble_black', 2.0, { defs: { MACRO: '0.1' } }); tex('shutter', 'shutter', 1.6, { h: W });
  tex('wood', 'walnut', 1.2, {}); tex('oak', 'oak', 1.2, {}); tex('brushed', 'brushed', 0.8, {});
  tex('roshan', 'walnut', 1.0, { color: 0xb08a66, h: { key: 'roshan', surface: `{ vec2 g = abs(normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz).x) > 0.5 ? wpos.zy : wpos.xy; vec2 c = fract(g / 0.09) - 0.5; float a = max(abs(c.x + c.y), abs(c.x - c.y)); float hole = smoothstep(0.30, 0.24, a); float solid = step(0.79, vColor.g) ; hole *= 1.0 - solid; diffuseColor.rgb *= 1.0 - hole * 0.94; roughnessFactor = mix(roughnessFactor, 1.0, hole); }` } });
  flat('metalw', 0xd8d6d0, 0.45, 0.1); flat('metald', 0x24262a, 0.42, 0.5); flat('bronze', 0x5a4632, 0.38, 0.85); flat('alu', 0xb4b7ba, 0.32, 0.95); flat('white', 0xe6e3dc, 0.6); flat('dark', 0x101113, 0.5); flat('rubber', 0x151515, 0.9); flat('red', 0x8e1512, 0.45); flat('yellow', 0xc79a1c, 0.5); flat('green', 0x1d5a38, 0.5); flat('blue', 0x123f78, 0.45); flat('gold', 0xc89b4a, 0.24, 1);
  M.window = windowMaterial(Hour, as);
  M.glass = glassHook(forward(new THREE.MeshStandardMaterial({ color: 0x1a2422, roughness: 0.03, metalness: 0, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })), 'window'); M.glasst = glassHook(forward(new THREE.MeshStandardMaterial({ color: 0x16201f, roughness: 0.03, metalness: 0, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })), 'window'); M.glass.name = 'glass'; M.glasst.name = 'glasst';
  return M;
}
/** Emissive glow of street furniture, one shared control for the whole city. */
export function glowMat(c: number, u: { value: number }, k: number) { const m = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, vertexColors: true }); m.defines = { ...m.defines, NO_WET: '' }; const col = new THREE.Color(c); return hook(m, { key: 'glow', pars: 'uniform float uGlow; uniform vec3 uGlowC;', surface: 'totalEmissiveRadiance += uGlowC * uGlow * (0.4 + 0.6 * clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0));' }, { uGlow: u, uGlowC: { value: new THREE.Vector3(col.r, col.g, col.b).multiplyScalar(k) } }); }
