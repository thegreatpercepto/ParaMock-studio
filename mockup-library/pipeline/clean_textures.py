"""
Seamless photo textures -> pristine, per-material studio textures + separate debris layers.

  python clean_textures.py SRC_DIR OUT_DIR STUDIO_TEX_DIR

SRC_DIR  textures_seamless (colour, tileable)
OUT_DIR  <SRC>/clean: pristine colour albedo, <name>_height.png (16-bit), <name>_normal.png  (1024, tileable)
STUDIO   studio/tex/photo: greyscale de-lit albedo, normal, thumb, photo.json; debris.png (R dust, G scratches, B smudges)

Every filter wraps around the edges, so tiling is untouched. Relief is built per material PROFILE, not one recipe:
  flat     board, cardboard, wood: broad gentle relief only, no fine grain
  fluff    fur, fleece, suede: input softened, broad relief, low strength (sheen does the work in the shader)
  brushed  brushed / polished steel: streak-only relief, blurred hard ALONG the brushing direction
  fine     knurl, weave, mesh, leather creases, mineral: the full fine-to-mid relief
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, median_filter, binary_dilation, map_coordinates

SRC, OUT, STUDIO = sys.argv[1:4]
N = 1024
L = np.array([.2126, .7152, .0722])

# class: tile cm, roughness, metalness, sheen, specular, normal strength, relief profile, line-clean
CLASSES = {
    "fur":     dict(keys=("fur", "fleece", "pile"), tile=20, rough=1.0, metal=0, sheen=1.0, spec=0.08, ns=0.2, prof="fluff", line=False),
    "suede":   dict(keys=("felt", "suede"), tile=25, rough=1.0, metal=0, sheen=0.9, spec=0.1, ns=0.08, prof="fluff", line=True),
    "fabric":  dict(keys=("carpet", "linen", "jersey", "nylon", "fabric"), tile=25, rough=0.95, metal=0, sheen=0.5, spec=0.2, ns=0.5, prof="fine", line=True),
    "weave":   dict(keys=("weave", "mesh"), tile=12, rough=0.8, metal=0, sheen=0.3, spec=0.3, ns=0.8, prof="fine", line=False),
    "brushed": dict(keys=("brushed", "steel"), tile=40, rough=0.3, metal=1.0, sheen=0, spec=1.0, ns=0.14, prof="brushed", line=True),
    "metal":   dict(keys=("metal", "knurl"), tile=40, rough=0.42, metal=0.85, sheen=0, spec=1.0, ns=0.8, prof="fine", line=True),
    "leather": dict(keys=("leather",), tile=35, rough=0.68, metal=0, sheen=0.15, spec=0.35, ns=0.55, prof="fine", line=True),
    "wood":    dict(keys=("wood", "veneer", "laminate"), tile=25, rough=0.72, metal=0, sheen=0, spec=0.3, ns=0.18, prof="flat", line=True),
    "glass":   dict(keys=("glass",), tile=30, rough=0.12, metal=0, sheen=0, spec=1.0, ns=0.6, prof="fine", line=True),
    "plastic": dict(keys=("plastic",), tile=35, rough=0.5, metal=0, sheen=0, spec=0.5, ns=0.4, prof="flat", line=True),
    "mineral": dict(keys=("plaster", "stucco", "concrete"), tile=80, rough=0.92, metal=0, sheen=0, spec=0.3, ns=0.7, prof="fine", line=True),
    "board":   dict(keys=("paper", "card", "cardboard", "hardboard"), tile=40, rough=0.9, metal=0, sheen=0, spec=0.25, ns=0.25, prof="flat", line=True),
}
# per-texture overrides (from review notes)
OVERRIDE = {
    "18_7986_walnut-laminate-planks": dict(tile=40, ns=0.06, notile=1, flat_low=1),   # was far too bumpy; repeat showed
    "18_7993_walnut-wood-veneer": dict(tile=22, notile=1, flat_low=1),
    "18_7987_pale-birch-veneer": dict(tile=22),
    "18_2_7985_dark-stained-wood": dict(tile=22, ns=0.12, rough=0.78),   # flat, matte, not plasticky
    "18_8014_brown-corrugated-cardboard": dict(ns=0.1),          # flatter
    # visibly repeating (review): stochastic ones get shader repeat-breaking, lattices get their slow patches flattened
    "18_8018_rippled-dark-glass": dict(notile=1, flat_low=1),
    "18_8022_fine-metal-weave": dict(flat_low=1),
    "18_2_8027_perforated-mesh-foam": dict(flat_low=1),
    "18_8013_black-matte-plastic": dict(notile=1, flat_low=1),
    "18_2_7998_grey-fleece-pile": dict(tile=18),
    "18_2_8021_scuffed-black-leather": dict(rough=0.74, spec=0.3, ns=0.28),
    "18_8017_pyramid-knurled-metal": dict(tile=10),
}
LATTICE = ("weave", "mesh", "knurl", "carpet")
WEAR = {"fur": ["dust"], "suede": ["dust", "smudge"], "fabric": ["dust", "smudge"], "weave": ["dust", "smudge"],
        "board": ["dust", "smudge"], "mineral": ["dust", "scratch"], "default": ["dust", "scratch", "smudge"]}
OCT = {"fine": ((1, .35), (3, .3), (8, .2), (24, .15)), "flat": ((8, .4), (24, .6)), "fluff": ((4, .2), (10, .4), (28, .4))}


def klass(desc):
    d = desc.lower()
    for name, c in CLASSES.items():
        if any(k in d for k in c["keys"]): return name, dict(c)
    return "board", dict(CLASSES["board"])


def resize(a, n):
    return np.stack([np.asarray(Image.fromarray(a[..., c]).resize((n, n), Image.LANCZOS)) for c in range(3)], -1)


def despeckle(a, size, k, dilate):
    """replace robust luminance outliers (vs a wrap median) with the median colour"""
    med = np.stack([median_filter(a[..., c], size=size, mode="wrap") for c in range(3)], -1)
    r = (a - med) @ L
    sigma = 1.4826 * np.median(np.abs(r - np.median(r))) + 1e-6
    m = np.abs(r) > k * sigma
    if dilate: m = binary_dilation(m, iterations=dilate)
    soft = gaussian_filter(m.astype(np.float32), 0.8, mode="wrap")[..., None]
    return a * (1 - soft) + med * soft, float(m.mean())


def brush_angle(g):
    """streak direction in image space (radians, x right / y down) from the structure tensor"""
    g = gaussian_filter(g, 1.0, mode="wrap")
    gx = np.roll(g, -1, 1) - np.roll(g, 1, 1); gy = np.roll(g, -1, 0) - np.roll(g, 1, 0)
    grad = 0.5 * np.arctan2(2 * (gx * gy).mean(), (gx * gx).mean() - (gy * gy).mean())
    return grad + np.pi / 2


def streak_blur(g, ang, along=40, across=0.6):
    """anisotropic gaussian: rotate so streaks run along x, blur, rotate back (wrap-safe via tiling 3x3)"""
    n = g.shape[0]; t = np.tile(g, (3, 3)); c = 1.5 * n
    y, x = np.mgrid[0:3 * n, 0:3 * n].astype(np.float32) - c
    ca, sa = np.cos(ang), np.sin(ang)
    rot = map_coordinates(t, [c + x * sa + y * ca, c + x * ca - y * sa], order=1, mode="wrap")
    rot = gaussian_filter(rot, (across, along), mode="wrap")
    back = map_coordinates(rot, [c - x * sa + y * ca, c + x * ca + y * sa], order=1, mode="wrap")
    return back[n:2 * n, n:2 * n]


def relief(g, prof, ang=None):
    if prof == "brushed":
        hp = g - gaussian_filter(g, 6, mode="wrap")
        h = streak_blur(hp, ang)
    else:
        src = gaussian_filter(g, 1.5, mode="wrap") if prof == "fluff" else g
        h = np.zeros_like(g)
        for s, w in OCT[prof]:
            s = s / 2  # octaves are defined at 2048 px; we work at 1024
            h += w * (gaussian_filter(src, max(.5, s * .5), mode="wrap") - gaussian_filter(src, s * 2, mode="wrap")) / (max(s, .5) ** .25)
    lo, hi = np.percentile(h, [0.5, 99.5]); return np.clip((h - lo) / (hi - lo + 1e-9), 0, 1)


def normal(h):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    nx, ny, nz = -gx * 24, gy * 24, np.ones_like(h); ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / ln, ny / ln, nz / ln], -1) * .5 + .5


def debris(n=1024, seed=9):
    """three tileable wear layers, each 0..1: R dust, G scratches, B smudges. Sizes span a wide range on purpose:
    uniform-sized marks read as a pattern, mixed sizes hide one."""
    rng = np.random.default_rng(seed)
    dust = np.zeros((n, n), np.float32)
    for count, sig in ((7000, .4), (2400, .7), (700, 1.2), (160, 2.0), (40, 3.0)):   # specks -> lint -> small clumps (no blobs)
        m = np.zeros((n, n), np.float32); m[rng.integers(0, n, count), rng.integers(0, n, count)] = rng.uniform(.2, 1, count) ** 2
        g = gaussian_filter(m, sig, mode="wrap"); dust = np.maximum(dust, g / g.max() * rng.uniform(.5, 1))
    dust *= np.clip(gaussian_filter(rng.standard_normal((n, n)), 60, mode="wrap") * 3 + .6, 0, 1)      # dust collects in patches
    sc = np.zeros((n, n), np.float32)
    for _ in range(220):
        x0, y0 = rng.uniform(0, n, 2); a = rng.uniform(0, np.pi)
        ln = n * float(np.exp(rng.uniform(np.log(.01), np.log(.5))))      # 1% .. 50% of the tile, log-spread
        bend = rng.normal(0, .004); s = rng.uniform(.15, 1); w = rng.choice([0, 0, 0, 1])               # mostly hairlines, some wider
        for t in np.linspace(0, ln, int(ln * 1.5) + 2):
            aa = a + bend * t; x = int(x0 + t * np.cos(aa)) % n; y = int(y0 + t * np.sin(aa)) % n
            v = s * np.sin(min(1, t / ln) * np.pi) ** .5
            sc[y, x] = max(sc[y, x], v)
            if w: sc[(y + 1) % n, x] = max(sc[(y + 1) % n, x], v * .6)
    sc = gaussian_filter(sc, .5, mode="wrap"); sc /= sc.max()
    sm = sum(wt * gaussian_filter(rng.standard_normal((n, n)), sg, mode="wrap") for sg, wt in ((90, 1), (35, .6), (12, .35), (4, .2)))
    sm = np.clip((sm - np.percentile(sm, 62)) / (np.percentile(sm, 99) - np.percentile(sm, 62)), 0, 1) ** 1.3
    return np.clip(np.stack([dust / max(dust.max(), 1e-6), sc, sm], -1), 0, 1)


os.makedirs(OUT, exist_ok=True); os.makedirs(STUDIO, exist_ok=True)
man = {m["file"]: m for m in json.load(open(f"{SRC}/manifest.json"))}
photo = []
# dropped from the studio on request (2026-11-27): fur, smudged plastic, metallic fabric, beige card, felt suede, scratched metal
EXCLUDE = {"18_2_8001", "18_2_8019", "18_2_8011", "18_7996", "18_8016", "18_2_8024"}
for f in sorted(man):
    if any(f.startswith(x + "_") for x in EXCLUDE): continue
    base = f[:-4]; desc = man[f]["description"]; cname, c = klass(desc); c.update(OVERRIDE.get(base, {}))
    a = resize(np.asarray(Image.open(f"{SRC}/{f}").convert("RGB")).astype(np.float32) / 255, N)
    lat = any(x in desc.lower() for x in LATTICE)
    f1 = f2 = 0.0
    if not lat: a, f1 = despeckle(a, 5, 4.5, 1)                             # dust, specks (regular patterns: the "specks" ARE the pattern)
    if c["line"] and not lat: a, f2 = despeckle(a, 11, 4.5, 1)              # scratches, hairs
    a = np.clip(a, 0, 1)
    if c.get("flat_low"):
        lum = a @ L; low = gaussian_filter(lum, N / (28 if lat else 14), mode="wrap")   # lattices: flatten finer patches too
        a = np.clip(a * (lum.mean() / np.maximum(low, 1e-3))[..., None], 0, 1)
    g = a @ L
    ang = brush_angle(g) if c["prof"] == "brushed" else None
    h = relief(g, c["prof"], ang); nm = normal(h)
    Image.fromarray((a * 255 + .5).astype(np.uint8)).save(f"{OUT}/{f}")
    Image.fromarray((h * 65535).astype(np.uint16)).save(f"{OUT}/{base}_height.png")
    Image.fromarray((nm * 255 + .5).astype(np.uint8)).save(f"{OUT}/{base}_normal.png")
    # studio: greyscale, fine baked shading halved (flat/brushed: more, so the shader carries the look)
    keep = c.get("keep", {"flat": .55, "brushed": .4, "fluff": .7, "fine": .5}[c["prof"]])
    low = gaussian_filter(g, 24, mode="wrap"); gs = np.clip(low + (g - low) * keep, 0, 1)
    if c["prof"] == "brushed": gs = np.clip(gaussian_filter(gs, 2, mode="wrap") * .5 + streak_blur(gs, ang, 20, .5) * .5, 0, 1)  # streaks, not grain
    gi = Image.fromarray((gs * 255 + .5).astype(np.uint8)).convert("RGB")
    gi.save(f"{STUDIO}/{base}_albedo.jpg", quality=92); gi.resize((96, 96), Image.LANCZOS).save(f"{STUDIO}/{base}_thumb.jpg", quality=85)
    Image.fromarray((nm * 255 + .5).astype(np.uint8)).save(f"{STUDIO}/{base}_normal.png")
    e = dict(id="tex_" + base, file=base, label=desc, cls=cname, profile=c["prof"], tile_cm=c["tile"], roughness=c["rough"],
             metalness=c["metal"], sheen=c["sheen"], specular=c["spec"], normal_scale=c["ns"],
             wear=WEAR.get(cname, WEAR["default"]), notile=bool(c.get("notile")))
    if ang is not None: e["brush_angle"] = round(float(-ang), 3)  # in UV space (v up)
    photo.append(e)
    print(f"{base:40s} {cname:8s} {c['prof']:7s} specks {100 * f1:4.1f}%  lines {100 * f2:4.1f}%", flush=True)
json.dump(photo, open(f"{STUDIO}/photo.json", "w"), indent=1)
d = debris(); Image.fromarray((d * 255 + .5).astype(np.uint8)).save(f"{STUDIO}/debris.png")
print("debris layers written")
