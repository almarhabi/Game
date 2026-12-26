// Joins the many small models and textures of a production build into a few files, so the browser makes a dozen requests instead of three hundred.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const D = path.resolve(process.argv[2] ?? 'dist'), CAP = 15e6, index = {}; fs.mkdirSync(path.join(D, 'pack'), { recursive: true });
const lazy = /models\/(car_(suv|coupe|van|limo|saloon)|p_\w+)\.glb$/; // fetched only when needed; people arrive one by one while the player is already in the city
let n = 0; for (const dir of ['tex', 'models', 'props']) {
  const all = fs.readdirSync(path.join(D, 'assets', dir)).filter(f => /\.(glb|ktx2)$/.test(f)).map(f => `assets/${dir}/${f}`).filter(f => !lazy.test(f) && fs.statSync(path.join(D, f)).size < 8e6).sort();
  let cur = [], size = 0; const flush = () => { if (!cur.length) return; const buf = Buffer.concat(cur.map(c => c.b)), name = `pack/${dir}-${createHash('sha256').update(buf).digest('hex').slice(0, 10)}.bin`; fs.writeFileSync(path.join(D, name), buf); for (const c of cur) index[c.f] = [name, c.o, c.l]; cur = []; size = 0; n++; };
  for (const f of all) { const raw = fs.readFileSync(path.join(D, f)), b = Buffer.concat([raw, Buffer.alloc((8 - raw.length % 8) % 8)]); if (size + b.length > CAP) flush(); cur.push({ f, b, o: size, l: raw.length }); size += b.length; fs.rmSync(path.join(D, f)); }
  flush();
}
fs.writeFileSync(path.join(D, 'pack/index.json'), JSON.stringify(index)); for (const d of ['assets/tex', 'assets/models', 'assets/props']) if (!fs.readdirSync(path.join(D, d)).length) fs.rmdirSync(path.join(D, d));
console.log(`packed ${Object.keys(index).length} files into ${n}`);
