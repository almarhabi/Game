import * as THREE from 'three';

/** Uniform objects shared by reference with every material in the game. One write per frame updates them all. */
const M4 = (n: number) => Array.from({ length: n }, () => new THREE.Matrix4());
const V3 = (n: number) => Array.from({ length: n }, () => new THREE.Vector3());

export const MAX_VOLUMES = 13;
export const CASCADES = 4;

export const G = {
  uTime: { value: 0 },
  uFrame: { value: 0 },
  uRes: { value: new THREE.Vector4(1, 1, 1, 1) },
  uCamPos: { value: new THREE.Vector3() },
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
  uSunColor: { value: new THREE.Color(90, 85, 78) },
  uShadowNear: { value: null as THREE.Texture | null },
  uShadowFar: { value: null as THREE.Texture | null },
  uShadowMat: { value: M4(CASCADES) },
  /** x: texel world size, y: depth range (m), z: fade start distance, w: enabled */
  uShadowInfo: { value: Array.from({ length: CASCADES }, () => new THREE.Vector4(0.01, 200, 0, 1)) },
  /** after dark the two sun atlases hold the shadow maps of the lamps nearest the camera instead: 4 large slots in uShadowNear, 12 small ones in uShadowFar */
  uLampMat: { value: M4(16) },
  /** near, far, width of the view at 1 m, strength */
  uLampInf: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0.2, 10, 2, 0)) },
  uLampRes: { value: new THREE.Vector2(1 / 1024, 1 / 512) },
  uShadowTaps: { value: new THREE.Vector2(6, 10) },
  uCapture: { value: 0 },
  uSkyAmb: { value: new THREE.Vector3(8, 9, 11) },
  uSplitSun: { value: 0 },
  uLightTex: { value: null as THREE.Texture | null },
  uGridTex: { value: null as THREE.Texture | null },
  uGridInfo: { value: new THREE.Vector4(0, 0, 4, 128) },
  uCityA: { value: null as THREE.Data3DTexture | null },
  /** strength of the baked fill on surfaces, and of the glow it puts into haze */
  uCityK: { value: 0 },
  uCityH: { value: 0 },
  uVolMin: { value: V3(MAX_VOLUMES) },
  uVolMax: { value: V3(MAX_VOLUMES) },
  uVolCount: { value: 0 },
  uNoise: { value: null as THREE.Texture | null },
  uHeightTex: { value: null as THREE.Texture | null },
  /** world rect of the height map: x0, z0, 1/sizeX, 1/sizeZ */
  uHeightRect: { value: new THREE.Vector4(-300, -300, 1 / 600, 1 / 600) },
  uWet: { value: 0 },
  uPuddle: { value: 0 },
  uRain: { value: 0 },
  uWind: { value: new THREE.Vector4(1, 0, 0.4, 0) },
  uNight: { value: 0 },
  uEnvSky: { value: null as THREE.Texture | null },
  uEnvRoom: { value: null as THREE.Texture | null },
  uEnvLod: { value: new THREE.Vector2(4, 3) },
  uRoomPos: { value: new THREE.Vector3() },
  uRoomVol: { value: -1 },
  uEnvScale: { value: 1 },
  /** 1 while uEnvRoom holds the street around the player instead of a room */
  uStreet: { value: 0 },
  uVisTex: { value: null as THREE.Texture | null },
  uVisMin: { value: new THREE.Vector3(-300, 0, -300) },
  uVisSize: { value: new THREE.Vector3(600, 48, 600) },
  uProbeTex: { value: null as THREE.Texture | null },
  uVolPrb: { value: Array.from({ length: MAX_VOLUMES }, () => new THREE.Vector4(2, 2, 2, -1)) },
  uProbeDim: { value: new THREE.Vector3(8, 6, 8) },
  uVolBound: { value: [new THREE.Vector3(1e9, 1e9, 1e9), new THREE.Vector3(-1e9, -1e9, -1e9)] },
  uVolAmbient: { value: V3(MAX_VOLUMES) },
  uGroundBounce: { value: new THREE.Vector3(0.3, 0.27, 0.22) },
  uFog: { value: new THREE.Vector4(0.00035, 0.03, 0, 1) },
  /** Depth and colour of the frame so far, for reflections in transparent panes. */
  tPaneD: { value: null as THREE.Texture | null }, tPaneC: { value: null as THREE.Texture | null }, uPaneP: { value: new THREE.Matrix4() }, uPaneOn: { value: 0 },
  /** Texture detail: mip bias and its scale. The image is gathered over many frames, so finer mips than usual resolve cleanly. */
  uMip: { value: new THREE.Vector2(-0.4, 0.758) },
};
export type Globals = typeof G;
