"""
Shared "house grade" for every mockup and backdrop in the library.

Every render (procedural, Blender, Three.js export, or a photo) goes through
`finish()` as the LAST step, so grain, bloom, tone and colour are identical
across the whole library. Never add grain/blur anywhere else.

All sizes are defined relative to frame width (REF_W), so a 1600 px preview
and a 6000 px print look the same once scaled to the same size.

Input: linear-light float RGB, scene-referred (0 = black, ~1 = paper white).
Output: 8-bit sRGB uint8, grain doubles as dither so gradients never band.
"""
import json, os
import numpy as np
from scipy.ndimage import gaussian_filter

_G = json.load(open(os.path.join(os.path.dirname(__file__), "..", "house_style.json")))["grade"]

REF_W = _G["ref_width_px"]  # frame width the constants were tuned at

# tone (measured from the Egeon reference: 1st pct 15, median 41, 99th 196)
BLACK_FLOOR = _G["black_floor"]   # matte black: nothing goes below ~14/255
WHITE_CEIL = _G["white_ceil"]     # highlights roll off before clipping
SHOULDER = _G["shoulder"]
EXPOSURE = _G["exposure"]

# colour: olive/graphite shadows, slightly cool highlights (split tone)
SHADOW_TINT = np.array(_G["shadow_tint"])
MID_TINT = np.array(_G["mid_tint"])
HIGH_TINT = np.array(_G["high_tint"])
SATURATION = _G["saturation"]

# optics: a perfect lens. Falloff comes from the LIGHT, never from the lens,
# so there is deliberately no CA, distortion or vignette stage here.
BLOOM_SIGMA = _G["bloom_sigma_rel"]   # x frame width
BLOOM_THRESHOLD = _G["bloom_threshold"]
BLOOM_STRENGTH = _G["bloom_strength"]

# grain: monochrome, luma-weighted (film-like: strongest in mids)
GRAIN_STD = _G["grain_std"]
GRAIN_SIZE = _G["grain_size_px_at_ref"]
GRAIN_SHADOW = _G["grain_shadow"]
GRAIN_HIGHLIGHT = _G["grain_highlight"]

ART = _G["art"]  # the artwork's own curve (see house_style grade.art)

LUMA = np.array([0.2126, 0.7152, 0.0722])


def _srgb_encode(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def _tone(y):
    """Display-space curve: soft shoulder into WHITE_CEIL, lifted black floor."""
    s = SHOULDER
    over = np.maximum(y - s, 0)
    span = WHITE_CEIL - s
    y = np.where(y > s, s + span * (1 - np.exp(-over / span)), y)
    return BLACK_FLOOR + (1 - BLACK_FLOOR) * y


def _shoulder(y):
    s = SHOULDER
    over = np.maximum(y - s, 0)
    span = WHITE_CEIL - s
    return np.where(y > s, s + span * (1 - np.exp(-over / span)), y)


def _tone_colour(d):
    """Shoulder per channel, then the black floor lifted on LUMINANCE with chroma scaled along: a neutral lift
    would add grey to every shadow and wash coloured surfaces out."""
    d = _shoulder(d)
    l0 = d @ LUMA
    l = BLACK_FLOOR + (1 - BLACK_FLOOR) * l0
    g = np.minimum(1.5, l / np.maximum(l0, 1e-4))[..., None]
    return l[..., None] + (d - l0[..., None]) * g


def _split_tone(rgb, saturation=None):
    l = rgb @ LUMA
    grey = l[..., None]
    ws = np.clip(1 - l / 0.25, 0, 1)[..., None]          # shadows weight
    wh = np.clip((l - 0.45) / 0.35, 0, 1)[..., None]     # highlights weight
    wm = np.clip(1 - ws - wh, 0, 1)
    mx = rgb.max(-1, keepdims=True); mn = rgb.min(-1, keepdims=True)
    cr = np.clip((mx - mn) / np.maximum(mx, 1e-4) * 2.5, 0, 1)
    # the house desaturation is for near-neutrals; a deliberately coloured surface keeps its chroma, and shadows get a
    # little extra because dark colours read duller (Hunt effect): deeper shade, never a greyed one
    sat = SATURATION if saturation is None else saturation
    rgb = grey + (rgb - grey) * (sat + (1 - sat) * cr) * (1 + 0.35 * ws)
    mx = rgb.max(-1, keepdims=True)
    # yellow shadows lean ochre, not olive (a darker yellow in RGB turns greenish)
    yel = np.clip((np.minimum(rgb[..., :1], rgb[..., 1:2]) - rgb[..., 2:]) / np.maximum(mx, 1e-4), 0, 1) * (rgb[..., 1:2] >= rgb[..., :1] * 0.6)
    wy = np.clip(1 - l / 0.6, 0, 1)[..., None]           # yellow is light: its shade sits in the mids, not only the deep end
    rgb = rgb.copy(); rgb[..., 1:2] -= rgb[..., 1:2] * wy * 0.2 * yel
    tint = ws * SHADOW_TINT + wm * MID_TINT + wh * HIGH_TINT
    return rgb * (tint * (1 - cr) + cr)                  # the house split tone colours neutrals only: on a saturated
                                                         # surface its warm-green cast would mix toward grey


def _art(linear_rgb, mask, peak=1.0):
    """The design where it is visible: auto white point from its brightest pixels, a soft
    shoulder that reaches 1.0, blacks lifted just off black, colour kept, no split tone."""
    m = mask > 0.85  # white point from the design alone (0.6 = a reflection over it)
    lum = linear_rgb.max(-1)  # brightest channel: nothing may clip
    wp = np.percentile(lum[m], ART["white_percentile"]) if m.sum() > 64 else 1.0
    k = float(np.clip(peak / max(wp, 1e-5), 1 / ART["max_gain"], ART["max_gain"]))
    a = _srgb_encode(linear_rgb * k)
    s, K = ART["shoulder"], 2.0
    pk = a.max(-1, keepdims=True)  # shoulder on the brightest channel, one scale for all three: hue holds
    soft = s + (1 - s) * np.minimum(1, (1 - np.exp(-np.maximum(pk - s, 0) / (1 - s) * K)) / (1 - np.exp(-K)))
    a = np.where(pk > s, a * soft / np.maximum(pk, 1e-5), a)
    # black lift on LUMINANCE, chroma scaled with it: the design gets brighter or darker, never greyer or re-hued
    l0 = (a @ LUMA)[..., None]
    l = ART["black"] + (1 - ART["black"]) * l0
    out = l + (a - l0) * (l / np.maximum(l0, 1e-4)) * ART["saturation"]
    return out / np.maximum(out.max(-1, keepdims=True), 1.0)  # no channel past white: that would shift the hue


def grain_field(h, w, seed):
    rng = np.random.default_rng(seed)
    sigma = GRAIN_SIZE * w / REF_W
    n = gaussian_filter(rng.standard_normal((h, w)), sigma)
    return n / (n.std() + 1e-9)


def finish(linear_rgb, seed=7, grain=1.0, bloom=1.0, saturation=None, art_mask=None, art_peak=1.0):
    """linear float RGB (h,w,3) -> graded sRGB uint8. grain/bloom are 0..1 multipliers
    only for the 'quiet' variants; keep 1.0 for everything else. art_mask (h,w) in [0,1]
    marks where the design is visible; there the artwork curve replaces the house grade."""
    h, w, _ = linear_rgb.shape
    disp = _srgb_encode(linear_rgb * EXPOSURE)

    if bloom > 0:
        l = disp @ LUMA
        hi = np.clip((l - BLOOM_THRESHOLD) / (1 - BLOOM_THRESHOLD), 0, 1)[..., None] * disp
        sig = BLOOM_SIGMA * w
        glow = np.stack([gaussian_filter(hi[..., c], sig) for c in range(3)], -1)
        disp = disp + glow * BLOOM_STRENGTH * bloom

    disp = _tone_colour(disp)
    disp = _split_tone(disp, saturation)
    gmask = 1.0
    if art_mask is not None and art_mask.max() > 0.5:
        m = np.clip(art_mask / 0.55, 0, 1)[..., None]  # 0.6 (reflection) grades as design too
        disp = disp * (1 - m) + _art(linear_rgb, art_mask, art_peak) * m
        gmask = (1 - m[..., 0]) + m[..., 0] * ART["grain"]

    if grain > 0:
        l = disp @ LUMA
        resp = np.interp(l, [0, 0.12, 0.45, 0.8, 1], [GRAIN_SHADOW, 0.9, 1.0, GRAIN_HIGHLIGHT, 0.12])  # near-white: grain clips one-sided into dirty specks
        disp = disp + (grain_field(h, w, seed) * resp * gmask * GRAIN_STD * grain)[..., None]

    return (np.clip(disp, 0, 1) * 255 + 0.5).astype(np.uint8)


def finish_rgba(linear_rgba, seed=7, grain=1.0, bloom=1.0, saturation=None, art_mask=None, art_peak=1.0):
    """Premultiplied linear RGBA (cutout renders) -> straight-alpha sRGB RGBA uint8.
    Grade is identical to finish(); alpha passes through untouched."""
    a = np.clip(linear_rgba[..., 3:4], 0, 1)
    rgb = np.where(a > 1e-4, linear_rgba[..., :3] / np.maximum(a, 1e-4), 0)
    out = finish(rgb, seed=seed, grain=grain, bloom=bloom, saturation=saturation, art_mask=art_mask, art_peak=art_peak)
    return np.concatenate([out, (a * 255 + 0.5).astype(np.uint8)], -1)
