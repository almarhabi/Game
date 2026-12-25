import * as THREE from 'three';
import { G } from './globals';
import { draw, pass, rt } from './fsq';
import * as S from './post.glsl';
import { CascadedSun, LampShadows } from './shadows';
import { CityBounce } from './citygi';
import { GroundMirror } from './ground';
import { StreetProbe } from './streetprobe';
import { LightGrid } from './lights';
import { Sky } from './sky';
import { Interiors } from './volumes';
import type { RayTracer } from './raytrace';
import { SceneCopy } from './glass';
import { SHADOW_ONLY } from '../world/mesher';

export interface Quality {
  label: string; scale: number; shadow: number; taps: [number, number]; aoDirs: number; aoSteps: number; ssr: number; vol: number; sky: number; skySteps: number;
  probes: number; bloom: boolean; rt: boolean; rtGI: number; anis: number; detail: number; people: number; /** people at work or rest shown at once */ placed: number; cars: number; feedback: number; mirror: number; /** share of the resolution for the mirrored city in wet streets */ ground: number; /** scene pixels per frame when resolution is automatic */ budget: number; note: string;
}
export const QUALITY: Record<string, Quality> = {
  low: { label: 'Low', scale: 0.72, shadow: 1536, taps: [3, 5], aoDirs: 1, aoSteps: 3, ssr: 12, vol: 6, sky: 1024, skySteps: 24, probes: 1, bloom: true, rt: false, rtGI: 0, anis: 4, detail: 0.7, people: 36, placed: 34, cars: 28, feedback: 0.92, mirror: 0, ground: 0, budget: 0.75e6, note: 'All lighting effects in their lightest form' },
  medium: { label: 'Medium', scale: 0.85, shadow: 2048, taps: [4, 7], aoDirs: 1, aoSteps: 4, ssr: 18, vol: 9, sky: 1024, skySteps: 28, probes: 1, bloom: true, rt: false, rtGI: 0, anis: 8, detail: 0.85, people: 70, placed: 56, cars: 44, feedback: 0.92, mirror: 256, ground: 0.33, budget: 1.3e6, note: 'Longer view, more people, finer reflections' },
  high: { label: 'High', scale: 1, shadow: 2048, taps: [6, 9], aoDirs: 2, aoSteps: 4, ssr: 26, vol: 14, sky: 2048, skySteps: 36, probes: 2, bloom: true, rt: false, rtGI: 0, anis: 8, detail: 1, people: 110, placed: 90, cars: 86, feedback: 0.92, mirror: 512, ground: 0.5, budget: 2.4e6, note: 'Full volumetrics, GTAO, screen-space reflections' },
  ultra: { label: 'Ultra', scale: 1, shadow: 3072, taps: [8, 14], aoDirs: 3, aoSteps: 5, ssr: 40, vol: 24, sky: 2048, skySteps: 48, probes: 3, bloom: true, rt: false, rtGI: 0, anis: 16, detail: 1.4, people: 140, placed: 110, cars: 112, feedback: 0.94, mirror: 768, ground: 0.6, budget: 4e6, note: 'Contact-hardening shadows, dense volumetrics' },
  cinematic: { label: 'Cinematic', scale: 1.25, shadow: 4096, taps: [12, 22], aoDirs: 4, aoSteps: 6, ssr: 56, vol: 36, sky: 4096, skySteps: 72, probes: 4, bloom: true, rt: false, rtGI: 0, anis: 16, detail: 2, people: 160, placed: 130, cars: 124, feedback: 0.95, mirror: 1024, ground: 0.7, budget: 0, note: 'Supersampled. The best rasterised image' },
  extreme: { label: 'Extreme (ray traced)', scale: 1, shadow: 4096, taps: [10, 18], aoDirs: 2, aoSteps: 5, ssr: 40, vol: 36, sky: 4096, skySteps: 72, probes: 3, bloom: true, rt: true, rtGI: 1, anis: 16, detail: 2, people: 160, placed: 130, cars: 124, feedback: 0.95, mirror: 1024, ground: 0, budget: 0, note: 'Rays traced through a scene BVH on the GPU: reflections, global illumination, sun shadows' },
};

const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Pipeline {
  r: THREE.WebGLRenderer; q: Quality = QUALITY.high; w = 1; h = 1; sun: CascadedSun; lampSh: LampShadows; street: StreetProbe; grid = new LightGrid(); sky: Sky; rooms: Interiors; rt: RayTracer | null = null;
  exposureBias = 0; neo = 1; bloomK = 0.045; fade = 1; grain = 0.022; reset = true; transparents = true; scaleMul = 1; vehDelta = new THREE.Matrix4(); mie = 0.0012; dust = 0.0045;
  private gb!: THREE.WebGLRenderTarget; private half!: THREE.WebGLRenderTarget; private ao!: THREE.WebGLRenderTarget[]; private refl!: THREE.WebGLRenderTarget[]; private vol!: THREE.WebGLRenderTarget; private vol2!: THREE.WebGLRenderTarget; private streak!: THREE.WebGLRenderTarget; hdr!: THREE.WebGLRenderTarget; private scopy!: THREE.WebGLRenderTarget; private hist!: THREE.WebGLRenderTarget[]; private hi = 0; private bl: THREE.WebGLRenderTarget[] = []; private loc: THREE.WebGLRenderTarget[] = []; bounce: CityBounce; ground: GroundMirror; private groundOn = { value: 0 };
  private lum = rt(32, 32, THREE.FloatType, THREE.RGBAFormat, THREE.LinearFilter, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); private ex = [rt(1, 1, THREE.FloatType), rt(1, 1, THREE.FloatType)]; private exi = 0;
  private U: any; private M: Record<string, THREE.RawShaderMaterial> = {}; private prevVP = new THREE.Matrix4(); private frame = 0; private black: THREE.DataTexture; private grey: THREE.DataTexture; readonly halfFloatLinear: boolean;
  constructor(canvas: HTMLCanvasElement, public scene: THREE.Scene, public cam: THREE.PerspectiveCamera, skyQ = QUALITY.high) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    const r = this.r; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.BasicShadowMap; r.info.autoReset = false; r.setPixelRatio(1);
    if (!r.extensions.has('EXT_color_buffer_float')) throw new Error('This GPU/browser cannot render to floating point targets (EXT_color_buffer_float).');
    this.halfFloatLinear = r.extensions.has('OES_texture_float_linear');
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true; this.grey = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.grey.needsUpdate = true;
    G.uNoise.value = makeNoise(); this.sun = new CascadedSun(scene); this.lampSh = new LampShadows(scene); this.sky = new Sky(r, skyQ.sky, skyQ.skySteps); scene.add(this.sky.dome); this.rooms = new Interiors(r, scene); this.street = new StreetProbe(r, scene); this.bounce = new CityBounce(r); this.ground = new GroundMirror(r, scene);
    this.U = { tDepth: { value: null }, tNormal: { value: null }, tAlbedo: { value: null }, tSpec: { value: null }, tColor: { value: null }, tSun: { value: null }, tHalf: { value: null }, tAO: { value: null }, tRefl: { value: null }, tVol: { value: null }, tGI: { value: this.black }, tHist: { value: null },
      uProjInv: { value: new THREE.Matrix4() }, uViewInv: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uPrevVP: { value: this.prevVP }, uObjDelta: { value: this.vehDelta }, uTexel: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() },
      uAORadius: { value: 1.6 }, uAODirs: { value: 2 }, uAOSteps: { value: 4 }, uSSRSteps: { value: 24 }, uVolSteps: { value: 16 }, uMie: { value: 0.001 }, uRoomDust: { value: 0.01 }, uAmbFog: { value: new THREE.Vector3() },
      uUseAO: { value: 1 }, uUseRefl: { value: 1 }, uUseVol: { value: 1 }, uUseGI: { value: 0 }, uUseRTS: { value: 0 }, uJit: { value: new THREE.Vector2() }, uReset: { value: 0 }, uFeedback: { value: 0.92 }, tExpo: { value: null } };
    const U = { ...G, ...this.U };
    this.M.down = pass(S.DOWN_FRAG, U); this.M.ao = pass(S.AO_FRAG, U); this.M.aoBlur = pass(S.AO_BLUR, { tIn: { value: null }, uDir: { value: new THREE.Vector2() } }); Object.assign(U, { tGround: { value: this.ground.rt.texture }, uGroundVP: { value: this.ground.vp }, uGroundOn: this.groundOn }); this.M.refl = pass(S.REFL_FRAG, U); this.M.reflBlur = pass(S.REFL_BLUR, { ...U, tIn: { value: null }, uSpread: { value: 1 } }); this.M.vol = pass(S.VOL_FRAG, U); this.M.volBlur = pass(S.VOL_BLUR, { tIn: { value: null }, tHalf: U.tHalf, uDir: { value: new THREE.Vector2() } }); this.M.streak = pass(S.STREAK, { tIn: { value: null }, uW: { value: 0.22 } }); this.M.comp = pass(S.COMPOSITE_FRAG, U, {}, { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth }); this.M.taa = pass(S.TAA_FRAG, { ...U, tColor: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.M.copy = pass(`in vec2 vUv; out vec4 o; uniform sampler2D tIn; void main(){ o = vec4(min(textureLod(tIn, vUv, 0.0).rgb, vec3(500.0)), 1.0); }`, { tIn: { value: null } });
    this.M.lum = pass(S.LUM_FRAG, { tIn: { value: null } }); this.M.adapt = pass(S.ADAPT_FRAG, { tIn: { value: null }, tPrev: { value: null }, uDt: { value: 0 }, uReset: { value: 1 }, uBias: { value: 0 } });
    this.M.ld = pass(S.LOCAL_DOWN, { tIn: { value: null }, tE: { value: null }, uTexel: { value: new THREE.Vector2() } }); this.M.lb = pass(S.LOCAL_BLUR, { tIn: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.M.bd = pass(S.BLOOM_DOWN, { tIn: { value: null }, tE: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } }); this.M.bu = pass(S.BLOOM_UP, { tIn: { value: null }, uTexel: { value: new THREE.Vector2() }, uK: { value: 0.6 } }, {}, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation } as any);
    this.M.fin = pass(S.FINAL_FRAG, { tStreak: { value: null }, tLocal: { value: null }, uLocal: { value: new THREE.Vector2() }, tIn: { value: null }, tBloom: { value: null }, tE: { value: null }, uTexel: { value: new THREE.Vector2() }, uTime: G.uTime, uGrain: { value: 0.02 }, uVig: { value: 0.34 }, uSharp: { value: 0.55 }, uBloom: { value: 0.045 }, uFade: { value: 1 }, uCA: { value: 0.0016 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1.12 }, uContrast: { value: 1.12 }, uWetLens: { value: 0 }, uNeo: { value: 1 } });
  }
  setQuality(q: Quality) { this.q = q; this.sun.setSize(q.shadow); this.lampSh.setSize(q.shadow >> 1); this.lampSh.half = q.shadow <= 3072; this.street.every = q.shadow <= 2048 ? 2 : 1; G.uShadowTaps.value.set(q.taps[0], q.taps[1]); this.w = 0; this.reset = true; }
  /** Size of the assembled picture; the scene itself may be drawn smaller and is gathered up to this over several frames. */
  ow = 1; oh = 1; /** largest number of scene pixels per frame, 0 = no limit */ budget = 0;
  /** Scene pixels per canvas pixel. */
  scaleFor(W: number, H: number, dpr: number) { let k = this.q.scale * Math.min(1, 1.5 / Math.max(dpr, 0.5)); if (this.budget) k = Math.min(k, Math.sqrt(this.budget / (W * H))); return Math.max(Math.min(k, 0.5), k * this.scaleMul); }
  resize(cw: number, ch: number, dpr: number) {
    const W = Math.max(2, Math.round(cw * dpr)), Hh = Math.max(2, Math.round(ch * dpr)); if (this.r.domElement.width !== W || this.r.domElement.height !== Hh) this.r.setSize(cw * dpr, ch * dpr, false); 
const k = this.scaleFor(W, Hh, dpr); const w = Math.max(16, Math.round(W * k / 2) * 2), h = Math.max(16, Math.round(Hh * k / 2) * 2), ow = Math.max(W, w), oh = Math.max(Hh, h); this.cam.aspect = cw / ch; if (w === this.w && h === this.h && ow === this.ow && oh === this.oh) return; this.w = w; this.h = h; this.ow = ow; this.oh = oh; this.alloc();
  }
  private alloc() {
    const { w, h } = this; const dis = (x: any) => x && (Array.isArray(x) ? x.forEach(y => y.dispose()) : x.dispose()); [this.gb, this.half, this.ao, this.refl, this.vol, this.vol2, this.streak, this.hdr, this.scopy, this.hist, this.bl, this.loc].forEach(dis);
    const rtOn = this.q.rt; const gb = new THREE.WebGLRenderTarget(w, h, { count: rtOn ? 5 : 4, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); gb.textures[2].type = THREE.UnsignedByteType; gb.textures[3].type = THREE.UnsignedByteType;
    gb.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType); gb.depthTexture.minFilter = gb.depthTexture.magFilter = THREE.NearestFilter; this.gb = gb;
    const hw = w >> 1, hh = h >> 1; this.half = rt(hw, hh, THREE.FloatType, THREE.RGBAFormat, THREE.NearestFilter); this.ao = [0, 1].map(() => rt(hw, hh, THREE.HalfFloatType, THREE.RGBAFormat, THREE.NearestFilter)); this.refl = [0, 1].map(() => rt(hw, hh)); this.vol = rt(hw >> (this.q.vol > 30 ? 0 : 1), hh >> (this.q.vol > 30 ? 0 : 1)); this.vol2 = rt(this.vol.width, this.vol.height); this.streak = rt(Math.max(4, w >> 3), Math.max(4, h >> 2));
    this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); this.hdr.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType); this.hist = [0, 1].map(() => rt(this.ow, this.oh)); this.loc = [0, 1].map(() => rt(Math.max(8, this.ow >> 3), Math.max(8, this.oh >> 3))); this.scopy = rt(hw, hh);
    this.bl = []; let bw = w >> 1, bh = h >> 1; for (let i = 0; i < 7 && bw > 4 && bh > 4; i++) { this.bl.push(rt(bw, bh)); bw >>= 1; bh >>= 1; }
    G.uRes.value.set(w, h, 1 / w, 1 / h); { const b = Math.max(-1.1, -0.4 + Math.log2(Math.min(1, w / this.ow))); G.uMip.value.set(b, 2 ** b); } this.U.uTexel.value.set(1 / w, 1 / h); this.reset = true; this.rt?.resize(hw, hh);
  }
  render(dt: number) {
    const { r, U, M, q, cam, scene } = this; r.info.reset(); this.frame++; G.uFrame.value = this.frame; G.uTime.value += dt; G.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    // jitter
    const ji = (this.frame % (this.ow > this.w * 1.02 ? 48 : 16)) + 1, jx = halton(ji, 2) - 0.5, jy = halton(ji, 3) - 0.5; cam.updateProjectionMatrix(); const vpNoJ = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); cam.projectionMatrix.elements[8] += 2 * jx / this.w; cam.projectionMatrix.elements[9] += 2 * jy / this.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); U.uJit.value.set(-jx, -jy).multiplyScalar(1);
    U.uProj.value.copy(cam.projectionMatrix); U.uProjInv.value.copy(cam.projectionMatrixInverse); U.uView.value.copy(cam.matrixWorldInverse); U.uViewInv.value.copy(cam.matrixWorld); U.uNF.value.set(cam.near, cam.far);
    const sunOn = Math.max(G.uSunColor.value.r, G.uSunColor.value.b) > 1e-5; this.lampSh.enabled = !sunOn && q.shadow >= 1536; this.lampSh.pick(this.grid.lamps, cam, dt, this.rooms.current);
    this.bounce.update(); if (this.grid.rooms.length !== this.rooms.list.length) this.grid.rooms = this.rooms.list.map(v => v.box); this.grid.update(G.uCamPos.value); if (this.street.update(G.uCamPos.value, this.rooms.current < 0, q.shadow >= 1536 && !q.rt)) this.rooms.forget(); const rtOn = q.rt && !!this.rt?.ready; G.uSplitSun.value = rtOn ? 1 : 0;
    // 1. opaque G-buffer (three renders the cascades first)
    this.sun.update(cam, sunOn); r.shadowMap.autoUpdate = true; cam.layers.set(0); if (G.uShadowNear.value === null) { G.uShadowNear.value = this.grey; G.uShadowFar.value = this.grey; }
    scene.matrixWorldAutoUpdate = true; r.autoClear = true; r.setClearColor(0, 0); SHADOW_ONLY.visible = false; r.setRenderTarget(this.gb); r.render(scene, cam); SHADOW_ONLY.visible = false; this.lampSh.restore(); if (sunOn) this.sun.bind(); else this.lampSh.bind(this.grey); r.shadowMap.autoUpdate = false; scene.matrixWorldAutoUpdate = false;
    const gt = this.gb.textures; U.tColor.value = gt[0]; U.tNormal.value = gt[1]; U.tAlbedo.value = gt[2]; U.tSpec.value = gt[3]; U.tSun.value = gt[4] ?? this.black; U.tDepth.value = this.gb.depthTexture; U.tHist.value = this.hist[this.hi].texture;
    // the wet street, seen from below
    { const on = q.ground > 0 && !rtOn && !!q.ssr && this.rooms.current < 0 && G.uWet.value > 0.25 && G.uCamPos.value.y < 14; if (on) this.ground.update(cam, Math.max(16, Math.round(this.w * q.ground)), Math.max(16, Math.round(this.h * q.ground))); this.groundOn.value = on && this.ground.on ? 1 : 0; }
    // 2. half-res helpers
    draw(r, M.down, this.half); U.tHalf.value = this.half.texture; const gi = rtOn;
    U.uUseAO.value = q.aoDirs && !gi ? 1 : 0; if (U.uUseAO.value) { U.uAODirs.value = q.aoDirs; U.uAOSteps.value = q.aoSteps; draw(r, M.ao, this.ao[0]); const b = M.aoBlur.uniforms; b.tIn.value = this.ao[0].texture; b.uDir.value.set(2 / this.w, 0); draw(r, M.aoBlur, this.ao[1]); b.tIn.value = this.ao[1].texture; b.uDir.value.set(0, 2 / this.h); draw(r, M.aoBlur, this.ao[0]); } U.tAO.value = this.ao[0].texture;
    U.uUseRefl.value = q.ssr || rtOn ? 1 : 0; U.tExpo.value = this.ex[this.exi].texture; U.uSSRSteps.value = q.ssr;
    if (rtOn) { this.rt!.render(r, U, this.frame, this.reset, vpNoJ); U.tRefl.value = this.rt!.reflection; U.tGI.value = this.rt!.gi; U.tAO.value = this.rt!.shadow; U.uUseGI.value = 1; U.uUseRTS.value = 1; }
    else { U.uUseGI.value = 0; U.uUseRTS.value = 0; if (q.ssr) { draw(r, M.refl, this.refl[0]); M.reflBlur.uniforms.tIn.value = this.refl[0].texture; M.reflBlur.uniforms.uSpread.value = 1; draw(r, M.reflBlur, this.refl[1]); M.reflBlur.uniforms.tIn.value = this.refl[1].texture; M.reflBlur.uniforms.uSpread.value = 2.6; draw(r, M.reflBlur, this.refl[0]); } U.tRefl.value = this.refl[0].texture; }
    U.uUseVol.value = q.vol ? 1 : 0; U.uVolSteps.value = q.vol; U.uMie.value = this.mie; U.uRoomDust.value = this.dust; const sa = G.uSkyAmb.value; U.uAmbFog.value.set(sa.x, sa.y, sa.z).multiplyScalar(0.16); if (q.vol) { draw(r, M.vol, this.vol); const b = M.volBlur.uniforms; b.tIn.value = this.vol.texture; b.uDir.value.set(1 / this.vol.width, 0); draw(r, M.volBlur, this.vol2); b.tIn.value = this.vol2.texture; b.uDir.value.set(0, 1 / this.vol.height); draw(r, M.volBlur, this.vol); } U.tVol.value = this.vol.texture;
    // 3. composite indirect light, reflections and fog; then transparents on top
    draw(r, M.comp, this.hdr);
    SceneCopy.uSceneOn.value = G.uRain.value > 0.01 ? 1 : 0; M.copy.uniforms.tIn.value = this.hdr.texture; draw(r, M.copy, this.scopy); SceneCopy.tScene.value = G.tPaneC.value = this.scopy.texture; G.tPaneD.value = this.half.texture; G.uPaneP.value.copy(cam.projectionMatrix); G.uPaneOn.value = q.ssr ? 1 : 0;
    if (this.transparents) { cam.layers.set(1); r.autoClear = false; r.setRenderTarget(this.hdr); r.render(scene, cam); r.autoClear = true; cam.layers.set(0); } G.uPaneOn.value = 0;
    // 4. TAA
    const src = this.hist[this.hi], dst = this.hist[1 - this.hi], T = M.taa.uniforms; T.tColor.value = this.hdr.texture; T.tHist.value = src.texture; T.uTexel.value.set(1 / this.w, 1 / this.h); T.uReset.value = this.reset ? 1 : 0; T.uFeedback.value = q.feedback; draw(r, M.taa, dst); this.hi = 1 - this.hi; this.prevVP.copy(vpNoJ);
    // 5. exposure
    M.lum.uniforms.tIn.value = dst.texture; draw(r, M.lum, this.lum); const A = M.adapt.uniforms; A.tIn.value = this.lum.texture; A.tPrev.value = this.ex[this.exi].texture; A.uDt.value = dt; A.uReset.value = this.reset ? 1 : 0; A.uBias.value = this.exposureBias; draw(r, M.adapt, this.ex[1 - this.exi]); this.exi = 1 - this.exi; const E = this.ex[this.exi].texture;
    // 6. bloom
    let s: THREE.Texture = dst.texture, tw = 1 / this.ow, th = 1 / this.oh; for (let i = 0; i < this.bl.length; i++) { const b = M.bd.uniforms; b.tIn.value = s; b.tE.value = E; b.uTexel.value.set(tw, th); b.uFirst.value = i === 0 ? 1 : 0; draw(r, M.bd, this.bl[i]); s = this.bl[i].texture; tw = 1 / this.bl[i].width; th = 1 / this.bl[i].height; }
    r.autoClear = false; for (let i = this.bl.length - 1; i > 0; i--) { const b = M.bu.uniforms; b.tIn.value = this.bl[i].texture; b.uTexel.value.set(1 / this.bl[i].width, 1 / this.bl[i].height); b.uK.value = 0.62; draw(r, M.bu, this.bl[i - 1]); } r.autoClear = true;
    // local exposure
    { const l = this.loc, d = M.ld.uniforms, b = M.lb.uniforms; d.tIn.value = dst.texture; d.tE.value = E; d.uTexel.value.set(1 / this.ow, 1 / this.oh); draw(r, M.ld, l[0]); b.tIn.value = l[0].texture; b.uDir.value.set(1 / l[0].width, 0); draw(r, M.lb, l[1]); b.tIn.value = l[1].texture; b.uDir.value.set(0, 1 / l[0].height); draw(r, M.lb, l[0]); const n = G.uNight.value, f = M.fin.uniforms; f.tLocal.value = l[0].texture; f.uLocal.value.set(0.32 - 0.18 * n, 0.22 - 0.16 * n); f.uContrast.value = 1.21 - 0.05 * n; }
    if (this.bl.length > 1) { M.streak.uniforms.tIn.value = this.bl[1].texture; draw(r, M.streak, this.streak); }
    // 7. tonemap + grade to the canvas
    const F = M.fin.uniforms; F.tStreak.value = this.streak.texture; F.tIn.value = dst.texture; F.tBloom.value = this.bl[0].texture; F.tE.value = E; F.uTexel.value.set(1 / this.ow, 1 / this.oh); F.uFade.value = this.fade; F.uNeo.value = this.neo * (0.35 + 0.65 * G.uNight.value); F.uGrain.value = this.grain; F.uBloom.value = this.bloomK; draw(r, M.fin, null); this.reset = false;
    cam.updateProjectionMatrix(); 
  }
}

/** Tileable multi-octave value noise, 4 independent channels. */
function makeNoise(N = 256) {
  let sd = 1337; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; const out = new Float32Array(N * N * 4);
  for (let c = 0; c < 4; c++) { let amp = 1, tot = 0; for (let f = 4; f <= 128; f *= 2) { const g = new Float32Array(f * f).map(rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * f, v = y / N * f, i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const G2 = (p: number, q: number) => g[(q % f) * f + (p % f)]; out[(y * N + x) * 4 + c] += amp * ((G2(i, j) * (1 - a) + G2(i + 1, j) * a) * (1 - b) + (G2(i, j + 1) * (1 - a) + G2(i + 1, j + 1) * a) * b); } tot += amp; amp *= 0.56; } for (let i = c; i < out.length; i += 4) out[i] /= tot; }
  // stretch contrast to the full range
  const d = new Uint8Array(N * N * 4); for (let c = 0; c < 4; c++) { let a = 1, b = 0; for (let i = c; i < out.length; i += 4) { a = Math.min(a, out[i]); b = Math.max(b, out[i]); } for (let i = c; i < out.length; i += 4) d[i] = 255 * (out[i] - a) / (b - a); }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
