"""
Turns raw linear float renders from the studio into graded images.
Every 3D render goes: studio (linear, ungraded) -> develop() -> grade.finish().

modes
  opaque     raw RGB -> finish()
  cutout     raw premultiplied RGBA -> finish_rgba()  (transparent PNG, shadow kept as alpha)
  composite  raw RGBA over a linear plate (renders/raw/<plate>.npy) -> finish()
"""
import os
import numpy as np
from PIL import Image
from grade import finish, finish_rgba

ROOT = os.path.join(os.path.dirname(__file__), "..")
RAW = os.path.join(ROOT, "renders", "raw")


def lens(arr, dist=0.0, ca=0.0, vig=0.0, ov=1.0):
    """Lens character, applied to the linear image before the grade (same maths as the studio preview shader):
    dist  radial distortion k (+ barrel, - pincushion), r normalised so the frame corner is r = 1
    ca    lateral chromatic aberration 0..1 (red scaled out, blue in; up to 0.6 % of the radius)
    vig   vignette -1..1 (+ darkens, - lightens the corners)
    arr (H, W, C): channel 0 = R, 2 = B take their own scale; every other channel uses green's."""
    if not (dist or ca or vig or ov != 1):
        return arr
    from scipy.ndimage import map_coordinates
    H, W = arr.shape[:2]; asp = W / H
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx, dy = ((xx + .5) / W - .5) * asp, ((yy + .5) / H - .5)
    r2 = (dx * dx + dy * dy) / (.25 * (asp * asp + 1))
    out = np.empty_like(arr)
    for c in range(arr.shape[2]):
        sc = (1 + dist * r2) * (1 + (ca * .006 if c == 0 else -ca * .006 if c == 2 else 0))
        sc = sc / ov  # the buffer holds an overscanned frame
        sx = (dx * sc / asp + .5) * W - .5; sy = (dy * sc + .5) * H - .5
        out[..., c] = map_coordinates(arr[..., c], [sy, sx], order=1, mode="nearest")
    if vig:
        f = np.clip(1 - vig * .55 * r2, 0, 2)[..., None]
        out[..., :3] *= f
    return out


def develop(name, rgba, mode="opaque", plate=None, out_dir="renders", seed=7, grain=1.0, saturation=None, art_mask=None, dist=0.0, ca=0.0, vig=0.0, ov=1.0, item_mask=None):
    os.makedirs(RAW, exist_ok=True)
    if "plates" in out_dir:  # raw floats are only needed for plates (composite mode reads them); everything else keeps disk clean
        np.save(os.path.join(RAW, name + ".npy"), rgba.astype(np.float16))
    src = rgba.astype(np.float32)
    rgba = lens(src, dist, ca, vig, ov)
    if item_mask is not None and dist:  # keep the object undistorted: blend in the undistorted frame where the item sits
        straight, im = lens(src, 0, ca, vig, ov), np.clip(lens(item_mask[..., None].astype(np.float32), 0, 0, 0, ov), 0, 1)
        rgba = rgba * (1 - im) + straight * im
    if art_mask is not None and (dist or ca or ov != 1):
        am = art_mask[..., None].astype(np.float32)
        art_mask = lens(am, dist, 0, 0, ov)[..., 0]
        if item_mask is not None and dist:
            art_mask = art_mask * (1 - im[..., 0]) + lens(am, 0, 0, 0, ov)[..., 0] * im[..., 0]
    if mode == "cutout":
        img = Image.fromarray(finish_rgba(rgba, seed=seed, grain=grain, saturation=saturation, art_mask=art_mask), "RGBA")
    else:
        rgb = rgba[..., :3]
        if mode == "composite":
            bg = np.load(os.path.join(RAW, plate + ".npy")).astype(np.float32)[..., :3]
            rgb = rgb + bg * (1 - np.clip(rgba[..., 3:4], 0, 1))
        img = Image.fromarray(finish(rgb, seed=seed, grain=grain, saturation=saturation, art_mask=art_mask))
    path = os.path.join(ROOT, out_dir, name + ".png")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=False)
    return path
