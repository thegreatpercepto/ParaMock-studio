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
def basin(x, z): t = np.hypot(x - 6, z + 4) / 2.6; f = t - np.floor(t); return np.minimum(1, (np.floor(t) + ss((f - .8) / .2)) / 7)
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
# shared pieces (= core.js hash2 / vnoise / fbm / cellsAt)
hash2 = lambda i, j: fr(np.sin(i * 127.1 + j * 311.7) * 43758.5453)
def vnoise(x, z):
    i, j = np.floor(x), np.floor(z); fx, fz = x - i, z - j; u, v = fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)
    a, b, c, d = hash2(i, j), hash2(i + 1, j), hash2(i, j + 1), hash2(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
def fbm(x, z, o):
    s_ = 0; amp, f, n = .5, 1, 0
    for k in range(o): s_ = s_ + amp * vnoise(x * f + k * 17.3, z * f - k * 9.1); n += amp; amp *= .5; f *= 2.03
    return s_ / n
def cellsAt(x, z):
    i, j = np.floor(x), np.floor(z); f1 = np.full(x.shape, 9.0); f2 = np.full(x.shape, 9.0)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            cx = i + di + .15 + .7 * hash2(i + di, j + dj); cz = j + dj + .15 + .7 * hash2(i + di + 31.4, j + dj + 71.7); d = np.hypot(x - cx, z - cz)
            f2 = np.where(d < f1, f1, np.minimum(f2, d)); f1 = np.minimum(f1, d)
    return f1, f2
def slate(x, z): t = np.clip((fbm(x / 11 + .4 * fbm(x / 3.5, z / 3.5, 2), z / 11, 3) - .22) / .56 * 5, 0, 4.999); f = t - np.floor(t); return (np.floor(t) + .4 * f + .6 * ss((f - .74) / .26)) / 5 + .07 * fbm(x * .6, z * 2.4, 2) + .1 * fbm(x / 2.2 + 3, z / 2.2, 3)
def travertine(x, z):
    u = (x * .97 + z * .24) / 2.6 + .5 * fbm(x / 6, z / 6, 2); v = (z * .97 - x * .24) / 1.0 + .5 * fbm(x / 5 + 7, z / 5, 2)
    a, _ = cellsAt(u, v); k = hash2(np.floor(u * .5), np.floor(v * .5)); pit = np.where(k > .62, ss(1 - a / (.12 + .22 * k)), 0)
    return .7 + .14 * fbm(x / 16, z / 5, 3) + .1 * np.sin(z * 1.4 + 2.5 * fbm(x / 9, z / 9, 2)) - .6 * pit
def stone(x, z): n = fbm(x / 7, z / 7, 5); r = 1 - np.abs(2 * fbm(x / 3.3 + 5, z / 3.3, 3) - 1); return .65 * n + .35 * r * r
def woodgrain(x, z): u = x + 5.5 * fbm(x / 14, z / 34, 3) + 1.6 * np.sin(z / 11 + x / 23); p = fr(u / 1.3 + .45 * fbm(x / 5, z / 16, 2)); return .12 + .8 * ss(1 - np.abs(p - .82) / .18) + .08 * fbm(x * 1.5, z / 4, 2)
def leather(x, z): a, b = cellsAt(x / .95, z / .95); return ss((b - a) / .35) ** .7 * (.85 + .15 * fbm(x / 2, z / 2, 2))
def cells(x, z): a, b = cellsAt(x / 3.6 + .6 * fbm(x / 9, z / 9, 2), z / 3.6 + .4 * fbm(x / 11 + 3, z / 11, 2)); t = a / np.maximum(1e-4, .5 * (a + b)); return np.sqrt(np.maximum(0, 1 - t ** 2.2))
def rain(x, z):
    h = 0
    for cx, cz, l, ph in ((-5, 4, 2.6, 0), (8, -6, 3.0, 1.7), (3, 11, 2.3, 3.1)): d = np.hypot(x - cx, z - cz); h = h + np.cos(d * T / l + ph) * np.exp(-d / 10)
    return np.clip(.5 + h / 2.6, 0, 1)
def chevron(x, z): u = z + np.abs(fr(x / 6) - .5) * 6; p = fr(u / 2.4); return ss(1 - np.abs(2 * p - 1) * 1.15)
def bricks(x, z):
    bw, bh = 6, 2.4; row = np.floor(z / bh); xo = x + np.where(np.mod(row, 2) == 1, bw / 2, 0); fx = fr(xo / bw) * bw; fz = fr(z / bh) * bh
    e = np.minimum(np.minimum(fx, bw - fx), np.minimum(fz, bh - fz)); return ss((e - .12) / .35)
def pyramids(x, z): c = 3.2; return 1 - np.maximum(np.abs(fr(x / c) - .5) * 2, np.abs(fr(z / c) - .5) * 2)
def rings(x, z): c = 5; d = np.hypot(fr(x / c) - .5, fr(z / c) - .5) * c; return ss(1 - np.abs(d - 1.6) / .38)
def perforated(x, z):
    P = 2.4; Q = P * .866; row = np.floor(z / Q); d = np.full(x.shape, 9.0)
    for dj in (-1, 0, 1):
        r = row + dj; o = np.where(np.mod(r, 2) == 1, .5, 0); cx = (np.floor(x / P - o) + o + .5) * P; cz = (r + .5) * Q; d = np.minimum(d, np.hypot(x - cx, z - cz))
    S = 36; e = np.minimum(np.abs(fr(x / S) - .5), np.abs(fr(z / S) - .5)) * S
    return np.minimum(ss((d - .72) / .16), .3 + .7 * ss((e - .25) / .3))
def shalePlate(u, v, k):
    i, j = np.floor(u), np.floor(v); f1 = np.full(u.shape, 9.0); f2 = np.full(u.shape, 9.0); ci = np.zeros(u.shape); cj = np.zeros(u.shape); px = np.zeros(u.shape); pz = np.zeros(u.shape)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            ii, jj = i + di, j + dj; cx = ii + .15 + .7 * hash2(ii, jj); cz = jj + .15 + .7 * hash2(ii + 31.4, jj + 71.7); d = np.hypot(u - cx, v - cz); n = d < f1
            f2 = np.where(n, f1, np.minimum(f2, d)); f1 = np.where(n, d, f1); ci = np.where(n, ii, ci); cj = np.where(n, jj, cj); px = np.where(n, u - cx, px); pz = np.where(n, v - cz, pz)
    lv = hash2(ci + 5.1 + k, cj - 2.7); tx = hash2(ci - 8.3, cj + 4.4 + k) - .5; tz = hash2(ci + 2.9 + k, cj + 13.1) - .5
    return (.22 + .5 * lv + 1.1 * (tx * px + tz * pz)) * (.9 + .1 * ss((f2 - f1) / .04))
def shale(x, z):
    P1 = shalePlate(x / 7 + .35 * fbm(x / 5, z / 5, 2), z / 4.2 + .35 * fbm(x / 5 + 9.2, z / 5, 2), 0); P2 = shalePlate(x / 2.9 + .3 * fbm(x / 3, z / 3, 2) + 4.1, z / 2.1 - 2.3, 7.7); r = 1 - np.abs(2 * fbm(x / 1.4 + 3.3, z / 1.4, 3) - 1)
    return np.clip(.7 * P1 + .3 * P2 + .07 * r * r + .04 * fbm(x * 1.7, z * 1.7, 2) + .1 * fbm(x / 16, z / 16, 2) - .08, 0, 1)
def jelly(x, z):
    C = 3.4; i, j = np.floor(x / C), np.floor(z / C); F = np.zeros(x.shape)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            ii, jj = i + di, j + dj; cx = (ii + .15 + .7 * hash2(ii, jj)) * C; cz = (jj + .15 + .7 * hash2(ii + 31.4, jj + 71.7)) * C; r = C * (.24 + .18 * hash2(ii - 4.7, jj + 8.1)); d = np.hypot(x - cx, z - cz) / r; F = F + np.exp(-d * d)
    return 1 - np.exp(-2.6 * F)
def liquid(x, z):
    u = x + 7 * fbm(x / 20, z / 20, 3); v = z + 7 * fbm(x / 20 + 5.2, z / 20 + 1.3, 3); return .5 + .35 * np.sin(u / 1.7) + .15 * np.sin(v / 3.7 + u / 5)
L = np.array([-0.45, 0.5, 0.74]); L /= np.linalg.norm(L)        # raking from top-left (image y up = -z)
DEPTH = dict(perforated=.7, shale=2.2, jelly=1.2, liquid=1.0, ribs=.32, ripple=.32, wave=.36, facets=2.6, folds=.4, basin=1.8, louvres=.35, dune=.9, cloth=2.4, pillow=1.1, scales=.7, weave=.5, hexes=.6, stone=1.4, slate=1.4, travertine=.5, woodgrain=.35, leather=.18, cells=.8, rain=.45, chevron=.6, bricks=.7, pyramids=1.0, rings=.45)  # = core.js RELIEF_DEPTH
CAV = dict(shale=(.45, 2))  # = core.js RELIEF_CAV
for f in (shale, jelly, liquid, ribs, ripple, wave, dune, cloth, pillow, facets, folds, basin, louvres, scales, weave, hexes, stone, slate, woodgrain, leather, cells, rain, chevron, bricks, pyramids, rings):
    h = f(x, z) * DEPTH[f.__name__] * N / SPAN                                  # 0.32 cm relief depth, in pixels
    gy, gx = np.gradient(h); n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    v = 0.16 + 0.78 * np.clip(n @ L, 0, 1) ** 1.2
    if f.__name__ in CAV: a, k = CAV[f.__name__]; v = v * (1 - a * (1 - np.clip(f(x, z), 0, 1)) ** k)
    Image.fromarray((np.clip(v, 0, 1) * 255).astype(np.uint8)).resize((240, 240), Image.LANCZOS).save(os.path.join(D, f.__name__ + '_lit.jpg'), quality=88)
print('relief thumbs written')
