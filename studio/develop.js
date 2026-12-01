// Export grade in the browser (the web version has no Python): a line-for-line port of pipeline/develop.py + grade.py.
// The Mac app still develops in Python; both read the same constants (house_style.json "grade"), so an export looks the
// same either way. Two honest differences: wide blurs (bloom, diffusion) are three box passes, which match a Gaussian to
// a fraction of a level, and grain is the same kind of noise from a different random generator (a different pattern).
//
// develop(rgba, w, h, o, G) -> Uint8ClampedArray, straight-alpha RGBA, rows top-down (ready for ImageData)
//   rgba: Float32Array, linear premultiplied RGBA, rows BOTTOM-UP (WebGL readPixels order), as the server receives it
//   o: { mode: 'opaque' | 'cutout', mask (Float32Array, bottom-up, or null), peak, diff, grain, gsize, grough, dist, ca,
//        vig, ov, keep ([cx, cy, hw, hh] or null), seed, sat }
//   G: house_style.json "grade"

const LUMA = [0.2126, 0.7152, 0.0722], KEEP_FALL = 0.4;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const srgb = (x) => { x = clamp01(x); return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; };
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// ---------- blurs (scipy.ndimage.gaussian_filter: 'reflect' edges, 4 sigma) ----------
function gaussExact(src, w, h, s) { // small sigma: the exact kernel
  const r = Math.max(1, Math.ceil(4 * s)), k = new Float32Array(2 * r + 1); let sum = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-0.5 * (i / s) ** 2); sum += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const refl = (i, n) => { while (i < 0 || i >= n) i = i < 0 ? -i - 1 : 2 * n - i - 1; return i; };
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) { let a = 0; for (let i = -r; i <= r; i++) a += k[i + r] * src[o + refl(x + i, w)]; tmp[o + x] = a; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0; for (let i = -r; i <= r; i++) a += k[i + r] * tmp[refl(y + i, h) * w + x]; out[y * w + x] = a; }
  return out;
}
function boxPass(src, dst, w, h, r, horiz) { // running-sum box blur, edges clamped
  const n = horiz ? w : h, lines = horiz ? h : w, st = horiz ? 1 : w, ln = horiz ? w : 1, d = 2 * r + 1;
  for (let L = 0; L < lines; L++) {
    const o = L * ln; let acc = 0;
    for (let i = -r; i <= r; i++) acc += src[o + Math.min(n - 1, Math.max(0, i)) * st];
    for (let i = 0; i < n; i++) {
      dst[o + i * st] = acc / d;
      acc += src[o + Math.min(n - 1, i + r + 1) * st] - src[o + Math.max(0, i - r) * st];
    }
  }
}
function gauss(src, w, h, s) {
  if (s <= 3) return gaussExact(src, w, h, s);
  // three boxes whose combined variance equals sigma^2 (Kovesi): wide glows at linear cost
  const wIdeal = Math.sqrt(12 * s * s / 3 + 1); let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--; const wu = wl + 2;
  const m = Math.round((12 * s * s - 3 * wl * wl - 12 * wl - 9) / (-4 * wl - 4));
  let a = Float32Array.from(src), b = new Float32Array(w * h);
  for (let i = 0; i < 3; i++) { const r = ((i < m ? wl : wu) - 1) / 2; boxPass(a, b, w, h, r, true); boxPass(b, a, w, h, r, false); }
  return a;
}

// ---------- noise (numpy's default_rng normal, by another generator: same statistics, different pattern) ----------
function rng(seed) {
  let s = seed >>> 0 || 1, spare = null;
  const u = () => { s += 0x6d2b79f5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => { if (spare !== null) { const v = spare; spare = null; return v; }
    let a, b, q; do { a = 2 * u() - 1; b = 2 * u() - 1; q = a * a + b * b; } while (q >= 1 || q === 0);
    const f = Math.sqrt(-2 * Math.log(q) / q); spare = b * f; return a * f; };
}

// ---------- lens: radial distortion, lateral chromatic aberration, vignette (develop.py lens) ----------
function lens(img, w, h, C, dist, ca, vig, ov, keep) {
  if (!(dist || ca || vig || ov !== 1)) return img;
  const asp = w / h, out = new Float32Array(img.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = ((x + 0.5) / w - 0.5) * asp, dy = (y + 0.5) / h - 0.5, r2 = (dx * dx + dy * dy) / (0.25 * (asp * asp + 1));
    let dk = 1;
    if (keep) { const [cx, cy, hw, hh] = keep, qx = Math.max(Math.abs(dx - (cx - 0.5) * asp) - hw * asp, 0), qy = Math.max(Math.abs(dy - (0.5 - cy)) - hh, 0); dk = smooth(Math.hypot(qx, qy) / KEEP_FALL); }
    const k = dist * dk, f = dist >= 0 ? 1 + k * r2 : 1 / (1 - k * r2), o = (y * w + x) * C;
    for (let c = 0; c < C; c++) {
      const sc = f * (1 + (c === 0 ? ca * 0.006 : c === 2 ? -ca * 0.006 : 0)) / ov;
      const sx = Math.min(w - 1, Math.max(0, (dx * sc / asp + 0.5) * w - 0.5)), sy = Math.min(h - 1, Math.max(0, (dy * sc + 0.5) * h - 0.5));
      const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = sx - x0, fy = sy - y0;
      const p = (yy, xx) => img[(yy * w + xx) * C + c];
      out[o + c] = (p(y0, x0) * (1 - fx) + p(y0, x1) * fx) * (1 - fy) + (p(y1, x0) * (1 - fx) + p(y1, x1) * fx) * fy;
    }
    if (vig) { const g = Math.min(2, Math.max(0, 1 - vig * 0.55 * r2)); for (let c = 0; c < Math.min(3, C); c++) out[o + c] *= g; }
  }
  return out;
}

// ---------- grade.py ----------
function grainField(w, h, seed, size, rough, G, S0) { // (h, w, 3) grain, unit std per field
  const G0 = G.grain_size_px_at_ref / (G.ref_width_px * 0.75), sig = G0 * 0.6 * Math.pow(20, size ?? S0) * h, R = rng(seed);
  const field = (s) => { const n = new Float32Array(w * h); for (let i = 0; i < n.length; i++) n[i] = R(); const b = gauss(n, w, h, s);
    let m = 0, v = 0; for (let i = 0; i < b.length; i++) m += b[i]; m /= b.length; for (let i = 0; i < b.length; i++) v += (b[i] - m) ** 2; const sd = Math.sqrt(v / b.length) + 1e-9;
    for (let i = 0; i < b.length; i++) b[i] /= sd; return b; };
  let mono = field(sig);
  if (rough > 0) { const wt = 0.65 * rough, c = field(sig * 2.8), nrm = Math.sqrt((1 - wt) ** 2 + wt ** 2); for (let i = 0; i < mono.length; i++) mono[i] = (mono[i] * (1 - wt) + c[i] * wt) / nrm; }
  const out = new Float32Array(w * h * 3);
  for (let i = 0; i < mono.length; i++) out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = mono[i];
  if (rough > 0) { const r = field(sig), g = field(sig), b = field(sig), k = 0.45 * rough;
    for (let i = 0; i < mono.length; i++) { out[i * 3] += r[i] * k; out[i * 3 + 1] += g[i] * k; out[i * 3 + 2] += b[i] * 1.3 * k; } }
  return out;
}

function artWhite(lin, mask, n, A) { // the design's white point: its brightest A.white_percentile % (numpy percentile, linear)
  let cnt = 0; for (let i = 0; i < n; i++) if (mask[i] > 0.85) cnt++;
  if (cnt <= 64) return 1;
  const v = new Float32Array(cnt); let j = 0;
  for (let i = 0; i < n; i++) if (mask[i] > 0.85) v[j++] = Math.max(lin[i * 3], lin[i * 3 + 1], lin[i * 3 + 2]);
  v.sort(); const p = (A.white_percentile / 100) * (cnt - 1), lo = Math.floor(p), hi = Math.min(cnt - 1, lo + 1);
  return v[lo] + (v[hi] - v[lo]) * (p - lo);
}

// Camera > Infrared filter, on linear RGB: the ZWB3 filter on a full-spectrum camera, as G.ir_zwb3's 3x3 matrices
// (built from the spectra by pipeline/zwb3.py): 'scene' for reflected light, 'screen' for the design's emitted light
function irMix(lin, n, k, M) { if (!(k > 0) || !M) return lin; const out = new Float32Array(lin.length);
  for (let i = 0; i < n; i++) { const r = lin[i * 3], g = lin[i * 3 + 1], b = lin[i * 3 + 2];
    for (let c = 0; c < 3; c++) out[i * 3 + c] = lin[i * 3 + c] * (1 - k) + (M[c][0] * r + M[c][1] * g + M[c][2] * b) * k; }
  return out; }
function finish(lin, w, h, G, o, S0) { // linear RGB (w*h*3) -> graded display RGB (float, 0..1 before quantising)
  const n = w * h, A = G.art, S = G.shoulder, span = G.white_ceil - S, BF = G.black_floor, sat = o.sat ?? G.saturation;
  const shoulder = (y) => (y > S ? S + span * (1 - Math.exp(-(y - S) / span)) : y);
  const d = new Float32Array(n * 3);
  const linH = irMix(lin, n, o.ir || 0, G.ir_zwb3?.scene), linA = irMix(lin, n, o.ir || 0, G.ir_zwb3?.screen); // the house grade sees the infrared image; the design (below) keeps its own colours
  for (let i = 0; i < n * 3; i++) d[i] = srgb(linH[i] * G.exposure);
  { // bloom: the bright part of the image, blurred, added back faintly
    const th = G.bloom_threshold, hi = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) { const l = d[i * 3] * LUMA[0] + d[i * 3 + 1] * LUMA[1] + d[i * 3 + 2] * LUMA[2], k = clamp01((l - th) / (1 - th)); for (let c = 0; c < 3; c++) hi[c][i] = k * d[i * 3 + c]; }
    const sg = G.bloom_sigma_rel * w;
    for (let c = 0; c < 3; c++) { const g = gauss(hi[c], w, h, sg); for (let i = 0; i < n; i++) d[i * 3 + c] += g[i] * G.bloom_strength; }
  }
  for (let i = 0; i < n; i++) { // _tone_colour, then _split_tone
    let r = shoulder(d[i * 3]), g = shoulder(d[i * 3 + 1]), b = shoulder(d[i * 3 + 2]);
    const l0 = r * LUMA[0] + g * LUMA[1] + b * LUMA[2], l1 = BF + (1 - BF) * l0, k = Math.min(1.5, l1 / Math.max(l0, 1e-4));
    r = l1 + (r - l0) * k; g = l1 + (g - l0) * k; b = l1 + (b - l0) * k;
    const l = r * LUMA[0] + g * LUMA[1] + b * LUMA[2], ws = clamp01(1 - l / 0.25), wh = clamp01((l - 0.45) / 0.35), wm = clamp01(1 - ws - wh);
    let mx = Math.max(r, g, b); const mn = Math.min(r, g, b), cr = clamp01((mx - mn) / Math.max(mx, 1e-4) * 2.5), f = (sat + (1 - sat) * cr) * (1 + 0.35 * ws);
    r = l + (r - l) * f; g = l + (g - l) * f; b = l + (b - l) * f; mx = Math.max(r, g, b);
    const yel = clamp01((Math.min(r, g) - b) / Math.max(mx, 1e-4)) * (g >= r * 0.6 ? 1 : 0), wy = clamp01(1 - l / 0.6);
    g -= g * wy * 0.2 * yel;
    const t = [0, 1, 2].map((c) => ws * G.shadow_tint[c] + wm * G.mid_tint[c] + wh * G.high_tint[c]);
    d[i * 3] = r * (t[0] * (1 - cr) + cr); d[i * 3 + 1] = g * (t[1] * (1 - cr) + cr); d[i * 3 + 2] = b * (t[2] * (1 - cr) + cr);
  }
  let gm = null;
  if (o.mask) { let mxm = 0; for (let i = 0; i < n; i++) if (o.mask[i] > mxm) mxm = o.mask[i];
    if (mxm > 0.5) { // the design where it is visible: its own curve replaces the house grade (_art)
      const wp = artWhite(lin, o.mask, n, A), kk = Math.min(A.max_gain, Math.max(1 / A.max_gain, o.peak / Math.max(wp, 1e-5))), s = A.shoulder, K = 2, eK = 1 - Math.exp(-K);
      gm = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const m = clamp01(o.mask[i] / 0.55); gm[i] = (1 - m) + m * A.grain; if (m === 0) continue;
        const a = [srgb(linA[i * 3] * kk), srgb(linA[i * 3 + 1] * kk), srgb(linA[i * 3 + 2] * kk)] /* the design as the camera sees it (through a filter: its own light, same exposure) */, pk = Math.max(...a), mnn = Math.min(...a);
        const soft = s + (1 - s) * Math.min(1, (1 - Math.exp(-Math.max(pk - s, 0) / (1 - s) * K)) / eK);
        const w1 = smooth((mnn - 0.72) / (0.97 - 0.72)), w2 = smooth((mnn - 0.98) / (1.06 - 0.98));
        let q = a.map((v) => { const hp = pk > s ? v * soft / Math.max(pk, 1e-5) : v, pc = v > s ? s + (1 - s) * Math.min(1, (1 - Math.exp(-(v - s) / (1 - s) * K)) / eK) : v; return hp * (1 - w1) + pc * w1; });
        const qm = Math.max(...q); q = q.map((v) => v * (1 - w2) + qm * w2);
        const l0 = q[0] * LUMA[0] + q[1] * LUMA[1] + q[2] * LUMA[2], l = A.black + (1 - A.black) * l0, k2 = (l / Math.max(l0, 1e-4)) * A.saturation;
        q = q.map((v) => l + (v - l0) * k2); const om = Math.max(1, ...q);
        for (let c = 0; c < 3; c++) d[i * 3 + c] = d[i * 3 + c] * (1 - m) + (q[c] / om) * m;
      }
    } }
  if (o.grain > 0) { // grain: luma-weighted, strongest in the mids, one-sided specks near white
    const F = grainField(w, h, o.seed ?? 7, o.gsize, o.grough || 0, G, S0), xs = [0, 0.12, 0.45, 0.8, 1], ys = [G.grain_shadow, 0.9, 1.0, G.grain_highlight, 0.12];
    for (let i = 0; i < n; i++) {
      const l = d[i * 3] * LUMA[0] + d[i * 3 + 1] * LUMA[1] + d[i * 3 + 2] * LUMA[2], L = Math.min(1, Math.max(0, l));
      let j = 0; while (j < 3 && L > xs[j + 1]) j++; const resp = ys[j] + (ys[j + 1] - ys[j]) * (L - xs[j]) / (xs[j + 1] - xs[j]);
      const k = resp * (gm ? gm[i] : 1) * G.grain_std * o.grain;
      for (let c = 0; c < 3; c++) d[i * 3 + c] += F[i * 3 + c] * k;
    }
  }
  return d;
}

export function develop(rgbaBU, w, h, o, G, S0) {
  const n = w * h, flip = (src, C) => { const out = new Float32Array(n * C); for (let y = 0; y < h; y++) out.set(src.subarray((h - 1 - y) * w * C, (h - y) * w * C), y * w * C); return out; };
  let rgba = lens(flip(rgbaBU, 4), w, h, 4, o.dist || 0, o.ca || 0, o.vig || 0, o.ov ?? 1, o.keep || null);
  let mask = o.mask ? flip(o.mask, 1) : null;
  if (mask && (o.dist || o.ca || (o.ov ?? 1) !== 1)) mask = lens(mask, w, h, 1, o.dist || 0, 0, 0, o.ov ?? 1, o.keep || null);
  const lin = new Float32Array(n * 3), alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = clamp01(rgba[i * 4 + 3]); alpha[i] = a;
    for (let c = 0; c < 3; c++) lin[i * 3 + c] = o.mode === 'cutout' ? (a > 1e-4 ? rgba[i * 4 + c] / Math.max(a, 1e-4) : 0) : rgba[i * 4 + c];
  }
  rgba = null;
  const d = finish(lin, w, h, G, { ...o, mask }, S0), out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.floor(clamp01(d[i * 3 + c]) * 255 + 0.5); out[i * 4 + 3] = o.mode === 'cutout' ? Math.floor(alpha[i] * 255 + 0.5) : 255; }
  if (o.diff > 0) { // Camera > Diffusion (soft-focus filter): highlights bloom, blacks lift a touch -- on the 8-bit image, as develop.py
    const sig = 10.4 * w / 960, ch = [0, 1, 2].map((c) => { const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = out[i * 4 + c] / 255; return p; }), g = ch.map((p) => gauss(p, w, h, sig));
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = ch[c][i], gg = g[c][i]; out[i * 4 + c] = Math.floor(clamp01(v + (Math.max(v, gg) - v) * o.diff * 0.65 + gg * o.diff * 0.18) * 255 + 0.5); }
  }
  return out;
}
