"""Camera > Infrared filter: a ZWB3 (Schott UG5-type) filter on a full-spectrum camera, derived from spectra.

A render is RGB, not a spectrum, so the filter is modelled the way a camera sees it, wavelength by wavelength
(300..1100 nm, 10 nm):

  light (a 5500 K studio source)  x  surface reflectance (rebuilt from the pixel's RGB, extended into UV and IR)
  x  filter transmission (ZWB3 = UG5 glass, 1.5 mm)  x  sensor (full-spectrum: bare silicon under the Bayer dyes, no
  hot mirror)  ->  the camera's R, G, B.

Every step is linear in the pixel's RGB, so the whole chain is one 3 x 3 matrix. It is white-balanced on a grey card
through the filter (a grey surface stays grey, as a photographer sets custom white balance), and exposed so that grey
keeps its brightness (the filter passes far less light; the camera exposes longer). The screen's design gets its own
matrix: it EMITS narrow red, green and blue light and no infrared, so through this filter it goes dark.

Run:  python3 pipeline/zwb3.py   (writes grade.ir_zwb3 into house_style.json; the preview, develop.js and grade.py read it)
"""
import json, math, os

L = list(range(300, 1101, 10))

# Schott UG5, internal transmittance at 1 mm (shop.schott.com, UG5 data table), 300..1100 nm
UG5_1MM = {300: .960, 310: .966, 320: .976, 330: .980, 340: .982, 350: .981, 360: .976, 370: .960, 380: .912, 390: .787,
  400: .570, 410: .360, 420: .236, 430: .178, 440: .168, 450: .178, 460: .183, 470: .166, 480: .147, 490: .126, 500: .095,
  510: .070, 520: .046, 530: .033, 540: .030, 550: .030, 560: .022, 570: .011, 580: .008, 590: .009, 600: .012, 610: .015,
  620: .017, 630: .023, 640: .044, 650: .101, 660: .227, 670: .414, 680: .595, 690: .727, 700: .799, 710: .829, 720: .832,
  730: .818, 740: .795, 750: .769, 760: .743, 770: .719, 780: .698, 790: .679, 800: .665, 810: .655, 820: .648, 830: .644,
  840: .642, 850: .644, 860: .646, 870: .648, 880: .649, 890: .652, 900: .654, 910: .661, 920: .663, 930: .669, 940: .675,
  950: .683, 960: .688, 970: .696, 980: .703, 990: .711, 1000: .716, 1010: .723, 1020: .728, 1030: .732, 1040: .734,
  1050: .734, 1060: .735, 1070: .731, 1080: .727, 1090: .719, 1100: .712}
THICK, PD = 1.5, 0.914  # ZWB3 is commonly 1.5 mm; Pd: reflection loss of the two surfaces (Schott)
T = {l: PD * UG5_1MM[l] ** THICK for l in L}  # internal transmittance scales as a power of thickness

def planck(l, K=5500.0):  # relative spectral radiance of the light
    x = l * 1e-9; return 1 / (x ** 5 * (math.exp(1.4388e-2 / (x * K)) - 1))
E = {l: planck(l) for l in L}; e0 = E[560]; E = {l: v / e0 for l, v in E.items()}

g = lambda l, c, s: math.exp(-0.5 * ((l - c) / s) ** 2)
sig = lambda l, c, s: 1 / (1 + math.exp(-(l - c) / s))
def silicon(l):  # bare silicon quantum efficiency: low in the UV, a broad peak in the red / near IR, gone by 1100 nm
    return max(0.0, min(1.0, 0.12 + 0.88 * sig(l, 410, 30))) * max(0.0, 1 - sig(l, 990, 45)) * (0.55 + 0.45 * g(l, 650, 220))
def bayer(l):  # the colour dyes: their visible bands, UV response (blue and red dyes pass some UV), and in the IR all
    # three dyes go clear (above ~800 nm the three channels see nearly the same light: why IR images come out monochrome)
    ir = sig(l, 780, 25)
    R = 0.95 * sig(l, 585, 14) * (1 - ir) + 0.30 * g(l, 370, 25) + 0.98 * ir
    G = 0.90 * g(l, 535, 38) * (1 - ir) + 0.06 * g(l, 370, 25) + 0.95 * sig(l, 820, 25)
    B = 0.92 * g(l, 460, 30) * (1 - ir) + 0.45 * g(l, 375, 25) + 0.92 * sig(l, 830, 25)
    s = silicon(l); return (R * s, G * s, B * s)
S = {l: bayer(l) for l in L}

# reflectance from RGB: smooth bands for the three primaries in the visible (they sum to 1: white reflects evenly),
# extended outside it. In the UV most paints, plastics and fabrics reflect little and follow their blue; in the near IR
# most dyes turn transparent, so a surface reflects about what its pigment base does -- tied to its red, and to its
# overall lightness (bright things stay bright, dark plastics often go grey: the 'IR glow').
def basis(l):
    if l < 400:  # UV
        return (0.03, 0.05, 0.42)
    if l > 700:  # near IR
        k = min(1.0, (l - 700) / 60)
        vis = basis(700); ir = (0.62, 0.30, 0.08)
        return tuple(v * (1 - k) + w * k for v, w in zip(vis, ir))
    r, gg, b = sig(l, 590, 18), g(l, 545, 40), 1 - sig(l, 495, 15)
    n = r + gg + b; return (r / n, gg / n, b / n)
Bs = {l: basis(l) for l in L}

# what the screen emits: narrow primaries (an OLED), nothing outside the visible
EM = {l: (g(l, 625, 11), g(l, 530, 16), g(l, 462, 11)) for l in L}

def matrix(light_x_surface):  # M[k][j]: camera channel k from input channel j
    M = [[0.0] * 3 for _ in range(3)]
    for l in L:
        sp = light_x_surface(l)
        for k in range(3):
            for j in range(3):
                M[k][j] += T[l] * S[l][k] * sp[j]
    return M
def no_filter(light_x_surface):  # the same camera without the filter, visible band only (the reference it is exposed to)
    M = [[0.0] * 3 for _ in range(3)]
    for l in L:
        if 400 <= l <= 700:
            sp = light_x_surface(l)
            for k in range(3):
                for j in range(3): M[k][j] += S[l][k] * sp[j]
    return M

scene = lambda l: tuple(E[l] * b for b in Bs[l])
screen = lambda l: EM[l]
Ms, M0 = matrix(scene), no_filter(scene)
gf = sum(sum(r) for r in Ms) / 3; g0 = sum(sum(r) for r in M0) / 3  # grey through the filter vs without it
wb = [1 / sum(Ms[k]) for k in range(3)]; wb0 = [1 / sum(M0[k]) for k in range(3)]
# white balance on grey through the filter (custom WB, as a photographer sets it): grey stays grey; the exposure that
# comes with it keeps grey at its own brightness (the filter passes only gf / g0 of the light: the camera exposes longer)
Ms = [[Ms[k][j] * wb[k] for j in range(3)] for k in range(3)]
# the screen, seen by the same camera with the same settings. Without the filter it shows white at 1 (as the grade
# expects); through it, only its share of the visible leak survives
Me, Me0 = matrix(screen), no_filter(screen)
norm0 = sum(sum(Me0[k][j] for j in range(3)) * wb0[k] for k in range(3)) / 3
Me = [[Me[k][j] * wb[k] / norm0 for j in range(3)] for k in range(3)]
rnd = lambda M: [[round(v, 4) for v in row] for row in M]
out = {"scene": rnd(Ms), "screen": rnd(Me), "light_through_filter": round(gf / g0, 4),
       "_about": "ZWB3 (Schott UG5-type, 1.5 mm) on a full-spectrum camera, 5500 K light; 3x3 on linear RGB, white-balanced on grey. Built by pipeline/zwb3.py from Schott's UG5 table."}
p = os.path.join(os.path.dirname(__file__), "..", "house_style.json")
d = json.load(open(p)); d["grade"]["ir_zwb3"] = out
open(p, "w").write(json.dumps(d, indent=2, ensure_ascii=False))
print(json.dumps(out, indent=1))
