#!/usr/bin/env python3
"""Packs scanned walls and ground (Poly Haven / ambientCG, CC0) into two texture arrays.
  surf_c: colour with cavity shading baked in. Paint is stored relative to its own average, so the shader can tint it.
  surf_n: normal xy, height, and either a paint mask (walls) or roughness (ground).
usage: surfaces.py <scans-dir> <acg-dir> <basisu> <out-dir> [preview.png]"""
import sys, os, subprocess, tempfile
import numpy as np
from PIL import Image, ImageFilter
DL, ACG, BAS, OUT = sys.argv[1:5]; PV = sys.argv[5] if len(sys.argv) > 5 else None
CS, NS = 2048, 1024
# name, kind (w wall, g ground), paint rule
L = [('damaged_plaster', 'w', 'brick'), ('cracked_concrete_wall', 'w', 'crack'), ('worn_plaster_wall', 'w', 'worn'), ('peeling_painted_wall', 'w', 'pink'), ('rough_plaster_broken', 'w', 'yellow'), ('blue_plaster_weathered', 'w', 'blue'),
     ('red_plaster_weathered', 'w', 'red'), ('white_plaster_02', 'w', 'all'), ('concrete_wall_006', 'w', 'none'), ('concrete_panels', 'w', 'none'), ('brick_wall_10', 'w', 'none'),
     ('concrete_pavers_03', 'g', ''), ('asphalt_02', 'g', ''), ('asphalt_04', 'g', ''), ('large_grey_tiles', 'g', ''), ('granite_tile_04', 'g', ''), ('herringbone_pavement_02', 'g', ''), ('checkered_pavement_tiles', 'g', '')]
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
lin = lambda x: np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
srgb = lambda x: np.where(x < .0031308, x * 12.92, 1.055 * np.clip(x, 0, 1) ** (1 / 2.4) - .055)
def im(p, mode, s): i = Image.open(p); i = i.convert(mode) if i.mode != 'I;16' else i; return np.asarray(i.resize((s, s), Image.LANCZOS) if i.size != (s, s) else i, np.float32) / 255
def blur(a, r): # wraps, so tiles stay seamless
    f = np.fft.rfft2(a); y = np.fft.fftfreq(a.shape[0])[:, None]; x = np.fft.rfftfreq(a.shape[1])[None]; return np.fft.irfft2(f * np.exp(-2 * (np.pi * r) ** 2 * (x * x + y * y)), a.shape).astype(np.float32)
def load(n, s):
    if n.startswith('acg:'):
        d = f'{ACG}/{n[4:]}/{n[4:]}_2K-JPG_'; g = lambda k: im(d + k, 'L', s)
        return im(d + 'Color.jpg', 'RGB', s), im(d + 'NormalGL.jpg', 'RGB', s), g('Displacement.jpg'), g('AmbientOcclusion.jpg'), g('Roughness.jpg')
    d = f'{DL}/{n}/'; a = im(d + 'arm.jpg', 'RGB', s); return im(d + 'diff.jpg', 'RGB', s), im(d + 'nor.jpg', 'RGB', s), im(d + 'disp.jpg', 'L', s), a[..., 0], a[..., 1]
def otsu(x): # threshold between two populations
    v, e = np.histogram(x, 256); m = (e[:-1] + e[1:]) / 2; w = np.cumsum(v); t = np.cumsum(v * m); g = (t[-1] * w / w[-1] - t) ** 2 / np.maximum(w * (w[-1] - w), 1); return m[np.argmax(g)]
def paint(rule, c, h):
    r, g, b = [blur(c[..., i], 1.2) for i in range(3)]; l = r * .3 + g * .59 + b * .11; sat = (np.max([r, g, b], 0) - np.min([r, g, b], 0)) / (np.max([r, g, b], 0) + .02)
    if rule == 'all': return np.ones_like(l)
    if rule == 'none': return np.zeros_like(l)
    if rule == 'brick': return 1 - ss(.10, .22, (r - b))
    if rule == 'crack': return ss(.62, .74, blur(l, 2.0)) * 1.0
    if rule == 'worn': x = blur(r - b, 2.0); t = otsu(x); return 1 - ss(t - .02, t + .02, x)
    if rule == 'pink': return ss(.06, .13, r - g)
    if rule == 'yellow': return ss(.18, .30, blur(sat, 2)) * ss(.38, .5, l)
    if rule == 'blue': x = b - r; return ss(np.percentile(x, 8), np.percentile(x, 45), x)
    if rule == 'red': x = r - g; return ss(np.percentile(x, 6), np.percentile(x, 42), x)
tmp = tempfile.mkdtemp(); fc, fn, tiles = [], [], []
for i, (n, k, rule) in enumerate(L):
    c, nr, h, ao, ro = load(n, CS); h = (h - np.percentile(h, .3)) / max(np.ptp(np.percentile(h, [.3, 99.7])), 1e-3); h = h - .85 * blur(h, 70 if k == 'w' or 'asphalt' in n else 260); h = np.clip((h - np.percentile(h, .4)) / np.ptp(np.percentile(h, [.4, 99.6])), 0, 1); cl = lin(c); hf = h - blur(h, 10); cav = np.clip(1 + hf * 3.0, .55, 1.12) * (.35 + .65 * ao)
    if k == 'w':
        m = paint(rule, c, h); w = m[..., None] + 1e-4
        if rule not in ('none',):
            lum = cl @ np.array([.2126, .7152, .0722], np.float32); lo = blur(lum, 220); mean = (lum * m).sum() / m.sum(); p = lum / mean; p = np.clip(1 + (p - 1) * 1.0, 0, 2.6) * .36
            chroma = cl / np.maximum(lum[..., None], 1e-3); cm = (chroma * w).sum((0, 1)) / w.sum((0, 1)); warm = np.clip(chroma / cm, .75, 1.3) # keeps stains, removes the paint's own hue
            cl = cl * (1 - m[..., None]) + (p[..., None] * warm) * m[..., None]
        a = m
    else: a = ro
    out = np.clip(srgb(np.clip(cl * cav[..., None], 0, 1)), 0, 1); f = f'{tmp}/c{i:02d}.png'; o = Image.fromarray((out * 255 + .5).astype(np.uint8)); o.save(f, compress_level=1); fc.append(f)
    q = lambda x: np.asarray(Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)).resize((NS, NS), Image.BOX)); nn = np.stack([q(nr[..., 0]), q(nr[..., 1]), q(h), q(a)], -1); f = f'{tmp}/n{i:02d}.png'; Image.fromarray(nn, 'RGBA').save(f, compress_level=1); fn.append(f); print(i, n, 'mean', cl.mean((0, 1)).round(3), 'paint', round(float(a.mean()), 2), flush=True)
    if PV: t = Image.new('RGB', (600, 200)); t.paste(o.resize((200, 200)), (0, 0)); t.paste(Image.fromarray(nn[..., 3]).convert('RGB').resize((200, 200)), (200, 0)); t.paste(Image.fromarray(nn[..., 2]).convert('RGB').resize((200, 200)), (400, 0)); tiles.append(t)
if PV:
    s = Image.new('RGB', (1800, 200 * ((len(tiles) + 2) // 3))); [s.paste(t, ((j % 3) * 600, (j // 3) * 200)) for j, t in enumerate(tiles)]; s.save(PV)
    if '--dry' in sys.argv: sys.exit()
run = lambda fs, out, a: subprocess.run([BAS, '-ktx2', '-tex_type', '2darray', '-mipmap', *a, *sum((['-file', f] for f in fs), []), '-output_file', out], check=True, stdout=subprocess.DEVNULL)
run(fc, f'{OUT}/surf_c.ktx2', ['-etc1s', '-q', '235', '-comp_level', '1']); run(fn, f'{OUT}/surf_n.ktx2', ['-uastc', '-linear', '-uastc_level', '1', '-uastc_rdo_l', '1.2', '-ktx2_zstandard_level', '18'])
print({f: round(os.path.getsize(f'{OUT}/{f}') / 1e6, 1) for f in ('surf_c.ktx2', 'surf_n.ktx2')})
