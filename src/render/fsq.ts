import * as THREE from 'three';
import { bitsIn } from './caps';
/** Fullscreen-pass helper: one shared triangle, raw GLSL3 shaders. */
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const mesh = new THREE.Mesh(geo); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
const scene = new THREE.Scene(); scene.add(mesh); scene.matrixWorldAutoUpdate = false;

export const FS_VERT = /* glsl */`in vec3 position; out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const PRE = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp samplerCube; precision highp usampler2D; precision highp isampler2D;\n`;

export function pass(frag: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, any> = {}, extra: Partial<THREE.ShaderMaterialParameters> = {}) {
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS_VERT, fragmentShader: PRE + bitsIn(frag), uniforms, defines, depthTest: false, depthWrite: false, ...extra });
  m.onBeforeCompile = () => { /* no shared patching for post passes */ };
  m.customProgramCacheKey = () => 'fsq';
  return m;
}
export function draw(r: THREE.WebGLRenderer, m: THREE.Material, target: THREE.WebGLRenderTarget | null, face = 0, mip = 0) {
  mesh.material = m; r.setRenderTarget(target as any, face, mip);
  const s = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
  r.render(scene, cam); r.shadowMap.autoUpdate = s;
}
export function rt(w: number, h: number, type: THREE.TextureDataType = THREE.HalfFloatType, format: THREE.PixelFormat = THREE.RGBAFormat, filter: THREE.MagnificationTextureFilter = THREE.LinearFilter, opt: any = {}) {
  return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type, format: format as any, minFilter: filter, magFilter: filter, depthBuffer: false, generateMipmaps: false, ...opt });
}
