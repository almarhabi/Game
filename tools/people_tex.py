# people_tex.py <avatar dir> <look> <out dir> : full-size colour, relief drawn from the photographs, and a surface map (R skin, G roughness, B hair; R+B = wet: eyes and teeth)
import sys, os, glob, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G, binary_erosion, distance_transform_edt
src, look, out = sys.argv[1:4]; os.makedirs(out, exist_ok=True)
load = lambda f, m='RGB': np.asarray(Image.open(f).convert(m), np.float32) / 255
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
FEM = {'abaya_a', 'abaya_b', 'niqab', 'cardigan', 'blazer', 'girl', 'chef', 'bizf'}; KHAKI = {'elder', 'knit', 'vest', 'abaya_b', 'cardigan', 'cap', 'denim', 'jacket', 'boiler'}
def grid(n): y, x = np.mgrid[0:n, 0:n].astype(np.float32); return (x + .5) / n, (y + .5) / n
def hsv(c): mx, mn = c.max(2), c.min(2); d = mx - mn + 1e-6; h = np.where(mx == c[..., 0], ((c[..., 1] - c[..., 2]) / d) % 6, np.where(mx == c[..., 1], (c[..., 2] - c[..., 0]) / d + 2, (c[..., 0] - c[..., 1]) / d + 4)) * 60; return h, (mx - mn) / (mx + 1e-4), mx
def pad(c, m): # spread the painted area outwards so mipmaps never pull in the black background
    i = distance_transform_edt(~m, return_distances=False, return_indices=True); return c[i[0], i[1]]
def relief(c, n, amp): # fine height from the photograph: pores, strands, knit, weave
    L = np.log(c @ np.float32([.2126, .7152, .0722]) + .025); h = np.clip(L - G(L, 5), -.45, .45) * .55 + np.clip(L - G(L, 1.6), -.3, .3) * .9; gy, gx = np.gradient(h); v = n * 2 - 1; v[..., 0] -= gx * amp; v[..., 1] += gy * amp; v[..., 2] = np.maximum(v[..., 2], .2); return v / np.linalg.norm(v, axis=2, keepdims=True)
def save(a, f, n=None): im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); (im if not n else im.resize((n, n), Image.LANCZOS)).save(f)
T = {os.path.basename(f)[:-4].split('_', 1)[1]: f for f in glob.glob(src + '/Textures/*.tga')}
if look == 'niqab': T = {('body_' + k): v for k, v in T.items()}
for k in sorted({t.rsplit('_', 1)[0] if not t.endswith('_a') else t[:-2].rsplit('_', 1)[0] for t in T if 'color' in t}):
    g = lambda e: T.get(f'{k}_{e}') or T.get(f'{k}_{e}_a'); cf = g('color'); im = Image.open(cf)
    if k == 'opacity' or im.size[0] != im.size[1]: im.save(f'{out}/{k}_color.png'); continue
    c = load(cf); N = c.shape[0]; x, y = grid(N); n = load(g('normal')) if g('normal') else np.full_like(c, .5) + np.float32([0, 0, .5]); s = load(g('specular'), 'L') if g('specular') else None
    if n.shape != c.shape: n = np.asarray(Image.open(g('normal')).convert('RGB').resize((N, N), Image.BICUBIC), np.float32) / 255
    if s is not None and s.shape[0] != N: s = np.asarray(Image.open(g('specular')).convert('L').resize((N, N), Image.BICUBIC), np.float32) / 255
    lum = c @ np.float32([.2126, .7152, .0722]); H, Sa, V = hsv(c); skin = np.zeros_like(lum); hair = np.zeros_like(lum); wet = np.zeros_like(lum); used = V > .012
    if k == 'head':
        box = lambda a, b, cc, d: c[int(cc * N):int(d * N), int(a * N):int(b * N)].reshape(-1, 3); fc = np.concatenate([box(.40, .60, .185, .22), box(.36, .42, .33, .37), box(.58, .64, .33, .37)]); med = np.median(fc, 0); ml = med @ np.float32([.2126, .7152, .0722]); mh, ms, _ = hsv(med[None, None]); mh, ms = float(mh[0, 0]), float(ms[0, 0])
        b = G(c, (1.5, 1.5, 0)); bl = b @ np.float32([.2126, .7152, .0722]); h2, s2, _ = hsv(b); dh = np.abs((h2 - mh + 180) % 360 - 180); skin = sm(.40, .62, bl / ml) * (1 - sm(16, 30, dh)) * sm(ms * .35, ms * .55, s2); red = (dh < 45) & (x > .40) & (x < .60) & (y > .36) & (y < .46); skin = np.where(red, np.maximum(skin, sm(.25, .4, bl / ml)), skin); skin = np.where((x > .36) & (x < .64) & (y > .26) & (y < .30), np.maximum(skin, sm(.2, .4, bl / ml) * .9), skin)
        low = (y > .595) & (x < .23) | (y > .83) & (x < .37); wet = low.astype(np.float32); cloth = (y > .60) & (x > .37)
        brow = (x > .34) & (x < .66) & (y > .2) & (y < .56)
        if look in ('abaya_b', 'girl'): cloth |= ~brow & (skin < .5)
        if look == 'courier': cloth |= (y < .43) & ~((x > .3) & (x < .7) & (y > .22)) & (skin < .5) & ~((y > .30) & ((x < .13) | (x > .87)) & (lum < .12)) | (y < .235) & (skin < .5)
        if look in ('track', 'cap'): cloth |= (y < .27) & ((x < .335) | (x > .665))
        if look == 'chef': cloth |= y < .19
        if look == 'hood': cloth |= ~brow & (skin < .5) & (y < .25)
        cloth &= ~low; skin = np.where(cloth | low, 0, G(skin, 1.2)); hair = np.where(cloth | low, 0, 1 - skin) * (1 if look not in ('thobe_a', 'thobe_b', 'abaya_a') else 1); m = (skin > .4)
        base = .60 * skin + .50 * hair + .86 * cloth + .12 * low
        if s is not None: base -= (np.clip(s, 0, .75) * .46) * skin + np.clip(s, 0, .8) * .30 * hair + np.clip(s, 0, 1) * .3 * cloth
        tz = np.exp(-(((x - .5) / .05) ** 2 + ((y - .27) / .10) ** 2)) + .6 * np.exp(-(((x - .5) / .10) ** 2 + ((y - .19) / .035) ** 2)); base -= .07 * tz * skin
        lips = red & (H < 14) | red & (H > 345); base -= .13 * G(lips.astype(np.float32), 4) * skin; amp = .75 * skin + 2.6 * hair + 2.4 * cloth
        eye = (low & (x > .19)).astype(np.float32); base = np.where(eye > 0, .10, base); 
        if look != 'niqab': c = np.where((eye > 0)[..., None], np.clip(c * 1.06, 0, 1), c)
    else:
        f = look in FEM; corner = ((x < .25) | (x > .75)); area = (corner | (x < .36) | (x > .64)) & (y < .33) if f else corner & (y > .80)
        if look in ('casual', 'traffic'): area = corner & (y > .60) | (x < .30) & (y > .60) | (x > .70) & (y > .60)
        if look == 'jogger': area = np.ones_like(area) & ((x < .33) | (x > .67) | (np.abs(x - .5) > .11) & (y > .3) & (y < .65))
        if look in ('cardigan', 'bizf', 'blazer'): area |= (np.abs(x - .5) < .05) & (y > .42) & (y < .62)
        if k != 'body' or look in ('worker', 'gardener', 'niqab') : area = area & False
        b = G(c, (2, 2, 0)); h2, s2, _ = hsv(b); bl = b @ np.float32([.2126, .7152, .0722]); sk = sm(4, 9, h2) * (1 - sm(32, 40, h2)) * sm(.22, .34, s2) * (1 - sm(.80, .9, s2)) * sm(.10, .18, bl); skin = G(np.where(area, sk, 0), 1.5)
        base = .60 * skin + .90 * (1 - skin)
        if s is not None: base -= np.clip(s, 0, .7) * .5 * skin + np.clip(np.maximum(s - .035, 0), 0, .6) * 1.05 * (1 - skin)
        amp = 1.1 * skin + 2.4 * (1 - skin); 
        if k in ('helmet', 'equipment', 'stetoskop', 'tools'): base = np.clip((.62 if k != 'helmet' else .42) - (0 if s is None else np.clip(s, 0, .7) * .5), .2, .9); amp = amp * 0 + .8
    amp = amp * (N / 2048); n = relief(c, n, amp * (3.2)); c = pad(c, binary_erosion(used, iterations=2) | (used & (k == 'body')));
    orm = np.stack([np.clip(skin + wet, 0, 1), np.clip(base, .06, 1), np.clip(hair + wet, 0, 1)], 2)
    save(c, f'{out}/{k}_color.png'); save(n * .5 + .5, f'{out}/{k}_normal.png'); save(orm, f'{out}/{k}_orm.png', 1024)
print(look, 'textures', sorted(os.listdir(out)))
