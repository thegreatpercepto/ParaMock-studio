"""Perforated-metal maps for the studio 'Perforated metal' surface -> studio/tex/perf_{albedo.jpg,normal.png,rough.png} + tex/relief/perforated_lit.jpg
One period of a staggered (60 degree) hole grid: width = pitch P, height = 2 rows = 2 * 0.866 P, so the tile repeats
seamlessly in both directions. Holes are maps, not mesh: they stay crisp at any Texture size (core.js PERF_PITCH).
Hole radius 0.3 P (as the first relief version), a rolled rim, black depth inside. Neutral: the Set colour paints it.
  python perforated_tex.py"""
import os
import numpy as np
from PIL import Image
D = os.path.join(os.path.dirname(__file__), '..', 'studio', 'tex')
W = 512; H = int(round(W * 2 * 0.866)); P = 1.0; Q = 0.866 * P; R = 0.3 * P; EDGE = 0.05 * P
ss = lambda t: (lambda u: u * u * (3 - 2 * u))(np.clip(t, 0, 1))
x, y = np.meshgrid((np.arange(W) + .5) / W * P, (np.arange(H) + .5) / H * 2 * Q)
d = np.full(x.shape, 9.0)
for cy, ox in ((Q * .5, .5), (Q * 1.5, 0.0)):                 # two staggered rows per tile, neighbours wrapped
    for dx in (-1, 0, 1):
        for dy in (-2 * Q, 0, 2 * Q):
            d = np.minimum(d, np.hypot(x - ((ox + .5) * P + dx * P), y - (cy + dy)))
h = ss((d - R) / EDGE)                                        # 0 in the hole, 1 on the sheet, a rolled rim between
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
k = 6.0; n = np.dstack([-gx * k, gy * k, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
Image.fromarray(((n * .5 + .5) * 255).astype(np.uint8)).save(os.path.join(D, 'perf_normal.png'))
rng = np.random.default_rng(3); grain = np.repeat(rng.normal(0, 1, (H, 1)), W, 1) * .015  # a faint rolling grain along the sheet
alb = np.where(h > 0, .62 + grain, 0) * h + .015 * (1 - h)   # the hole falls to near black
Image.fromarray((np.clip(alb, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(os.path.join(D, 'perf_albedo.jpg'), quality=95)
Image.fromarray((np.clip(.36 + .6 * (1 - h), 0, 1) * 255).astype(np.uint8)).save(os.path.join(D, 'perf_rough.png'))
# thumbnail: 24 cm at the Large pitch (1 cm), lit like the other relief thumbs
L = np.array([-0.45, 0.5, 0.74]); L /= np.linalg.norm(L); lit = alb * (0.35 + 0.75 * np.clip(n @ L, 0, 1))
T = np.tile(lit, (7, 12))[:H * 7, :W * 12]; im = Image.fromarray((np.clip(T, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))
side = min(im.size); im.crop((0, 0, side, side)).resize((240, 240), Image.LANCZOS).save(os.path.join(D, 'relief', 'perforated_lit.jpg'), quality=88)
print('perforated maps written', W, H)
