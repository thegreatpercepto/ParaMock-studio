"""Texture realism pass over studio/tex/photo (run after clean_textures.py):
  1. height recovered from each normal map (FFT Poisson integration: exact for a tileable map)
  2. alignment check: corr(height, albedo) should be > 0 (crevices darker); reported per texture
  3. <name>_rough.png: roughness variation (duller in crevices and dark grime, a little sheen on raised wear),
     range 0.70..1.0 so the shader keeps the material's base roughness / 0.85 on average
  4. ribbed carpet: jagged, matted fibres added to its height, normal rebuilt
  python texture_pass.py"""
import json, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

D = os.path.join(os.path.dirname(__file__), '..', 'studio', 'tex', 'photo')
rng = np.random.default_rng(7)

def height_from_normal(n):
    gx, gy = -n[..., 0] / np.maximum(n[..., 2], .2), n[..., 1] / np.maximum(n[..., 2], .2)   # OpenGL convention: +y up
    H, W = gx.shape; fy, fx = np.meshgrid(np.fft.fftfreq(H), np.fft.fftfreq(W), indexing='ij')
    den = (2j * np.pi * fx) ** 2 + (2j * np.pi * fy) ** 2; den[0, 0] = 1
    h = np.real(np.fft.ifft2((2j * np.pi * fx * np.fft.fft2(gx) + 2j * np.pi * fy * np.fft.fft2(gy)) / den))
    h -= h.min(); return h / max(h.max(), 1e-9)

def normal_from_height(h, k):
    gy, gx = np.gradient(h); n = np.dstack([-gx * k, gy * k, np.ones_like(h)])   # wrap-safe enough at 1024 for a tile
    return n / np.linalg.norm(n, axis=2, keepdims=True)

def norm01(a, lo=1, hi=99): a0, a1 = np.percentile(a, [lo, hi]); return np.clip((a - a0) / max(a1 - a0, 1e-9), 0, 1)

meta = json.load(open(os.path.join(D, 'photo.json'))); report = []
for t in meta:
    base = os.path.join(D, t['file']) if 'file' in t else os.path.join(D, t['id'][4:])
    base = os.path.join(D, t['id'][4:])
    alb = np.asarray(Image.open(base + '_albedo.jpg').convert('L'), np.float32) / 255
    n = np.asarray(Image.open(base + '_normal.png').convert('RGB').resize(alb.shape[::-1]), np.float32) / 127.5 - 1
    h = height_from_normal(n)
    if 'carpet' in t['id']:   # jagged, matted fibres: short anisotropic strands at varied angles + fine pile noise
        fib = np.zeros_like(h)
        for ang in rng.uniform(0, np.pi, 6):
            r = rng.standard_normal(h.shape)
            s = gaussian_filter(r, (0.6, 3.2), mode='wrap')                     # elongated strands
            fib += np.real(np.fft.ifft2(np.fft.fft2(s) * 1)) if ang < 0 else np.rot90(s, k=int(ang / (np.pi / 2) * 2) % 4) if s.shape[0] == s.shape[1] else s
        fib = norm01(fib) - .5; pile = gaussian_filter(rng.standard_normal(h.shape), .7, mode='wrap')
        h = np.clip(h * .7 + .22 * fib + .08 * (norm01(pile) - .5) + .1, 0, 1)
        nm = normal_from_height(gaussian_filter(h, .4, mode='wrap'), 9.0)
        Image.fromarray(((nm * .5 + .5) * 255 + .5).astype(np.uint8)).save(base + '_normal.png')
        t['normal_scale'] = 0.85; t['_note_carpet'] = 'jagged matted fibres (texture_pass.py)'
    hn = norm01(h); a = norm01(alb)
    corr = float(np.corrcoef(hn.ravel(), a.ravel())[0, 1])
    # roughness: crevices and dark grime duller (+), raised, lighter wear slightly polished (-); scaled per class
    cav = norm01(gaussian_filter(hn, 6, mode='wrap') - hn)                          # local cavity
    grime = 1 - a
    k = {'metal': .9, 'brushed': .6, 'leather': .9, 'plastic': 1, 'glass': .5, 'wood': .7, 'board': .4, 'mineral': .5, 'fabric': .3, 'weave': .3, 'fur': .2, 'suede': .3}.get(t['cls'], .5)
    v = .5 * cav + .3 * grime + .2 * (1 - hn)
    rough = 1 - .3 * k * (1 - norm01(v))                                         # 0.7 .. 1.0
    Image.fromarray((rough * 255 + .5).astype(np.uint8)).save(base + '_rough.png')
    report.append((t['id'][4:44], t['cls'], round(corr, 2)))
json.dump(meta, open(os.path.join(D, 'photo.json'), 'w'), indent=1)
for r in sorted(report, key=lambda r: r[2]): print(f'{r[0]:42} {r[1]:8} corr(height, albedo) {r[2]:+.2f}')
