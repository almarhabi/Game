import { bakeCityLight } from '../render/citygi';
import * as THREE from 'three';
import type { Assets } from '../core/assets';
import type { Pipeline } from '../render/pipeline';
import { G } from '../render/globals';
import { forward, hook } from '../render/patch';
import { bakeHeight, bakeVisibility } from '../render/volumes';
import { Lamp } from '../render/lights';
import { Mesher } from './mesher';
import { cityMaterials, glowMat } from './materials';
import { loadFonts, roadSignAtlas, signAtlas } from './signs';
import { blockGround, furniture, JUNCTIONS, promenade, roads, signals } from './street';
import { city } from './places';
import type { Ctx } from './buildings';
import { PROM } from './layout';
import { mergeBaked } from '../core/geo';
import { dress, Neon, neonMaterials, NeonLife } from './neon';
import { towerMaterial } from './towers';
import { heapMatrices, souq, souqMaterials } from './souq';
import { scenes, type Life } from './scenes';
import type { Spot } from '../sim/crowd';

export type Box = [number, number, number, number, number, number];
export const Glow = { lamp: { value: 0 }, sign: { value: 0 }, cold: { value: 0 }, room: { value: 1 }, screen: { value: 0.35 } };
export const SIG = { uSig: { value: new Float32Array(JUNCTIONS.length * 4) } }; // 0 red, 1 amber, 2 green

/** wind bend + leaf flutter for palms and shrubs (instanced) */
const windHook = (h: number) => ({ key: 'wind' + h, vertexPars: 'uniform vec4 uWind; uniform float uTime;', vertex: `{ vec3 ip = vec3(0.0);
#ifdef USE_INSTANCING
 ip = instanceMatrix[3].xyz;
#endif
 float ph = dot(ip.xz, vec2(0.13, 0.17)); float hh = max(position.y, 0.0) / ${h.toFixed(1)}; float g = 0.55 + 0.45 * sin(uTime * 0.7 + ph) * sin(uTime * 0.31 + ph * 2.1); float w = uWind.z * g; float r = length(position.xz); transformed.xz += uWind.xy * w * hh * hh * ${(h * 0.05).toFixed(3)}; float fl = sin(uTime * (2.3 + 3.0 * uWind.z) + position.x * 2.1 + position.z * 1.7 + ph * 5.0); transformed.y += fl * w * 0.10 * smoothstep(0.2, 1.8, r); transformed.x += sin(uTime * 3.1 + position.y * 4.0 + ph) * w * 0.05 * smoothstep(0.15, 1.2, r); }` });

export class World {
  group = new THREE.Group(); boxes: Box[] = []; mats!: Record<string, THREE.Material>; street: Lamp[] = []; shops: Lamp[] = []; insts = new Map<string, { m: THREE.Matrix4[] }>(); sea!: THREE.Mesh; height = 0; mesher = new Mesher(); ctx!: Ctx; jet!: THREE.Mesh; neon!: NeonLife; life: Life = { acts: [], spots: [], games: [] }; /** vending machines and the like */ vends: Spot[] = [];
  constructor(public as: Assets, public pl: Pipeline, public scene: THREE.Scene) { scene.add(this.group); }
  async build(progress: (s: string) => Promise<void>) {
    await loadFonts(); const M = this.mats = cityMaterials(this.as); this.extraMats(M); await progress('Laying out the streets');
    const _q = new THREE.Quaternion(), _y = new THREE.Vector3(0, 1, 0); const C: Ctx = this.ctx = { sites: [], shopsAt: [], M: this.mesher, box: (a, b, c, d, e, f) => this.boxes.push([a, b, c, d, e, f]),
      inst: (n, x, y, z, ry = 0, s = 1, rx = 0) => { let l = this.insts.get(n); if (!l) this.insts.set(n, l = { m: [] }); l.m.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), rx ? _q.setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')) : _q.setFromAxisAngle(_y, ry), new THREE.Vector3(s, s, s))); },
      lamp: (x, y, z, c, i, range, o = {}) => { const l = this.pl.grid.add({ pos: new THREE.Vector3(x, y, z), color: new THREE.Color(c as any).multiplyScalar(i), range, room: o.room ?? -2, size: o.size ?? 0.12, ...(o.street && y > 4 && range > 13 ? { dir: new THREE.Vector3(0, -1, 0), inner: 0.75, outer: 0.05 } : o.dir ? { dir: new THREE.Vector3(...(o.dir as [number, number, number])).normalize(), inner: o.inner, outer: o.outer } : {}) }); l.on = 0; (o.shop ? this.shops : this.street).push(l); } };
    roads(C); promenade(C); furniture(C); signals(C); await progress('Raising the buildings'); city(C); const market = souq(C); await progress('Switching on the neon'); await neonMaterials(M); M.plastic2 = Object.assign(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, vertexColors: true }), { name: 'plastic2' }); const F = new Mesher(); F.chunk = 48; const N = new Mesher(); N.chunk = 32; dress(C, C.sites, this, F, N); this.life = scenes(C, this.boxes, this.insts as any, this.vends, market); for (const [mm, far] of [[F, 120], [N, 46]] as [Mesher, number][]) { const g = mm.build(M, { cast: m => !['neon', 'posters', 'graffiti', 'stickers', 'ticker', 'glowcold'].includes(m), layers: [3], proxy: far > 60 }); for (const m of [...g.children] as THREE.Mesh[]) { const s = m.geometry.boundingSphere!; Object.assign(m, { lodC: s.center.clone(), lodR: s.radius, lodFar: far }); if (far < 60) m.castShadow = false; this.group.add(m); } } this.group.add(this.mesher.build(M, { cast: m => !['road', 'pavers', 'sand', 'grass', 'promenade', 'tower', 'curb', 'dirt', 'neon', 'ads', 'posters', 'graffiti', 'ticker', 'glowcold'].includes(m), layers: [3], proxy: true }));
    bakeCityLight([...this.street, ...this.shops], C.sites); await progress('Planting palms, placing street furniture'); await this.instances(); this.makeSea(); this.jetFountain(); this.neon = new NeonLife(this); await this.neon.load(this.as); this.neon.steam();
  }
  private extraMats(M: Record<string, THREE.Material>) {
    M.sign = signAtlas(Glow.sign); M.rsign = roadSignAtlas(); M.glowlamp = glowMat(0xbfe6ff, Glow.lamp, 16); M.glowcold = glowMat(0xf2f6ff, Glow.cold, 14); M.glowroom = glowMat(0xfff2de, Glow.room, 4.5); M.screen = glowMat(0x9fe0ff, Glow.screen, 0.9);
    M.siglens = hook(Object.assign(new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.25, vertexColors: true })), { key: 'sig', vertexPars: `attribute vec4 aA; varying vec4 vA; uniform float uSig[${JUNCTIONS.length * 4}]; varying float vOn;`, vertex: 'vA = aA; { int k = int(aA.x * 4.0 + aA.y + 0.5); float s = uSig[k]; vOn = abs(s - (2.0 - aA.z)) < 0.5 ? 1.0 : (aA.z > 1.5 && s > 1.5 ? 1.0 : 0.0); if (aA.z < 0.5) vOn = s < 0.5 ? 1.0 : 0.0; else if (aA.z < 1.5) vOn = abs(s - 1.0) < 0.5 ? 1.0 : 0.0; else vOn = s > 1.5 ? 1.0 : 0.0; }', pars: 'varying vec4 vA; varying float vOn;', surface: 'vec3 lc = vA.z < 0.5 ? vec3(1.0, 0.04, 0.02) : vA.z < 1.5 ? vec3(1.0, 0.45, 0.03) : vec3(0.05, 1.0, 0.45); diffuseColor.rgb = lc * 0.10; totalEmissiveRadiance += lc * vOn * mix(9.0, 1.6, uNight);' }, SIG as any);
    const fab = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, vertexColors: true }); fab.name = 'fabric'; M.fabric = fab; souqMaterials(M, Glow.lamp); const as = this.as; const t = (n: string, set: string, size: number, o: any = {}) => { const { tint, ...oo } = o; const m = as.pbr(set, size, { vertexColors: true, color: new THREE.Color(1.275, 1.275, 1.275), ...oo }); if (tint) m.color.multiply(new THREE.Color(...(tint as [number, number, number]))); return M[n] = m; };
    t('whitestone', 'limestone', 3.2, { tint: [1.55, 1.6, 1.66], nrm: 0.7, defs: { MACRO: '0.14' } }); t('tilesw', 'marble', 2.4, { roughness: 0.55 }); t('ceil', 'plaster', 3, { nrm: 0.3 }); t('wallpaint', 'wallpaint', 2.6);
    M.pool = this.waterMaterial(true);
    M.tower = towerMaterial(Neon.tube);
  }
  private async instances() {
    const as = this.as; type Part = [RegExp, number, number, number?]; const seat: Part[] = [[/^(crossbar|legs_double|legs_single|suspended_support_01|back_support_[rl]|arm_rest_0[12]|seat|seat_back)$/, 1.16, 0]];
    const D: Record<string, { f: string; far: number; parts?: Part[]; lo?: string; loAt?: number; h?: number }> = {
      palm_a: { f: 'palm_a', far: 900, h: 7 }, palm_b: { f: 'palm_b', far: 900, lo: 'palm_b_lo', loAt: 55, h: 7 }, shrub: { f: 'shrub_lo', far: 90, parts: [[/./, -0.27, 0]] }, grass: { f: 'grass_medium_01', far: 60, parts: [[/tall_a/, -0.8, 0], [/tall_b/, -1.12, 0.07], [/tall_c/, -1.68, -0.05], [/mid_b/, 0.75, -0.08], [/tall_a/, -0.86, 0.1]] },
      carton: { f: 'cardboard_box_01', far: 90 }, cafe: { f: 'outdoor_table_chair_set_01', far: 75, lo: 'cafe_lo', loAt: 9 }, plant: { f: 'plant_lo', far: 60 }, bench: { f: 'modular_street_seating', far: 260, parts: seat }, ac: { f: 'ac_lo', far: 170, parts: [[/./, 0.5, 0]], lo: 'ac_far', loAt: 24 }, pot: { f: 'potted_plant_02', far: 45, parts: [[/pot$|leaves/, 0, 0]] }, manhole: { f: 'water_manhole_cover', far: 80 }, ubox1: { f: 'utility_box_01', far: 200 }, ubox2: { f: 'utility_box_02', far: 200 }, plamp: { f: 'street_lamp_01', far: 400 }, rock_a: { f: 'boulder_lo', far: 900 }, rock_b: { f: 'namaqualand_boulder_05', far: 900 } };
    await Promise.all([...this.insts].map(async ([n, { m }]) => { const heap = n.startsWith('h:'), prop = heap || n.startsWith('p:'); const d = D[n] ?? { f: '../props/' + n.slice(2), far: heap || /food|brass|vase|bowl|tea_set|croissant|cake|Drill|Camera|spray|oil|meter|console|bananas|torch/.test(n) ? 26 : 55 }; const CH = prop ? 20 :  n === 'grass' || n === 'shrub' ? 40 : n.startsWith('palm') ? 60 : /ac|cafe|pot|plant|carton/.test(n) ? 32 : 96; const chunks = new Map<string, THREE.Matrix4[]>(); for (const x of m) { const e = x.elements; const k = Math.floor(e[12] / CH) + ',' + Math.floor(e[14] / CH); let l = chunks.get(k); if (!l) chunks.set(k, l = []); l.push(x); }
      const put = async (file: string, near: number, far: number) => { const g = await as.model(file); g.scene.updateMatrixWorld(true); const leaf = !prop && /palm|shrub|grass|pot/.test(n); const hm = heap ? heapMatrices(n.slice(2)) : null;
        const by = new Map<THREE.MeshStandardMaterial, { g: THREE.BufferGeometry; m: THREE.Matrix4 }[]>();
        g.scene.traverse((o: any) => { if (!o.isMesh) return; let nm = o.name; if (d.parts && !d.parts.some(p => p[0].test(nm))) nm = o.parent?.name ?? ''; for (const pt of d.parts ?? [[/./, 0, 0] as Part]) if (pt[0].test(nm)) { let l = by.get(o.material); if (!l) by.set(o.material, l = []); if (hm) { const c0 = new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position).getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld); for (const h of hm) l.push({ g: o.geometry, m: h.clone().multiply(new THREE.Matrix4().makeTranslation(-c0.x, -c0.y, -c0.z)).multiply(o.matrixWorld) }); } else l.push({ g: o.geometry, m: new THREE.Matrix4().makeTranslation(pt[1], 0, pt[2]).multiply(o.matrixWorld) }); } });
        for (const [mat, list] of by) { const geo = mergeBaked(list);
          if (!mat.userData.city) { mat.userData.city = 1; if (leaf && (mat.transparent || mat.alphaTest > 0 || /leaf|Tree_[13]|leaves|grass|shrub|plant/i.test(mat.name))) { mat.alphaTest = 0.42; mat.transparent = false; mat.depthWrite = true; { const pm = mat as any; if (pm.ior > 3) { pm.ior = 1.45; pm.specularColor?.setRGB(1, 1, 1); } } mat.side = THREE.DoubleSide; mat.defines = { ...mat.defines, FOLIAGE: '', NO_WET: '' }; mat.roughness = Math.max(mat.roughness, 0.55); if (/palm/.test(n)) mat.color.setRGB(0.66, 0.68, 0.62); } mat.metalness = prop || /ac|plamp|manhole|ubox/.test(n) ? mat.metalness : 0; if (leaf) hook(mat, windHook(d.h ?? 1)); if (mat.map) mat.map.anisotropy = 4; }
          for (const l of chunks.values()) { const im = new THREE.InstancedMesh(geo, mat, l.length); l.forEach((x, i) => im.setMatrixAt(i, x)); im.castShadow = !/grass|manhole/.test(n); im.receiveShadow = true; im.matrixAutoUpdate = false; im.name = 'inst_' + n; im.computeBoundingSphere(); if (!prop && !/grass|shrub|palm|pot|manhole/.test(n) && !near) im.layers.enable(3); if (prop && d.far < 30) im.castShadow = false; (im as any).lodC = new THREE.Vector3().setFromMatrixPosition(l[0]); { const c = (im as any).lodC as THREE.Vector3; c.set(0, 0, 0); for (const x of l) c.add(new THREE.Vector3().setFromMatrixPosition(x)); c.multiplyScalar(1 / l.length); (im as any).lodR = Math.max(...l.map(x => new THREE.Vector3().setFromMatrixPosition(x).distanceTo(c))); } (im as any).lodNear = near; (im as any).lodFar = far; this.group.add(im); } } };
      if (d.lo) { await put(d.f, 0, d.loAt!); await put(d.lo, d.loAt!, d.far); } else await put(d.f, 0, d.far); }));
  }
  private waterMaterial(pool: boolean) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, vertexColors: pool }); m.defines = { ...m.defines, NO_WET: '' };
    return hook(m, { key: pool ? 'pool' : 'sea', vertexPars: 'uniform float uTime; uniform vec4 uWind;' + (pool ? '' : ' varying float vH; vec3 gw(vec2 p, vec2 d, float L, float a){ float k = 6.2832 / L; float w = sqrt(9.81 * k); float f = k * dot(d, p) - w * uTime; return vec3(d * a * cos(f), a * sin(f)); }'), vertex: pool ? '' : `{ vec3 wp0 = (modelMatrix * vec4(position, 1.0)).xyz; float fall = smoothstep(-186.0, -230.0, wp0.x); float s = 0.35 + uWind.z * 0.8; vec3 o = gw(wp0.xz, normalize(vec2(1.0, 0.25)), 19.0, 0.20) + gw(wp0.xz, normalize(vec2(0.8, -0.5)), 11.0, 0.11) + gw(wp0.xz, normalize(vec2(0.9, 0.6)), 6.3, 0.055); o *= s * mix(0.45, 1.0, fall); transformed += vec3(o.x * 0.6, o.z, o.y * 0.6); vH = o.z; }`,
      pars: (pool ? '' : 'varying float vH;') + 'uniform vec4 uWind; vec2 wn(vec2 p, float t){ vec2 a = texture2D(uNoise, p * 0.137 + vec2(t * 0.021, t * 0.013)).rg - 0.5; vec2 b = texture2D(uNoise, p * 0.31 - vec2(t * 0.031, -t * 0.017)).ba - 0.5; vec2 c = texture2D(uNoise, p * 0.93 + vec2(-t * 0.05, t * 0.06)).rb - 0.5; return a * 0.55 + b * 0.35 + c * 0.22; }',
      surface: pool ? `{ vec2 n = wn(wpos.xz * 2.5, uTime * 2.0); normal = normalize((viewMatrix * vec4(normalize(vec3(n.x * 0.5, 1.0, n.y * 0.5)), 0.0)).xyz); diffuseColor.rgb = vec3(0.03, 0.14, 0.15); roughnessFactor = 0.03; }` : `{
        float dist = length(vViewPosition); float s = 0.35 + uWind.z * 0.9; vec2 n = wn(wpos.xz, uTime * (1.0 + uWind.z)); vec2 e = vec2(1.6, 0.0); float g1 = texture2D(uNoise, wpos.xz * 0.012 + uTime * 0.004).r; n *= s * mix(0.6, 1.3, g1) * mix(1.0, 0.45, smoothstep(40.0, 400.0, dist)); vec3 gn = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz); vec3 nn = normalize(vec3(n.x, 1.0, n.y)); normal = normalize((viewMatrix * vec4(nn, 0.0)).xyz);
        float shore = -186.0 - wpos.x; float depth = clamp(shore * 0.10, 0.0, 14.0); vec3 deep = vec3(0.004, 0.028, 0.045), shal = vec3(0.045, 0.165, 0.155); diffuseColor.rgb = mix(shal, deep, 1.0 - exp(-depth * 0.32)); diffuseColor.rgb *= 1.0 + vH * 1.4;
        float fo = texture2D(uNoise, wpos.xz * 0.23 + n * 0.3 + uTime * 0.01).r * 0.6 + texture2D(uNoise, wpos.xz * 1.1 - uTime * 0.03).g * 0.4; float surge = 0.5 + 0.5 * sin(uTime * 0.8 + wpos.z * 0.11 + g1 * 9.0); float line = smoothstep(9.0 + surge * 3.0, 1.0, shore) ; float foam = smoothstep(0.60 - line * 0.30, 0.72 - line * 0.18, fo) * line; foam = max(foam, smoothstep(0.17, 0.30, vH * s) * smoothstep(0.50, 0.66, fo) * uWind.z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.78, 0.78), clamp(foam, 0.0, 1.0) * 0.85); roughnessFactor = mix(mix(0.045, 0.16, smoothstep(30.0, 500.0, dist)), 0.7, foam);
        if (uRain > 0.01) { vec2 rp = ripples(wpos.xz) * uRain * 0.25 * exp(-dist * 0.05); normal = normalize(normal + (viewMatrix * vec4(rp.x, 0.0, rp.y, 0.0)).xyz); roughnessFactor = mix(roughnessFactor, 0.14, uRain * 0.7); }
        diffuseColor.rgb += vec3(0.02, 0.07, 0.06) * clamp(vH * 1.8, 0.0, 0.4) * max(uSunDir.y, 0.0); }` });
  }
  private makeSea() {
    // radial-ish grid: dense at the shore, coarse at the horizon
    const xs: number[] = []; let x = PROM.x0 - 0.4, d = 1.1; while (x > -2600) { xs.push(x); x -= d; d *= 1.045; } const zs: number[] = []; let z = 0; d = 2.2; while (z < 2600) { zs.push(z); z += d; if (z > 210) d *= 1.09; } const Z = [...zs.slice(1).reverse().map(v => -v), ...zs]; const pos = new Float32Array(xs.length * Z.length * 3), idx: number[] = []; let k = 0; for (const a of xs) for (const b of Z) { pos[k++] = a; pos[k++] = 0; pos[k++] = b; } const n = Z.length; for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx); const m = this.sea = new THREE.Mesh(g, this.waterMaterial(false)); m.position.y = -1.55; m.receiveShadow = true; m.frustumCulled = false; m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.name = 'sea'; this.group.add(m);
  }
  /** The tall sea fountain off the corniche. */
  private jetFountain() {
    const g = new THREE.PlaneGeometry(70, 150, 1, 1); g.translate(0, 75, 0); const m = forward(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, opacity: 1, side: THREE.DoubleSide, depthWrite: false })); m.defines = { ...m.defines, NO_SHADOW: '', NO_WET: '' };
    hook(m, { key: 'jet', vertexPars: 'varying vec2 vJ;', vertex: 'vJ = position.xy;', pars: 'varying vec2 vJ; uniform vec4 uWind;', surface: `{ float h = vJ.y / 128.0; float up = 0.9 + h * 2.2; float drift = uWind.z * 16.0 * h * h; float x = vJ.x - drift * 0.2; float t = uTime; float n = texture2D(uNoise, vec2(x * 0.045, vJ.y * 0.016 - t * 0.55)).r * 0.6 + texture2D(uNoise, vec2(x * 0.13, vJ.y * 0.05 - t * 1.1)).g * 0.4; float core = exp(-x * x / (up * up)) * step(h, 0.97 + 0.05 * n) ; float fx = x - drift * 1.6; float fallW = 3.0 + (1.0 - h) * 15.0; float n2 = texture2D(uNoise, vec2(fx * 0.05, vJ.y * 0.018 + t * 0.20)).b * 0.6 + texture2D(uNoise, vec2(fx * 0.16, vJ.y * 0.06 + t * 0.42)).a * 0.4; float mist = exp(-fx * fx / (fallW * fallW)) * smoothstep(1.02, 0.80, h) * smoothstep(0.25, 0.85, n2) * 0.55; float a = clamp(core * smoothstep(0.1, 0.55, n + 0.25) + mist, 0.0, 1.0) * smoothstep(0.0, 0.02, h); diffuseColor = vec4(vec3(0.82, 0.86, 0.9), a * 0.8); if (a < 0.004) discard; totalEmissiveRadiance += vec3(0.86, 0.93, 1.0) * uNight * 0.5 * exp(-h * 1.7); normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); }` });
    const j = this.jet = new THREE.Mesh(g, m); j.position.set(-560, -1.5, 90); j.layers.set(1); this.group.add(j);
  }
  /** Height map + directional sky visibility for the whole playable area. */
  bake() { const r = this.pl.r; this.scene.updateMatrixWorld(true); bakeHeight(r, this.scene, { x0: -216, z0: -240, x1: 224, z1: 240 }, 2048, 3); bakeVisibility(r, new THREE.Vector3(-216, 0, -240), new THREE.Vector3(440, 48, 480), 176, 16, 192); }
  update(cam: THREE.Vector3, detail: number) {
    this.jet.rotation.y = Math.atan2(cam.x - this.jet.position.x, cam.z - this.jet.position.z); for (const o of this.group.children) { const f = (o as any).lodFar; if (f) { const D = Math.max(0, (o as any).lodC.distanceTo(cam) - (o as any).lodR), k = f > 500 ? f : f * detail; o.visible = D < k && D >= ((o as any).lodNear ?? 0) * detail; } }
    const n = G.uNight.value; Glow.lamp.value = n; G.uCityK.value = n * 0.26; G.uCityH.value = n; Glow.sign.value = 0.02 + n * 0.30; Glow.cold.value = 0.25 + n * 0.75; const h = (x: Lamp, on: number) => { x.on = on; }; for (const l of this.street) h(l, n); for (const l of this.shops) h(l, n * 0.9 + 0.0);
  }
}
void blockGround;
