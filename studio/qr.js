// A small QR Code encoder (ISO/IEC 18004): byte mode, error correction M, versions 1-10 (up to 213 bytes), best of the
// 8 masks by the standard penalty. Offline by design (the studio ships without a network). qrMatrix(text) -> rows of
// booleans (true = dark), no quiet zone; drawQR(canvas, text, px) paints it with a 4-module quiet zone.
// Error correction M blocks per version: [ecc codewords per block, [count, data codewords]...]
const BLOCKS = [null, [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]], [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]];
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function rsDivisor(n) { let r = new Uint8Array(n); r[n - 1] = 1; let root = 1; // product of (x - a^i), i = 0..n-1
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = mul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = mul(root, 2); }
  return r; }
function rsRemainder(data, div) { const r = new Uint8Array(div.length);
  for (const b of data) { const f = b ^ r[0]; r.copyWithin(0, 1); r[r.length - 1] = 0; for (let i = 0; i < div.length; i++) r[i] ^= mul(div[i], f); }
  return r; }
const dataCap = (v) => BLOCKS[v].slice(1).reduce((s, [c, d]) => s + c * d, 0);
const alignPos = (v) => { if (v === 1) return []; const n = Math.floor(v / 7) + 2, size = v * 4 + 17, step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6];
  for (let p = size - 7; r.length < n; p -= step) r.splice(1, 0, p); return r; };
const formatBits = (mask) => { const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); return ((d << 10) | r) ^ 0x5412; }; // ECC M = 00
const versionBits = (v) => { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); return (v << 12) | r; };

export function qrMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  let ver = 1; while (ver <= 10 && 4 + (ver < 10 ? 8 : 16) + bytes.length * 8 > dataCap(ver) * 8) ver++;
  if (ver > 10) throw new Error('QR: text too long');
  const cap = dataCap(ver) * 8, bits = [], put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  // split into blocks, add Reed-Solomon, interleave
  const [ecc, ...groups] = BLOCKS[ver], div = rsDivisor(ecc), blocks = []; let at = 0;
  for (const [c, d] of groups) for (let i = 0; i < c; i++) { const blk = data.slice(at, at + d); at += d; blocks.push([blk, rsRemainder(blk, div)]); }
  const code = [], maxD = Math.max(...blocks.map((b) => b[0].length));
  for (let i = 0; i < maxD; i++) for (const [d] of blocks) if (i < d.length) code.push(d[i]);
  for (let i = 0; i < ecc; i++) for (const [, e] of blocks) code.push(e[i]);
  // function patterns
  const N = ver * 4 + 17, m = Array.from({ length: N }, () => new Array(N).fill(false)), fn = Array.from({ length: N }, () => new Array(N).fill(false));
  const set = (x, y, dark) => { m[y][x] = dark; fn[y][x] = true; };
  for (let i = 0; i < N; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // timing
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const d = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, d !== 2 && d !== 4); } };
  finder(3, 3); finder(N - 4, 3); finder(3, N - 4);
  const ap = alignPos(ver);
  for (const ay of ap) for (const ax of ap) { if ((ax === 6 && ay === 6) || (ax === 6 && ay === N - 7) || (ax === N - 7 && ay === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
  const drawFormat = (mask) => { const f = formatBits(mask), b = (i) => ((f >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, b(i)); set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, b(i));
    for (let i = 0; i < 8; i++) set(N - 1 - i, 8, b(i)); for (let i = 8; i < 15; i++) set(8, N - 15 + i, b(i)); set(8, N - 8, true); };
  drawFormat(0); // reserve
  if (ver >= 7) { const v = versionBits(ver); for (let i = 0; i < 18; i++) { const b = ((v >>> i) & 1) === 1, a = N - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, b); set(c, a, b); } }
  // data, zigzag from the bottom right
  let bi = 0; const total = code.length * 8;
  for (let right = N - 1; right >= 1; right -= 2) { if (right === 6) right = 5;
    for (let vert = 0; vert < N; vert++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? N - 1 - vert : vert;
      if (!fn[y][x] && bi < total) { m[y][x] = ((code[bi >>> 3] >>> (7 - (bi & 7))) & 1) === 1; bi++; } } }
  // masks: keep the lowest penalty
  const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  const apply = (k) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!fn[y][x] && MASK[k](x, y)) m[y][x] = !m[y][x]; };
  const penalty = () => { let p = 0, dark = 0;
    const line = (get) => { for (let a = 0; a < N; a++) { let run = 1; for (let b = 1; b < N; b++) { if (get(a, b) === get(a, b - 1)) run++; else { if (run >= 5) p += run - 2; run = 1; } } if (run >= 5) p += run - 2;
      for (let b = 0; b + 10 < N; b++) { const s = Array.from({ length: 11 }, (_, i) => get(a, b + i)), pat = [1, 0, 1, 1, 1, 0, 1].map(Boolean);
        const at0 = pat.every((v, i) => s[i] === v) && s.slice(7).every((v) => !v), at4 = s.slice(0, 4).every((v) => !v) && pat.every((v, i) => s[4 + i] === v); if (at0 || at4) p += 40; } } };
    line((a, b) => m[a][b]); line((a, b) => m[b][a]);
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
    for (const row of m) for (const c of row) if (c) dark++;
    return p + Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N)) * 10; };
  let best = 0, bestP = Infinity;
  for (let k = 0; k < 8; k++) { apply(k); drawFormat(k); const p = penalty(); if (p < bestP) { bestP = p; best = k; } apply(k); }
  apply(best); drawFormat(best);
  return m;
}
export function drawQR(canvas, text, px) { // px: CSS pixels for the whole code incl. quiet zone; whole device pixels per module
  const m = qrMatrix(text), n = m.length + 8, dpr = devicePixelRatio || 1, mod = Math.max(1, Math.floor(px * dpr / n)), side = mod * n;
  canvas.width = canvas.height = side; canvas.style.width = canvas.style.height = side / dpr + 'px';
  const g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, side, side); g.fillStyle = '#000';
  m.forEach((row, y) => row.forEach((c, x) => { if (c) g.fillRect((x + 4) * mod, (y + 4) * mod, mod, mod); }));
}
