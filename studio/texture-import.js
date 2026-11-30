// Your own textures in the browser (the web version has no Python): a port of pipeline/texture_import.py, run in a worker.
//   Material: a photo -> colour (grey, the Set paints it), normal and roughness maps, tileable, levelled like the built-ins
//   Studio:   a photo's forms -> a seamless height field the studio builds as real 3D relief
// Same steps and constants as the Python; resizing uses the browser's high-quality scaler instead of Lanczos, and the
// wide blurs are box passes (a fraction of a level from a true Gaussian). The Mac app keeps using the Python version.
const N = 1024, LUMA = [0.2126, 0.7152, 0.0722], STUDIO_TILE = 30, STUDIO_DEPTH = 0.8, HN = 512;
export const TYPES = {
  stone: { cls: 'mineral', tile: 60, rough: 0.92, metal: 0, sheen: 0, spec: 0.3, ns: 0.7, prof: 'fine', slope: 0.92 },
  wood: { cls: 'wood', tile: 25, rough: 0.72, metal: 0, sheen: 0, spec: 0.3, ns: 0.18, prof: 'flat', slope: 0.60 },
  fabric: { cls: 'fabric', tile: 25, rough: 0.95, metal: 0, sheen: 0.5, spec: 0.2, ns: 0.5, prof: 'fine', slope: 0.92 },
  weave: { cls: 'weave', tile: 12, rough: 0.8, metal: 0, sheen: 0.3, spec: 0.3, ns: 0.8, prof: 'fine', slope: 0.80 },
  leather: { cls: 'leather', tile: 35, rough: 0.68, metal: 0, sheen: 0.15, spec: 0.35, ns: 0.55, prof: 'fine', slope: 0.86 },
  paper: { cls: 'board', tile: 40, rough: 0.9, metal: 0, sheen: 0, spec: 0.25, ns: 0.25, prof: 'flat', slope: 0.66 },
  plastic: { cls: 'plastic', tile: 35, rough: 0.5, metal: 0, sheen: 0, spec: 0.5, ns: 0.4, prof: 'flat', slope: 0.74 },
  metal: { cls: 'metal', tile: 40, rough: 0.42, metal: 0.85, sheen: 0, spec: 1.0, ns: 0.8, prof: 'fine', slope: 0.80 },
  brushed: { cls: 'brushed', tile: 40, rough: 0.3, metal: 1.0, sheen: 0, spec: 1.0, ns: 0.14, prof: 'brushed', slope: 0.76 },
  fur: { cls: 'fur', tile: 20, rough: 1.0, metal: 0, sheen: 1.0, spec: 0.08, ns: 0.2, prof: 'fluff', slope: 0.78 },
};
const WEAR = { fur: ['dust'], fabric: ['dust', 'smudge'], weave: ['dust', 'smudge'], board: ['dust', 'smudge'], mineral: ['dust', 'scratch'] };
const OCT = { fine: [[1, 0.35], [3, 0.3], [8, 0.2], [24, 0.15]], flat: [[8, 0.4], [24, 0.6]], fluff: [[4, 0.2], [10, 0.4], [28, 0.4]] };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// ---------- images: a plane is { w, h, d: Float32Array } (one channel) ----------
const plane = (w, h, d = new Float32Array(w * h)) => ({ w, h, d });
const idx = (i, n, wrap) => (wrap ? ((i % n) + n) % n : (() => { while (i < 0 || i >= n) i = i < 0 ? -i - 1 : 2 * n - i - 1; return i; })());
function gauss(p, s, wrap = true, sy = s) { // scipy gaussian_filter, 'wrap' or 'reflect'; per-axis sigma (rows: sy, cols: s)
  const { w, h } = p, axis = (src, dst, sig, horiz) => {
    const n = horiz ? w : h, lines = horiz ? h : w, st = horiz ? 1 : w, ln = horiz ? w : 1;
    if (sig <= 0) { dst.set(src); return; }
    if (sig <= 3) { // the exact kernel
      const r = Math.max(1, Math.ceil(4 * sig)), k = new Float32Array(2 * r + 1); let sum = 0;
      for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-0.5 * (i / sig) ** 2); sum += k[i + r]; } for (let i = 0; i < k.length; i++) k[i] /= sum;
      const at = new Int32Array(n + 2 * r); for (let i = -r; i < n + r; i++) at[i + r] = idx(i, n, wrap);
      for (let L = 0; L < lines; L++) { const o = L * ln; for (let i = 0; i < n; i++) { let a = 0; for (let j = 0; j <= 2 * r; j++) a += k[j] * src[o + at[i + j] * st]; dst[o + i * st] = a; } }
      return;
    }
    // three boxes with the same variance (Kovesi): linear cost for wide blurs
    const wI = Math.sqrt(4 * sig * sig + 1); let wl = Math.floor(wI); if (wl % 2 === 0) wl--; const wu = wl + 2, m = Math.round((12 * sig * sig - 3 * wl * wl - 12 * wl - 9) / (-4 * wl - 4));
    let a = Float32Array.from(src), b = new Float32Array(src.length);
    for (let pass = 0; pass < 3; pass++) {
      const r = ((pass < m ? wl : wu) - 1) / 2, d = 2 * r + 1;
      for (let L = 0; L < lines; L++) { const o = L * ln; let acc = 0;
        for (let i = -r; i <= r; i++) acc += a[o + idx(i, n, wrap) * st];
        for (let i = 0; i < n; i++) { b[o + i * st] = acc / d; acc += a[o + idx(i + r + 1, n, wrap) * st] - a[o + idx(i - r, n, wrap) * st]; } }
      [a, b] = [b, a];
    }
    dst.set(a);
  };
  const t = new Float32Array(w * h), out = new Float32Array(w * h); axis(p.d, t, s, true); axis(t, out, sy, false); return plane(w, h, out);
}
function sorted(d) { return Float32Array.from(d).sort(); }
const pct = (s, q) => { const p = (q / 100) * (s.length - 1), lo = Math.floor(p), hi = Math.min(s.length - 1, lo + 1); return s[lo] + (s[hi] - s[lo]) * (p - lo); };
function norm01(p, lo = 1, hi = 99) { const s = sorted(p.d), a0 = pct(s, lo), a1 = pct(s, hi), out = new Float32Array(p.d.length);
  for (let i = 0; i < out.length; i++) out[i] = clamp((p.d[i] - a0) / Math.max(a1 - a0, 1e-9), 0, 1); return plane(p.w, p.h, out); }
function median(p, size) { // median_filter, 'wrap'
  const { w, h } = p, r = size >> 1, out = new Float32Array(w * h), buf = new Float32Array(size * size), mid = (size * size) >> 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let k = 0; for (let j = -r; j <= r; j++) { const yy = ((y + j) % h + h) % h; for (let i = -r; i <= r; i++) buf[k++] = p.d[yy * w + ((x + i) % w + w) % w]; }
    // quickselect the middle
    let lo = 0, hi = k - 1; while (lo < hi) { const pv = buf[(lo + hi) >> 1]; let a = lo, b = hi;
      while (a <= b) { while (buf[a] < pv) a++; while (buf[b] > pv) b--; if (a <= b) { const t = buf[a]; buf[a] = buf[b]; buf[b] = t; a++; b--; } }
      if (mid <= b) hi = b; else if (mid >= a) lo = a; else break; }
    out[y * w + x] = buf[mid];
  }
  return plane(w, h, out);
}
const lum = (rgb) => { const out = new Float32Array(rgb.w * rgb.h); for (let i = 0; i < out.length; i++) out[i] = rgb.d[i * 3] * LUMA[0] + rgb.d[i * 3 + 1] * LUMA[1] + rgb.d[i * 3 + 2] * LUMA[2]; return plane(rgb.w, rgb.h, out); };
const chan = (rgb, c) => { const out = new Float32Array(rgb.w * rgb.h); for (let i = 0; i < out.length; i++) out[i] = rgb.d[i * 3 + c]; return plane(rgb.w, rgb.h, out); };

// ---------- decoding: the photo, centre square, n x n, linear 0..1 floats (as the Python works on 8-bit sRGB / 255) ----------
async function decode(blob) {
  try { return await createImageBitmap(blob); }
  catch { throw new Error(/heic|heif/i.test(blob.type || '') || /\.hei[cf]$/i.test(blob.name || '') ? 'This browser can’t read HEIC photos. Use Safari, or save the photo as JPEG first.' : 'This file is not a readable image.'); }
}
function square(bmp, n) { // rgb plane (3 channels interleaved), transparent areas on mid grey as the Python does
  const s = Math.min(bmp.width, bmp.height), c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, n, n); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, n, n);
  const px = g.getImageData(0, 0, n, n).data, d = new Float32Array(n * n * 3);
  for (let i = 0; i < n * n; i++) { d[i * 3] = px[i * 4] / 255; d[i * 3 + 1] = px[i * 4 + 1] / 255; d[i * 3 + 2] = px[i * 4 + 2] / 255; }
  return { w: n, h: n, d };
}

// ---------- texture_import.py, step by step ----------
function seamScore(g) { // how much harder the wrap-around edge is than an ordinary neighbouring pair (1 = invisible)
  const { w, h, d } = g, one = (get, W, H) => { const step = new Float32Array(W - 1);
    for (let x = 0; x < W - 1; x++) { let a = 0; for (let y = 0; y < H; y++) a += Math.abs(get(y, x + 1) - get(y, x)); step[x] = a / H; }
    let e = 0; for (let y = 0; y < H; y++) e += Math.abs(get(y, 0) - get(y, W - 1)); return (e / H) / Math.max(pct(Float32Array.from(step).sort(), 75), 1e-4); };
  return Math.max(one((y, x) => d[y * w + x], w, h), one((y, x) => d[x * w + y], h, w));
}
function flattenLight(a, wrap) { // take out uneven lighting: divide by the very broad brightness
  const l = lum(a), low = gauss(l, a.w / 10, wrap); let mean = 0; for (const v of l.d) mean += v; mean /= l.d.length;
  for (let i = 0; i < l.d.length; i++) { const g = Math.pow(clamp(mean / Math.max(low.d[i], 1e-3), 0.4, 2.5), 0.9); for (let c = 0; c < 3; c++) a.d[i * 3 + c] = clamp(a.d[i * 3 + c] * g, 0, 1); }
  return a;
}
function despeckle(a, size, k, dilate) { // dust and hairs: robust outliers against a local median, replaced by it
  const med = [0, 1, 2].map((c) => median(chan(a, c), size)), n = a.w * a.h, r = new Float32Array(n);
  for (let i = 0; i < n; i++) r[i] = (a.d[i * 3] - med[0].d[i]) * LUMA[0] + (a.d[i * 3 + 1] - med[1].d[i]) * LUMA[1] + (a.d[i * 3 + 2] - med[2].d[i]) * LUMA[2];
  const mr = pct(sorted(r), 50), dev = new Float32Array(n); for (let i = 0; i < n; i++) dev[i] = Math.abs(r[i] - mr);
  const sigma = 1.4826 * pct(sorted(dev), 50) + 1e-6; let m = new Uint8Array(n), cnt = 0;
  for (let i = 0; i < n; i++) if (Math.abs(r[i]) > k * sigma) { m[i] = 1; cnt++; }
  if (cnt / n > 0.02) return a; // that many "specks" are the material itself
  for (let it = 0; it < dilate; it++) { const m2 = Uint8Array.from(m), { w, h } = a; // binary_dilation, cross structure
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (m[i]) continue; if ((x > 0 && m[i - 1]) || (x < w - 1 && m[i + 1]) || (y > 0 && m[i - w]) || (y < h - 1 && m[i + w])) m2[i] = 1; }
    m = m2; }
  const soft = gauss(plane(a.w, a.h, Float32Array.from(m)), 0.8, true);
  for (let i = 0; i < n; i++) { const s = soft.d[i]; for (let c = 0; c < 3; c++) a.d[i * 3 + c] = a.d[i * 3 + c] * (1 - s) + med[c].d[i] * s; }
  return a;
}
function cutPath(cost, W, rows, wrap) { // cheapest top-to-bottom path, at most 1 px sideways per row; wrap: it meets itself again
  const R = wrap ? rows * 3 : rows, at = (y) => cost.subarray((y % rows) * W, (y % rows) * W + W);
  const acc = new Float64Array(R * W), back = new Int8Array(R * W); acc.set(at(0), 0);
  for (let y = 1; y < R; y++) { const c = at(y); for (let x = 0; x < W; x++) {
    const p = (y - 1) * W; let best = acc[p + x], bi = 0;
    if (x > 0 && acc[p + x - 1] < best) { best = acc[p + x - 1]; bi = -1; }
    if (x < W - 1 && acc[p + x + 1] < best) { best = acc[p + x + 1]; bi = 1; }
    acc[y * W + x] = best + c[x]; back[y * W + x] = bi; } }
  let x = 0, bv = Infinity; for (let i = 0; i < W; i++) if (acc[(R - 1) * W + i] < bv) { bv = acc[(R - 1) * W + i]; x = i; }
  const path = new Int32Array(R); for (let y = R - 1; y >= 0; y--) { path[y] = x; x += back[y * W + x]; }
  return wrap ? path.subarray(rows, 2 * rows) : path;
}
function joinX(a, n, wrap, feather = 14) { // a: rgb (h x (n + o)); returns (h x n) that repeats left to right
  const { w: W, h: H } = a, o = W - n, diff = new Float32Array(H * o);
  for (let y = 0; y < H; y++) for (let x = 0; x < o; x++) { let s = 0; for (let c = 0; c < 3; c++) { const v = a.d[(y * W + x) * 3 + c] - a.d[(y * W + n + x) * 3 + c]; s += v * v; } diff[y * o + x] = s; }
  const dd = gauss(plane(o, H, diff), 2, false), m = feather + 1, cw = o - 2 * m, sub = new Float32Array(H * cw);
  for (let y = 0; y < H; y++) for (let x = 0; x < cw; x++) sub[y * cw + x] = dd.d[y * o + m + x];
  const path = cutPath(sub, cw, H, wrap), out = new Float32Array(H * n * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 3; c++) out[(y * n + x) * 3 + c] = a.d[(y * W + x) * 3 + c];
  for (let y = 0; y < H; y++) { const px = path[y] + m; for (let x = 0; x < o; x++) { const t = smooth((x - px) / (2 * feather) + 0.5);
    for (let c = 0; c < 3; c++) out[(y * n + x) * 3 + c] = a.d[(y * W + n + x) * 3 + c] * (1 - t) + a.d[(y * W + x) * 3 + c] * t; } }
  return { w: n, h: H, d: out };
}
const transpose = (a) => { const out = new Float32Array(a.d.length); for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) for (let c = 0; c < 3; c++) out[(x * a.h + y) * 3 + c] = a.d[(y * a.w + x) * 3 + c]; return { w: a.h, h: a.w, d: out }; };
const makeTile = (big, n) => transpose(joinX(transpose(joinX(big, n, false)), n, true));
function rollDiff(p) { const { w, h, d } = p, gx = new Float32Array(w * h), gy = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; gx[i] = d[y * w + (x + 1) % w] - d[y * w + (x - 1 + w) % w]; gy[i] = d[((y + 1) % h) * w + x] - d[((y - 1 + h) % h) * w + x]; }
  return [gx, gy]; }
function brushAngle(g) { const [gx, gy] = rollDiff(gauss(g, 1, true)); let a = 0, b = 0, c = 0;
  for (let i = 0; i < gx.length; i++) { a += gx[i] * gy[i]; b += gx[i] * gx[i]; c += gy[i] * gy[i]; } return 0.5 * Math.atan2(2 * a, b - c) + Math.PI / 2; }
function sampleWrap(p, x, y) { const { w, h, d } = p, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, X0 = ((x0 % w) + w) % w, X1 = (X0 + 1) % w, Y0 = ((y0 % h) + h) % h, Y1 = (Y0 + 1) % h;
  return (d[Y0 * w + X0] * (1 - fx) + d[Y0 * w + X1] * fx) * (1 - fy) + (d[Y1 * w + X0] * (1 - fx) + d[Y1 * w + X1] * fx) * fy; }
function streakBlur(g, ang, along = 40, across = 0.6) { // rotate so the streaks run along x, blur along them, rotate back
  const n = g.w, ca = Math.cos(ang), sa = Math.sin(ang), rot = plane(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x - n / 2, Y = y - n / 2; rot.d[y * n + x] = sampleWrap(g, n / 2 + X * ca - Y * sa, n / 2 + X * sa + Y * ca); }
  const bl = gauss(rot, along, true, across), out = plane(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x - n / 2, Y = y - n / 2; out.d[y * n + x] = sampleWrap(bl, n / 2 + X * ca + Y * sa, n / 2 - X * sa + Y * ca); }
  return out;
}
function relief(g, prof, ang) {
  let h;
  if (prof === 'brushed') { const b = gauss(g, 6, true), hp = plane(g.w, g.h); for (let i = 0; i < hp.d.length; i++) hp.d[i] = g.d[i] - b.d[i]; h = streakBlur(hp, ang); }
  else { const src = prof === 'fluff' ? gauss(g, 1.5, true) : g; h = plane(g.w, g.h);
    for (let [s, w] of OCT[prof]) { s /= 2; const a = gauss(src, Math.max(0.5, s * 0.5), true), b = gauss(src, s * 2, true), k = w / Math.pow(Math.max(s, 0.5), 0.25); for (let i = 0; i < h.d.length; i++) h.d[i] += k * (a.d[i] - b.d[i]); } }
  return norm01(h, 0.5, 99.5);
}
function normals(h, slope) { // OpenGL normal map whose mean tilt matches the built-ins of this type
  const [gx, gy] = rollDiff(h), n = gx.length; for (let i = 0; i < n; i++) { gx[i] /= 2; gy[i] /= 2; }
  const mag = new Float32Array(n); for (let i = 0; i < n; i++) mag[i] = Math.hypot(gx[i], gy[i]);
  let lo = 1, hi = 400, k = 1;
  for (let it = 0; it < 30; it++) { k = Math.sqrt(lo * hi); let m = 0; for (let i = 0; i < n; i++) { const v = k * mag[i]; m += v / Math.sqrt(1 + v * v); } if (m / n < slope) lo = k; else hi = k; }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const x = -gx[i] * k, y = gy[i] * k, l = Math.hypot(x, y, 1); out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = 1 / l; }
  return out;
}

// ---------- outputs ----------
async function encode(w, h, fill, type, quality) { // fill(i) -> [r, g, b] 0..1
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d'), im = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const v = fill(i); im.data[i * 4] = clamp(v[0], 0, 1) * 255 + 0.5; im.data[i * 4 + 1] = clamp(v[1], 0, 1) * 255 + 0.5; im.data[i * 4 + 2] = clamp(v[2], 0, 1) * 255 + 0.5; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); return c.convertToBlob({ type, quality });
}
async function scaled(blob, w, h, type, quality) { const b = await createImageBitmap(blob), c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, w, h); return c.convertToBlob({ type, quality }); }
const LIGHT = (() => { const v = [-0.55, 0.5, 0.67], l = Math.hypot(...v); return v.map((x) => x / l); })();
const cleanName = (s, d) => (s || '').replace(/[^\w \-']+/g, ' ').trim().slice(0, 40) || d;
const baseId = () => `u_${Math.floor(Date.now() / 1000)}_${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`;

// a Material texture (texture_import.py build + add)
async function material(bmp, kind, invert, name, sizeCm) {
  const t = TYPES[kind]; if (!t) throw new Error('Unknown material type.');
  if (Math.min(bmp.width, bmp.height) < 256) throw new Error('The photo is too small: use at least 256 px, ideally 1500 px or more.');
  const whole = square(bmp, N), tiled = seamScore(lum(whole)) < 1.35;
  let a = tiled ? flattenLight(whole, true) : flattenLight(square(bmp, N + Math.floor(N / 5)), false);
  if (t.cls !== 'weave') a = despeckle(a, 5, 5.0, 1);
  if (!tiled) a = makeTile(a, N);
  const g = lum(a), ang = t.prof === 'brushed' ? brushAngle(g) : null;
  let h = relief(g, t.prof, ang); if (invert) for (let i = 0; i < h.d.length; i++) h.d[i] = 1 - h.d[i];
  const nm = normals(h, t.slope), keep = { flat: 0.55, brushed: 0.4, fluff: 0.7, fine: 0.5 }[t.prof];
  const low = gauss(g, 24, true); let gs = plane(N, N); for (let i = 0; i < gs.d.length; i++) gs.d[i] = clamp(low.d[i] + (g.d[i] - low.d[i]) * keep, 0, 1);
  if (t.prof === 'brushed') { const a1 = gauss(gs, 2, true), a2 = streakBlur(gs, ang, 20, 0.5); for (let i = 0; i < gs.d.length; i++) gs.d[i] = clamp(a1.d[i] * 0.5 + a2.d[i] * 0.5, 0, 1); }
  { let m = 0, v = 0; for (const x of gs.d) m += x; m /= gs.d.length; for (const x of gs.d) v += (x - m) ** 2; const s = Math.sqrt(v / gs.d.length), c0 = clamp(m, 0.30, 0.74), f = Math.min(1, 0.085 / Math.max(s, 1e-4));
    for (let i = 0; i < gs.d.length; i++) gs.d[i] = clamp(c0 + (gs.d[i] - m) * f, 0, 1); }
  const kk = { metal: 0.9, brushed: 0.6, leather: 0.9, plastic: 1, wood: 0.7, board: 0.4, mineral: 0.5, fabric: 0.3, weave: 0.3, fur: 0.2 }[t.cls];
  const cav0 = gauss(h, 6, true), cav = plane(N, N); for (let i = 0; i < cav.d.length; i++) cav.d[i] = cav0.d[i] - h.d[i];
  const cn = norm01(cav), gn = norm01(gs), v = plane(N, N); for (let i = 0; i < v.d.length; i++) v.d[i] = 0.5 * cn.d[i] + 0.3 * (1 - gn.d[i]) + 0.2 * (1 - h.d[i]);
  const vn = norm01(v), rough = new Float32Array(N * N); for (let i = 0; i < rough.length; i++) rough[i] = 1 - 0.3 * kk * (1 - vn.d[i]);
  const base = baseId(), files = {};
  files.albedo = await encode(N, N, (i) => [gs.d[i], gs.d[i], gs.d[i]], 'image/jpeg', 0.92);
  files.thumb = await scaled(files.albedo, 96, 96, 'image/jpeg', 0.85);
  files.normal = await encode(N, N, (i) => [nm[i * 3] * 0.5 + 0.5, nm[i * 3 + 1] * 0.5 + 0.5, nm[i * 3 + 2] * 0.5 + 0.5], 'image/png');
  files.rough = await encode(N, N, (i) => [rough[i], rough[i], rough[i]], 'image/png');
  { const lit = await encode(640, 640, (i) => { const x = i % 640, y = (i / 640) | 0, j = y * N + x, s = gs.d[j] * (0.35 + 0.75 * Math.max(0, nm[j * 3] * LIGHT[0] + nm[j * 3 + 1] * LIGHT[1] + nm[j * 3 + 2] * LIGHT[2])); return [s, s, s]; }, 'image/png');
    files.lit = await scaled(lit, 240, 240, 'image/jpeg', 0.88); }
  const e = { id: 'tex_' + base, file: base, label: cleanName(name, 'My texture'), cls: t.cls, profile: t.prof, tile_cm: clamp(sizeCm || t.tile, 2, 400), roughness: t.rough,
    metalness: t.metal, sheen: t.sheen, specular: t.spec, normal_scale: t.ns, wear: WEAR[t.cls] || ['dust', 'scratch', 'smudge'], notile: ['stone', 'leather', 'paper', 'plastic'].includes(kind), user: true, cat: 'material' };
  if (ang !== null) e.brush_angle = Math.round(-ang * 1000) / 1000;
  return { entry: e, files, note: (tiled ? 'Already tiled' : 'Edges joined') + (Math.min(bmp.width, bmp.height) < N ? ` · small photo (${Math.min(bmp.width, bmp.height)} px), may look soft` : '') };
}

// a Studio surface (texture_import.py studio_relief + add_studio): the photo's forms as a seamless height field
async function studio(bmp, invert, name, sizeCm) {
  if (Math.min(bmp.width, bmp.height) < 256) throw new Error('The photo is too small: use at least 256 px, ideally 1500 px or more.');
  const whole = square(bmp, N), tiled = seamScore(lum(whole)) < 1.35;
  let a = tiled ? flattenLight(whole, true) : flattenLight(square(bmp, N + Math.floor(N / 5)), false);
  a = despeckle(a, 5, 5.0, 1); if (!tiled) a = makeTile(a, N);
  const g = median(lum(a), 7), h = plane(N, N);
  for (const [s1, s2, w] of [[3, 9, 0.1], [9, 28, 0.45], [28, 80, 0.45]]) { const A = gauss(g, s1, true), B = gauss(g, s2, true), b = new Float32Array(N * N); let m = 0, v = 0;
    for (let i = 0; i < b.length; i++) { b[i] = A.d[i] - B.d[i]; m += b[i]; } m /= b.length; for (const x of b) v += (x - m) ** 2; const sd = Math.sqrt(v / b.length) + 1e-6;
    for (let i = 0; i < b.length; i++) h.d[i] += w * b[i] / sd; }
  if (invert) for (let i = 0; i < h.d.length; i++) h.d[i] = -h.d[i];
  const hn = norm01(h, 0.5, 99.5); for (let i = 0; i < hn.d.length; i++) { const x = hn.d[i]; hn.d[i] = 0.5 * x + 0.5 * x * x * (3 - 2 * x); }
  const hb = gauss(hn, 1.8, true), H = new Float32Array(HN * HN);
  for (let y = 0; y < HN; y++) for (let x = 0; x < HN; x++) { const i = 2 * y * N + 2 * x; H[y * HN + x] = clamp((hb.d[i] + hb.d[i + 1] + hb.d[i + N] + hb.d[i + N + 1]) / 4, 0, 1); }
  const tile = clamp(sizeCm || STUDIO_TILE, 10, 80), z = H.map((v) => v * STUDIO_DEPTH * HN / tile), L = (() => { const v = [-0.45, 0.5, 0.74], l = Math.hypot(...v); return v.map((x) => x / l); })();
  const lit = await encode(HN, HN, (i) => { const x = i % HN, y = (i / HN) | 0, at = (yy, xx) => z[((yy + HN) % HN) * HN + (xx + HN) % HN];
    const gx = (at(y, x + 1) - at(y, x - 1)) / 2, gy = (at(y + 1, x) - at(y - 1, x)) / 2, l = Math.hypot(gx, gy, 1), s = 0.16 + 0.78 * Math.pow(Math.max(0, (-gx * L[0] + gy * L[1] + L[2]) / l), 1.2); return [s, s, s]; }, 'image/png');
  const u16 = new Uint16Array(HN * HN); for (let i = 0; i < u16.length; i++) u16[i] = Math.round(H[i] * 65535);
  const files = { height: new Blob([u16.buffer], { type: 'application/octet-stream' }), lit: await scaled(lit, 240, 240, 'image/jpeg', 0.88), thumb: await scaled(lit, 96, 96, 'image/jpeg', 0.85) };
  const base = baseId(), e = { id: 'tex_' + base, file: base, label: cleanName(name, 'My surface'), cat: 'studio', relief: true, user: true, tile_cm: tile, depth: STUDIO_DEPTH, n: HN };
  return { entry: e, files, note: tiled ? 'Already tiled' : 'Edges joined' };
}

export async function importTexture(blob, o) {
  const bmp = await decode(blob);
  return o.cat === 'studio' ? studio(bmp, o.invert, o.name, o.size) : material(bmp, o.type || 'stone', o.invert, o.name, o.size);
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async (e) => { try { self.postMessage({ ok: true, ...(await importTexture(e.data.blob, e.data.o)) }); } catch (err) { self.postMessage({ ok: false, error: String(err?.message || err) }); } };
}
