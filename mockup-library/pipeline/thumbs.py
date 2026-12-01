"""Studio surface thumbnails: a close crop of each photo texture, lit by a low raking light through its
normal map so relief reads at swatch size (the albedos are de-lit grey). -> studio/tex/photo/<name>_lit.jpg
  python thumbs.py"""
import glob, os
import numpy as np
from PIL import Image
D = os.path.join(os.path.dirname(__file__), '..', 'studio', 'tex', 'photo')
L = np.array([-0.4, 0.4, 0.82]); L /= np.linalg.norm(L)            # top-left, low (OpenGL normals: +y up)
for f in sorted(glob.glob(os.path.join(D, '*_albedo.jpg'))):
    base = f[:-len('_albedo.jpg')]
    a = np.asarray(Image.open(f).convert('L'), np.float32) / 255
    n = np.asarray(Image.open(base + '_normal.png').convert('RGB').resize(a.shape[::-1]), np.float32) / 127.5 - 1
    s = a.shape[0] // 3; a, n = a[:s, :s], n[:s, :s]                    # close crop: a third of the tile
    lit = a * (0.45 + 0.6 * np.clip((n * L).sum(-1), 0, None))
    lo, hi = np.percentile(lit, [0.5, 99.8]); lit = np.clip((lit - lo) / max(hi - lo, 1e-4), 0, 1) * 0.72 + 0.14
    Image.fromarray((lit * 255).astype(np.uint8)).resize((240, 240), Image.LANCZOS).save(base + '_lit.jpg', quality=88)
print('thumbs written')
