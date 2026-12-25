import * as THREE from 'three';
import cairo from '@fontsource/cairo/files/cairo-arabic-700-normal.woff2?url';
import cairoL from '@fontsource/cairo/files/cairo-latin-700-normal.woff2?url';
import lalezar from '@fontsource/lalezar/files/lalezar-arabic-400-normal.woff2?url';
import kufi from '@fontsource/reem-kufi/files/reem-kufi-arabic-600-normal.woff2?url';
import tajawal from '@fontsource/tajawal/files/tajawal-arabic-500-normal.woff2?url';
import tajawalL from '@fontsource/tajawal/files/tajawal-latin-500-normal.woff2?url';
import { hook } from '../render/patch';

export async function loadFonts() {
  const F: [string, string, string?][] = [['Cairo', cairo, 'U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF'], ['Cairo', cairoL, 'U+0000-024F'], ['Lalezar', lalezar], ['ReemKufi', kufi], ['Tajawal', tajawal, 'U+0600-06FF,U+FB50-FDFF,U+FE70-FEFF'], ['Tajawal', tajawalL, 'U+0000-024F,U+2000-206F']];
  await Promise.all(F.map(async ([n, u, r]) => { try { const f = new FontFace(n, `url(${u})`, r ? { unicodeRange: r } : {}); await f.load(); (document as any).fonts.add(f); } catch (e) { console.warn('font', n); } }));
}
/** Fictional businesses: Arabic, English, background, ink, face, kind */
export const SHOPS: [string, string, string, string, string, string][] = [
  ['بقالة النخيل', 'AL NAKHEEL MARKET', '#0f5c36', '#ffffff', 'Lalezar', 'market'], ['مقهى المرجان', 'MURJAN COFFEE', '#2a1c14', '#f1d9b0', 'ReemKufi', 'cafe'], ['معرض الدانة للسيارات', 'AL DANAH MOTORS', '#0c0d10', '#ffffff', 'Cairo', 'cars'], ['صيدلية الشفاء', 'SHIFA PHARMACY', '#f4f6f4', '#0f7f4f', 'Cairo', 'x'],
  ['مخبز السنابل', 'SANABIL BAKERY', '#8a3b12', '#ffe9c2', 'Lalezar', 'x'], ['شاورما الحارة', 'SHAWARMA AL HARA', '#a3120f', '#ffdf3a', 'Lalezar', 'x'], ['حلويات الياسمين', 'YASMIN SWEETS', '#3d1238', '#f6d58a', 'ReemKufi', 'x'], ['خياط الأناقة', 'ELEGANCE TAILOR', '#14233c', '#e9e2d0', 'Cairo', 'x'],
  ['مغسلة النور', 'AL NOOR LAUNDRY', '#0b5fa5', '#ffffff', 'Cairo', 'x'], ['بصريات الرؤية', 'ROAYA OPTICS', '#f2f2ef', '#111111', 'Cairo', 'x'], ['عطور الشرق', 'SHARQ PERFUMES', '#17110b', '#d8a94e', 'ReemKufi', 'x'], ['مطعم البحار', 'AL BAHHAR SEAFOOD', '#0a3c5c', '#ffffff', 'Lalezar', 'x'],
  ['مكتبة المعرفة', 'KNOWLEDGE BOOKS', '#6a1a1a', '#ffffff', 'Cairo', 'x'], ['اتصالات الواحة', 'WAHA MOBILE', '#4a1a7a', '#ffffff', 'Cairo', 'x'], ['ذهب ومجوهرات اللؤلؤ', 'LULU JEWELLERY', '#0f0f0f', '#e2b75a', 'ReemKufi', 'x'], ['حلاق الأمير', 'BARBER SHOP', '#efeae0', '#8a1414', 'Lalezar', 'x'],
  ['فطائر الشام', 'SHAM PASTRIES', '#1d6b3b', '#ffe58a', 'Lalezar', 'x'], ['عصائر الاستوائية', 'TROPICAL JUICE', '#e06a10', '#ffffff', 'Lalezar', 'x'], ['أثاث الدار', 'DAR FURNITURE', '#e9e4da', '#4a3420', 'Cairo', 'x'], ['عيادة الابتسامة', 'SMILE DENTAL', '#ffffff', '#1277a8', 'Cairo', 'x'],
  ['سوبرماركت الخليج', 'GULF SUPERMARKET', '#b1140f', '#ffffff', 'Lalezar', 'x'], ['قهوة سكة', 'SIKKA ROASTERS', '#d9cfc0', '#1c1a18', 'ReemKufi', 'x'], ['مطعم المندي الملكي', 'ROYAL MANDI', '#5a1008', '#f7d37a', 'ReemKufi', 'x'], ['قرطاسية القلم', 'AL QALAM STATIONERY', '#0e4d92', '#ffef5a', 'Lalezar', 'x'],
  ['مرجان ريزيدنس', 'MURJAN RESIDENCE', '#2b2621', '#e8d9bd', 'ReemKufi', 'home'], ['محطة الساحل', 'SAHIL FUEL', '#0b6b45', '#ffffff', 'Cairo', 'fuel'], ['حديقة الحي', 'NEIGHBOURHOOD PARK', '#1f4a2a', '#ffffff', 'Cairo', 'park'], ['مسجد الرحمة', 'AL RAHMA MOSQUE', '#e8e0cf', '#3a4a3a', 'ReemKufi', 'mosque'],
  ['دجاج مشوي', 'CHARCOAL CHICKEN', '#201a16', '#ff7a1a', 'Lalezar', 'x'], ['قطع غيار السيارات', 'AUTO PARTS', '#1c1c1c', '#f0b400', 'Cairo', 'x'], ['زهور الربيع', 'RABEE FLOWERS', '#f3e9ea', '#a02a55', 'ReemKufi', 'x'], ['بيت الأزياء', 'FASHION HOUSE', '#111318', '#f1f1f1', 'Cairo', 'x'],
];
export const signUV = (i: number) => { const c = i % 2, r = Math.floor(i / 2); const u0 = c * 0.5, v1 = 1 - r / 16; return [u0 + 0.002, v1 - 1 / 16 + 0.002, u0 + 0.498, v1 - 0.002]; };
export function signAtlas(glow: { value: number }) {
  const S = 2048; const mk = () => { const c = document.createElement('canvas'); c.width = S; c.height = S; return c; }; const A = mk(), E = mk(); const a = A.getContext('2d')!, e = E.getContext('2d')!; e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
  SHOPS.forEach(([ar, en, bg, ink, font], i) => {
    const x = (i % 2) * 1024, y = Math.floor(i / 2) * 128; a.fillStyle = bg; a.fillRect(x, y, 1024, 128); const light = parseInt(bg.slice(1, 3), 16) + parseInt(bg.slice(3, 5), 16) + parseInt(bg.slice(5, 7), 16) > 380;
    const g = a.createLinearGradient(0, y, 0, y + 128); g.addColorStop(0, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(0,0,0,.16)'); a.fillStyle = g; a.fillRect(x, y, 1024, 128); if (light) { e.fillStyle = 'rgb(70,68,62)'; e.fillRect(x, y, 1024, 128); }
    for (const [c, col] of [[a, ink], [e, light ? ink : ink]] as [CanvasRenderingContext2D, string][]) { c.fillStyle = col; c.textBaseline = 'middle'; c.textAlign = 'right'; (c as any).direction = 'rtl'; let fs = 84; c.font = `700 ${fs}px ${font}, Cairo, sans-serif`; while (c.measureText(ar).width > 560 && fs > 40) { fs -= 4; c.font = `700 ${fs}px ${font}, Cairo, sans-serif`; } c.fillText(ar, x + 994, y + 66); (c as any).direction = 'ltr'; c.textAlign = 'left'; let f2 = 44; c.font = `700 ${f2}px Cairo, sans-serif`; while (c.measureText(en).width > 370 && f2 > 20) { f2 -= 2; c.font = `700 ${f2}px Cairo, sans-serif`; } c.fillText(en, x + 34, y + 70); }
    a.fillStyle = ink; a.globalAlpha = 0.5; a.fillRect(x, y + 121, 1024, 3); a.globalAlpha = 1;
  });
  const T = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const m = new THREE.MeshStandardMaterial({ map: T(A), roughness: 0.35, color: new THREE.Color(1.1, 1.1, 1.1), vertexColors: true }); m.name = 'sign'; hook(m, { key: 'sign', pars: 'uniform float uGlow; uniform sampler2D tGlow;', surface: 'totalEmissiveRadiance += texture2D(tGlow, vMapUv).rgb * uGlow;' }, { uGlow: glow, tGlow: { value: T(E) } }); return m;
}
/** Road signs: atlas 4x4 of 256px cells. */
export function roadSignAtlas() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; const cell = (i: number, f: (x: number, y: number) => void) => { const x = (i % 4) * 256, y = Math.floor(i / 4) * 256; g.save(); g.beginPath(); g.rect(x, y, 256, 256); g.clip(); f(x, y); g.restore(); };
  const txt = (s: string, x: number, y: number, px: number, col: string, font = 'Cairo', rtl = false) => { g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; (g as any).direction = rtl ? 'rtl' : 'ltr'; g.font = `700 ${px}px ${font}, sans-serif`; g.fillText(s, x, y); };
  const street = (ar: string, en: string) => (x: number, y: number) => { g.fillStyle = '#0d4f8b'; g.fillRect(x, y, 256, 256); g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(x + 8, y + 72, 240, 112); txt(ar, x + 128, y + 108, 34, '#fff', 'Cairo', true); txt(en, x + 128, y + 154, 21, '#fff'); };
  cell(0, (x, y) => { g.fillStyle = '#c4161c'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; g.lineTo(x + 128 + Math.cos(a) * 126, y + 128 + Math.sin(a) * 126); } g.fill(); txt('قف', x + 128, y + 92, 84, '#fff', 'Cairo', true); txt('STOP', x + 128, y + 172, 52, '#fff'); });
  cell(1, (x, y) => { g.fillStyle = '#c4161c'; g.beginPath(); g.arc(x + 128, y + 128, 124, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 128, y + 128, 96, 0, 7); g.fill(); txt('60', x + 128, y + 136, 112, '#111'); });
  cell(2, (x, y) => { g.fillStyle = '#0d4f8b'; g.fillRect(x + 20, y + 20, 216, 216); txt('P', x + 128, y + 134, 170, '#fff'); });
  cell(3, (x, y) => { g.fillStyle = '#0d4f8b'; g.fillRect(x + 20, y + 20, 216, 216); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + 128, y + 38); g.lineTo(x + 218, y + 216); g.lineTo(x + 38, y + 216); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(x + 126, y + 104, 12, 0, 7); g.fill(); g.lineWidth = 12; g.strokeStyle = '#111'; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + 124, y + 124); g.lineTo(x + 126, y + 160); g.lineTo(x + 148, y + 196); g.moveTo(x + 126, y + 160); g.lineTo(x + 100, y + 198); g.stroke(); });
  cell(4, street('شارع الكورنيش', 'Corniche Rd')); cell(5, street('شارع المرجان', 'Murjan St')); cell(6, street('شارع النخيل', 'Nakheel St')); cell(7, street('شارع الدانة', 'Danah St')); cell(8, street('شارع البحارة', 'Bahhara St')); cell(9, street('شارع الواحة', 'Waha St')); cell(10, street('شارع الياسمين', 'Yasmin St')); cell(11, street('شارع اللؤلؤ', 'Lulu St'));
  cell(12, (x, y) => { g.fillStyle = '#0b5a3a'; g.fillRect(x, y, 256, 256); txt('الكورنيش', x + 150, y + 74, 48, '#fff', 'Cairo', true); txt('Corniche', x + 150, y + 122, 32, '#fff'); txt('وسط المدينة', x + 150, y + 180, 36, '#ffe58a', 'Cairo', true); txt('City Centre', x + 150, y + 222, 26, '#ffe58a'); txt('←', x + 34, y + 98, 60, '#fff'); });
  cell(13, (x, y) => { g.fillStyle = '#e9e9e4'; g.fillRect(x, y, 256, 256); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, metalness: 0.05, vertexColors: true, alphaTest: 0.5, color: 0xffffff }); m.name = 'rsign'; return m;
}
export const rsUV = (i: number) => { const u = (i % 4) / 4, v = 1 - Math.floor(i / 4) / 4; return [u, v - 0.25, u + 0.25, v]; };
/** Saudi-style plate with fictional numbers. */
export function plateTexture(num: string, ar: string, let_: string, arl: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#f3f3ee'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(4, 4, 504, 248); g.beginPath(); g.moveTo(4, 128); g.lineTo(440, 128); g.moveTo(222, 4); g.lineTo(222, 252); g.moveTo(440, 4); g.lineTo(440, 252); g.stroke(); g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 86px Cairo, sans-serif'; g.fillText(num, 113, 196); g.fillText(let_, 330, 196); (g as any).direction = 'rtl'; g.fillText(ar, 113, 66); g.fillText(arl, 330, 66); g.font = '700 30px Cairo, sans-serif'; ['K', 'S', 'A'].forEach((s, i) => g.fillText(s, 474, 140 + i * 34)); g.beginPath(); g.arc(474, 60, 18, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
