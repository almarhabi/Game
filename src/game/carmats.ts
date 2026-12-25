import * as THREE from 'three';
import { FLAG_VEHICLE, forward, hook } from '../render/patch';
import type { Assets } from '../core/assets';
import { glassHook } from '../render/glass';

export const PAINTS: { name: string; c: number; m: number; r: number }[] = [
  { name: 'Pearl white', c: 0xe4e2db, m: 0.0, r: 0.42 }, { name: 'Desert silver', c: 0xa3a19b, m: 0.75, r: 0.36 }, { name: 'Obsidian', c: 0x0a0b0d, m: 0.35, r: 0.4 }, { name: 'Graphite', c: 0x33363a, m: 0.7, r: 0.38 },
  { name: 'Red Sea blue', c: 0x0c2a55, m: 0.55, r: 0.38 }, { name: 'Garnet', c: 0x5c0a10, m: 0.5, r: 0.38 }, { name: 'Champagne', c: 0x9c8a6b, m: 0.65, r: 0.38 }, { name: 'Palm green', c: 0x12382b, m: 0.5, r: 0.38 },
];
/** Metallic flakes under the clearcoat plus road dust gathering on the lower panels. */
const paintHook = {
  key: 'paint', vertexPars: 'varying vec3 vObj;', vertex: 'vObj = position;', pars: 'varying vec3 vObj; uniform float uDirt;',
  surface: /* glsl */`{
    vec3 fp = vObj * 900.0; vec3 h = fract(sin(vec3(dot(floor(fp), vec3(12.99, 78.2, 37.7)), dot(floor(fp), vec3(39.3, 11.1, 83.2)), dot(floor(fp), vec3(73.1, 52.2, 9.15)))) * 43758.5) - 0.5;
    float near = exp(-length(vViewPosition) * 0.35); normal = normalize(normal + h * 0.22 * near * metalnessFactor);
    float n = texture2D(uNoise, vObj.xz * 0.9 + vObj.y * 0.7).r * 0.6 + texture2D(uNoise, vObj.zy * 2.7).g * 0.4;
    float d = clamp((0.62 - vObj.y) * 1.3 + (n - 0.55) * 0.9, 0.0, 1.0) * uDirt; d = max(d, uDirt * 0.14 * n);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.29, 0.21), d * 0.75); metalnessFactor *= 1.0 - d * 0.8; roughnessFactor = mix(roughnessFactor, 0.85, d);
  }`,
};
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
    paint: hook(P({ color: paint.c, metalness: paint.m, roughness: paint.r, clearcoat: 1, clearcoatRoughness: 0.03 }), paintHook, { uDirt: { value: o.dirt ?? 0.25 } }),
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
