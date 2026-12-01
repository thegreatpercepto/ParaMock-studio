"""Lit thumbnails for the studio reliefs (core.js reliefAt; keep the formulas in sync) -> studio/tex/relief/<kind>_lit.jpg
  python relief_thumbs.py"""
import os
import numpy as np
from PIL import Image
D = os.path.join(os.path.dirname(__file__), '..', 'studio', 'tex', 'relief'); os.makedirs(D, exist_ok=True)
N, SPAN = 480, 24.0                                              # 24 phone units (cm) across the thumbnail
x, z = np.meshgrid(np.linspace(-SPAN / 2, SPAN / 2, N), np.linspace(-SPAN / 2, SPAN / 2, N))
fr, T = (lambda v: v - np.floor(v)), 2 * np.pi
ss = lambda t: (lambda u: u * u * (3 - 2 * u))(np.clip(t, 0, 1))   # = core.js sstep
def ribs(x, z): chev = 3.5 * np.maximum(0, 1 - np.abs(x) / 14); return ((0.04 + 0.96 * (0.5 + 0.5 * np.cos((z + chev) * T / 2.4))) ** 0.6 - 0.144) / 0.856
def ripple(x, z): d = np.hypot(x - 6, z + 4); return 0.5 + 0.5 * np.cos(d * T / 2.6) * np.exp(-d / 40)
def wave(x, z): return 0.5 + 0.5 * np.sin((z + 1.4 * np.sin(x * T / 20)) * T / 3.2)
def dune(x, z):
    u = z + 1.6 * np.sin(x / 7) + 0.7 * np.sin(x / 2.9 + 1.3); p = fr(u / 4.4)
    r = np.where(p < 0.78, p / 0.78, (1 - p) / 0.22); return 0.75 * (r * r * (3 - 2 * r)) + 0.25 * (0.5 + 0.5 * np.sin(x / 11 + z / 17))
def cloth(x, z): return 0.5 + 0.22 * np.sin(x * .33 + z * .11) + 0.16 * np.sin(-x * .16 + z * .42 + 2) + 0.08 * np.sin(x * .71 - z * .52 + 4) + 0.04 * np.sin(x * 1.3 + z * 1.1)
def pillow(x, z): cx, cz = fr(x / 8) - .5, fr(z / 8) - .5; return ((0.03 + 0.97 * np.maximum(0, np.cos(np.pi * cx) * np.cos(np.pi * cz))) ** 0.45 - 0.207) / 0.793
def facets(x, z):
    a = x / 4.5; b = (x * .5 + z * .866) / 4.5; ia, ib = np.floor(a), np.floor(b); fa, fb = a - ia, b - ib
    hv = lambda i, j: fr(np.sin(i * 127.1 + j * 311.7) * 43758.5453)
    lo = hv(ia, ib) + (hv(ia + 1, ib) - hv(ia, ib)) * fa + (hv(ia, ib + 1) - hv(ia, ib)) * fb
    hi = hv(ia + 1, ib + 1) + (hv(ia, ib + 1) - hv(ia + 1, ib + 1)) * (1 - fa) + (hv(ia + 1, ib) - hv(ia + 1, ib + 1)) * (1 - fb)
    return np.where(fa + fb < 1, lo, hi)
def folds(x, z): p = fr((x + .55 * np.abs(z)) / 2.2); return np.where(p < .52, 1, np.where(p < .64, 1 - ss((p - .52) / .12), 0))
def terrace(x, z): d = np.abs(x) * .8 + np.abs(z); t = fr(d / 14) * 5; f = t - np.floor(t); return np.minimum(1, (np.floor(t) + ss((f - .8) / .2)) / 4)
def basin(x, z): t = np.hypot(x - 6, z + 4) / 2.6; f = t - np.floor(t); return np.minimum(1, (np.floor(t) + ss((f - .8) / .2)) / 7)
def dimples(x, z):
    cs = 5; ix, iz = np.floor(x / cs), np.floor(z / cs); h = np.full(x.shape, .5)
    for j in (-1, 0, 1):
        for i in (-1, 0, 1):
            hx = fr(np.sin((ix + i) * 12.9898 + (iz + j) * 78.233) * 43758.5453); hz = fr(np.sin((ix + i) * 39.346 + (iz + j) * 11.135) * 24634.6345)
            r = cs * (.18 + .22 * hx); d = np.hypot(x - (ix + i + .2 + .6 * hx) * cs, z - (iz + j + .2 + .6 * hz) * cs)
            cap = np.clip(1 - (d / r) ** 2, 0, 1) ** 1.5 * .5; h = np.where(d < r, np.where(hz > .5, .5 + cap, .5 - cap), h)
    return h
def louvres(x, z):
    p = fr(z / 1.6); return np.where(p < .6, 1, np.where(p < .78, 1 - ss((p - .6) / .18), np.where(p > .84, ss((p - .84) / .16), 0)))
def scales(x, z):
    S = 3.2; j = np.floor(z / (S * .6)); h = np.zeros(x.shape)
    for dj in (0, -1):
        r = j + dj; xo = x / S + np.where(np.mod(r, 2) == 1, .5, 0); fx = xo - np.floor(xo) - .5; fz = z / (S * .6) - r
        d = np.hypot(fx, (fz - .05) * .9) / .62; h = np.maximum(h, ss(1 - d) * (.55 + .45 * np.minimum(1, fz + .2)))
    return h
def weave(x, z):
    C = 3.6; ci = np.floor(x / C) + np.floor(z / C); across = np.mod(ci, 2) == 1; u = np.where(across, z, x); al = np.where(across, x, z)
    return np.abs(np.sin(np.pi * u / (C / 3))) ** .55 * (.62 + .38 * np.sin(np.pi * fr(al / C)))
def hexes(x, z):
    R = 2.6; ax, az = x / R, z / (R * .866); row = np.floor(az); odd = np.mod(row, 2) == 1; ox = ax + np.where(odd, .5, 0); best = np.full(x.shape, 9.0)
    for di, dj in ((0, 0), (1, 0), (-1, 0), (0, 1), (1, 1), (-1, 1), (0, -1), (1, -1), (-1, -1)):
        rr = row + dj; cx = np.floor(ox) + di + .5 - np.where(np.mod(rr, 2) == 1, .5, 0); cz = rr + .5
        best = np.minimum(best, np.hypot(ax - cx, (az - cz) * .866))
    return ss(1 - best / .62) ** .6
L = np.array([-0.45, 0.5, 0.74]); L /= np.linalg.norm(L)        # raking from top-left (image y up = -z)
DEPTH = dict(ribs=.32, ripple=.32, wave=.36, facets=2.6, folds=.4, terrace=.8, basin=1.8, dimples=.6, louvres=.35, dune=.9, cloth=2.4, pillow=1.1, scales=.7, weave=.5, hexes=.6)  # = core.js RELIEF_DEPTH
for f in (ribs, ripple, wave, dune, cloth, pillow, facets, folds, terrace, basin, dimples, louvres, scales, weave, hexes):
    h = f(x, z) * DEPTH[f.__name__] * N / SPAN                                  # 0.32 cm relief depth, in pixels
    gy, gx = np.gradient(h); n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    v = 0.16 + 0.78 * np.clip(n @ L, 0, 1) ** 1.2
    Image.fromarray((np.clip(v, 0, 1) * 255).astype(np.uint8)).resize((240, 240), Image.LANCZOS).save(os.path.join(D, f.__name__ + '_lit.jpg'), quality=88)
print('relief thumbs written')
