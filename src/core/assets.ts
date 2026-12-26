import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { texturesOf, type Release } from './release';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** Streams textures and models. Textures return immediately and fill in when decoded. */
export class Assets {
  ktx: KTX2Loader; gltf: GLTFLoader; anis = 8; private tc = new Map<string, Promise<THREE.Texture>>(); private mc = new Map<string, Promise<GLTF>>(); total = 0; done = 0; onProgress = () => {}; mats: THREE.Material[] = []; /** every model that has arrived */ loaded: GLTF[] = [];
  constructor(private r: THREE.WebGLRenderer) {
    const base = new URL('./', document.baseURI).href;
    this.ktx = new KTX2Loader().setTranscoderPath(base + 'basis/').detectSupport(r); this.gltf = new GLTFLoader().setKTX2Loader(this.ktx).setMeshoptDecoder(MeshoptDecoder);
  }
  // production builds ship small files joined into packs (tools/pack.mjs); in development every file is fetched by itself
  private index: Promise<Record<string, [string, number, number]>> = import.meta.env.PROD ? fetch('pack/index.json').then(r => r.ok ? r.json() : {}).catch(() => ({})) : Promise.resolve({}); private packs = new Map<string, Promise<ArrayBuffer>>();
  private async bytes(file: string): Promise<ArrayBuffer | null> { const e = (await this.index)[file]; if (!e) return null; let p = this.packs.get(e[0]); if (!p) this.packs.set(e[0], p = this.track(fetch(e[0]).then(r => { if (!r.ok) throw new Error(e[0] + ' ' + r.status); return r.arrayBuffer(); }))); return (await p).slice(e[1], e[1] + e[2]); }
  private async ktxFile(file: string): Promise<THREE.Texture> { const b = await this.bytes(file); return b ? new Promise<THREE.Texture>((ok, no) => (this.ktx as any).parse(b, ok, no)) : this.ktx.loadAsync(file) as Promise<THREE.Texture>; }
  private async gltfFile(file: string): Promise<GLTF> { const b = await this.bytes(file); return b ? this.gltf.parseAsync(b, '') : this.gltf.loadAsync(file); }
  /** Set on tablets and phones, see release.ts. */ release: Release | null = null; /** also drop the finest level of the city's own textures */ half = false;
  private sent<T extends THREE.Texture>(t: T): T { if (this.half) halveTex(t); this.release?.textures([t]); return t; }
  /** The joined files have been unpacked; what is still wanted later comes by itself. */
  dropPacks() { this.packs.clear(); }
  private track<T>(p: Promise<T>) { this.total++; this.onProgress(); return p.finally(() => { this.done++; this.onProgress(); }); }
  tex(file: string, srgb: boolean): Promise<THREE.Texture> {
    const k = file + srgb; let p = this.tc.get(k); if (p) return p;
    p = this.track(this.ktxFile(`assets/tex/${file}.ktx2`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = this.anis; t.needsUpdate = true; return this.sent(t as THREE.Texture); })); this.tc.set(k, p); return p;
  }
  /** Tiled PBR material from a scanned set; uv are in metres, size = metres per tile. */
  pbr(name: string, size = 2, o: THREE.MeshStandardMaterialParameters & { defs?: Record<string, any>; nrm?: number; plain?: boolean } = {}): THREE.MeshStandardMaterial {
    const { defs, nrm = 1, plain, ...rest } = o; const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, ...rest }); m.name = name; m.defines = { ...m.defines, USE_ARM: '', ...(defs ?? {}) };
    const rep = (t: THREE.Texture) => { const v = t.source.version, c = t.clone(); (t.source as any).version = v; /* cloning marks the shared picture as changed, which would send it again */ c.repeat.set(1 / size, 1 / size); return c; };
    // 1x1 stand-ins keep the shader permutation stable while the real maps stream in
    const px = (r: number, g: number, b: number, s = false) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); if (s) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    if (!plain) m.map = px(150, 142, 130, true); m.normalMap = px(128, 128, 255); m.roughnessMap = px(255, 190, 0); m.normalScale.set(nrm, nrm);
    if (!plain) this.tex(name + '_c', true).then(t => { m.map = rep(t); }); this.tex(name + '_n', false).then(t => { m.normalMap = rep(t); }); this.tex(name + '_m', false).then(t => { m.roughnessMap = rep(t); });
    this.mats.push(m); return m;
  }
  /** A KTX2 texture array from assets/tex. */
  array(file: string, srgb: boolean): Promise<THREE.Texture> { return this.track(this.ktxFile(`assets/tex/${file}.ktx2`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = this.anis; t.needsUpdate = true; return this.sent(t as THREE.Texture); })); }
  /** Path-traced rooms: a colour array and a depth array, one layer per room. */
  rooms(): Promise<[THREE.Texture, THREE.Texture]> {
    const c = this.ktx.loadAsync('assets/rooms/rooms.ktx2').then(t => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true; return this.sent(t as THREE.Texture); });
    const d = fetch('assets/rooms/depth.webp').then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(im => { const W = 1024, H = 512, nx = im.width / W, N = nx * im.height / H, o = new Uint8Array(W * H * N), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true })!;
      for (let k = 0; k < N; k++) { g.drawImage(im, -(k % nx) * W, -Math.floor(k / nx) * H); const p = g.getImageData(0, 0, W, H).data; const at = k * W * H; for (let y = 0; y < H; y++) for (let x = 0, a = at + y * W, b = (H - 1 - y) * W * 4; x < W; x++, a++, b += 4) o[a] = p[b]; }
      im.close(); const t = new THREE.DataArrayTexture(o, W, H, N); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true; if (this.release) { this.r.initTexture(t); (t.image as any).data = null; } return t as THREE.Texture; });
    return this.track(Promise.all([c, d]));
  }
  /** Phones and the lighter presets keep people's textures at half size: a quarter of the graphics memory. */
  lite = false;
  model(name: string): Promise<GLTF> {
    let p = this.mc.get(name); if (p) return p; const person = name.startsWith('p_'), f = this.gltfFile(new URL(`assets/models/${name}.glb`, 'http://x/').pathname.slice(1)).then(g => { (g as any).parser = null; /* it holds on to the whole file */ this.loaded.push(g); return g; }).then(g => { if (this.lite && person || this.half) halve(g); if (this.release) { const l = texturesOf(g.scene); for (const t of l) if (t.anisotropy < 4 && (t as any).isCompressedTexture) t.anisotropy = 4; this.release.textures(l); } return g; });
    // walkers arrive while the player is already in the city, so they never hold up the start
    p = person ? f : this.track(f); this.mc.set(name, p); return p;
  }
}

/** Drops the largest mip level of every compressed texture in a model, before anything has been sent to the graphics card. */
function halve(g: GLTF) {
  const seen = new Set<any>(); g.scene.traverse((o: any) => { for (const m of o.isMesh ? [o.material].flat() : []) for (const t of Object.values(m) as any[]) if (t?.isCompressedTexture && !seen.has(t)) { seen.add(t); halveTex(t); } });
}
function halveTex(t: any) { if (!t.isCompressedTexture || t.mipmaps.length < 4 || t.mipmaps[0].width < 1024 || !t.mipmaps[0].data) return; t.mipmaps.shift(); t.image.width = t.mipmaps[0].width; t.image.height = t.mipmaps[0].height; }
