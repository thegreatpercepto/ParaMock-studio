"""
One photo of a material -> a studio surface texture. Offline, plain image processing (numpy / scipy / Pillow), no model.

  python texture_import.py PHOTO [--type wood] [--size 30] [--invert] [--name "Oak"]

Writes <id>_albedo.jpg, _normal.png, _rough.png, _thumb.jpg, _lit.jpg and an entry in textures.json into
~/Documents/vibe_mockup_studio/Textures (MOCKUP_TEXTURES overrides). The studio server calls add() for uploads.

Steps, the same recipe as the built-in photo textures (clean_textures.py + texture_pass.py):
  1 centre square, 1024 px          2 flatten uneven light       3 remove dust and hairs
  4 make it tile (skipped when it already does): overlap the edges along the least visible cut
  5 depth from brightness (dark = deeper; --invert flips it)     6 normal map, as strong as the studio's own
  7 greyscale colour map (the Set colour paints it)              8 roughness: crevices duller
"""
import argparse, hashlib, json, os, re, shutil, subprocess, tempfile, threading, time
import numpy as np
from PIL import Image, ImageOps
from scipy.ndimage import gaussian_filter, median_filter, binary_dilation, map_coordinates

N = 1024
LUMA = np.array([.2126, .7152, .0722], np.float32)
DIR = os.path.expanduser(os.environ.get("MOCKUP_TEXTURES") or "~/Documents/vibe_mockup_studio/Textures")
LOCK = threading.Lock()

# material type: studio class, tile cm, shader settings (as clean_textures.CLASSES); slope = the typical normal-map
# strength of the built-in textures of that type, which the new map is matched to
TYPES = {
    "stone":   dict(cls="mineral", tile=60, rough=0.92, metal=0, sheen=0, spec=0.3, ns=0.7, prof="fine", slope=0.92),
    "wood":    dict(cls="wood", tile=25, rough=0.72, metal=0, sheen=0, spec=0.3, ns=0.18, prof="flat", slope=0.60),
    "fabric":  dict(cls="fabric", tile=25, rough=0.95, metal=0, sheen=0.5, spec=0.2, ns=0.5, prof="fine", slope=0.92),
    "weave":   dict(cls="weave", tile=12, rough=0.8, metal=0, sheen=0.3, spec=0.3, ns=0.8, prof="fine", slope=0.80),
    "leather": dict(cls="leather", tile=35, rough=0.68, metal=0, sheen=0.15, spec=0.35, ns=0.55, prof="fine", slope=0.86),
    "paper":   dict(cls="board", tile=40, rough=0.9, metal=0, sheen=0, spec=0.25, ns=0.25, prof="flat", slope=0.66),
    "plastic": dict(cls="plastic", tile=35, rough=0.5, metal=0, sheen=0, spec=0.5, ns=0.4, prof="flat", slope=0.74),
    "metal":   dict(cls="metal", tile=40, rough=0.42, metal=0.85, sheen=0, spec=1.0, ns=0.8, prof="fine", slope=0.80),
    "brushed": dict(cls="brushed", tile=40, rough=0.3, metal=1.0, sheen=0, spec=1.0, ns=0.14, prof="brushed", slope=0.76),
    "fur":     dict(cls="fur", tile=20, rough=1.0, metal=0, sheen=1.0, spec=0.08, ns=0.2, prof="fluff", slope=0.78),
}
WEAR = {"fur": ["dust"], "fabric": ["dust", "smudge"], "weave": ["dust", "smudge"], "board": ["dust", "smudge"],
        "mineral": ["dust", "scratch"]}
OCT = {"fine": ((1, .35), (3, .3), (8, .2), (24, .15)), "flat": ((8, .4), (24, .6)), "fluff": ((4, .2), (10, .4), (28, .4))}


def load(path):
    """RGB float 0..1. HEIC (iPhone) goes through macOS's own converter."""
    tmp = None
    try:
        try:
            im = Image.open(path); im.load()
        except Exception:
            if not shutil.which("sips"): raise ValueError("This file is not a readable image.")
            fd, tmp = tempfile.mkstemp(suffix=".png"); os.close(fd)
            r = subprocess.run(["sips", "-s", "format", "png", path, "--out", tmp], capture_output=True)
            if r.returncode or not os.path.getsize(tmp): raise ValueError("This file is not a readable image.")
            im = Image.open(tmp); im.load()
        im = ImageOps.exif_transpose(im)
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA"); bg = Image.new("RGBA", im.size, (128, 128, 128, 255)); im = Image.alpha_composite(bg, im)
        return im.convert("RGB")
    finally:
        if tmp and os.path.exists(tmp): os.remove(tmp)


def square(im, n):
    s = min(im.size); x, y = (im.width - s) // 2, (im.height - s) // 2
    return np.asarray(im.crop((x, y, x + s, y + s)).resize((n, n), Image.LANCZOS), np.float32) / 255


def seam_score(g):
    """how much harder the wrap-around edge is than an ordinary neighbouring pair (1 = invisible)"""
    out = []
    for a in (g, g.T):
        step = np.abs(np.diff(a, axis=1)).mean(0)
        out.append(np.abs(a[:, 0] - a[:, -1]).mean() / max(float(np.percentile(step, 75)), 1e-4))
    return float(max(out))


def flatten_light(a, wrap):
    """take out uneven lighting (a bright side, a vignette): divide by the very broad brightness"""
    l = a @ LUMA
    low = gaussian_filter(l, a.shape[0] / 10, mode="wrap" if wrap else "reflect")
    gain = np.clip(l.mean() / np.maximum(low, 1e-3), .4, 2.5)
    return np.clip(a * (gain ** .9)[..., None], 0, 1)


def despeckle(a, size, k, dilate):
    med = np.stack([median_filter(a[..., c], size=size, mode="wrap") for c in range(3)], -1)
    r = (a - med) @ LUMA
    sigma = 1.4826 * np.median(np.abs(r - np.median(r))) + 1e-6
    m = np.abs(r) > k * sigma
    if m.mean() > .02: return a          # that many "specks" are the material itself
    m = binary_dilation(m, iterations=dilate)
    soft = gaussian_filter(m.astype(np.float32), 0.8, mode="wrap")[..., None]
    return a * (1 - soft) + med * soft


def cut_path(cost, wrap):
    """cheapest top-to-bottom path through cost (rows x width), moving at most 1 px sideways per row.
    wrap: the path must meet itself again (row 0 follows the last row)."""
    rows = cost.shape[0]
    c = np.tile(cost, (3, 1)) if wrap else cost
    acc = c.copy(); back = np.zeros(c.shape, np.int8)
    for y in range(1, c.shape[0]):
        p = acc[y - 1]; opts = np.stack([np.r_[np.inf, p[:-1]], p, np.r_[p[1:], np.inf]])
        i = np.argmin(opts, 0); back[y] = i - 1; acc[y] += opts[i, np.arange(c.shape[1])]
    x = int(np.argmin(acc[-1])); path = np.zeros(c.shape[0], int)
    for y in range(c.shape[0] - 1, -1, -1):
        path[y] = x; x += int(back[y, x])
    return path[rows:2 * rows] if wrap else path


def join_x(a, n, wrap, feather=14):
    """a is (h, n + o, 3): returns (h, n, 3) that repeats left-to-right. The strip past n carries on from the right
    edge and hands over to the left strip along the cut where the two differ least."""
    o = a.shape[1] - n; left, right = a[:, :o], a[:, n:]
    d = gaussian_filter(((left - right) ** 2).sum(-1), 2)
    m = feather + 1
    path = cut_path(d[:, m:o - m], wrap) + m
    x = np.arange(o)[None, :]
    t = np.clip((x - path[:, None]) / (2 * feather) + .5, 0, 1); w = (t * t * (3 - 2 * t))[..., None]
    out = a[:, :n].copy(); out[:, :o] = right * (1 - w) + left * w
    return out


def make_tile(big, n):
    h = join_x(big, n, wrap=False)                                            # (n + o, n)
    return np.swapaxes(join_x(np.swapaxes(h, 0, 1), n, wrap=True), 0, 1)     # (n, n); the cut itself repeats in x


def brush_angle(g):
    g = gaussian_filter(g, 1.0, mode="wrap")
    gx = np.roll(g, -1, 1) - np.roll(g, 1, 1); gy = np.roll(g, -1, 0) - np.roll(g, 1, 0)
    return 0.5 * np.arctan2(2 * (gx * gy).mean(), (gx * gx).mean() - (gy * gy).mean()) + np.pi / 2


def streak_blur(g, ang, along=40, across=0.6):
    n = g.shape[0]; t = np.tile(g, (3, 3)); c = 1.5 * n
    y, x = np.mgrid[0:3 * n, 0:3 * n].astype(np.float32) - c
    ca, sa = np.cos(ang), np.sin(ang)
    rot = map_coordinates(t, [c + x * sa + y * ca, c + x * ca - y * sa], order=1, mode="wrap")
    rot = gaussian_filter(rot, (across, along), mode="wrap")
    back = map_coordinates(rot, [c - x * sa + y * ca, c + x * ca + y * sa], order=1, mode="wrap")
    return back[n:2 * n, n:2 * n]


def relief(g, prof, ang=None):
    if prof == "brushed":
        h = streak_blur(g - gaussian_filter(g, 6, mode="wrap"), ang)
    else:
        src = gaussian_filter(g, 1.5, mode="wrap") if prof == "fluff" else g
        h = np.zeros_like(g)
        for s, w in OCT[prof]:
            s = s / 2
            h += w * (gaussian_filter(src, max(.5, s * .5), mode="wrap") - gaussian_filter(src, s * 2, mode="wrap")) / (max(s, .5) ** .25)
    lo, hi = np.percentile(h, [0.5, 99.5]); return np.clip((h - lo) / (hi - lo + 1e-9), 0, 1)


def normals(h, slope):
    """normal map (OpenGL, +y up) whose mean tilt matches the built-in textures of this type"""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    mag = np.hypot(gx, gy); lo, hi = 1.0, 400.0
    for _ in range(30):
        k = (lo * hi) ** .5
        if float((k * mag / np.sqrt(1 + (k * mag) ** 2)).mean()) < slope: lo = k
        else: hi = k
    v = np.dstack([-gx * k, gy * k, np.ones_like(h)])
    return v / np.linalg.norm(v, axis=2, keepdims=True)


def norm01(a, lo=1, hi=99):
    a0, a1 = np.percentile(a, [lo, hi]); return np.clip((a - a0) / max(a1 - a0, 1e-9), 0, 1)


def build(im, kind, invert=False):
    """-> (albedo grey 0..1, normal -1..1, roughness 0..1, info)"""
    t = TYPES[kind]
    if min(im.size) < 256: raise ValueError("The photo is too small: use at least 256 px, ideally 1500 px or more.")
    whole = square(im, N)
    tiled = seam_score(whole @ LUMA) < 1.35                  # judged on the untouched photo
    if tiled:
        a = flatten_light(whole, wrap=True)
    else:
        o = N // 5
        a = flatten_light(square(im, N + o), wrap=False)
    lattice = t["cls"] == "weave"
    if not lattice: a = np.clip(despeckle(a, 5, 5.0, 1), 0, 1)
    if not tiled: a = np.clip(make_tile(a, N), 0, 1)
    g = (a @ LUMA).astype(np.float32)
    ang = brush_angle(g) if t["prof"] == "brushed" else None
    h = relief(g, t["prof"], ang)
    if invert: h = 1 - h
    nm = normals(h, t["slope"])
    keep = {"flat": .55, "brushed": .4, "fluff": .7, "fine": .5}[t["prof"]]       # baked-in fine shading, halved
    low = gaussian_filter(g, 24, mode="wrap"); gs = np.clip(low + (g - low) * keep, 0, 1)
    if t["prof"] == "brushed": gs = np.clip(gaussian_filter(gs, 2, mode="wrap") * .5 + streak_blur(gs, ang, 20, .5) * .5, 0, 1)
    # exposure into the range of the built-in colour maps (mean .27 .. .81, gentle contrast)
    m, s = float(gs.mean()), float(gs.std())
    gs = np.clip(np.clip(m, .30, .74) + (gs - m) * min(1.0, .085 / max(s, 1e-4)), 0, 1)
    k = {'metal': .9, 'brushed': .6, 'leather': .9, 'plastic': 1, 'wood': .7, 'board': .4, 'mineral': .5, 'fabric': .3, 'weave': .3, 'fur': .2}[t["cls"]]
    cav = norm01(gaussian_filter(h, 6, mode='wrap') - h)
    v = .5 * cav + .3 * (1 - norm01(gs)) + .2 * (1 - h)
    rough = 1 - .3 * k * (1 - norm01(v))
    return gs, nm, rough, dict(tiled=tiled, angle=ang, source=min(im.size), seam=seam_score(g))


def index():
    try:
        with open(os.path.join(DIR, "textures.json")) as f: return json.load(f)
    except FileNotFoundError: return []


def write_index(items):
    tmp = os.path.join(DIR, "textures.json.tmp")
    with open(tmp, "w") as f: json.dump(items, f, indent=1)
    os.replace(tmp, os.path.join(DIR, "textures.json"))



# ---------- Studio surface: a photo's FORMS as a sculpted 3D relief (no material to pick) ----------
# The studio's own surfaces (ribs, stone, scales...) are shape only: geometry in the Set's paint. This turns any photo into
# one of those: a seamless height field the studio builds as real geometry (core.js USER_RELIEF), 30 cm a tile at Big,
# 0.8 cm deep, fading out toward a set's rim like every studio relief.
#   1 square, even the light, clear dust and hairs, join the edges into a tile (as above)
#   2 a median keeps the edges of forms and drops the photo's grain and noise (glossy photos: reflections read as shape)
#   3 three bands -- fine detail (~1 mm), forms (~4 mm), larger shapes (~1.3 cm) -- each measured against itself, so a faint
#     photo and a bold one give the same full relief; anything broader is lighting or stains, not shape, and is left out
#   4 levelled 0..1 with soft shoulders: tops and hollows round off, like a sculpted surface, never a clipped plateau
#   5 a last polish to what the studio's mesh can carry, then 512 x 512 samples (exact 2 x 2 average: still seamless)
STUDIO_TILE, STUDIO_DEPTH, HN = 30.0, 0.8, 512


def studio_relief(im, invert=False):
    if min(im.size) < 256: raise ValueError("The photo is too small: use at least 256 px, ideally 1500 px or more.")
    whole = square(im, N); tiled = seam_score(whole @ LUMA) < 1.35
    a = flatten_light(whole, wrap=True) if tiled else flatten_light(square(im, N + N // 5), wrap=False)
    a = np.clip(despeckle(a, 5, 5.0, 1), 0, 1)
    if not tiled: a = np.clip(make_tile(a, N), 0, 1)
    g = median_filter((a @ LUMA).astype(np.float32), size=7, mode="wrap")
    G = lambda v, s: gaussian_filter(v, s, mode="wrap")
    h = np.zeros_like(g)
    for s1, s2, w in ((3, 9, .1), (9, 28, .45), (28, 80, .45)):  # weighted to forms: a studio surface is sculpted, not grainy
        b = G(g, s1) - G(g, s2); h += w * b / (b.std() + 1e-6)
    if invert: h = -h
    h = norm01(h, 0.5, 99.5); h = 0.5 * h + 0.5 * h * h * (3 - 2 * h)
    h = G(h, 1.8).reshape(HN, N // HN, HN, N // HN).mean((1, 3))
    return np.clip(h, 0, 1).astype(np.float32), dict(tiled=tiled, source=min(im.size))


def lit_relief(h, span_cm):
    """the studio's relief thumbnail look (relief_thumbs.py): grey paint under a raking light from the top left"""
    n = h.shape[0]; z = h * STUDIO_DEPTH * n / span_cm
    gy, gx = np.gradient(np.tile(z, (3, 3)))[0][n:2 * n, n:2 * n], np.gradient(np.tile(z, (3, 3)))[1][n:2 * n, n:2 * n]
    v = np.dstack([-gx, gy, np.ones_like(z)]); v /= np.linalg.norm(v, axis=2, keepdims=True)
    L = np.array([-0.45, 0.5, 0.74]); L /= np.linalg.norm(L)
    return np.clip(0.16 + 0.78 * np.clip(v @ L, 0, 1) ** 1.2, 0, 1)


def add_studio(path, name="", invert=False, tile_cm=None):
    h, info = studio_relief(load(path), invert)
    tile = float(np.clip(tile_cm or STUDIO_TILE, 10, 80))  # Scale in the window: cm per repeat at Big Texture size
    name = re.sub(r"[^\w \-']+", " ", name or "").strip()[:40] or "My surface"
    with open(path, "rb") as f: digest = hashlib.sha1(f.read()).hexdigest()[:6]
    base = f"u_{int(time.time())}_{digest}"; os.makedirs(DIR, exist_ok=True)
    out = lambda suffix: os.path.join(DIR, f"{base}_{suffix}")
    with open(out("height.bin"), "wb") as f: f.write(np.round(h * 65535).astype("<u2").tobytes())
    lit = Image.fromarray((lit_relief(h, tile) * 255 + .5).astype(np.uint8)).convert("RGB")  # exactly one tile: repeats seamlessly
    lit.resize((240, 240), Image.LANCZOS).save(out("lit.jpg"), quality=88); lit.resize((96, 96), Image.LANCZOS).save(out("thumb.jpg"), quality=85)
    e = dict(id="tex_" + base, file=base, label=name, cat="studio", relief=True, user=True, tile_cm=tile, depth=STUDIO_DEPTH, n=HN)
    with LOCK: write_index(index() + [e])
    note = "Already tiled" if info["tiled"] else "Edges joined"
    if info["source"] < N: note += f" · small photo ({info['source']} px), may look soft"
    return dict(entry=e, note=note)


def add(path, name="", kind="stone", size_cm=None, invert=False, cat="material"):
    if cat == "studio": return add_studio(path, name, invert, size_cm)  # shape only: no material, no colour; size = its Scale
    if kind not in TYPES: raise ValueError("Unknown material type.")
    t = TYPES[kind]
    gs, nm, rough, info = build(load(path), kind, invert)
    name = re.sub(r"[^\w \-']+", " ", name or "").strip()[:40] or "My texture"
    with open(path, "rb") as f: digest = hashlib.sha1(f.read()).hexdigest()[:6]
    base = f"u_{int(time.time())}_{digest}"
    tile = float(np.clip(size_cm or t["tile"], 2, 400))
    os.makedirs(DIR, exist_ok=True)
    out = lambda suffix: os.path.join(DIR, f"{base}_{suffix}")
    u8 = lambda x: (np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)
    grey = Image.fromarray(u8(gs)).convert("RGB")
    grey.save(out("albedo.jpg"), quality=92); grey.resize((96, 96), Image.LANCZOS).save(out("thumb.jpg"), quality=85)
    Image.fromarray(u8(nm * .5 + .5)).save(out("normal.png"))
    Image.fromarray(u8(rough)).save(out("rough.png"))
    light = np.array([-.55, .5, .67]); light /= np.linalg.norm(light)
    lit = gs * (.35 + .75 * np.clip(nm @ light, 0, 1))
    Image.fromarray(u8(lit[:640, :640])).resize((240, 240), Image.LANCZOS).save(out("lit.jpg"), quality=88)
    e = dict(id="tex_" + base, file=base, label=name, cls=t["cls"], profile=t["prof"], tile_cm=tile, roughness=t["rough"],
             metalness=t["metal"], sheen=t["sheen"], specular=t["spec"], normal_scale=t["ns"],
             # irregular materials get the studio shader's repeat-breaking; grain, planks and lattices must keep their order
             wear=WEAR.get(t["cls"], ["dust", "scratch", "smudge"]), notile=kind in ("stone", "leather", "paper", "plastic"), user=True, cat="material")
    if info["angle"] is not None: e["brush_angle"] = round(float(-info["angle"]), 3)
    with LOCK: write_index(index() + [e])
    note = "Already tiled" if info["tiled"] else "Edges joined"
    if info["source"] < N: note += f" · small photo ({info['source']} px), may look soft"
    return dict(entry=e, note=note)


def remove(tex_id):
    """take a texture out of the studio; its files are moved to Textures/removed, not deleted"""
    with LOCK:
        items = index(); gone = [e for e in items if e["id"] == tex_id]
        if not gone: raise ValueError("No such texture.")
        bin_ = os.path.join(DIR, "removed"); os.makedirs(bin_, exist_ok=True)
        base = gone[0]["file"]
        for suffix in ("albedo.jpg", "thumb.jpg", "normal.png", "rough.png", "lit.jpg", "height.bin"):
            f = os.path.join(DIR, f"{base}_{suffix}")
            if os.path.exists(f): os.replace(f, os.path.join(bin_, os.path.basename(f)))
        with open(os.path.join(bin_, base + ".json"), "w") as fh: json.dump(gone[0], fh, indent=1)
        write_index([e for e in items if e["id"] != tex_id])


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("photo"); p.add_argument("--type", default="stone", choices=TYPES); p.add_argument("--size", type=float)
    p.add_argument("--invert", action="store_true"); p.add_argument("--name", default="")
    a = p.parse_args()
    r = add(a.photo, a.name, a.type, a.size, a.invert)
    print(r["entry"]["id"], "-", r["note"], "->", DIR)
