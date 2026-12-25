// node tools/clips.mjs <out-base> name=file.glb[:fps] ...  -> <out>.json + <out>.bin (16-bit quaternions, float root motion)
import { NodeIO } from '@gltf-transform/core'; import fs from 'fs';
const [out, ...list] = process.argv.slice(2); const io = new NodeIO(); const bins = []; let off = 0; const J = { clips: [] };
const skip = /(Finger\d2$|Jaw|Lip|Tongue|Mouth|Masseter|Caninus|Eye|Corner|Cheek|brow|MNose|Footsteps|Helper|Nub)/i;
const put = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); const pad = (4 - b.length % 4) % 4; bins.push(b, Buffer.alloc(pad)); const o = off; off += b.length + pad; return o; };
for (const e of list) {
  const [name, rest] = e.split('='); const [file, fpsS] = rest.split(':'); const fps = +(fpsS ?? 15); const doc = await io.read(file); let dur = 0; const tr = {};
  for (const an of doc.getRoot().listAnimations()) for (const c of an.listChannels()) { const n = c.getTargetNode().getName(), p = c.getTargetPath(); if (skip.test(n) || p === 'scale' || (p === 'translation' && !/^Bip01( Pelvis)?$/.test(n))) continue; const s = c.getSampler(), t = s.getInput().getArray(), v = s.getOutput().getArray(); dur = Math.max(dur, t[t.length - 1] - t[0]); tr[n + '|' + p] = { t, v, w: p === 'rotation' ? 4 : 3 }; }
  const N = Math.max(2, Math.round(dur * fps) + 1); const clip = { name, dur, n: N, rot: [], pos: [] };
  for (const [k, { t, v, w }] of Object.entries(tr)) {
    const [n, p] = k.split('|'); const o = w === 4 ? new Int16Array(N * 4) : new Float32Array(N * 3); let j = 0; let last = null;
    for (let i = 0; i < N; i++) { const x = t[0] + dur * i / (N - 1); while (j < t.length - 2 && t[j + 1] < x) j++; const f = Math.min(1, Math.max(0, (x - t[j]) / Math.max(1e-6, t[j + 1] - t[j]))); const a = Array.from(v.slice(j * w, j * w + w)), b = Array.from(v.slice((j + 1) * w, (j + 1) * w + w)); let s = 1; if (w === 4 && a.reduce((q, y, z) => q + y * b[z], 0) < 0) s = -1; let r = a.map((y, z) => y * (1 - f) + s * b[z] * f);
      if (w === 4) { const l = Math.hypot(...r); r = r.map(y => y / l); if (last && r.reduce((q, y, z) => q + y * last[z], 0) < 0) r = r.map(y => -y); last = r; r.forEach((y, z) => o[i * 4 + z] = Math.round(y * 32767)); } else r.forEach((y, z) => o[i * 3 + z] = y); }
    clip[w === 4 ? 'rot' : 'pos'].push([n, put(o)]);
  }
  J.clips.push(clip); console.log(name, dur.toFixed(2) + 's', N, clip.rot.length, clip.pos.map(x => x[0]));
}
fs.writeFileSync(out + '.bin', Buffer.concat(bins)); fs.writeFileSync(out + '.json', JSON.stringify(J)); console.log((off / 1024).toFixed(0) + 'kB');
