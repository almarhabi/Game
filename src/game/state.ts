import type { WeatherId } from './weather';
/** Everything that is worth remembering between sessions. */
export interface OwnedCar { id: string; paint: number; glow: number; fuel: number; damage: number; odo: number; x: number; y: number; z: number; yaw: number }
export interface Settings { quality: string; dynamic: boolean; bob: number; sens: number; fov: number; invert: boolean; fps: boolean; hud: boolean; vol: { master: number; sfx: number; ambience: number; music: number } }
export type Need = 'energy' | 'hunger' | 'hygiene' | 'mood';
export interface Save {
  v: 1; hour: number; day: number; money: number; needs: Record<Need, number>; owned: OwnedCar[]; cur: number; look: string; tray: number; meals: number; ownHome: boolean; rep: number; weather: WeatherId; pos: [number, number, number]; yaw: number; inCar: boolean; station: number;
  stats: { courier: number; rides: number; runs: number; earned: number; km: number; steps: number; nights: number; best: Record<string, number> }; goals: string[]; settings: Settings;
}
const KEY = 'neo-jeddah-save-1';
export const defaults = (): Save => ({ v: 1, hour: 20.7, day: 1, money: 850, needs: { energy: 82, hunger: 64, hygiene: 78, mood: 70 }, owned: [{ id: 'sedan', paint: 3, glow: 1, fuel: 31, damage: 0.12, odo: 148213, x: -27.5, y: 0.15, z: 40, yaw: Math.PI / 2 }], cur: 0, look: 'casual', tray: 1, meals: 2, ownHome: false, rep: 0, weather: 'rain', pos: [-24.3, 7.9, 18.7], yaw: 0.32, inCar: false, station: 1, stats: { courier: 0, rides: 0, runs: 0, earned: 0, km: 0, steps: 0, nights: 0, best: {} }, goals: [], settings: { quality: 'auto', dynamic: true, bob: 0.8, sens: 1, fov: 68, invert: false, fps: false, hud: true, vol: { master: 0.8, sfx: 1, ambience: 0.8, music: 0.45 } } });
export function load(): Save | null { try { const t = localStorage.getItem(KEY); if (!t) return null; const s = JSON.parse(t); if (s.v !== 1 || !Array.isArray(s.owned) || !s.owned.length) return null; const d = defaults(); return { ...d, ...s, needs: { ...d.needs, ...s.needs }, stats: { ...d.stats, ...s.stats }, settings: { ...d.settings, ...s.settings, vol: { ...d.settings.vol, ...s.settings?.vol } } }; } catch { return null; } }
/** false when the browser refuses storage (private windows, some embeds). */
export function store(s: Save) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } }
export function wipe() { try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } }

export const PRICE = { rent: 400, home: 120000, litre: 6, repair: 1400, wash: 60, valet: 80, tow: 250, groceries: 90, paint: 900, glow: 600 };
export const MENU = [
  { id: 'karak', name: 'Karak tea', ar: 'شاي كرك', price: 12, hunger: 4, energy: 10, mood: 5 }, { id: 'gahwa', name: 'Saudi coffee and dates', ar: 'قهوة سعودية وتمر', price: 24, hunger: 12, energy: 18, mood: 8 }, { id: 'shakshuka', name: 'Shakshuka', ar: 'شكشوكة', price: 38, hunger: 42, energy: 4, mood: 7 }, { id: 'kabsa', name: 'Chicken kabsa', ar: 'كبسة دجاج', price: 55, hunger: 72, energy: 2, mood: 10 }, { id: 'kunafa', name: 'Kunafa', ar: 'كنافة', price: 32, hunger: 26, energy: 5, mood: 14 },
];
export const TRAYS: { name: string; c: number }[] = [{ name: 'Warm', c: 0xffcf95 }, { name: 'Ice', c: 0x3fd8ff }, { name: 'Rose', c: 0xff2f7d }, { name: 'Ultraviolet', c: 0x8a3dff }, { name: 'Amber', c: 0xff9a2a }];
export interface Goal { id: string; text: string; pay: number; done: (s: Save) => boolean; prog: (s: Save) => number }
const G = (id: string, text: string, pay: number, prog: (s: Save) => number): Goal => ({ id, text, pay, prog, done: s => prog(s) >= 1 });
export const GOALS: Goal[] = [
  G('c1', 'Finish your first delivery', 300, s => s.stats.courier), G('r1', 'Complete a ride for a passenger', 300, s => s.stats.rides), G('n1', 'Sleep through a night at home', 200, s => s.stats.nights), G('run', 'Finish a street run', 500, s => s.stats.runs), G('km', 'Drive 25 km', 800, s => s.stats.km / 25), G('c10', 'Finish 10 deliveries', 1500, s => s.stats.courier / 10), G('r10', 'Complete 10 rides', 1500, s => s.stats.rides / 10),
  G('car2', 'Own a second car', 2500, s => (s.owned.length - 1)), G('home', 'Buy the apartment outright', 5000, s => s.ownHome ? 1 : 0), G('gt', 'Own the Sahel GT', 5000, s => s.owned.some(c => c.id === 'coupe') ? 1 : 0),
];
export const RANKS = ['Unknown', 'Known on the block', 'Trusted', 'Sought after', 'Name of the district'];
export const rank = (rep: number) => Math.min(RANKS.length - 1, Math.floor(rep / 100));
export const clock = (h: number) => { const m = Math.floor(h * 60 + 0.0001) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const sar = (n: number) => 'SAR ' + Math.round(n).toLocaleString('en-US');
