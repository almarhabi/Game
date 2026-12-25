import * as THREE from 'three';
import { G } from './globals';

export interface LampOpts { pos: THREE.Vector3; color: THREE.Color; range: number; dir?: THREE.Vector3; inner?: number; outer?: number; room?: number; size?: number; headlamp?: boolean; dynamic?: boolean }
export class Lamp {
  on = 1; pos: THREE.Vector3; color: THREE.Color; dir: THREE.Vector3; range: number; inner: number; outer: number; room: number; size: number; headlamp: boolean; dynamic: boolean; score = 0; /** shadow map slot, -1 = none */ slot = -1;
  constructor(o: LampOpts) { this.pos = o.pos.clone(); this.color = o.color.clone(); this.dir = (o.dir ?? new THREE.Vector3(0, -1, 0)).clone(); this.range = o.range; this.inner = o.inner ?? -1.0; this.outer = o.outer ?? -2.0; this.room = o.room ?? -1; this.size = o.size ?? 0.05; this.headlamp = !!o.headlamp; this.dynamic = !!o.dynamic; }
}

/** World-space XZ light grid: each 4 m cell stores up to 12 lights, so a night street with 200 lamps costs a handful per pixel. */
export class LightGrid {
  static MAX = 255; static N = 96; static CELL = 4;
  lamps: Lamp[] = []; private data = new Float32Array(LightGrid.MAX * 16); private grid = new Uint8Array(LightGrid.N * LightGrid.N * 12); private cnt = new Uint8Array(LightGrid.N * LightGrid.N); private pow = new Float32Array(LightGrid.N * LightGrid.N * 12);
  tex: THREE.DataTexture; gtex: THREE.DataTexture; active = 0;
  constructor() {
    this.tex = new THREE.DataTexture(this.data, 4, LightGrid.MAX, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    this.gtex = new THREE.DataTexture(this.grid, LightGrid.N * 3, LightGrid.N, THREE.RGBAIntegerFormat, THREE.UnsignedByteType); this.gtex.internalFormat = 'RGBA8UI'; this.gtex.needsUpdate = true;
    G.uLightTex.value = this.tex; G.uGridTex.value = this.gtex; G.uGridInfo.value.set(0, 0, LightGrid.CELL, LightGrid.N);
  }
  add(o: LampOpts) { const l = new Lamp(o); this.lamps.push(l); return l; }
  remove(l: Lamp) { const i = this.lamps.indexOf(l); if (i >= 0) this.lamps.splice(i, 1); }
  update(cam: THREE.Vector3) {
    const N = LightGrid.N, S = LightGrid.CELL, ox = Math.floor(cam.x / S) * S - N * S / 2, oz = Math.floor(cam.z / S) * S - N * S / 2; G.uGridInfo.value.set(ox, oz, S, N);
    const act: Lamp[] = []; const half = N * S / 2;
    for (const l of this.lamps) { if (l.on < 0.004) continue; const dx = l.pos.x - cam.x, dz = l.pos.z - cam.z, d = Math.hypot(dx, dz); if (d > half + l.range * 0.5) continue; l.score = d - l.range; act.push(l); }
    act.sort((a, b) => a.score - b.score); const n = Math.min(act.length, LightGrid.MAX); this.active = n; this.grid.fill(0); this.cnt.fill(0);
    for (let i = 0; i < n; i++) {
      const l = act[i], o = i * 16, D = this.data; const b = l.on, lum = Math.max(l.color.r, l.color.g, l.color.b) * b;
      D[o] = l.pos.x; D[o + 1] = l.pos.y; D[o + 2] = l.pos.z; D[o + 3] = l.range; D[o + 4] = l.color.r * b; D[o + 5] = l.color.g * b; D[o + 6] = l.color.b * b; D[o + 7] = l.outer;
      D[o + 8] = l.dir.x; D[o + 9] = l.dir.y; D[o + 10] = l.dir.z; D[o + 11] = l.inner; D[o + 12] = l.room; D[o + 13] = l.size * l.size; D[o + 14] = l.headlamp ? 1 : 0; D[o + 15] = l.slot + 1;
      // cone lights: bound by a circle shifted along the beam
      let cx = l.pos.x, cz = l.pos.z, r = l.range; if (l.outer > 0.3) { cx += l.dir.x * r * 0.5; cz += l.dir.z * r * 0.5; r *= 0.62; }
      const x0 = Math.max(0, Math.floor((cx - r - ox) / S)), x1 = Math.min(N - 1, Math.floor((cx + r - ox) / S)), z0 = Math.max(0, Math.floor((cz - r - oz) / S)), z1 = Math.min(N - 1, Math.floor((cz + r - oz) / S));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const wx = ox + (x + 0.5) * S - cx, wz = oz + (z + 0.5) * S - cz; if (wx * wx + wz * wz > (r + S * 0.75) ** 2) continue;
        const c = z * N + x, q = c * 12, dd = (ox + (x + 0.5) * S - l.pos.x) ** 2 + (oz + (z + 0.5) * S - l.pos.z) ** 2, p = lum / Math.max(dd, 6); let k = this.cnt[c]; if (k >= 12) { if (p <= this.pow[q + 11]) continue; k = 11; } else this.cnt[c] = k + 1; while (k > 0 && this.pow[q + k - 1] < p) { this.pow[q + k] = this.pow[q + k - 1]; this.grid[q + k] = this.grid[q + k - 1]; k--; } this.pow[q + k] = p; this.grid[q + k] = i + 1; }
    }
    this.tex.needsUpdate = true; this.gtex.needsUpdate = true;
  }
}
