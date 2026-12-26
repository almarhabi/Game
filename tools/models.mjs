// node tools/models.mjs <basisu> <in> <out.glb> tris=4000 tex=1024 ntex=512 [err=0.01] [flat=1] [keep=1]
// Cleans a model, simplifies it, encodes textures as KTX2 and compresses geometry with meshopt.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { center, getBounds, dedup, prune, weld, simplify, join, flatten, reorder, quantize, listTextureSlots } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp'; import { execFileSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path';
const [basisu, src, out, ...rest] = process.argv.slice(2); const o = Object.fromEntries(rest.map(s => s.split('=')));
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src); const root = doc.getRoot(); const count = () => root.listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) for (const s of p.listSemantics()) if (/^(TEXCOORD_[1-9]|COLOR_|TANGENT)/.test(s) && !(o.color && s === 'COLOR_0')) p.setAttribute(s, null);
const NOUV = /^(paint|glass|chrome|rim|lens|black|mesh|headlight|tail|indicator|lampinner|disc|caliper)$/; if (o.uv) for (const m of root.listMeshes()) for (const p of m.listPrimitives()) if (NOUV.test(p.getMaterial()?.getName() ?? '')) p.setAttribute('TEXCOORD_0', null);
if (o.drop) for (const n of root.listNodes()) if (new RegExp('^(' + o.drop + ')').test(n.getName())) n.dispose();
const t = [dedup({ keepUniqueNames: true }), prune({ keepLeaves: !!o.keep, keepExtras: true, keepAttributes: !!o.uv })]; if (o.flat) t.push(flatten(), join({ keepNamed: false })); t.push(weld()); await doc.transform(...t);
const n0 = count(), want = +(o.tris ?? 5000); if (n0 > want) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: want / n0, error: +(o.err ?? 0.01), lockBorder: false }));
// props made of many loose shells or hard-edged pieces: collapse across seams and drop parts too small to see
if (o.hard && count() > want * 1.25) for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const ix = p.getIndices(), ps = p.getAttribute('POSITION'); if (!ix) continue; const src = new Uint32Array(ix.getArray()), k = want / count(); const pos = new Float32Array(ps.getCount() * 3); for (let i = 0; i < ps.getCount(); i++) pos.set(ps.getElement(i, []), i * 3); const [r] = MeshoptSimplifier.simplify(src, pos, 3, Math.max(12, Math.floor(src.length * k / 3) * 3), +(o.hard), ['Prune', 'Permissive']); ix.setArray(r); }
if (o.center) await doc.transform(center({ pivot: 'below' })); if (o.size) { const b = getBounds(root.listScenes()[0]); fs.appendFileSync(o.size, JSON.stringify([path.basename(out, '.glb'), ...b.max.map((v, i) => +(v - b.min[i]).toFixed(3))]) + '\n'); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mdl-')); let k = 0;
for (const tx of root.listTextures()) {
  const slots = listTextureSlots(tx), nrm = slots.includes('normalTexture'), srgb = slots.some(s => /baseColor|emissive|diffuse/i.test(s)); const lim = +(nrm ? (o.ntex ?? o.tex ?? 512) : srgb ? (o.tex ?? 1024) : (o.mtex ?? o.ntex ?? 512));
  let im = sharp(Buffer.from(tx.getImage()), { limitInputPixels: false }); const md = await im.metadata(); const f = Math.min(1, lim / Math.max(md.width, md.height)); const r4 = x => Math.max(4, Math.round(x * f / 4) * 4); im = im.resize(r4(md.width), r4(md.height), { fit: 'fill' });
  const p = path.join(tmp, `${k++}.png`); await im.png().toFile(p); const q = p.replace('.png', '.ktx2');
  const a = ['-ktx2', '-mipmap', '-file', p, '-output_file', q]; if (nrm && o.net && new RegExp(o.net).test(tx.getName())) a.push('-q', '255', '-comp_level', '2', '-normal_map', '-linear'); else if (nrm) a.push('-uastc', '-uastc_level', '2', '-uastc_rdo_l', o.rdo ?? '1.5', '-normal_map', '-linear', '-ktx2_zstandard_level', '18'); else { a.push('-q', String(srgb ? o.q ?? 190 : Math.min(190, o.q ?? 190)), '-comp_level', '2'); if (!srgb) a.push('-linear'); }
  execFileSync(basisu, a, { stdio: 'pipe' }); tx.setImage(new Uint8Array(fs.readFileSync(q))).setMimeType('image/ktx2').setURI('');
}
fs.rmSync(tmp, { recursive: true }); if (k) doc.createExtension(KHRTextureBasisu).setRequired(true);
await doc.transform(prune({ keepLeaves: !!o.keep, keepExtras: true, keepAttributes: !!o.uv }), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: +(o.qp ?? 14), quantizeNormal: 10, quantizeTexcoord: 12 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
fs.mkdirSync(path.dirname(out), { recursive: true }); await io.write(out, doc); console.log(path.basename(out), Math.round(n0), '->', Math.round(count()), 'tris', (fs.statSync(out).size / 1024).toFixed(0) + 'kB');
