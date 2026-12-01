"""
Procedural backdrops lit like the reference set: one soft key from high
top-right (~45 deg elevation), weak fill, matte plaster and heavy drape.
Surfaces are lit through real normals from a heightmap, so the relief reacts
to the light the same way the plinth does in the reference.

usage: python backdrops.py OUT_DIR [--w 3840 --h 2160]
"""
import argparse, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from grade import finish, REF_W

KEY = np.array([0.50, -0.55, 0.67])  # x right, y up-in-image (negative row), z towards camera
KEY = KEY / np.linalg.norm(KEY)
PLASTER_ALBEDO = np.array([0.062, 0.066, 0.058])  # linear; ~sRGB 83/84/79 when fully lit
CURTAIN_ALBEDO = np.array([0.030, 0.031, 0.028])


def noise(rng, h, w, sigma):
    n = gaussian_filter(rng.standard_normal((h, w)), sigma)
    return n / (n.std() + 1e-9)


def key_falloff(h, w, src=(1.15, -0.25), reach=1.05, lo=0.32):
    """Soft-box falloff across the frame (a property of the light, not the lens)."""
    y, x = np.mgrid[0:h, 0:w]
    d = np.hypot(x / w - src[0], (y / h - src[1]) * h / w)
    f = np.exp(-(d ** 2) / (2 * (reach * 0.62) ** 2))
    f = (f - f.min()) / (f.max() - f.min())
    return lo + (1 - lo) * f


def shade(height, strength, light=KEY, ambient=0.30):
    gy, gx = np.gradient(height)
    nx, ny, nz = -gx * strength, gy * strength, np.ones_like(height)
    n = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
    ndl = (nx * light[0] + ny * light[1] + nz * light[2]) / n
    lit = np.clip(ndl, 0, None) / light[2]  # flat surface == 1.0
    return ambient + (1 - ambient) * lit


def plaster(h, w, seed, relief=1.0):
    rng = np.random.default_rng(seed)
    k = w / REF_W
    ht = (0.18 * noise(rng, h, w, 0.9 * k) + 0.35 * noise(rng, h, w, 2.5 * k)
          + 0.50 * noise(rng, h, w, 7 * k) + 0.40 * noise(rng, h, w, 24 * k)
          + 0.30 * noise(rng, h, w, 80 * k))
    # trowel ridges: folded noise gives the sharp-edged patches seen on the plinth
    ht += 0.70 * np.abs(noise(rng, h, w, 12 * k)) + 0.45 * np.abs(noise(rng, h, w, 4 * k))
    pits = (rng.random((h, w)) < 0.004 / k ** 2).astype(float)
    ht -= 10 * gaussian_filter(pits, 1.3 * k) * k ** 2
    s = shade(ht, 0.95 * relief / k, ambient=0.22)
    mottle = 1 + 0.10 * relief * noise(rng, h, w, 160 * k)
    return s * mottle


def curtain(h, w, seed, relief=1.0):
    rng = np.random.default_rng(seed)
    k = w / REF_W
    y, x = np.mgrid[0:h, 0:w].astype(float)
    # irregular fold widths (warped phase) + slight sway down the drop
    warp = gaussian_filter(rng.standard_normal(w), h / 19)
    warp = (warp / warp.std()) * h * 0.033
    xs = x + warp[None, :] + 10 * k * np.sin(y / (h * 0.9) * np.pi + rng.uniform(0, 6))
    ht = np.zeros((h, w))
    fw = h * 4 / 3  # fold size follows frame height, so 16:9 shows more folds, not wider ones
    for period, amp in [(fw / 6.5, 1.0), (fw / 11.0, 0.35)]:
        ht += amp * period * 0.13 * np.sin(2 * np.pi * xs / period + rng.uniform(0, 6))
    # wrapped diffuse so each fold reads as a soft round tube, not a hard panel
    gx = np.gradient(ht, axis=1) * relief
    ndl = (-gx * 0.55 + 0.85) / np.sqrt(gx ** 2 + 1)
    s = 0.16 + 0.84 * np.clip((ndl + 0.35) / 1.35, 0, 1) ** 2
    # heavy boucle weave: small lit bumps, like the reference drape
    bump = 0.6 * noise(rng, h, w, 1.6 * k) + 0.4 * np.abs(noise(rng, h, w, 3.2 * k))
    s *= shade(bump, 0.9 * relief / k, ambient=0.55)
    # light pools on the fold crests at the top of the drop and dies off fast
    top = 0.32 + 0.68 * np.exp(-((y / h) ** 1.5) / 0.09)
    patch = np.clip((s - 0.45) / 0.55, 0, 1) ** 2 * np.exp(-(((y / h) - 0.10) / 0.13) ** 2)
    return s * (0.42 + 0.58 * top) + 2.3 * patch


def render(kind, w, h, seed, quiet=False):
    rel = 0.28 if quiet else 1.0
    if kind == "plaster":
        lum = plaster(h, w, seed, rel) * key_falloff(h, w, lo=0.55 if quiet else 0.22)
        alb = PLASTER_ALBEDO * (1.1 if quiet else 1.0)
    else:
        lum = curtain(h, w, seed, rel) * key_falloff(h, w, src=(0.85, -0.6), lo=0.6 if quiet else 0.45)
        alb = CURTAIN_ALBEDO * (2.4 if quiet else 1.0)
    if quiet:  # flatten contrast toward a soft mid-dark plate
        lum = 0.55 * lum + 0.45 * gaussian_filter(lum, 0.02 * w)
    lin = lum[..., None] * alb
    return finish(lin, seed=seed, grain=0.7 if quiet else 1.0, bloom=0.0)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--w", type=int, default=3840)
    ap.add_argument("--h", type=int, default=2160)
    ap.add_argument("--seed", type=int, default=11)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    for kind in ("plaster", "curtain"):
        for quiet in (False, True):
            name = f"{kind}_{'quiet' if quiet else 'texture'}_{a.w}x{a.h}.png"
            Image.fromarray(render(kind, a.w, a.h, a.seed, quiet)).save(os.path.join(a.out, name), optimize=True)
            print("wrote", name)
