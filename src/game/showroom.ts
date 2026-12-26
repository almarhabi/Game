import * as THREE from 'three';
import { fitBadges, tyre } from '../sim/carkit';
import type { Assets } from '../core/assets';
import { CARS } from '../sim/vehicle';
import { applySkin, carSkin, newLights, PAINTS, type CarSkin } from './carmats';
import { SHOWROOM } from '../world/places';

/** The cars on the showroom floor are the real models you can buy, and take the paint you pick. */
export class ShowCars {
  group = new THREE.Group(); list: { id: string; root: THREE.Object3D; skin: CarSkin; pos: THREE.Vector3 }[] = []; loaded = false; private busy = false;
  static BOXES(): [number, number, number, number, number, number][] { return ShowCars.AT.map(([, x, z]) => [x - 1.7, 0, z - 1.9, x + 1.7, 1.5, z + 1.9]); }
  static AT: [string, number, number, number][] = [['saloon', 77.4, -22.4, 0.62], ['suv', 85.4, -24.6, -0.42], ['coupe', 93.6, -21.6, 0.5]];
  constructor(public as: Assets, scene: THREE.Object3D) { this.group.name = 'showcars'; scene.add(this.group); }
  async load() { if (this.busy) return; this.busy = true; for (const [id, x, z, ry] of ShowCars.AT) { const s = CARS.find(c => c.id === id)!; const src = await this.as.model(s.model); const r = src.scene.clone(true); const L = newLights(); L.head.value = 0.25; L.tail.value = 0.05; const sk = carSkin(this.as, PAINTS[{ saloon: 2, suv: 1, coupe: 5 }[id]!], L, { player: true, dirt: 0 }); applySkin(r, sk, false); fitBadges(id, r, sk.black, sk.chrome); r.traverse((o: any) => { if (o.isMesh && o.material === sk.tyre) o.geometry = tyre(o.geometry); }); for (const m of Object.values(sk)) if (m) m.userData.flagU = 0; r.position.set(x, 0.185, z); r.rotation.y = Math.PI + ry; r.updateMatrixWorld(true); r.traverse(o => { o.matrixAutoUpdate = false; }); this.group.add(r); this.list.push({ id, root: r, skin: sk, pos: new THREE.Vector3(x, 0.185, z) }); } this.loaded = true; }
  paint(id: string, p: number) { const c = this.list.find(c => c.id === id); if (!c) return; const m = c.skin.paint as THREE.MeshPhysicalMaterial, q = PAINTS[p]; m.color.set(q.c); m.metalness = q.m; m.roughness = q.r; }
  update(cam: THREE.Vector3) { const d = Math.hypot(cam.x - 85, cam.z - (SHOWROOM.z0 + SHOWROOM.z1) / 2); if (d < 75) void this.load(); this.group.visible = d < 95; }
}
