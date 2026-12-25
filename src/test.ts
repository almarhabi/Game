import * as THREE from 'three';
import { installPatches, forward } from './render/patch';
import { Pipeline, QUALITY } from './render/pipeline';
import { Assets } from './core/assets';
import { G } from './render/globals';
import { bakeHeight, bakeVisibility } from './render/volumes';
import { PAINTS, applySkin, carSkin, newLights } from './game/carmats';
installPatches();
const P = new URLSearchParams(location.search); const num = (k: string, d: string) => (P.get(k) ?? d).split(',').map(Number);
const cv = document.querySelector('canvas')!; const scene = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(+(P.get('f') ?? 50), 1, 0.06, 3000); cam.position.set(...(num('e', '0,1.7,9') as [number, number, number])); cam.lookAt(...(num('a', '0,0.7,0') as [number, number, number])); scene.add(cam);
const q = QUALITY[P.get('q') ?? 'high']; const pl = new Pipeline(cv, scene, cam, q); pl.setQuality(q); const as = new Assets(pl.r);
const g = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), as.pbr('asphalt', 4, { defs: { MACRO: '0.3', PUDDLE: '' } })); { const uv = g.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 200, uv.getY(i) * 200); } g.rotation.x = -Math.PI / 2; g.receiveShadow = true; scene.add(g);
const add = (o: THREE.Object3D, x: number, y: number, z: number) => { o.position.set(x, y, z); o.traverse(c => { (c as any).castShadow = true; }); scene.add(o); return o; };
const jobs: Promise<any>[] = []; const mode = P.get('m') ?? 'car';
add(new THREE.Mesh(new THREE.BoxGeometry(6, 9, 6), as.pbr('limestone', 0.4)), -8, 4.5, -14); add(new THREE.Mesh(new THREE.BoxGeometry(6, 14, 6), as.pbr('plaster', 0.4)), 9, 7, -16);
if (mode === 'car') (P.get('n') ?? 'sedan,saloon_lo,suv,coupe,van_lo,limo_lo').split(',').forEach((n, i) => jobs.push(as.model('car_' + n).then(gl => { const L = newLights(); L.head.value = +(P.get('l') ?? 0) * 20; L.tail.value = +(P.get('l') ?? 0); L.brake.value = +(P.get('b') ?? 0); const pd = !n.endsWith('_lo'); const o = gl.scene; applySkin(o, carSkin(as, PAINTS[(i + +(P.get('p') ?? 0)) % 8], L, { player: pd }), pd); o.position.set((i % 3 - ((P.get('n') ?? 'a,b,c').split(',').length > 1 ? 1 : 0)) * 3.6, 0, -Math.floor(i / 3) * 6); o.rotation.y = +(P.get('r') ?? 0); scene.add(o); })));
if (mode === 'prop') { const L = (P.get('n') ?? '').split(','), per = +(P.get('per') ?? 6); L.forEach((n, i) => jobs.push(as.model(n).then(gl => { const o = gl.scene; const b = new THREE.Box3().setFromObject(o), z = b.getSize(new THREE.Vector3()), k = P.get('fit') ? 1.15 / Math.max(z.x, z.y, z.z) : 1; o.scale.multiplyScalar(k); add(o, (i % per - (per - 1) / 2) * 1.6, 0, -Math.floor(i / per) * 1.8); o.rotation.y = +(P.get('r') ?? 0); o.traverse((c: any) => { if (c.isMesh && c.material.alphaTest > 0) c.material.side = THREE.DoubleSide; }); }))); }
if (mode === 'people') { const { makePerson, LOOKS } = await import('./game/people'); const L = P.get('n') ? P.get('n')!.split(',') : Object.keys(LOOKS); const per = +(P.get('per') ?? 10), sp = +(P.get('sp') ?? 0.95); // look:clip:task:item+item:turn
  L.forEach((e, i) => { const [l, c = 'idle', task = '', items = '', ry = '0'] = e.split(':'); jobs.push(makePerson(as, l, P.get('sd') ? +P.get('sd')! + i * 0.0001 : (0.137 + i * 0.0613) % 1).then(p => { p.root.position.set((i % per - (per - 1) / 2) * sp, 0, -Math.floor(i / per) * 1.7); p.root.rotation.y = +ry; for (const it of items.split('.')) if (it) { const [n, sd] = it.split('~'); p.give(n as any, (sd as any) || 'R'); } p.do(task as any); p.play(c as any, 0); for (let k = 0; k < 40; k++) p.update(0.05, 0); p.root.traverse(o => o.layers.enable(3)); scene.add(p.root); })); }); }
const hour = +(P.get('t') ?? 16.5); pl.sky.cover = +(P.get('c') ?? 0.4); pl.sky.setTime(hour); G.uWet.value = +(P.get('w') ?? 0); G.uPuddle.value = G.uWet.value * 0.9; G.uRain.value = G.uWet.value;
for (let i = 0; i < 5; i++) pl.grid.add({ pos: new THREE.Vector3(-8 + i * 4, 5, -3), color: new THREE.Color(1, 0.75, 0.45).multiplyScalar(1.2), range: 14, dir: new THREE.Vector3(0, -1, 0), inner: 0.8, outer: 0.3 }).on = G.uNight.value;
(window as any).shot = async (n: number) => {
  await Promise.all(jobs); await new Promise<void>(r => { const t = () => as.done >= as.total ? r() : setTimeout(t, 50); t(); }); pl.resize(innerWidth, innerHeight, 1); cam.updateMatrixWorld(true);
  g.layers.enable(3); scene.children.forEach(c => c.layers.isEnabled(1) || c.layers.enable(3)); pl.sky.dome.layers.disable(3); scene.updateMatrixWorld(true); bakeHeight(pl.r, scene, { x0: -50, z0: -50, x1: 50, z1: 50 }, 512, 3); bakeVisibility(pl.r, new THREE.Vector3(-50, 0, -50), new THREE.Vector3(100, 24, 100), 50, 8, 50);
  pl.sky.update(0.016, true); pl.grid.lamps.forEach(l => l.on = G.uNight.value); const s = G.uSunColor.value, y = Math.max(G.uSunDir.value.y, 0); G.uGroundBounce.value.set((s.r * y + 10) * 0.25, (s.g * y + 11) * 0.24, (s.b * y + 13) * 0.2);
  const t0 = performance.now(); for (let i = 0; i < n; i++) { pl.render(0.016); } const px = new Uint8Array(4); pl.r.getContext().readPixels(0, 0, 1, 1, 6408, 5121, px); return (performance.now() - t0) / n; };
