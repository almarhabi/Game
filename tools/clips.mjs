// node tools/clips.mjs <out-base> name=file.glb[:fps] ...  -> <out>.json + <out>.bin (16-bit quaternions, float root motion)
import { NodeIO } from '@gltf-transform/core'; import fs from 'fs';
const [out, ...list] = process.argv.slice(2); const io = new NodeIO(); const bins = []; let off = 0; const J = { clips: [] };
const skip = /(Finger\d2$|Jaw|Lip|Tongue|Mouth|Masseter|Caninus|Eye|Corner|Cheek|brow|MNose|Footsteps|Helper|Nub)/i;
const put = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); const pad = (4 - b.length % 4) % 4; bins.push(b, Buffer.alloc(pad)); const o = off; off += b.length + pad; return o; };
const qdot = (a, i, b, j) => a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3];
/** Finds the cleanest single stride inside a longer capture and closes it into a loop. */
function stride(T, N, fps) {
  const legs = Object.keys(T).filter(k => /(Thigh|Calf|Foot|UpperArm|Forearm).*rotation/.test(k)), R = T['Bip01|translation']; let best = [1e9, 0, 0, 0];
  const v = (i, L) => Math.hypot(R[(i + L) * 3] - R[i * 3], R[(i + L) * 3 + 2] - R[i * 3 + 2]) / (L / fps); let vm = 0; for (let L = Math.round(0.5 * fps); L <= 0.85 * fps; L++) for (let i = 0; i + L < N; i++) vm = Math.max(vm, v(i, L));
  for (let L = Math.round(0.5 * fps); L <= 0.85 * fps; L++) for (let i = 0; i + L < N - 1; i++) { if (v(i, L) < vm * 0.86) continue; let e = 0; for (const k of legs) for (const d of [0, 1]) e += 1 - Math.abs(qdot(T[k], (i + d) * 4, T[k], (i + L + d) * 4)); if (e < best[0]) best = [e, i, L, v(i, L)]; }
  const [err, i0, L, speed] = best; console.log('stride', 'error', err.toFixed(3), 'from', i0, 'frames', L, 'speed', speed.toFixed(2)); const O = {};
  for (const [k, a] of Object.entries(T)) { const w = /rotation/.test(k) ? 4 : 3, o = O[k] = a.slice(i0 * w, (i0 + L + 1) * w); if (w === 4) { const s = Math.sign(qdot(o, 0, o, L * 4)) || 1; for (let i = 0; i <= L; i++) { const f = i / L; let l = 0; for (let z = 0; z < 4; z++) { o[i * 4 + z] += (o[z] * s - a[(i0 + L) * 4 + z]) * f; l += o[i * 4 + z] ** 2; } l = Math.sqrt(l); for (let z = 0; z < 4; z++) o[i * 4 + z] /= l; } } else { const d = a[(i0) * 3 + 1] - a[(i0 + L) * 3 + 1]; for (let i = 0; i <= L; i++) o[i * 3 + 1] += d * i / L; } }
  return [O, L + 1, L / fps];
}
for (const e of list) {
  const [name, rest] = e.split('='); const [file, fpsS, loop] = rest.split(':'); const fps = +(fpsS ?? 15); const doc = await io.read(file); let dur = 0; const tr = {};
  for (const an of doc.getRoot().listAnimations()) for (const c of an.listChannels()) { const n = c.getTargetNode().getName(), p = c.getTargetPath(); if (skip.test(n) || p === 'scale' || (p === 'translation' && !/^Bip01( Pelvis)?$/.test(n))) continue; const s = c.getSampler(), t = s.getInput().getArray(), v = s.getOutput().getArray(); dur = Math.max(dur, t[t.length - 1] - t[0]); tr[n + '|' + p] = { t, v, w: p === 'rotation' ? 4 : 3 }; }
  let N = Math.max(2, Math.round(dur * fps) + 1), T = {};
  for (const [k, { t, v, w }] of Object.entries(tr)) {
    const o = T[k] = new Float32Array(N * w); let j = 0; let last = null;
    for (let i = 0; i < N; i++) { const x = t[0] + dur * i / (N - 1); while (j < t.length - 2 && t[j + 1] < x) j++; const f = Math.min(1, Math.max(0, (x - t[j]) / Math.max(1e-6, t[j + 1] - t[j]))); const a = Array.from(v.slice(j * w, j * w + w)), b = Array.from(v.slice((j + 1) * w, (j + 1) * w + w)); let s = 1; if (w === 4 && a.reduce((q, y, z) => q + y * b[z], 0) < 0) s = -1; let r = a.map((y, z) => y * (1 - f) + s * b[z] * f);
      if (w === 4) { const l = Math.hypot(...r); r = r.map(y => y / l); if (last && r.reduce((q, y, z) => q + y * last[z], 0) < 0) r = r.map(y => -y); last = r; } r.forEach((y, z) => o[i * w + z] = y); }
  }
  if (loop) [T, N, dur] = stride(T, N, fps);
  const clip = { name, dur, n: N, rot: [], pos: [] };
  for (const [k, o] of Object.entries(T)) {
    const n = k.split('|')[0], w = /rotation/.test(k) ? 4 : 3;
    // walks are captured moving over the ground: keep the sway, take the travel out and record it as the clip's speed
    if (w === 3 && n === 'Bip01' && /_(walk\d?|stroll|slow|cool|brisk|run)$/.test(name)) { const e = (N - 1) * 3, tx = o[e] - o[0], tz = o[e + 2] - o[2]; clip.v = +(Math.hypot(tx, tz) / dur).toFixed(3); let mx = 0, mz = 0; for (let i = 0; i < N; i++) { o[i * 3] -= tx * i / (N - 1); o[i * 3 + 2] -= tz * i / (N - 1); mx += o[i * 3] / N; mz += o[i * 3 + 2] / N; } for (let i = 0; i < N; i++) { o[i * 3] -= mx; o[i * 3 + 2] -= mz; } }
    // sitting down ends on the origin, which is the seat
    if (w === 3 && n === 'Bip01' && /_sitdown$/.test(name)) { const e = (N - 1) * 3, x = o[e], z = o[e + 2]; for (let i = 0; i < N; i++) { o[i * 3] -= x; o[i * 3 + 2] -= z; } }
    clip[w === 4 ? 'rot' : 'pos'].push([n, put(w === 4 ? Int16Array.from(o, y => Math.round(y * 32767)) : o)]);
  }
  J.clips.push(clip); console.log(name, dur.toFixed(2) + 's', N, clip.rot.length, clip.pos.map(x => x[0]));
}
fs.writeFileSync(out + '.bin', Buffer.concat(bins)); fs.writeFileSync(out + '.json', JSON.stringify(J)); console.log((off / 1024).toFixed(0) + 'kB');
