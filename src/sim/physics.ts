import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Box } from '../world/world';
import type { DynBox } from '../world/interior';

export const GRP = { WORLD: 0x0001, CAR: 0x0002, PLAYER: 0x0004, TRAFFIC: 0x0008, PERSON: 0x0010 };
export const mask = (member: number, filter: number) => ((member << 16) | filter) >>> 0;
export type Surface = 'asphalt' | 'paver' | 'sand' | 'grass' | 'tile' | 'wood' | 'carpet' | 'metal';
/** Thin layer over Rapier: static city boxes, doors and ray queries. */
export class Physics {
  world!: RAPIER.World; static readonly DT = 1 / 120; acc = 0; steps: ((dt: number) => void)[] = []; private doors: { d: DynBox; c: RAPIER.Collider }[] = []; private ray!: RAPIER.Ray; events!: RAPIER.EventQueue;
  async init() { await RAPIER.init(); this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.world.timestep = Physics.DT; this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }); this.events = new RAPIER.EventQueue(true); }
  private cub(b: Box) { return RAPIER.ColliderDesc.cuboid(Math.max(0.005, (b[3] - b[0]) / 2), Math.max(0.005, (b[4] - b[1]) / 2), Math.max(0.005, (b[5] - b[2]) / 2)).setTranslation((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2).setFriction(0.4).setRestitution(0.05).setCollisionGroups(mask(GRP.WORLD, 0xffff)); }
  addStatic(boxes: Box[]) { this.world.createCollider(this.cub([-190, -2, -230, 215, 0, 230])); for (const b of [[-190, -5, -230, -183.9, 6, 230], [189.5, 0, -230, 192, 30, 230], [-190, 0, -207, 215, 30, -204], [-190, 0, 204, 215, 30, 207]] as Box[]) this.world.createCollider(this.cub(b)); for (const b of boxes) this.world.createCollider(this.cub(b)); }
  addDoors(l: DynBox[]) { for (const d of l) { const c = this.world.createCollider(this.cub(d.box)); c.setEnabled(d.active); this.doors.push({ d, c }); } }
  update(dt: number) { for (const { d, c } of this.doors) if (d.changed) { d.changed = false; c.setEnabled(d.active); } this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= Physics.DT) { this.acc -= Physics.DT; for (const s of this.steps) s(Physics.DT); this.world.step(this.events); } }
  private bodies: RAPIER.Collider[] = [];
  /** Upright capsules that follow the nearest people, so that nobody can be walked through. */
  people(at: { x: number; y: number; z: number }[], kid: boolean[], N = 12) { while (this.bodies.length < N) this.bodies.push(this.world.createCollider(RAPIER.ColliderDesc.capsule(0.6, 0.19).setCollisionGroups(mask(GRP.PERSON, GRP.PLAYER)).setFriction(0))); this.bodies.forEach((c, i) => { const p = at[i]; c.setEnabled(!!p); if (p) c.setTranslation({ x: p.x, y: p.y + (kid[i] ? 0.45 : 0.8), z: p.z }); }); }
  /** Fraction into the next step, for interpolation. */
  get alpha() { return this.acc / Physics.DT; }
  cast(o: THREE.Vector3, d: THREE.Vector3, max: number, groups = mask(0xffff, GRP.WORLD), exclude?: RAPIER.RigidBody) { this.ray.origin = o; this.ray.dir = d; return this.world.castRayAndGetNormal(this.ray, max, true, undefined, groups, undefined, exclude); }
}
/** What lies under a point; drives grip, footsteps and tyre noise. */
export function surfaceAt(x: number, y: number, z: number, room: string | null): Surface {
  if (room) return room === 'living' || room === 'kitchen' || room === 'corridor' || room === 'entry' || room === 'bed' || room === 'cafe' ? 'wood' : 'tile';
  if (y > 0.6) return 'tile'; const mx = Math.abs(x + 154), mz = Math.abs(z); if (x > 67 && x < 153 && z > 11 && z < 83) { const cx = 110, cz = 47; return x < 70.6 || x > 149.4 || z < 14.6 || z > 79.4 ? 'paver' : Math.abs(x - cx) < 1.6 || Math.abs(z - cz) < 1.6 || Math.hypot(x - cx, z - cz) < 10 ? 'paver' : 'grass'; }
  if (y > 0.08) { if (mx < 1.7 || (mz < 1.5 && x > -140)) return 'grass'; return 'paver'; } return 'asphalt';
}
