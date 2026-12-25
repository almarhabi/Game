import * as THREE from 'three';
import type { Assets } from '../core/assets';
import { lawnHook } from './surface';
import { forward, hook } from '../render/patch';
import { glassHook } from '../render/glass';
import { windowMaterial } from './windows';
import { loadSurfaces, paveHook, promHook, roadHook, SurfU, wallHook, type WallMode } from './surface';

const K = 1.275; // vertex tints are stored at 200/255
const curbHook = { key: 'curb', surface: /* glsl */`{ float al = abs(wnrmC.x) > 0.5 ? wpos.z : wpos.x; if (abs(wnrmC.y) > 0.5) al = vColor.r > 0.79 ? wpos.x : wpos.z; float k = step(fract(al * 0.5), 0.5); float n = texture2D(uNoise, wpos.xz * 1.7 + wpos.y).r; float w = smoothstep(0.24, 0.6, n * 0.7 + texture2D(uNoise, wpos.zx * 0.31).g * 0.4); vec3 p = mix(vec3(0.045), vec3(0.72, 0.70, 0.66), k); diffuseColor.rgb = mix(diffuseColor.rgb * 0.9, p, w * 0.88); roughnessFactor = mix(roughnessFactor, 0.55, w * 0.7); }`, pars: '#define wnrmC normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz)\n' };

export const Hour = { value: 12 };

export function cityMaterials(as: Assets): Record<string, THREE.Material> {
  const M: Record<string, THREE.Material> = {}; const C = (c: number | THREE.Color, k = K) => new THREE.Color(c).multiplyScalar(k);
  const tex = (n: string, set: string, size: number, o: any = {}) => { const { color = 0xffffff, h, u, ...r } = o; const m = as.pbr(set, size, { color: C(color), vertexColors: true, ...r }); m.name = n; if (h) hook(m, h, u); M[n] = m; return m; };
  const flat = (n: string, c: number, rough: number, metal = 0, d: any = {}) => { const m = new THREE.MeshStandardMaterial({ color: C(c), roughness: rough, metalness: metal, vertexColors: true }); m.defines = { ...m.defines, ...d }; m.name = n; M[n] = m; return m; };
  loadSurfaces(as); const W = wallHook('stone'), mac = { MACRO: '0.12' }; const wall = (m: WallMode) => ({ h: wallHook(m), u: SurfU });
  tex('road', 'asphalt', 3.2, { h: roadHook, u: SurfU, defs: { PUDDLE: '' }, color: 0x86847f }); tex('pavers', 'pavers', 2.2, { h: paveHook, u: SurfU, defs: { PUDDLE: '' }, color: 0xd8d0c4 }); tex('promenade', 'promenade', 2.6, { h: promHook, u: SurfU, defs: { PUDDLE: '' }, color: 0xd8d0c4 }); tex('granite', 'granite', 1.6, { defs: { MACRO: '0.2', PUDDLE: '' } });
  tex('curb', 'concrete', 1.5, { h: curbHook, defs: mac }); tex('concrete', 'concrete', 2.4, { ...wall('conc'), defs: mac }); tex('roof', 'roof', 3, { defs: { MACRO: '0.4', PUDDLE: '' } }); tex('sand', 'sand', 2.6, { defs: { MACRO: '0.3' } }); tex('dirt', 'dirt', 2, { defs: { MACRO: '0.3' } }); tex('grass', 'grass', 2.2, { h: lawnHook, defs: { MACRO: '0.35' }, color: 0xaab487 }); tex('wetsand', 'wetsand', 2.5, { defs: { MACRO: '0.3' } });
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
