"""Micro-cement maps for the studio 'Micro cement' surface -> studio/tex/cement_{albedo.jpg,normal.png,rough.png} + tex/relief/cement_lit.jpg
Tileable (built from periodic, FFT-filtered noise), one tile = 30 cm. Layers, as a trowelled micro-cement floor:
  trowel clouds (soft light/dark patches of the burnished coat), sand (fine aggregate), pin pores (air bubbles),
  hairline cracks (rare, thin, wandering). Neutral grey: the Set / Background colour paints it.
  python cement_tex.py"""
import os
import numpy as np
from PIL import Image
D = os.path.join(os.path.dirname(__file__), '..', 'studio', 'tex'); N = 1024; rng = np.random.default_rng(7)
fy, fx = np.meshgrid(np.fft.fftfreq(N), np.fft.fftfreq(N), indexing='ij'); f = np.hypot(fx, fy) + 1e-6
def band(lo, hi, p=1.0):  # periodic noise with a power-law spectrum between two frequencies (cycles per pixel)
    w = np.fft.fft2(rng.standard_normal((N, N))) * ((f >= lo) & (f <= hi)) / f ** p
    v = np.real(np.fft.ifft2(w)); return (v - v.mean()) / v.std()
cloud = band(1 / 600, 1 / 40, 1.2)                     # trowel clouds
swirl = band(1 / 120, 1 / 12, 1.0)                     # trowel strokes, mid scale
sand = band(1 / 6, 1 / 2.2, 0.0)                       # fine aggregate
grit = band(1 / 18, 1 / 6, 0.5)
# pin pores: small round pits, wrapped at the tile edge
pores = np.zeros((N, N)); yy, xx = np.mgrid[-6:7, -6:7]
for _ in range(2600):
    r = rng.uniform(0.7, 2.6); cy, cx = rng.integers(0, N, 2); k = np.exp(-(xx ** 2 + yy ** 2) / (r * r))
    pores[np.ix_((cy + np.arange(-6, 7)) % N, (cx + np.arange(-6, 7)) % N)] += k * rng.uniform(0.5, 1)
pores = np.minimum(pores, 1)
# hairline cracks: a few random walks, 1 px wide, softened
cr = np.zeros((N, N))
for _ in range(7):
    y, x, a = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0, 2 * np.pi)
    for _ in range(int(rng.uniform(120, 380))):
        a += rng.normal(0, 0.35); y = (y + np.sin(a)) % N; x = (x + np.cos(a)) % N; cr[int(y), int(x)] = 1
cr = np.real(np.fft.ifft2(np.fft.fft2(cr) * np.exp(-(f * 2.2) ** 2 * 40)))
cr = np.clip(cr / cr.max() * 1.6, 0, 1)
h = 0.35 * swirl + 0.18 * sand + 0.12 * grit - 1.6 * pores - 0.9 * cr       # height (relative units)
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
s = 0.9; n = np.dstack([-gx * s, gy * s, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8)).save(os.path.join(D, 'cement_normal.png'))
alb = 0.6 + 0.07 * cloud + 0.03 * swirl + 0.05 * sand + 0.03 * grit - 0.3 * pores - 0.15 * cr
Image.fromarray((np.clip(alb, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(os.path.join(D, 'cement_albedo.jpg'), quality=92)
rough = 0.62 + 0.08 * cloud + 0.05 * sand + 0.25 * pores                     # burnished patches a little glossier, pores dull
Image.fromarray((np.clip(rough, 0, 1) * 255).astype(np.uint8)).save(os.path.join(D, 'cement_rough.png'))
L = np.array([-0.45, 0.5, 0.74]); L /= np.linalg.norm(L)                     # same raking light as relief_thumbs.py
lit = (alb * (0.35 + 0.75 * np.clip(n @ L, 0, 1)))[:820, :820]
Image.fromarray((np.clip(lit, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).resize((240, 240), Image.LANCZOS).save(os.path.join(D, 'relief', 'cement_lit.jpg'), quality=88)
print('cement maps written')
