"""
Tileable surface maps for the 3D set, built from the same height recipes as
backdrops.py so the plinth in a mockup matches the backdrop plates.

usage: python textures.py OUT_DIR [--size 2048]
writes plaster_*.png, grain_{vdi,coarse,sand,soft}.png, speckle_albedo.png, terrain.bin
"""
import argparse, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, distance_transform_edt


def wnoise(rng, n, sigma):
    a = gaussian_filter(rng.standard_normal((n, n)), sigma, mode="wrap")
    return a / (a.std() + 1e-9)


def plaster_height(n, seed):
    rng = np.random.default_rng(seed)
    k = n / 1024
    ht = (0.18 * wnoise(rng, n, 0.9 * k) + 0.35 * wnoise(rng, n, 2.5 * k) + 0.50 * wnoise(rng, n, 7 * k)
          + 0.40 * wnoise(rng, n, 24 * k) + 0.30 * wnoise(rng, n, 80 * k))
    ht += 0.70 * np.abs(wnoise(rng, n, 12 * k)) + 0.45 * np.abs(wnoise(rng, n, 4 * k))
    pits = (rng.random((n, n)) < 0.004 / k ** 2).astype(float)
    ht -= 10 * gaussian_filter(pits, 1.3 * k, mode="wrap") * k ** 2
    return ht, k


def concrete_maps(n, seed):
    """Albedo + roughness for the cast/trowelled block. Pits and trowel ridges come
    from the same height field as the normal map, so dirt sits where relief is."""
    ht, k = plaster_height(n, seed)
    rng = np.random.default_rng(seed + 1)
    cav = np.clip(-(ht - gaussian_filter(ht, 6 * k, mode="wrap")), 0, None)
    cav /= cav.max()
    mottle = 0.08 * wnoise(rng, n, 90 * k) + 0.05 * wnoise(rng, n, 25 * k)
    albedo = np.clip(1 + mottle - 0.45 * cav ** 0.7, 0.3, 1.3) / 1.3
    rough = np.clip(0.86 + 0.06 * wnoise(rng, n, 40 * k) - 0.10 * (1 - cav) * (ht > np.percentile(ht, 92)), 0, 1)
    g = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), "L")
    return g(albedo), g(rough)


def terrain(n, seed):
    """Sharp, silky peaks like the GRT backdrop: the union (max) of warped, stretched
    cones. Crests form where neighbouring cones meet, faces stay clean and straight,
    and fine gullies are carved down the slopes so the rim light picks out flow lines.
    Row 0 is the far edge."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:n, 0:n] / n
    xw = x + 0.035 * wnoise(rng, n, n / 10)
    yw = y + 0.035 * wnoise(rng, n, n / 10)
    h = np.zeros((n, n))
    rows = [(0.30, 26, 1.0), (0.45, 20, 0.62), (0.62, 16, 0.38), (0.78, 18, 0.24), (0.92, 24, 0.15)]  # far -> near
    for row, count, scale in rows:
        for _ in range(count):
            px, py = rng.uniform(-0.05, 1.05), row + rng.normal(0, 0.05)
            peak = scale * rng.uniform(0.45, 1.0)
            a = rng.uniform(0, np.pi)
            sx, sy = rng.uniform(0.05, 0.14) * (0.6 + scale), rng.uniform(0.03, 0.07) * (0.6 + scale)
            dx, dy = xw - px, yw - py
            u = (dx * np.cos(a) + dy * np.sin(a)) / sx
            v = (-dx * np.sin(a) + dy * np.cos(a)) / sy
            h = np.maximum(h, peak * np.clip(1 - np.sqrt(u * u + v * v), 0, None) ** 1.15)
    gy, gx = np.mgrid[0:n, 0:n].astype(float)
    # secondary spurs: sharp ridged lines that scale with height, so faces read as
    # draped folds and the rim light draws many thin crest lines instead of blobs
    for sig, amp in ((n / 45, 0.16), (n / 110, 0.07)):
        rid = map_coordinates(wnoise(rng, n, sig), [gy + 30 * wnoise(rng, n, n / 16), gx + 30 * wnoise(rng, n, n / 16)], order=1, mode="wrap")
        h += amp * h * np.clip(1 - np.abs(rid), 0, 1) ** 3
    flow = map_coordinates(wnoise(rng, n, n / 140), [gy + 40 * wnoise(rng, n, n / 20), gx * 0.25], order=1, mode="wrap")
    h -= 0.035 * h * np.abs(flow)
    h = gaussian_filter(h, n / 1400)
    h = (h - h.min()) / (h.max() - h.min())
    return h.astype("<f4")


# ---------- moulded-plastic grains (all tileable, 1024 px per tile) ----------
# Each returns a height field normalised to unit std; the studio sets tile size (cm) and depth.

def worley(rng, n, cells):
    """Tileable cellular distance field: tile the seeds 3x3 so edges wrap."""
    seeds = np.zeros((n, n), bool)
    seeds[rng.integers(0, n, cells), rng.integers(0, n, cells)] = True
    d = distance_transform_edt(~np.tile(seeds, (3, 3)))[n:2 * n, n:2 * n]
    return d / d.max()


def grain(kind, n=1024, seed=21):
    rng = np.random.default_rng(seed)
    k = n / 1024
    if kind == "vdi":      # VDI 3400 spark erosion: fine, even pits (the Akio stipple)
        h = 0.7 * wnoise(rng, n, 0.8 * k) + 0.3 * wnoise(rng, n, 1.8 * k)
    elif kind == "coarse":  # mould-tech leather grain: rounded cells with soft valleys
        c = worley(rng, n, int(900 * k * k))
        h = -np.sqrt(c) + 0.25 * wnoise(rng, n, 1.2 * k)
        h = gaussian_filter(h, 1.2 * k, mode="wrap")
    elif kind == "sand":    # bead/sand blast: very fine, crisp, isotropic
        h = 0.8 * wnoise(rng, n, 0.55 * k) + 0.2 * wnoise(rng, n, 3 * k)
    elif kind == "soft":    # soft-touch coating: a slow, shallow orange-peel
        h = 0.75 * wnoise(rng, n, 6 * k) + 0.25 * wnoise(rng, n, 1.5 * k)
    return (h - h.mean()) / (h.std() + 1e-9)


def speckle_albedo(n=1024, seed=33):
    """Recycled-plastic speckle as a LINEAR albedo map: dark base, pale and mid flecks."""
    rng = np.random.default_rng(seed)
    base = 0.022 * (1 + 0.15 * wnoise(rng, n, 30))
    a = base.copy()
    for count, lo, hi, sig in ((5200, 0.25, 0.6, 1.1), (2600, 0.08, 0.16, 1.6), (900, 0.5, 0.75, 0.8)):
        m = np.zeros((n, n)); m[rng.integers(0, n, count), rng.integers(0, n, count)] = rng.uniform(lo, hi, count)
        f = gaussian_filter(m, sig, mode="wrap"); f *= hi / max(f.max(), 1e-9)
        a = np.maximum(a, f)
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), "L")


def to_normal(ht, strength):
    gx = (np.roll(ht, -1, 1) - np.roll(ht, 1, 1)) / 2
    gy = (np.roll(ht, -1, 0) - np.roll(ht, 1, 0)) / 2
    nx, ny, nz = -gx * strength, gy * strength, np.ones_like(ht)  # OpenGL convention (+Y up)
    l = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
    rgb = np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5
    return Image.fromarray((rgb * 255 + 0.5).astype(np.uint8))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--size", type=int, default=2048)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    ht, k = plaster_height(a.size, 11)
    to_normal(ht, 0.95 / k).save(os.path.join(a.out, "plaster_normal.png"))
    to_normal(ht, 0.27 / k).save(os.path.join(a.out, "plaster_quiet_normal.png"))
    alb, rough = concrete_maps(a.size, 11)
    alb.save(os.path.join(a.out, "plaster_albedo.png")); rough.save(os.path.join(a.out, "plaster_rough.png"))
    for kind in ("vdi", "coarse", "sand", "soft"):  # unit-strength normals; depth is set in the studio
        to_normal(grain(kind), 0.5).save(os.path.join(a.out, f"grain_{kind}.png"))
    speckle_albedo().save(os.path.join(a.out, "speckle_albedo.png"))
    terrain(1024, 5).tofile(os.path.join(a.out, "terrain.bin"))
    print("ok")
