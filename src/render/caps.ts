import * as THREE from 'three';
/** What this device can draw into. iPad and iPhone browsers have no 32-bit float targets, only 16-bit ones; found out once, before any shader is written. */
export const CAPS = (() => {
  const out = { float: false, half: false, why: '' };
  try {
    const c = document.createElement('canvas'); c.width = c.height = 4; const gl = c.getContext('webgl2'); if (!gl) { out.why = 'no WebGL 2 context'; return out; }
    const can = (internal: number, type: number) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, internal, 4, 4, 0, gl.RGBA, type, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; };
    const f = gl.getExtension('EXT_color_buffer_float'), h = gl.getExtension('EXT_color_buffer_half_float'); out.float = !!f && can(gl.RGBA32F, gl.FLOAT); out.half = !!(f || h) && can(gl.RGBA16F, gl.HALF_FLOAT);
    if (!out.half) out.why = f || h ? 'RGBA16F target incomplete' : 'no EXT_color_buffer_float or EXT_color_buffer_half_float'; gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch (e) { out.why = String((e as Error)?.message ?? e); }
  return out;
})();
export const FloatRT: THREE.TextureDataType = CAPS.float ? THREE.FloatType : THREE.HalfFloatType;

/* Where full precision matters and 32-bit float targets are missing, the same 32 bits travel in an unsigned integer target, which every WebGL 2 device can draw into. */
export const BITS = CAPS.float ? { type: THREE.FloatType as THREE.TextureDataType, format: THREE.RGBAFormat as THREE.PixelFormat, opt: {} } : { type: THREE.UnsignedIntType as THREE.TextureDataType, format: THREE.RGBAIntegerFormat as THREE.PixelFormat, opt: { internalFormat: 'RGBA32UI' } };
const NAMES = ['tHalf', 'tPaneD'];
/** Lets a shader read those targets as if they held floats. */
export function bitsIn(s: string): string {
  if (CAPS.float) return s;
  for (const n of NAMES) {
    if (!new RegExp(`\\b${n}\\b`).test(s)) continue;
    s = s.replace(/uniform\s+(?:highp\s+)?sampler2D\s+([^;]+);/g, (all, l: string) => { const v = l.split(',').map(x => x.trim()); if (!v.includes(n)) return all; const r = v.filter(x => x !== n); return `${r.length ? `uniform sampler2D ${r.join(', ')}; ` : ''}uniform highp usampler2D ${n};`; });
    let o = '', i = 0; const re = new RegExp(`\\b(?:textureLod|texelFetch)\\(\\s*${n}\\b`, 'g'); let m: RegExpExecArray | null;
    while ((m = re.exec(s))) { let d = 0, j = m.index; for (; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')' && --d === 0) break; } /* the coordinates may hold another read of the same target */ o += s.slice(i, m.index) + 'uintBitsToFloat(' + s.slice(m.index, m.index + m[0].length); i = m.index + m[0].length; const end = j; s = s.slice(0, end) + '))' + s.slice(end + 1); }
    s = o + s.slice(i);
  }
  return s;
}
/** Lets a shader that ends in `o = vec4(...)` write into such a target. */
export const bitsOut = (s: string) => CAPS.float ? s : s.replace(/out vec4 o;/, 'out highp uvec4 oBits; vec4 o;').replace(/void main\(\)/, 'void mainF()') + '\nvoid main(){ o = vec4(0.0); mainF(); oBits = floatBitsToUint(o); }';

/** iPads call themselves Macs, and report a mouse as soon as a keyboard cover is attached; the number of touch points gives them away. */
export const APPLE_TOUCH = navigator.maxTouchPoints > 1 && /Mac|iPad|iPhone|iPod/.test(navigator.platform + navigator.userAgent);
export const TOUCH = APPLE_TOUCH || matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
