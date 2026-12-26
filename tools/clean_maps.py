"""Cleans the maps of a textured car before compression: clean_maps.py in.glb out.glb
Relief maps are doubled in size and freed of JPEG noise; colour and metal/roughness maps, which are flat areas, get their noise removed."""
import sys, json, struct, io
import numpy as np
from PIL import Image, ImageFilter
b = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); B = b[28 + n:]
nrm = {j['textures'][m['normalTexture']['index']]['source'] for m in j['materials'] if 'normalTexture' in m and m['name'] in ('tex_body', 'tex_lights')}
flat = set()
for m in j['materials']:
    if m['name'] != 'tex_body': continue
    p = m['pbrMetallicRoughness']
    for k in ('baseColorTexture', 'metallicRoughnessTexture'): flat.add(j['textures'][p[k]['index']]['source'])
views = {v: im for im in range(len(j['images'])) for v in [j['images'][im]['bufferView']]}; out = bytearray()
for i, v in enumerate(j['bufferViews']):
    o = v.get('byteOffset', 0); d = B[o:o + v['byteLength']]; k = views.get(i)
    if k in nrm or k in flat:
        I = Image.open(io.BytesIO(d)).convert('RGB')
        if k in nrm:
            I = I.filter(ImageFilter.MedianFilter(3)).resize((I.width * 2, I.height * 2), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.7)); a = np.asarray(I, np.float32) / 127.5 - 1; a[..., :2][np.abs(a[..., :2]) < 0.012] = 0; a /= np.linalg.norm(a, axis=2, keepdims=True); I = Image.fromarray(np.clip((a + 1) * 127.5 + 0.5, 0, 255).astype(np.uint8))
        else: I = I.filter(ImageFilter.MedianFilter(5))
        q = io.BytesIO(); I.save(q, 'PNG'); d = q.getvalue(); j['images'][k]['mimeType'] = 'image/png'; print('cleaned', j['images'][k].get('name'), I.size)
    while len(out) % 4: out.append(0)
    v['byteOffset'] = len(out); v['byteLength'] = len(d); out += d
while len(out) % 4: out.append(0)
j['buffers'][0]['byteLength'] = len(out); J = json.dumps(j).encode(); J += b' ' * (-len(J) % 4)
open(sys.argv[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(J) + len(out)) + struct.pack('<II', len(J), 0x4E4F534A) + J + struct.pack('<II', len(out), 0x004E4942) + bytes(out))
