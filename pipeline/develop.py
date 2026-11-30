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
from grade import finish, finish_rgba, blur_rgb

ROOT = os.path.join(os.path.dirname(__file__), "..")
RAW = os.path.join(ROOT, "renders", "raw")


KEEP_FALL = 0.4


def lens(arr, dist=0.0, ca=0.0, vig=0.0, ov=1.0, keep=None):
    """Lens character, applied to the linear image before the grade (same maths as the studio preview shader):
    dist  radial distortion k (+ barrel, - pincushion), r normalised so the frame corner is r = 1
    ca    lateral chromatic aberration 0..1 (red scaled out, blue in; up to 0.6 % of the radius)
    vig   vignette -1..1 (+ darkens, - lightens the corners)
    keep  (cx, cy, half_w, half_h) of the item, 0..1 of the frame, bottom-left origin: no distortion inside it,
          easing to full strength over KEEP_FALL frame heights outside (as in the studio preview shader)
    arr (H, W, C): channel 0 = R, 2 = B take their own scale; every other channel uses green's."""
    if not (dist or ca or vig or ov != 1):
        return arr
    from scipy.ndimage import map_coordinates
    H, W = arr.shape[:2]; asp = W / H
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx, dy = ((xx + .5) / W - .5) * asp, ((yy + .5) / H - .5)
    r2 = (dx * dx + dy * dy) / (.25 * (asp * asp + 1))
    dk = 1.0
    if keep is not None:
        cx, cy, hw, hh = keep
        qx = np.maximum(np.abs(dx - (cx - .5) * asp) - hw * asp, 0); qy = np.maximum(np.abs(dy - (.5 - cy)) - hh, 0)  # rows run top-down here
        t = np.clip(np.hypot(qx, qy) / KEEP_FALL, 0, 1); dk = t * t * (3 - 2 * t)
    out = np.empty_like(arr)
    for c in range(arr.shape[2]):
        k = dist * dk
        f = 1 + k * r2 if dist >= 0 else 1 / (1 - k * r2)  # barrel: polynomial; pincushion: division model (never folds), same as the preview
        sc = f * (1 + (ca * .006 if c == 0 else -ca * .006 if c == 2 else 0))
        sc = sc / ov  # the buffer holds an overscanned frame
        sx = (dx * sc / asp + .5) * W - .5; sy = (dy * sc + .5) * H - .5
        out[..., c] = map_coordinates(arr[..., c], [sy, sx], order=1, mode="nearest")
    if vig:
        f = np.clip(1 - vig * .55 * r2, 0, 2)[..., None]
        out[..., :3] *= f
    return out


def develop(name, rgba, mode="opaque", plate=None, out_dir="renders", seed=7, grain=1.0, saturation=None, art_mask=None, dist=0.0, ca=0.0, vig=0.0, ov=1.0, keep=None, art_peak=1.0, diffusion=0.0, grain_size=None, grain_rough=0.0, ir=0.0):
    os.makedirs(RAW, exist_ok=True)
    if "plates" in out_dir:  # raw floats are only needed for plates (composite mode reads them); everything else keeps disk clean
        np.save(os.path.join(RAW, name + ".npy"), rgba.astype(np.float16))
    rgba = lens(rgba.astype(np.float32), dist, ca, vig, ov, keep)
    if art_mask is not None and (dist or ca or ov != 1):
        am = art_mask[..., None].astype(np.float32)
        art_mask = lens(am, dist, 0, 0, ov, keep)[..., 0]
    if mode == "cutout":
        img = Image.fromarray(finish_rgba(rgba, seed=seed, grain=grain, saturation=saturation, art_mask=art_mask, art_peak=art_peak, grain_size=grain_size, grain_rough=grain_rough, ir=ir), "RGBA")
    else:
        rgb = rgba[..., :3]
        if mode == "composite":
            bg = np.load(os.path.join(RAW, plate + ".npy")).astype(np.float32)[..., :3]
            rgb = rgb + bg * (1 - np.clip(rgba[..., 3:4], 0, 1))
        img = Image.fromarray(finish(rgb, seed=seed, grain=grain, saturation=saturation, art_mask=art_mask, art_peak=art_peak, grain_size=grain_size, grain_rough=grain_rough, ir=ir))
    if diffusion > 0:  # Camera > Diffusion (soft-focus filter), same recipe as the preview: highlights bloom, blacks lift a touch
        arr = np.asarray(img).astype(np.float32) / 255; rgb = arr[..., :3]
        sig = 10.4 * rgb.shape[1] / 960.0                       # the preview's glow (quarter-res, sigma 2.6) at full size
        g = blur_rgb(rgb, sig)
        rgb = np.clip(rgb + (np.maximum(rgb, g) - rgb) * diffusion * .65 + g * diffusion * .18, 0, 1)
        arr = np.concatenate([rgb, arr[..., 3:]], -1) if arr.shape[-1] == 4 else rgb
        img = Image.fromarray((arr * 255 + .5).astype(np.uint8), img.mode)
    path = os.path.join(ROOT, out_dir, name + ".png")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=False)
    return path
