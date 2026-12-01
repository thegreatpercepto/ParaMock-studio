"""Paper surface maps for the Poster object -> studio/tex/paper_{tooth,fibre}_normal.png + paper_tooth_rough.png
Tileable (periodic FFT noise), one tile = 10 cm.
  tooth  cold-press art paper: rounded bumps 1-2 mm, soft valleys (the felt's weave pressed into it)
  fibre  smooth poster paper: faint pulp clouds and short fibres, only visible in a raking light
  python paper_tex.py"""
import os
import numpy as np
from PIL import Image
D = os.path.join(os.path.dirname(__file__), '..', 'studio', 'tex'); N = 1024; rng = np.random.default_rng(11)
fy, fx = np.meshgrid(np.fft.fftfreq(N), np.fft.fftfreq(N), indexing='ij'); f = np.hypot(fx, fy) + 1e-6
def band(lo, hi, p=1.0, aniso=1.0):  # cycles per pixel; aniso > 1 stretches features along x (fibres)
    ff = np.hypot(fx / aniso, fy) + 1e-6
    w = np.fft.fft2(rng.standard_normal((N, N))) * ((ff >= lo) & (ff <= hi)) / ff ** p
    v = np.real(np.fft.ifft2(w)); return (v - v.mean()) / v.std()
def normal(h, k):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    n = np.dstack([-gx * k, gy * k, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(((n * .5 + .5) * 255 + .5).astype(np.uint8))
# cold press: bumps from a mid band, sharpened so the tops round and the valleys pinch (felt marks)
b = band(1 / 22, 1 / 7, 0.6); tooth = np.tanh(1.4 * b) + 0.25 * band(1 / 7, 1 / 3, 0.2)
tooth = tooth - 0.35 * np.maximum(0, -band(1 / 40, 1 / 14, 0.8)) ** 2
normal(tooth, 0.9).save(os.path.join(D, 'paper_tooth_normal.png'))
r = np.clip(0.86 + 0.06 * np.tanh(-tooth), 0, 1)  # valleys a touch duller, bump tops slightly burnished
Image.fromarray((r * 255 + .5).astype(np.uint8)).save(os.path.join(D, 'paper_tooth_rough.png'))
# poster stock: pulp clouds + short fibres along the machine direction
fib = 0.5 * band(1 / 60, 1 / 10, 0.9) + 0.6 * band(1 / 30, 1 / 4, 0.3, aniso=4.0) + 0.2 * band(1 / 4, 1 / 2.2, 0.0)
normal(fib, 0.35).save(os.path.join(D, 'paper_fibre_normal.png'))
print('paper maps written')
