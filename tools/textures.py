#!/usr/bin/env python3
"""Build GPU-compressed (KTX2/UASTC) PBR texture sets from the CC0 scans.

usage: textures.py <download-dir> <basisu-binary> <out-dir> [name ...]
Source scans: Poly Haven (dl/ph/t/<slug>) and ambientCG (dl/acg/<id>), both CC0.
Each set becomes <name>_c.ktx2 (albedo), _n (GL normal), _m (AO/rough/metal packed).
"""
import sys, os, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

DL, BASISU, OUT = sys.argv[1:4]
ONLY = set(sys.argv[4:])
# name: (source, albedo/normal size)
SETS = {
    'asphalt': ('ph:asphalt_04', 2048), 'asphalt_worn': ('ph:asphalt_02', 1024), 'pavers': ('ph:concrete_pavers_03', 2048),
    'granite': ('ph:granite_tile_04', 2048), 'render_beige': ('ph:beige_wall_001', 1024), 'plaster': ('ph:plastered_wall', 1024),
    'wallpaint': ('ph:painted_plaster_wall', 1024), 'limestone': ('ph:marble_01', 2048), 'stucco': ('ph:white_stucco', 1024),
    'sand': ('ph:coast_sand_01', 1024), 'woodfloor': ('ph:laminate_floor_02', 2048), 'whitetiles': ('ph:long_white_tiles', 1024),
    'darktiles': ('ph:granite_tile', 1024), 'oak': ('ph:oak_veneer_01', 1024), 'walnut': ('ph:walnut_veneer', 1024),
    'cotton': ('ph:cotton_jersey', 1024), 'jacquard': ('ph:quatrefoil_jacquard_fabric', 1024), 'concrete': ('ph:concrete_wall_008', 1024),
    'roof': ('ph:concrete_floor_02', 1024), 'shutter': ('ph:painted_metal_shutter', 1024), 'dirt': ('ph:sandy_gravel_02', 1024),
    'grass': ('ph:grass_ground', 1024), 'wetsand': ('ph:damp_beach_sand_02', 1024), 'leather': ('ph:fabric_leather_02', 1024),
    'blocks': ('ph:sandstone_blocks_08', 1024),
    'marble': ('acg:Marble014', 2048), 'marble_white': ('acg:Marble012', 1024), 'marble_black': ('acg:Marble016', 1024),
    'travertine': ('acg:Travertine009', 1024), 'promenade': ('acg:PavingStones128', 2048), 'carpet': ('acg:Carpet016', 1024),
    'brushed': ('acg:Metal009', 1024), 'asphalt_dark': ('acg:Road012A', 1024),
}

HERO = {'granite', 'render_beige', 'plaster', 'wallpaint', 'stucco', 'woodfloor', 'promenade', 'travertine', 'carpet', 'sand', 'concrete', 'cotton', 'leather', 'dirt', 'grass'}

def load(src):
    kind, s = src.split(':')
    if kind == 'ph':
        d = f'{DL}/ph/t/{s}/'
        return Image.open(d + 'diff.jpg').convert('RGB'), Image.open(d + 'nor.jpg').convert('RGB'), Image.open(d + 'arm.jpg').convert('RGB')
    d = f'{DL}/acg/{s}/{s}_2K-JPG_'
    c = Image.open(d + 'Color.jpg').convert('RGB')
    g = lambda n, v: Image.open(d + n).convert('L') if os.path.exists(d + n) else Image.new('L', c.size, v)
    return c, Image.open(d + 'NormalGL.jpg').convert('RGB'), Image.merge('RGB', (g('AmbientOcclusion.jpg', 255), g('Roughness.jpg', 180), g('Metalness.jpg', 0)))

ETC = ['-etc1s', '-q', '225', '-comp_level', '1']
UAS = ['-uastc', '-ktx2_zstandard_level', '18', '-uastc_level', '1']

def enc(img, out, args):
    with tempfile.TemporaryDirectory() as t:
        img.save(t + '/i.png')
        subprocess.run([BASISU, '-ktx2', '-mipmap', *args, '-file', t + '/i.png', '-output_file', out], check=True, stdout=subprocess.DEVNULL)

def job(kv):
    n, (src, size) = kv
    if os.path.exists(f'{OUT}/{n}_m.ktx2'): return
    c, nr, m = load(src)
    fit = lambda im, s: im.resize((s, s), Image.LANCZOS) if im.size != (s, s) else im
    enc(fit(c, size), f'{OUT}/{n}_c.ktx2', ETC)
    ns = size if n in ('asphalt', 'pavers', 'marble', 'limestone') else 1024 if n in HERO else 512
    enc(fit(nr, ns), f'{OUT}/{n}_n.ktx2', [*UAS, '-linear', '-uastc_rdo_l', '3.0' if ns > 1024 else '1.5'])
    enc(fit(m, size // 2), f'{OUT}/{n}_m.ktx2', [*UAS, '-linear', '-uastc_rdo_l', '2.0'])
    print(n, *(round(os.path.getsize(f'{OUT}/{n}_{k}.ktx2') / 1e6, 2) for k in 'cnm'), flush=True)

os.makedirs(OUT, exist_ok=True)
with ThreadPoolExecutor(2) as p:
    list(p.map(job, [kv for kv in SETS.items() if not ONLY or kv[0] in ONLY]))
