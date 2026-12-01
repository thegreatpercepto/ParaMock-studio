"""The Mockup Studio mark (pipeline/logo-mark.svg) -> app icons, drawn straight from the SVG path (no SVG renderer needed):
  build/AppIcon.icns (macOS app), studio/icon.svg (browser tab), studio/icon-180.png (iPhone home screen / phone page)
Round, black and white: the white mark on a black disc, set low so its feet run off the bottom edge of the circle.
  python app_icon.py [ICNS_DIR]        (default: ../build when it exists, else studio/)
  python app_icon.py --preview out.png  (three layouts at 512 / 32 / 16 px)"""
import math, os, re, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..')
SVG = open(os.path.join(HERE, 'logo-mark.svg')).read()
PATHS = re.findall(r'<path[^>]*\sd="([^"]+)"', SVG)


def arc_points(x1, y1, rx, ry, phi, fa, fs, x2, y2, n=48):
    """SVG elliptical arc (endpoint form) -> points, per the SVG spec's centre conversion"""
    phi = math.radians(phi); c, s = math.cos(phi), math.sin(phi)
    dx, dy = (x1 - x2) / 2, (y1 - y2) / 2; x1p, y1p = c * dx + s * dy, -s * dx + c * dy
    lam = (x1p / rx) ** 2 + (y1p / ry) ** 2
    if lam > 1: rx, ry = rx * math.sqrt(lam), ry * math.sqrt(lam)
    num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p; den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
    k = math.sqrt(max(0, num / den)) * (-1 if fa == fs else 1)
    cxp, cyp = k * rx * y1p / ry, -k * ry * x1p / rx
    cx, cy = c * cxp - s * cyp + (x1 + x2) / 2, s * cxp + c * cyp + (y1 + y2) / 2
    ang = lambda ux, uy, vx, vy: math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry); dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
    if not fs and dt > 0: dt -= 2 * math.pi
    elif fs and dt < 0: dt += 2 * math.pi
    return [(cx + rx * math.cos(t1 + dt * i / n) * c - ry * math.sin(t1 + dt * i / n) * s, cy + rx * math.cos(t1 + dt * i / n) * s + ry * math.sin(t1 + dt * i / n) * c) for i in range(1, n + 1)]


def polygons():
    out = []
    for d in PATHS:
        tok = re.findall(r'[MLAZmlaz]|-?\d*\.?\d+(?:e-?\d+)?', d); i = 0; pts = []; cur = (0, 0)
        while i < len(tok):
            t = tok[i]; i += 1
            if t in 'Mm' or t in 'Ll': cur = (float(tok[i]), float(tok[i + 1])); i += 2; pts.append(cur)
            elif t in 'Aa':
                rx, ry, phi, fa, fs, x, y = (float(v) for v in tok[i:i + 7]); i += 7
                pts += arc_points(cur[0], cur[1], rx, ry, phi, int(fa), int(fs), x, y); cur = (x, y)
            elif t in 'Zz': out.append(pts); pts = []
    return out


POLYS = polygons()
ALL = np.array([p for poly in POLYS for p in poly]); X0, Y0 = ALL.min(0); X1, Y1 = ALL.max(0)


def icon(size, disc=0.86, mark_w=0.74, drop=0.18, bg=(11, 11, 12), fg=(255, 255, 255), ss=4):
    """disc: circle diameter / canvas; mark_w: mark width / circle; drop: how far the mark sits below centre (/ circle),
    so its feet run off the circle's bottom edge (the disc clips them)"""
    S = size * ss; img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    D = disc * S; cx = cy = S / 2
    mask = Image.new('L', (S, S), 0); ImageDraw.Draw(mask).ellipse([cx - D / 2, cy - D / 2, cx + D / 2, cy + D / 2], fill=255)
    layer = Image.new('RGBA', (S, S), bg + (255,)); dm = ImageDraw.Draw(layer)
    k = mark_w * D / (X1 - X0); ox = cx - (X0 + X1) / 2 * k; oy = cy + drop * D - (Y0 + Y1) / 2 * k
    for poly in POLYS: dm.polygon([(x * k + ox, y * k + oy) for x, y in poly], fill=fg + (255,))
    img.paste(layer, (0, 0), mask)
    return img.resize((size, size), Image.LANCZOS)


def svg_icon(disc=0.86, mark_w=0.74, drop=0.18):
    """the same icon as a small SVG (browser tab): the original path, scaled and clipped by the disc"""
    D = disc * 100; k = mark_w * D / (X1 - X0); ox = 50 - (X0 + X1) / 2 * k; oy = 50 + drop * D - (Y0 + Y1) / 2 * k
    ds = ''.join(f'<path d="{d}"/>' for d in PATHS)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><clipPath id="c"><circle cx="50" cy="50" r="{D / 2:.2f}"/></clipPath></defs>'
            f'<g clip-path="url(#c)"><circle cx="50" cy="50" r="{D / 2:.2f}" fill="#0b0b0c"/><g fill="#fff" fill-rule="evenodd" transform="translate({ox:.3f} {oy:.3f}) scale({k:.5f})">{ds}</g></g></svg>')


if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[1] == '--preview':  # a preview sheet: three layouts at 512 / 32 / 16 px
        V = [dict(drop=0.0, mark_w=0.62), dict(drop=0.18, mark_w=0.74), dict(drop=0.24, mark_w=0.86)]
        sheet = Image.new('RGB', (len(V) * 560, 600), (40, 41, 44))
        for j, v in enumerate(V):
            sheet.paste(icon(512, **v), (j * 560 + 24, 24), icon(512, **v))
            for n, (sz, x) in enumerate(((32, 200), (16, 260))): im = icon(sz, **v); sheet.paste(im, (j * 560 + x, 552), im)
        sheet.save(sys.argv[2]); sys.exit()
    with tempfile.TemporaryDirectory() as td:
        d = os.path.join(td, 'AppIcon.iconset'); os.makedirs(d)
        for s in (16, 32, 128, 256, 512):
            icon(s).save(os.path.join(d, f'icon_{s}x{s}.png')); icon(s * 2).save(os.path.join(d, f'icon_{s}x{s}@2x.png'))
        dest = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'build') if os.path.isdir(os.path.join(ROOT, 'build')) else os.path.join(ROOT, 'studio')
        out = os.path.join(dest, 'AppIcon.icns')
        subprocess.run(['iconutil', '-c', 'icns', d, '-o', out], check=True)
    open(os.path.join(ROOT, 'studio', 'icon.svg'), 'w').write(svg_icon())
    # iPhone home screen (the phone page): iOS rounds the corners itself, so a full black square; the disc is made larger
    # than the canvas, and the mark keeps its size and drop relative to the canvas (its feet run off the bottom edge)
    icon(180, disc=1.42, mark_w=0.74 / 1.42, drop=0.18 / 1.42).convert('RGB').save(os.path.join(ROOT, 'studio', 'icon-180.png'))
    print('icons written:', out)
