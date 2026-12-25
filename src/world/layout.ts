/** City plan in metres. +x east, -z north, the sea lies to the west. */
export interface Road { id: string; axis: 'x' | 'z'; c: number; a: number; b: number; hw: number; lanes: number; med: number; name: number }
/** axis 'z' = runs north-south at x = c */
export const ROADS: Road[] = [
  { id: 'corniche', axis: 'z', c: -154, a: -205, b: 205, hw: 12, lanes: 3, med: 1.9, name: 4 }, { id: 'n1', axis: 'z', c: -40, a: -205, b: 205, hw: 7, lanes: 2, med: 0, name: 6 }, { id: 'n2', axis: 'z', c: 60, a: -205, b: 205, hw: 7, lanes: 2, med: 0, name: 7 }, { id: 'n3', axis: 'z', c: 160, a: -205, b: 205, hw: 7, lanes: 2, med: 0, name: 9 },
  { id: 'e1', axis: 'x', c: -180, a: -154, b: 185, hw: 7, lanes: 2, med: 0, name: 8 }, { id: 'e2', axis: 'x', c: -90, a: -154, b: 185, hw: 7, lanes: 2, med: 0, name: 10 }, { id: 'main', axis: 'x', c: 0, a: -154, b: 185, hw: 11, lanes: 3, med: 1.7, name: 5 }, { id: 'e4', axis: 'x', c: 90, a: -154, b: 185, hw: 7, lanes: 2, med: 0, name: 11 }, { id: 'e5', axis: 'x', c: 180, a: -154, b: 185, hw: 7, lanes: 2, med: 0, name: 8 },
];
export const NS = ROADS.filter(r => r.axis === 'z'), EW = ROADS.filter(r => r.axis === 'x');
export const SIDEWALK = 0.15; // kerb height
export interface Block { x0: number; x1: number; z0: number; z1: number; i: number; j: number }
export const BLOCKS: Block[] = [];
for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) { const l = NS[i], r = NS[i + 1], t = EW[j], b = EW[j + 1]; BLOCKS.push({ x0: l.c + l.hw, x1: r.c - r.hw, z0: t.c + t.hw, z1: b.c - b.hw, i, j }); }
/** Parking bays behind the buildings, filled in while the city is laid out. */
export const BAYS: { x: number; z: number; yaw: number }[] = [];
export const SEA_X = -190, PROM = { x0: -184, x1: -166 };
export const BOUNDS = { x0: -183, x1: 190, z0: -196, z1: 196 };
