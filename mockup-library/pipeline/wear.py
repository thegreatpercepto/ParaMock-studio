"""
Wear layers for photo surfaces -> studio/tex/photo/debris.png (2048, tileable, RGB = dust, scratches, smudges).

Each channel has its OWN real-world tile size (core.js WEAR_CM), so marks keep believable sizes:
  R dust      18 cm/tile (~0.09 mm/px): sparse sub-mm specks, heavy-tailed sizes, a few curly lint fibres,
              settled unevenly (clusters + bare areas)
  G scratches 40 cm/tile (~0.2 mm/px): what real objects get, not random strokes:
              swirl arcs (circular wiping/polishing), bundles of near-parallel wipe lines,
              a few isolated long scratches that taper and break up
  B smudges   30 cm/tile (~0.15 mm/px): fingerprints (ridged ovals ~16x22 mm, partial, in handling clusters)
              and a couple of wipe smears with streaks along the stroke

In the shader (core.js) wear acts mainly on ROUGHNESS (how marks really read), with only a light colour shift.
  python wear.py OUT_PNG
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

N = 2048
rng = np.random.default_rng(23)


def wnoise(sig): a = gaussian_filter(rng.standard_normal((N, N)), sig, mode="wrap"); return a / (a.std() + 1e-9)


def stamp(img, x, y, v):  # wrap-around max-stamp, sub-pixel spread over 2x2
    x0, y0 = int(np.floor(x)), int(np.floor(y)); fx, fy = x - x0, y - y0
    for dx, dy, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        X, Y = (x0 + dx) % N, (y0 + dy) % N; img[Y, X] = max(img[Y, X], v * w * 1.6)


def stroke(img, pts, v, taper=True, breakup=0.0):
    n = len(pts)
    for i, (x, y) in enumerate(pts):
        t = i / max(n - 1, 1); a = v * (np.sin(t * np.pi) ** 0.6 if taper else 1)
        if breakup and np.sin(i * 0.11 + rng.uniform(0, 6)) < -1 + 2 * breakup * 0: pass
        stamp(img, x, y, a)


def path(x0, y0, ang, length, curve=0.0, wobble=0.0):
    pts, x, y, a = [], x0, y0, ang
    for i in range(int(length * 1.6) + 2):
        pts.append((x, y)); a += curve + rng.normal(0, wobble); x += np.cos(a) * .62; y += np.sin(a) * .62
    return pts


# ---------- R: dust ----------
dust = np.zeros((N, N), np.float32)
settle = np.clip(0.5 + 0.5 * wnoise(N / 10) + 0.35 * wnoise(N / 40), 0, 1) ** 1.6     # where dust collects
n_specks = 26000
xs, ys = rng.uniform(0, N, n_specks), rng.uniform(0, N, n_specks)
keep = rng.random(n_specks) < settle[ys.astype(int), xs.astype(int)]
sizes = np.clip(rng.lognormal(-0.6, 0.55, n_specks), 0.25, 4.0)                         # mostly ~0.5 px, rare 2-4 px
vals = rng.uniform(.15, .8, n_specks) ** 1.5
layer = np.zeros((N, N), np.float32)
for s_lo, s_hi, sig in ((0, .7, .35), (.7, 1.4, .7), (1.4, 2.5, 1.2), (2.5, 9, 2.0)):
    m = np.zeros((N, N), np.float32); sel = keep & (sizes >= s_lo) & (sizes < s_hi)
    np.maximum.at(m, (ys[sel].astype(int), xs[sel].astype(int)), vals[sel])
    g = gaussian_filter(m, sig, mode="wrap"); layer = np.maximum(layer, g / max(g.max(), 1e-6) * np.percentile(vals, 70))
dust = layer
for _ in range(70):                                                                       # lint: thin curly fibres 1-6 mm
    pts = path(rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0, 2 * np.pi), rng.uniform(10, 65), rng.normal(0, .04), .09)
    stroke(dust, pts, rng.uniform(.25, .6))
dust = gaussian_filter(dust, .4, mode="wrap")

# ---------- G: scratches ----------
sc = np.zeros((N, N), np.float32)
for _ in range(6):                                                                        # swirl fields: many faint concentric arcs
    cx, cy, R = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(.12, .35) * N
    for _ in range(int(rng.uniform(25, 60))):
        r = R * rng.uniform(.2, 1.0); a0 = rng.uniform(0, 2 * np.pi); span = rng.uniform(.08, .45)
        ox, oy = rng.normal(0, R * .25, 2); el = rng.uniform(.75, 1.25)                    # hand-wiped: off-centre, slightly elliptical
        steps = int(r * span * 1.6) + 2
        pts = [(cx + ox + r * np.cos(a0 + span * i / steps), cy + oy + r * el * np.sin(a0 + span * i / steps)) for i in range(steps)]
        stroke(sc, pts, rng.uniform(.08, .35))
for _ in range(9):                                                                        # wipe bundles: near-parallel fine lines
    ang = rng.uniform(0, np.pi); x0, y0 = rng.uniform(0, N, 2); ln = rng.uniform(.06, .25) * N
    nx, ny = -np.sin(ang), np.cos(ang)
    for k in range(int(rng.uniform(6, 22))):
        off = rng.normal(0, 18); sl = ln * rng.uniform(.4, 1)
        pts = path(x0 + nx * off + rng.normal(0, 20) * np.cos(ang), y0 + ny * off + rng.normal(0, 20) * np.sin(ang), ang + rng.normal(0, .015), sl, 0, .002)
        stroke(sc, pts, rng.uniform(.12, .45))
for _ in range(7):                                                                        # isolated scratches: long, tapered, broken
    pts = path(rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0, 2 * np.pi), rng.uniform(.08, .35) * N, rng.normal(0, .0015), .004)
    gaps = np.sin(np.arange(len(pts)) * rng.uniform(.02, .06) + rng.uniform(0, 6)) > -0.55
    stroke(sc, [p for p, g in zip(pts, gaps) if g], rng.uniform(.5, .95))
sc = gaussian_filter(sc, .35, mode="wrap")

# ---------- B: smudges ----------
sm = np.zeros((N, N), np.float32)
yy, xx = np.mgrid[-160:161, -160:161].astype(np.float32)
for _ in range(5):                                                                        # handling clusters of fingerprints
    hx, hy = rng.uniform(0, N, 2)
    for _ in range(int(rng.uniform(2, 6))):
        px, py = hx + rng.normal(0, 140), hy + rng.normal(0, 140)
        a = rng.uniform(0, np.pi); sx, sy = rng.uniform(48, 62), rng.uniform(66, 84)          # ~15x22 mm oval
        u = (xx * np.cos(a) + yy * np.sin(a)) / sx; v = (-xx * np.sin(a) + yy * np.cos(a)) / sy
        r = np.sqrt(u * u + v * v)
        warp = gaussian_filter(rng.standard_normal(r.shape), 14) * 260                          # organic distortion of the pattern
        loop = np.sqrt((u * sx) ** 2 + (np.abs(v * sy) ** 1.15 * .7 + 18 * np.cos(u * 1.6)) ** 2) + warp  # loop type, open at one side
        ridges = 0.5 + 0.5 * np.sin(loop * 2 * np.pi / 3.0)
        cover = gaussian_filter(rng.standard_normal(r.shape), 16); cover = np.clip((cover - np.percentile(cover, 35)) / cover.std() * 1.5, 0, 1)
        env = np.clip(1.15 - r, 0, 1) ** 1.4 * cover                                               # partial, patchy, fading out at the edge
        breaks = np.clip(gaussian_filter(rng.standard_normal(r.shape), .8) * 2.5 + .7, 0, 1)        # ridges break into dots and dashes
        print_ = (0.25 + 0.75 * ridges * breaks) * env * rng.uniform(.25, .6)
        X = (np.arange(-160, 161) + int(px)) % N; Y = (np.arange(-160, 161) + int(py)) % N
        sm[np.ix_(Y, X)] = np.maximum(sm[np.ix_(Y, X)], print_)
for _ in range(3):                                                                        # wipe smears: broad arc, streaked along the stroke
    pts = path(rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0, 2 * np.pi), rng.uniform(.15, .3) * N, rng.normal(0, .002), .001)
    smear = np.zeros((N, N), np.float32); stroke(smear, pts, 1.0, taper=True)
    width = rng.uniform(30, 55); smear = gaussian_filter(smear, width / 2.5, mode="wrap"); smear /= smear.max() + 1e-6
    streak = np.zeros((N, N), np.float32)
    for k in range(int(width)):                                                          # finger/cloth streaks running with the stroke
        o = rng.normal(0, width * .5); ang = np.arctan2(pts[-1][1] - pts[0][1], pts[-1][0] - pts[0][0]) + np.pi / 2
        stroke(streak, [(x + np.cos(ang) * o, y + np.sin(ang) * o) for x, y in pts[::2]], rng.uniform(.2, 1), taper=True)
    streak = gaussian_filter(streak, 1.2, mode='wrap'); streak /= streak.max() + 1e-6
    sm = np.maximum(sm, smear * (0.45 + 0.55 * streak) * rng.uniform(.3, .55))
sm = np.clip(sm + 0.025 * np.clip(wnoise(N / 8), 0, None), 0, 1)                           # faint overall haze

out = np.stack([dust / max(dust.max(), 1e-6), sc / max(sc.max(), 1e-6), sm / max(sm.max(), 1e-6)], -1)
Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype(np.uint8)).save(sys.argv[1])
print("wear written", out.shape, [round(float((out[..., i] > .1).mean() * 100), 2) for i in range(3)], "% coverage >0.1")
