// Shared scene core for ParaMock (index.html) and the offline renderer (render.html).
// Everything is built from house_style.json: camera, light rig, material presets and "looks".
// Scenes render LINEAR radiance; grading happens once, in grade.py (export) or in the matching
// GLSL preview grade (GRADE_GLSL below).
//
// Material basis: the Akio hardware (matte near-black moulded plastic, micro stipple, hairline
// seams, moulded relief, one muted red). Mood: dark rooms, hard projector light, relief walls.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { listTextures, withUrls } from './usertex-store.js';

export const style = await (await fetch(new URL('../house_style.json', import.meta.url))).json();
// The Mac app runs a small local server (studio/server.py). On the web (GitHub Pages) there is none: what needs it either
// runs in the browser instead (export grade, Looks, your textures) or is left out for now (Connect device, the Lab)
export const SERVER = await fetch(new URL('/api/ping', location.href), { cache: 'no-store' }).then((r) => r.ok && r.headers.get('content-type')?.includes('json')).catch(() => false);
export const WEB = !SERVER;
const RIG = style.light_rig, MATS = style.materials;
// FINISHES dress the OBJECT only (2026-11-29, user: "it should only affect the object itself"). Every finish -- Clay
// included -- shares one house set material and one house light default, so switching finish never changes the set,
// scene, surface, backdrop or light: those belong to their own sections. A finish never touches the design's colours.
// (Clay keeps its one object-side trait: the design shown as an emboss instead of a print.)
export const LOOK_MODES = ['standard', 'clay'];
{ const STD = { set: 'akio_plastic', light: { hard: 0.55, fill: 0.5 } };
  for (const [k, v] of Object.entries(style.looks)) if (!k.startsWith('_')) style.looks[k] = { ...v, set: STD.set, light: { ...STD.light } }; }
const here = (p) => new URL(p, import.meta.url).href;

export const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]).normalize();
const loader = new THREE.TextureLoader();
const texCache = new Map(), texPending = new Set();
// a build waits for its maps: a texture cloned before its image arrived kept an empty copy (the first render of a surface
// came out without its maps until the next rebuild). app.js awaits this before every rebuild
export const texturesSettled = () => Promise.all([...texPending]);
function tex(path, rep = 1) {
  const key = path + rep;
  if (!texCache.has(key)) {
    let done; const p = new Promise((r) => { done = r; }); texPending.add(p);
    const fin = () => { texPending.delete(p); done(); };
    const t = loader.load(here(path), fin, undefined, fin);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep, rep);
    t.anisotropy = 16;
    t.colorSpace = THREE.NoColorSpace;
    texCache.set(key, t);
  }
  return texCache.get(key);
}
export const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

// ---------- materials: built only from house_style.materials ----------
// `span` = size of the surface in cm, so grain keeps its real-world scale on any object.
// `tune` (optional) overrides the preset's grain type/size/depth and gloss: the Adjust drawer.
export const GRAINS = { vdi: 'Fine', coarse: 'Grained', sand: 'Blasted', soft: 'Soft', none: 'Smooth' };
const gloss2rough = (g) => 0.95 - 0.9 * g;
export const rough2gloss = (r) => (0.95 - r) / 0.9;
export function makeMat(name, extra = {}, span = 15, tune = null) {
  const src = { ...(MATS[name].base ? MATS[MATS[name].base] : {}), ...MATS[name] };
  const o = {};
  for (const [k, v] of Object.entries(src)) {
    if (k.startsWith('_') || ['base', 'flake', 'bumpBlurPx', 'grain', 'map'].includes(k)) continue;
    o[k] = (k === 'color' || k === 'emissive' || k === 'attenuationColor') ? lin(...v) : v;
  }
  if (tune?.gloss !== undefined && tune.gloss0 !== undefined) o.roughness = Math.min(1, Math.max(0.02, (o.roughness ?? 0.5) + gloss2rough(tune.gloss) - gloss2rough(tune.gloss0))); // relative to the finish
  const m = new THREE.MeshPhysicalMaterial({ ...o, ...extra });
  const g = src.grain ? { ...src.grain } : { type: 'none', size: 5, depth: 0 };
  if (tune) Object.assign(g, Object.fromEntries(Object.entries({ type: tune.grain, size: tune.size, depth: tune.depth }).filter(([, v]) => v !== undefined)));
  if (src.flake) { // metallic flake: very fine normal noise, only visible in the sheen
    m.normalMap = tex('tex/plaster_quiet_normal.png', 40);
    m.normalScale.set(src.flake * 10, src.flake * 10);
  } else if (g.type !== 'none' && g.depth > 0) { // moulded-plastic grain at real scale
    m.normalMap = tex(`tex/grain_${g.type}.png`, Math.max(1, span / g.size));
    m.normalScale.set(g.depth, g.depth);
  }
  if (src.map === 'speckle' && !extra.map) m.map = tex('tex/speckle_albedo.png', Math.max(1, span / 14));
  return m;
}

// The finish drives the whole set: object slots, the set's plastic and its tuning.
// objectScene/backdropScene set this before building; set pieces read it via setMat().
const CTX = { set: 'akio_plastic', tune: null, item: null, surf: null, detail: 'preview' };
// shadow map size: every sample re-renders each map, so it dominates the cost of a preview sample. The jittered
// lights average the edges anyway, so the preview uses 2048 (a quarter of the pixels) and only the export 4096.
const SHR = () => (CTX.detail === 'export' ? 4096 : 2048);
// while a control is held the maps drop to 1024 (setShadowRes); the release rebuilds at the preview size
function setShadowRes(scene, n) { scene.traverse((o) => { if (o.isLight && o.castShadow && o.shadow.mapSize.x !== n) { o.shadow.mapSize.set(n, n); o.shadow.map?.dispose(); o.shadow.map = null; } }); }
function setMat(span, extra = {}, dim = 1) {
  const m = makeMat(CTX.set, extra, span, CTX.tune);
  if (dim !== 1 && MATS[CTX.set].map !== 'speckle') m.color.multiplyScalar(dim);
  m.userData.surfMat = { span, r: m.roughness, gloss: CTX.tune?.gloss ?? 0, flake: !!MATS[CTX.set].flake }; // for applyLive
  return m;
}
// defaults for the Adjust drawer, straight from a finish
export function finishDefaults(look) {
  const F = style.looks[look], m = MATS[F.set], g = m.grain || { type: 'none', size: 5, depth: 0 };
  const gl = rough2gloss(m.roughness ?? 0.6);
  return { hard: F.light.hard, fill: F.light.fill, turn: 0, height: 49, grain: g.type, size: g.size, depth: g.depth, gloss: gl, gloss0: gl };
}
// Grain and gloss belong to the SURFACE only (the set), never to the item: the item always wears its finish exactly as
// defined. `surf` = { style: 'none'|'vdi'|'coarse', grain: 0..1, gloss: 0..1 }; the defaults equal the house set plastic.
export const SURF_DEFAULT = { style: 'vdi', grain: 0.44, gloss: 0.39 };
const surfTune = (surf, set) => { const s = { ...SURF_DEFAULT, ...(surf || {}) };
  return { grain: s.style, depth: s.grain * 1.6, size: 1.5 + s.grain * 10, gloss: s.gloss, gloss0: rough2gloss(MATS[set].roughness ?? 0.6) }; };
function useFinish(look, tune, surf) {
  const F = style.looks[look], base = finishDefaults(look), T = { ...base };
  for (const k of ['hard', 'fill', 'turn', 'height']) if (tune?.[k] !== undefined) T[k] = tune[k]; // only the LIGHT is yours to tune on the finish
  CTX.set = F.set;
  CTX.item = base;                       // the item: the finish, untouched
  CTX.surf = { ...SURF_DEFAULT, ...(surf || {}) };
  CTX.tune = surfTune(surf, F.set);      // the set (setMat): the Surface controls
  return T;
}

// ---------- camera: long lens, no distortion ----------
export function makeCamera(focal, az, el, target, dist, aspect, ortho = false) {
  const vfov = THREE.MathUtils.radToDeg(2 * Math.atan(12 / focal)); // 36x24 sensor
  let cam;
  if (ortho) { // isometric-style: same framing at the subject as the lens would give, but parallel lines stay parallel
    const hh = dist * Math.tan(THREE.MathUtils.degToRad(vfov / 2));
    cam = new THREE.OrthographicCamera(-hh * aspect, hh * aspect, hh, -hh, dist * 0.02, dist * 20);
  } else cam = new THREE.PerspectiveCamera(vfov, aspect, dist * 0.2, dist * 20);
  const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
  cam.position.copy(target).add(new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(dist));
  if (el > 89) cam.up.set(0, 0, -1);
  cam.lookAt(target);
  return cam;
}
// depth of field for an accumulated render: a THIN LENS. Each sample moves the camera to a point on the lens opening
// (a disc of radius focal / 2N, square to the view, no rotation) and shifts the image window so that the whole plane
// of focus -- every point at the subject's depth, not only its centre -- lands on the same pixel in every sample.
// Anything nearer or farther than that plane then spreads into a disc whose size follows the real circle of
// confusion: c = A * f/(s-f) * |z - s| / z  (A = opening, s = focus distance, z = the point's distance). It grows
// fast in front of the plane and levels off behind it, as a real lens does. Scene units are centimetres (36x24 sensor).
export const F_STOPS = [22, 20, 18, 16, 14, 13, 11, 10, 9, 8, 7.1, 6.3, 5.6, 5, 4.5, 4, 3.5, 3.2, 2.8, 2.5, 2.2, 2, 1.8, 1.6, 1.4, 1.2, 1]; // third stops, f/22 .. f/1.4, then the fast primes' f/1.2 and f/1.0
// slider in 1/25 ticks: 0 = off (pinhole), 0.04 = f/22 ... 1.00 = f/1.4 (unchanged, so saved work keeps its stop), then 1.04 = f/1.2, 1.08 = f/1.0
export const apertureF = (a) => (a > 0 ? F_STOPS[Math.min(F_STOPS.length - 1, Math.max(0, Math.round(a * 25) - 1))] : 0);
export const apertureOf = (N) => { let best = 0; F_STOPS.forEach((f, i) => { if (Math.abs(Math.log(f / N)) < Math.abs(Math.log(F_STOPS[best] / N))) best = i; }); return (best + 1) / 25; }; // nearest stop
function thinLens(cam, focus, aperture, focal) { // cam must be at its home pose here
  const N = apertureF(aperture);
  if (!N || !cam.isPerspectiveCamera) return null;
  const R = focal / (2 * N) / 10; // opening radius, mm -> cm
  const home = cam.position.clone(), q = cam.quaternion.clone();
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const d = focus.clone().sub(home).dot(fwd); // focus distance along the view axis: a plane, not a point
  const hD = 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / cam.zoom, wD = hD * cam.aspect; // frame size at that plane
  const lens = (u, v) => {
    const r = Math.sqrt(u) * R, t = v * Math.PI * 2, ox = r * Math.cos(t), oy = r * Math.sin(t); // uniform over the disc
    cam.position.copy(home).addScaledVector(right, ox).addScaledVector(up, oy);
    cam.userData.lensShift = [-ox / wD, oy / hD]; // image-window shift (fraction of the frame) that pins the focus plane
  };
  lens.home = () => { cam.position.copy(home); cam.userData.lensShift = null; };
  lens.fNumber = N; lens.focusDist = d; lens.R = R; lens.hD = hD; lens.homePos = home; // for the depth-of-field fill (dofFill): the same lens, per pixel
  return lens;
}
// rig directions are camera-relative (x right, y up, z toward camera): the light stays at
// the top-right of the FRAME whatever the angle, like a turntable studio
const rigDir = (d, az) => v3(d).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(az));
// the key with the Adjust drawer applied: turn = degrees around the subject, height = elevation
function keyDir(az, T) {
  const d = v3(RIG.key.direction), yaw = Math.atan2(d.x, d.z) + THREE.MathUtils.degToRad(T.turn || 0), e = THREE.MathUtils.degToRad(T.height ?? 49);
  return rigDir([Math.sin(yaw) * Math.cos(e), Math.sin(e), Math.cos(yaw) * Math.cos(e)], az);
}
// a set light that is not the key (a projector spot) follows the Light pad too: its direction (or offset from the
// subject) turns around the vertical by the pad's angle and rises / falls by its height (49 = as designed)
function tuneDir(v, T) {
  const len = v.length(); if (!len) return v.clone();
  const yaw = Math.atan2(v.x, v.z) + THREE.MathUtils.degToRad(T.turn || 0);
  const e = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(v.y / len, -1, 1)) + THREE.MathUtils.degToRad((T.height ?? 49) - 49), THREE.MathUtils.degToRad(4), THREE.MathUtils.degToRad(88));
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(e), Math.sin(e), Math.cos(yaw) * Math.cos(e)).multiplyScalar(len);
}
const sourceRadius = (hard) => 0.004 + 0.2 * Math.pow(1 - hard, 1.6); // angular radius of the key (rad)
const fillLevel = (fill) => 0.3 + 1.4 * fill;                         // environment (bounce) intensity

function jitterDir(light, dir, radius, u, v, dist) {
  // uniform disc sample around the light direction = area light of angular radius
  const t = new THREE.Vector3(1, 0, 0).cross(dir).normalize(), b = dir.clone().cross(t);
  const r = radius * Math.sqrt(u), a = 2 * Math.PI * v;
  const d = dir.clone().addScaledVector(t, r * Math.cos(a)).addScaledVector(b, r * Math.sin(a)).normalize();
  light.position.copy(light.target.position).addScaledVector(d, dist);
}

// ---------- studio environment: room + softbox + rim strip (house rig) ----------
const envCache = new Map(), rtOf = new WeakMap(), pmremOf = new WeakMap();
// bounce colour of a tinted surface: its hue at the room's own fill level (luminance-normalised, so a dark pick still
// colours the bounce), mixed in by `k` (inter-reflection: walls and set light the shadows with their colour)
function bounce(hex, k) {
  if (!hex || hex.toLowerCase() === '#ffffff') return new THREE.Color(1, 1, 1);
  const t = new THREE.Color(hex), l = Math.max(0.2126 * t.r + 0.7152 * t.g + 0.0722 * t.b, 1e-3);
  const n = new THREE.Color(Math.min(3, t.r / l), Math.min(3, t.g / l), Math.min(3, t.b / l));
  return new THREE.Color(1, 1, 1).lerp(n, k);
}
function studioEnv(renderer, az, T, strips = false, tints = {}) { // strips: the product reflectors (strips, overhead softbox, horizon card), for the ITEM's envMap
  const key = [az, T.turn, T.height, Math.round(T.hard * 20), strips, tints.bg, tints.set].join('|');
  if (envCache.has(key)) { const t = envCache.get(key); envCache.delete(key); envCache.set(key, t); return t; } // LRU: what is in use stays
  const env = new THREE.Scene(), room = lin(0.068, 0.068, 0.068);
  // room bounce = fill. Faces: +x -x +y -y +z -z. Walls take the background colour, the floor-ward face the set's
  // colour (light coming up off the set), the ceiling stays neutral.
  // the set's own bounce carries the colour strongly; what the ITEM reflects (strips env) keeps only a ~3% hint, so
  // mirror finishes (foil, chrome, glass) stay neutral grey instead of turning the scene's colour
  const kc = strips ? 0.03 : 1, wall = room.clone().multiply(bounce(tints.bg, 0.8 * kc)), floor = room.clone().multiply(bounce(tints.set || tints.bg, 0.7 * kc));
  const face = (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide });
  env.add(new THREE.Mesh(new THREE.BoxGeometry(200, 200, 200), [face(wall), face(wall), face(room), face(floor), face(wall), face(wall)]));
  const panel = (dir, w, h, radiance) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: lin(radiance, radiance, radiance * 1.02), side: THREE.DoubleSide }));
    m.position.copy(dir).multiplyScalar(80);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  // the reflected softbox matches the shadow: hard light = small, bright source
  const size = 25 + 85 * Math.pow(1 - T.hard, 1.2), radiance = 2.0 * (70 / size) ** 2 * 0.9;
  panel(keyDir(az, T), size, size, Math.min(radiance, 30));
  panel(rigDir(RIG.rim.direction, az), 12, 90, 1.6);
  // product strips: tall, narrow, either side and a touch forward, plus a soft overhead. They only matter in
  // reflection: they draw the bright lines along frame bevels, lens rings and glass that define a dark phone.
  if (strips) {
  panel(rigDir([-0.88, 0.22, 0.42], az), 10, 95, 4.2);
  panel(rigDir([0.92, 0.3, 0.25], az), 10, 95, 3.0);
  panel(rigDir([0.45, 1, -0.4], az), 40, 24, 0.9); // off-axis: a straight-down view must not see it in the screen
  }
  if (strips) { panel(rigDir([0.1, 1, -0.25], az), 110, 60, 0.9); panel(rigDir([-0.2, 0.05, -1], az), 160, 16, 0.45); } // overhead softbox + low horizon card: what gives chrome and glass their bands
  // one generator per renderer (each new one kept its own blur targets and shaders alive: a GPU leak per light change)
  let gen = pmremOf.get(renderer); if (!gen) { gen = new THREE.PMREMGenerator(renderer); pmremOf.set(renderer, gen); }
  const rt = gen.fromScene(env, 0, 1, 400), t = rt.texture;
  env.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) m.dispose(); });
  t.userData.shared = true; // owned by the cache: scene disposal must leave it alone
  envCache.set(key, t); rtOf.set(t, rt);
  if (envCache.size > 16) { const [k0, t0] = envCache.entries().next().value; envCache.delete(k0); rtOf.get(t0)?.dispose(); } // bounded: live light drags create many
  return t;
}

// ---------- canvas helpers ----------
function rrShape(w, h, r) {
  // a radius within 0.5 mm of half the side snaps to exactly half (a true stadium); a near-zero straight between two
  // arcs made a sliver segment whose side normals broke and showed as a ridge along an extruded edge
  const half = Math.min(w, h) / 2; r = Math.min(r, half); if (half - r < 0.05) r = half;
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2, line = (px, py) => { const c = s.currentPoint; if (Math.hypot(px - c.x, py - c.y) > 1e-4) s.lineTo(px, py); };
  s.moveTo(x + r, y);
  line(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  line(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  line(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  line(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// height texture from a canvas: `invert` = dark marks rise (artwork emboss); else white = high
function heightTexture(canvas, blurPx, invert = false) {
  const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
  const g = c.getContext('2d');
  g.filter = `grayscale(1) ${invert ? 'invert(1)' : ''} blur(${blurPx}px)`; g.drawImage(canvas, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16;
  return t;
}
const artTexture = (canvas) => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t; };

// neutral, unbranded placeholder artwork; replaced by the user's image
function drawPlaceholder(g, x, y, w, h, kind) {
  const u = Math.min(w, h * 0.5) / 100;
  g.fillStyle = '#d7d9d8'; g.fillRect(x, y, w, h);
  g.fillStyle = '#1b1c1b';
  g.font = `600 ${3.2 * u}px Helvetica Neue, Arial`; g.fillText('STUDIO', x + 7 * u, y + 12 * u);
  g.font = `${3 * u}px ui-monospace, Menlo`; g.fillText('01', x + w - 14 * u, y + 12 * u);
  g.fillRect(x + 7 * u, y + 16 * u, w - 14 * u, 0.25 * u);
  g.font = `300 ${11 * u}px Helvetica Neue, Arial`;
  ['Form', 'follows', 'light.'].forEach((s, i) => g.fillText(s, x + 6 * u, y + (34 + i * 12) * u));
  const cy = y + h * 0.62, r = Math.min(w, h) * 0.17;
  g.fillStyle = '#1b1c1b'; g.beginPath(); g.arc(x + w * 0.62, cy, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#9b2b26'; g.beginPath(); g.arc(x + w * 0.62 + r * 1.05, cy - r * 0.9, r * 0.22, 0, Math.PI * 2); g.fill(); // the one accent
  g.fillStyle = '#5a5d5a'; g.font = `${2.6 * u}px ui-monospace, Menlo`;
  g.fillText({ phone: 'Place your screen.', print: 'Place your artwork.' }[kind] || 'Place your label.', x + 7 * u, y + h - 8 * u);
}

function artCanvas(wCm, hCm, image, kind, pxPerCm = 190) {
  const c = document.createElement('canvas');
  c.width = Math.round(wCm * pxPerCm); c.height = Math.round(hCm * pxPerCm);
  const g = c.getContext('2d');
  if (image) { // cover-fit
    const s = Math.max(c.width / image.width, c.height / image.height);
    g.drawImage(image, (c.width - image.width * s) / 2, (c.height - image.height * s) / 2, image.width * s, image.height * s);
  } else drawPlaceholder(g, 0, 0, c.width, c.height, kind);
  return c;
}

function screenCanvas(sw, sh, R, image) {
  const px = 1400, c = document.createElement('canvas');
  c.width = px; c.height = Math.round(px * sh / sw);
  const g = c.getContext('2d'), k = px / sw; // px per cm
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  const bz = 0.17 * k, dw = c.width - 2 * bz, dh = c.height - 2 * bz;
  g.save(); g.beginPath(); g.roundRect(bz, bz, dw, dh, (R - 0.17) * k); g.clip();
  g.drawImage(artCanvas(dw / k, dh / k, image, 'phone', k), bz, bz, dw, dh);
  g.restore();
  g.fillStyle = '#000'; g.beginPath(); // dynamic-island style pill
  g.roundRect(c.width / 2 - 1.0 * k, bz + 0.12 * k, 2.0 * k, 0.36 * k, 0.18 * k); g.fill();
  return c;
}

const isRelief = (slot) => slot === 'clay_emboss';
function reliefMat(slot, canvas, extra = {}) {
  const m = makeMat(slot, { bumpMap: heightTexture(canvas, MATS[slot].bumpBlurPx, true), ...extra }); m.userData.relief = true; return m; // clay: lit like the body, never stripped as a screen
}
// artwork surface material for a look: printed (or emissive for screens), or embossed in clay
// the design: graded by its own curve (grade.art), and COLOUR-LOCKED in the shader. Whatever the lights, reflections
// or bounce do, the lit result is re-expressed as the design's own colour scaled by the lit luminance: hue and
// saturation are the artwork's exactly, only brightness (highlight / shade) follows the scene. Never relax this.
const ART_LOCK = `{ vec3 base = diffuseColor.rgb + totalEmissiveRadiance; float lb = dot(base, vec3(.2126, .7152, .0722));
  float lo = dot(outgoingLight, vec3(.2126, .7152, .0722));
  if (lb > 1e-4) outgoingLight = base * (lo / lb); else outgoingLight = vec3(lo); }
#include <opaque_fragment>`;
const asArt = (m) => {
  m.userData.art = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', ART_LOCK); };
  const key = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => 'artlock|' + key();
  return m;
};
function artMaterial(slot, canvas, emissive = false) {
  if (isRelief(slot)) return reliefMat(slot, canvas); // clay / glass: no printed design, only its relief
  if (emissive) return asArt(makeMat(slot, { emissive: new THREE.Color(1, 1, 1), emissiveMap: artTexture(canvas) }));
  return asArt(makeMat(slot, { map: artTexture(canvas) }));
}

// ---------- printed artwork ----------
// Every object carries the same artwork: the user's image (cover-fit) or a neutral layout per kind.
function printCanvas(kind, wCm, hCm, image, paperHex = '#e9eae7') {
  const k = Math.min(kind === 'card' ? 160 : 70, 4096 / Math.max(wCm, hCm));
  const c = document.createElement('canvas');
  c.width = Math.max(8, Math.round(wCm * k)); c.height = Math.max(8, Math.round(hCm * k));
  const g = c.getContext('2d'), W = c.width, H = c.height, u = Math.min(W, H) / 100;
  const ink = '#1b1c1b', paper = paperHex;
  const cover = (x, y, w, h) => {
    if (image) { const s = Math.max(w / image.width, h / image.height); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.drawImage(image, x + (w - image.width * s) / 2, y + (h - image.height * s) / 2, image.width * s, image.height * s); g.restore(); }
    else drawPlaceholder(g, x, y, w, h, 'print');
  };
  const lines = (x, y, w, n, gap) => { g.fillStyle = '#9a9c99'; for (let i = 0; i < n; i++) g.fillRect(x, y + i * gap, w * (i % 5 === 4 ? 0.6 : 1), gap * 0.32); };
  if (kind === 'ink') { // print straight onto glass: no paper, just ink
    if (image) { const s = Math.min(W / image.width, H / image.height); g.drawImage(image, (W - image.width * s) / 2, (H - image.height * s) / 2, image.width * s, image.height * s); return c; }
    g.fillStyle = '#1e1b19'; g.textAlign = 'center';
    g.font = `500 ${H * 0.42}px Helvetica Neue, Arial`; g.fillText('Studio', W / 2, H * 0.55);
    g.font = `${H * 0.09}px Helvetica Neue, Arial`; g.fillText('cream jar      50 ml      form follows light', W / 2, H * 0.82);
    return c;
  }
  g.fillStyle = paper; g.fillRect(0, 0, W, H);
  if (kind === 'spread') { // left page: the artwork; right page: an editorial column
    cover(0, 0, W / 2, H);
    g.fillStyle = ink; g.font = `300 ${7 * u}px Helvetica Neue, Arial`; g.fillText('Form', W / 2 + 8 * u, 18 * u); g.fillText('follows light.', W / 2 + 8 * u, 26 * u);
    lines(W / 2 + 8 * u, 38 * u, W / 2 - 16 * u, 22, 2.6 * u);
    g.fillStyle = '#b9bbb8'; g.fillRect(W / 2 - 1, 0, 2, H);
    return c;
  }
  if (image) { cover(0, 0, W, H); return c; } // the user's artwork is the face of every other object
  if (kind === 'letter') {
    g.fillStyle = ink; g.font = `600 ${3.4 * u}px Helvetica Neue, Arial`; g.fillText('STUDIO', 8 * u, 12 * u);
    g.fillRect(8 * u, 16 * u, W - 16 * u, 0.2 * u); lines(8 * u, 34 * u, W - 16 * u, 26, 3 * u);
  } else if (kind === 'card') {
    g.fillStyle = ink; g.font = `600 ${11 * u}px Helvetica Neue, Arial`; g.fillText('STUDIO', 9 * u, 24 * u);
    g.font = `${6 * u}px ui-monospace, Menlo`; g.fillStyle = '#6b6d6a'; g.fillText('Form follows light.', 9 * u, H - 12 * u);
    g.fillStyle = ink; g.fillRect(9 * u, 32 * u, 30 * u, 0.6 * u);
  } else if (kind === 'web') { // a website frame: nav, hero, image, cards
    g.fillStyle = '#f2f3f1'; g.fillRect(0, 0, W, H);
    g.fillStyle = ink; g.font = `600 ${3 * u}px Helvetica Neue, Arial`; g.fillText('STUDIO', 4 * u, 6 * u);
    g.font = `${2.2 * u}px Helvetica Neue, Arial`; ['Work', 'About', 'Contact'].forEach((s, i) => g.fillText(s, W - (34 - i * 10) * u, 6 * u));
    g.font = `300 ${9 * u}px Helvetica Neue, Arial`; g.fillText('Form follows light.', 4 * u, 22 * u);
    cover(W * 0.52, 12 * u, W * 0.44, H * 0.48);
    for (let i = 0; i < 3; i++) { g.fillStyle = ['#d5d7d4', '#1b1c1b', '#c6c8c5'][i]; g.fillRect(4 * u + i * (W - 8 * u) / 3, H * 0.68, (W - 8 * u) / 3 - 2 * u, H * 0.26); }
  } else if (kind === 'wrap') { // label running around a cylinder: centred panel, quiet sides
    g.fillStyle = '#d7d9d8'; g.fillRect(0, 0, W, H); drawPlaceholder(g, W * 0.3, 0, W * 0.4, H, 'label');
  } else cover(0, 0, W, H); // face, cover, poster, banner, mag
  if (kind === 'mag') { g.fillStyle = ink; g.font = `700 ${16 * u}px Helvetica Neue, Arial`; g.fillText('STUDIO', 5 * u, 18 * u); }
  return c;
}

// printed faces take the ARTWORK's colour and the FINISH's surface response (gloss, metal, grain)
function faceMat(L, canvas, extra = {}) {
  if (isRelief(L.label)) return reliefMat(L.label, canvas, extra);
  const F = MATS[L.frame];
  // print is ink: it takes the finish's gloss, never its metalness (a label on a metal body turned into a mirror strip),
  // and it is opaque even on crystal. A FOIL finish (Satin gold) is the exception: the design is struck in metal, in its
  // own colours (a gold design becomes satin gold, its dark areas dark polished metal), with the finish's grain.
  const foil = !!L.foil;
  return asArt(makeMat(L.frame, { map: artTexture(canvas), color: new THREE.Color(1, 1, 1), metalness: foil ? F.metalness ?? 1 : Math.min(0.08, F.metalness || 0),
    roughness: foil ? F.roughness ?? 0.3 : Math.max(0.2, F.roughness ?? 0.5), anisotropy: 0, transmission: 0, dispersion: 0, iridescence: 0, ...extra }, 20, L.plastic ? CTX.item : null));
}
const paperFace = (L, canvas) => (isRelief(L.label) || L.foil ? faceMat(L, canvas) : asArt(makeMat('paper', { map: artTexture(canvas), color: new THREE.Color(1, 1, 1) })));
const frameMat = (L, span = 15) => makeMat(L.frame, {}, span, L.plastic ? CTX.item : null);
// extruded bodies: group 0 = flat faces, group 1 = sides + bevel. The bevel's UVs are stretched to near-degenerate, so a
// grain normal map there turns into single-pixel specular sparkle along every edge: the sides get the same material
// without the normal map (the grain is invisible at that curvature anyway)
const withSides = (m) => { if (!m.normalMap) return m; const s = m.clone(); s.normalMap = null; return [m, s]; };
const partMat = (L) => { const m = makeMat(L.keys); m.roughness *= 0.85; return m; };

// ---------- objects ----------
// Flat objects are built "front = +z", z in [0, t], centred in x/y; `native` objects (lathed jars,
// the roll-up banner) are built upright on y = 0 with their front toward +z.
export const OBJECTS = {
  phone: 'iPhone 18 Pro', duo: 'iPhone Duo', panel: 'Virtual panel', sheet: 'Poster',
  box: 'Box', mailer: 'Mailer box', jar: 'Jar', cream_jar: 'Cream jar',
  poster: 'Picture frame', card: 'Business card',
};
export const ACTIVE_OBJECTS = new Set(Object.keys(OBJECTS)); // everything selectable (lock list kept for future focus passes)
export const OBJECT_GROUPS = { main: ['phone', 'panel', 'sheet'], devices: ['duo'], packaging: ['box', 'mailer', 'jar', 'cream_jar'], print: ['poster', 'card'] }; // main shows in the rail; the rest sit behind Show more (beta)

// ---------- devices: built to published specs (cm). Apple does not publish button/port positions;
// those follow the established Pro layout and are approximate (marked ~). ----------
// iPhone 18 Pro: 150.0 x 71.9 x 8.75 mm, 6.3" 2622 x 1206 px @ 460 ppi (support.apple.com/148590)
// Dynamic Island ~13.5 mm wide on 18 Pro (reported), 37 pt tall, 11 pt below the display top.
export const DEVICES = {
  phone: { name: 'iPhone 18 Pro', W: 7.19, H: 15.0, T: 0.875, R: 1.08, px: [1206, 2622], ppi: 460, island_pt: [126, 37.33], island_top_pt: 11 },
  // iPhone Duo: open 117.8 x 164.6 x 5.2 mm, folded 117.8 x 84.1 x 11.3 mm; inner 7.6" / outer 5.4", both 1.41:1;
  // Dynamic Island sits vertically on the side of both displays (apple.com/newsroom, Sep 2026)
  duo: { name: 'iPhone Duo', W: 11.78, H: 16.46, Tf: 1.13, To: 0.52, R: 0.95, inner_in: 7.6, outer_in: 5.4, aspect: 1.41,
    innerPx: [1878, 2670], outerPx: [2034, 1398] },
};
const PT_MM = 25.4 / 460 * 3; // 1 pt on a 460 ppi @3x panel, in mm (≈0.1657)

// screen artwork at the panel's own pixel grid: active area, rounded display corners, island
function deviceScreen(glassW, glassH, dispW, dispH, dispR, image, island) {
  const k = 180 / 1; // px per cm (1.8 px/mm ~ crisp at mockup distances)
  const c = document.createElement('canvas'); c.width = Math.round(glassW * k); c.height = Math.round(glassH * k);
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  const x0 = (glassW - dispW) / 2 * k, y0 = (glassH - dispH) / 2 * k, dw = dispW * k, dh = dispH * k;
  g.save(); g.beginPath(); g.roundRect(x0, y0, dw, dh, dispR * k); g.clip();
  g.drawImage(artCanvas(dispW, dispH, image, 'phone', k), x0, y0, dw, dh);
  g.restore();
  if (island) { // [cx, cy, w, h] in cm, relative to the display's top-left
    const [cx, cy, iw, ih] = island; g.fillStyle = '#000'; g.beginPath();
    g.roundRect(x0 + (cx - iw / 2) * k, y0 + (cy - ih / 2) * k, iw * k, ih * k, Math.min(iw, ih) / 2 * k); g.fill();
  }
  return c;
}
function screenMesh(L, glassW, glassH, glassR, canvas, z) {
  const sg = new THREE.ShapeGeometry(rrShape(glassW, glassH, glassR), 64), uv = sg.attributes.uv, pos = sg.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / glassW + 0.5, pos.getY(i) / glassH + 0.5);
  sg.translate(0, 0, z);
  const m = new THREE.Mesh(sg, artMaterial(L.screen, canvas, true)); m.userData.noShadow = true; m.userData.screen = true; return m;
}
const lensGlass = () => new THREE.MeshPhysicalMaterial({ color: 0x030405, roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 });
function lens(grp, x, y, z, d, L) { // raised metal ring with a polished chamfer, sapphire, visible inner element, protruding along -z (back)
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, 0.16, 64), partMat(L)); ring.rotation.x = Math.PI / 2; ring.position.set(x, y, z - 0.08); grp.add(ring);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(d * 0.455, 0.035, 12, 72), new THREE.MeshPhysicalMaterial({ color: 0x9a9da2, metalness: 1, roughness: 0.18 }));
  lip.position.set(x, y, z - 0.16); grp.add(lip);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.42, d * 0.42, 0.02, 64), lensGlass()); glass.rotation.x = Math.PI / 2; glass.position.set(x, y, z - 0.165); grp.add(glass);
  const barrel = new THREE.Mesh(new THREE.TorusGeometry(d * 0.27, 0.025, 8, 64), new THREE.MeshPhysicalMaterial({ color: 0x2a2d33, metalness: 0.8, roughness: 0.35 }));
  barrel.position.set(x, y, z - 0.172); grp.add(barrel);
  const el = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.19, d * 0.19, 0.01, 48), new THREE.MeshPhysicalMaterial({ color: 0x1a2030, roughness: 0.1, metalness: 0.6, iridescence: 0.8, iridescenceIOR: 1.8, clearcoat: 1 }));
  el.rotation.x = Math.PI / 2; el.position.set(x, y, z - 0.176); grp.add(el);
}
// side buttons: stadium-shaped (fully round ends), ~2.6 mm across the frame, standing 0.6 mm proud with a soft edge.
// flush = Camera Control (sapphire, level with the frame). Positions measured from the top edge.
const sideKey = (grp, m, x, yTop, len, H, T, flush = false) => {
  let b;
  if (flush) { b = new THREE.Mesh(new RoundedBoxGeometry(0.03, len, 0.3, 4, 0.012), m); b.position.set(x, H / 2 - yTop - len / 2, T / 2); }
  else {
    const w = 0.26, g = new THREE.ExtrudeGeometry(rrShape(w, len, w / 2 - 0.001), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 6, curveSegments: 24 });
    g.rotateY(x < 0 ? -Math.PI / 2 : Math.PI / 2); b = new THREE.Mesh(g, m);
    b.position.set(x + Math.sign(x) * -0.008, H / 2 - yTop - len / 2, T / 2);
    // the fine dark gap round the key (~0.25 mm), flush with the frame: it is what makes a key read as a separate part
    const seam = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(w + 0.09, len + 0.09, (w + 0.09) / 2 - 0.001), 24), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9 }));
    seam.rotation.y = x < 0 ? -Math.PI / 2 : Math.PI / 2; seam.position.set(x + Math.sign(x) * 0.0015, H / 2 - yTop - len / 2, T / 2); grp.add(seam);
  }
  grp.add(b); return b;
};

function buildPhone(L, image) {
  const D = DEVICES.phone, { W, H, T, R } = D, b = 0.12, grp = new THREE.Group();
  const fm = frameMat(L), km = partMat(L), hole = makeMat(L.ports);
  const body = new THREE.ExtrudeGeometry(rrShape(W - 2 * b, H - 2 * b, R - b), { depth: T - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 12, curveSegments: 72 });
  body.translate(0, 0, b); grp.add(new THREE.Mesh(body, withSides(fm)));
  // display: active area from the pixel grid. Its corner is CONCENTRIC with the cover glass (glass radius minus the
  // border), so the black border keeps one width all the way round the corner. Dynamic Island 126 x 37.33 pt, 11 pt down.
  const dispW = D.px[0] / D.ppi * 2.54, dispH = D.px[1] / D.ppi * 2.54;
  const gW = W - 0.09, gH = H - 0.09, gR = R - 0.045, dispR = gR - (gW - dispW) / 2;
  const iw = D.island_pt[0] * PT_MM / 10, ih = D.island_pt[1] * PT_MM / 10, iy = (D.island_top_pt * PT_MM) / 10 + ih / 2;
  grp.add(screenMesh(L, gW, gH, gR, deviceScreen(gW, gH, dispW, dispH, dispR, image, [dispW / 2, iy, iw, ih]), T + 0.003));
  { // the island as its own true-black mesh: not graded as artwork, no reflections greying it
    const im = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(iw, ih, ih / 2 - 0.0005), 32), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    im.position.set(0, dispH / 2 - iy, T + 0.0045); im.userData.noShadow = true; grp.add(im);
  }
  // back: camera plateau across the top (~34 mm tall, full width), triple camera, flash + LiDAR (~)
  { // plateau follows the body's top corners (R), small radius at its lower edge; raised 1.1 mm with a soft bevel
    const pw = W - 0.34, ph = 3.5, pr = R - 0.17, br = 0.35, s = new THREE.Shape(), x0 = -pw / 2, y1 = H / 2 - 0.17, y0 = y1 - ph;
    s.moveTo(x0 + br, y0); s.lineTo(-x0 - br, y0); s.quadraticCurveTo(-x0, y0, -x0, y0 + br); s.lineTo(-x0, y1 - pr); s.quadraticCurveTo(-x0, y1, -x0 - pr, y1);
    s.lineTo(x0 + pr, y1); s.quadraticCurveTo(x0, y1, x0, y1 - pr); s.lineTo(x0, y0 + br); s.quadraticCurveTo(x0, y0, x0 + br, y0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 8, curveSegments: 48 });
    g.translate(0, 0, -0.13); grp.add(new THREE.Mesh(g, withSides(fm)));
    // matte back glass below the plateau: same hue, a touch lighter and more diffuse, inset from the frame
    const gm = fm.clone(); gm.color = fm.color.clone().offsetHSL(0, -0.01, 0.022); if (!(fm.transmission > 0)) { gm.metalness = 0; gm.roughness = Math.max(fm.roughness, 0.55); gm.clearcoat = 0.4; gm.clearcoatRoughness = 0.5; } // glass finish: the back stays clear
    const gh = y0 - 0.12 - (-H / 2 + 0.17), gs = rrShape(W - 0.34, gh, 0.3), gg = new THREE.ShapeGeometry(gs, 48);
    gg.rotateY(Math.PI); gg.translate(0, (y0 - 0.12 + (-H / 2 + 0.17)) / 2, -0.004); grp.add(new THREE.Mesh(gg, gm));
  }
  const zb = -0.17, cx = W / 2 - 0.12; // camera cluster sits at the phone's right side (top-left seen from the back)
  lens(grp, cx - 1.05, H / 2 - 1.05, zb, 1.38, L); lens(grp, cx - 1.05, H / 2 - 2.6, zb, 1.38, L); lens(grp, cx - 2.45, H / 2 - 1.82, zb, 1.38, L);
  const flash = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.02, 32), new THREE.MeshPhysicalMaterial({ color: 0xd8d4c8, roughness: 0.3 }));
  flash.rotation.x = Math.PI / 2; flash.position.set(cx - 3.75, H / 2 - 1.0, -0.215); grp.add(flash);
  const lidar = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 32), lensGlass()); lidar.rotation.x = Math.PI / 2; lidar.position.set(cx - 3.75, H / 2 - 2.6, -0.215); grp.add(lidar);
  // left edge (screen facing you): Action button, volume up, volume down (~ mm from the top: 31, 44, 57.5)
  sideKey(grp, km, -W / 2, 2.8, 0.62, H, T); sideKey(grp, km, -W / 2, 3.9, 1.0, H, T); sideKey(grp, km, -W / 2, 5.15, 1.0, H, T);
  // right edge: side button (~38-55 mm), Camera Control: flush sapphire in a metal ring (~96-115 mm)
  sideKey(grp, km, W / 2, 3.8, 1.55, H, T);
  const cc = sideKey(grp, lensGlass(), W / 2 + 0.004, 9.6, 1.9, H, T, true); cc.scale.z = 0.9;
  sideKey(grp, km, W / 2 + 0.002, 9.55, 2.0, H, T, true).scale.z = 1.05;
  // antenna bands (~): thin dark breaks through the frame
  const band = new THREE.MeshPhysicalMaterial({ color: 0x1a1b1c, roughness: 0.7 });
  for (const [x, y] of [[-W / 2, H / 2 - 1.3], [W / 2, H / 2 - 1.3], [-W / 2, -H / 2 + 1.5], [W / 2, -H / 2 + 1.5]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, T - 0.3), band); m.position.set(x + Math.sign(x) * 0.001, y, T / 2); grp.add(m);
  }
  // bottom edge: USB-C (pill opening ~8.4 x 2.6 mm, dark, tongue recessed), two flush screws, speaker (right) + mic (left) holes
  const bot = -H / 2, dark = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.9 });
  const pill = (w, h, depth, m) => { const g = new THREE.ExtrudeGeometry(rrShape(w, h, h / 2 - 0.001), { depth, bevelEnabled: false, curveSegments: 24 }); const me = new THREE.Mesh(g, m); me.rotation.x = -Math.PI / 2; return me; };
  const usb = pill(0.84, 0.26, 0.02, dark); usb.position.set(0, bot - 0.002, T / 2); grp.add(usb);
  const tongue = pill(0.6, 0.065, 0.01, new THREE.MeshPhysicalMaterial({ color: 0x232426, roughness: 0.5, metalness: 0.3 })); tongue.position.set(0, bot - 0.004, T / 2); grp.add(tongue);
  const screwM = new THREE.MeshPhysicalMaterial({ color: 0x3a3b3e, metalness: 0.9, roughness: 0.45 });
  for (const s of [-1, 1]) { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.006, 24), screwM); sc.position.set(s * 0.62, bot - 0.002, T / 2); grp.add(sc);
    const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.008, 24), fm); hd.position.set(s * 0.62, bot - 0.002, T / 2); grp.add(hd); } // frame-coloured head in a fine dark seam
  const holeG = new THREE.CylinderGeometry(0.06, 0.06, 0.006, 20);
  for (let i = 0; i < 6; i++) { const h = new THREE.Mesh(holeG, dark); h.position.set(0.98 + i * 0.19, bot - 0.002, T / 2); grp.add(h); }
  for (let i = 0; i < 4; i++) { const h = new THREE.Mesh(holeG, dark); h.position.set(-0.98 - i * 0.19, bot - 0.002, T / 2); grp.add(h); }
  return { grp, w: W, h: H, t: T, r: R };
}

// iPhone Duo: one builder, three physical states (pose): 'flat' = folded, 'stand' = open flat, 'half' = L-shaped ~105°.
// Halves meet at the hinge line y = 0. "upper" extends +y, "lower" extends -y; inner faces are +z when open flat.
// Outer display: on the back of the lower half. Cameras: on the back of the upper half.
function buildDuo(L, image, pose) {
  const D = DEVICES.duo, { W, H, R, To } = D, hh = H / 2, grp = new THREE.Group();
  const fm = frameMat(L, 18), km = partMat(L);
  const hingeMat = makeMat('aluminium', { roughness: 0.55 }); // 3D-printed, micro-blasted cover
  const diag = (inch) => { const s = inch * 2.54 / Math.sqrt(1 + D.aspect * D.aspect); return [s, s * D.aspect]; };
  const [iS, iL] = diag(D.inner_in), [oS, oL] = diag(D.outer_in); // inner portrait (short side = width), outer landscape
  const slab = () => { // half slab from the hinge (y = 0) to +y, far corners rounded
    const s = new THREE.Shape(), x = -W / 2, b = 0.08;
    const y0 = To / 2; // stops short of the fold: the rounded hinge spine (radius To/2) closes the gap
    s.moveTo(x, y0); s.lineTo(x + W, y0); s.lineTo(x + W, hh - R); s.absarc(x + W - R, hh - R, R, 0, Math.PI / 2); s.lineTo(x + R, hh); s.absarc(x + R, hh - R, R, Math.PI / 2, Math.PI); s.lineTo(x, y0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: To - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 8, curveSegments: 48 });
    geo.translate(0, 0, b); return new THREE.Mesh(geo, withSides(fm));
  };
  // inner glass: corners concentric with the body (R - 0.06); the display's corner = glass radius minus its border
  const gR = R - 0.06, innerCanvas = deviceScreen(W - 0.12, H - 0.12, iS, iL, Math.max(0.2, gR - (W - 0.12 - iS) / 2), image, [0.7, iL * 0.27, 0.61, 1.35]); // island vertical on the side
  const innerPart = (upper) => { // each half shows its own half of the one inner image; square at the fold, rounded at the far corners
    const gW = W - 0.12, gH = hh - 0.06, x = -gW / 2, s = new THREE.Shape();
    s.moveTo(x, 0); s.lineTo(x + gW, 0); s.lineTo(x + gW, gH - gR); s.absarc(x + gW - gR, gH - gR, gR, 0, Math.PI / 2); s.lineTo(x + gR, gH); s.absarc(x + gR, gH - gR, gR, Math.PI / 2, Math.PI); s.lineTo(x, 0);
    const sg = new THREE.ShapeGeometry(s, 32), uv = sg.attributes.uv, pos = sg.attributes.position;
    for (let i = 0; i < uv.count; i++) { const t = pos.getY(i) / (hh - 0.06) * ((hh - 0.06) / (H / 2 - 0.06)); uv.setXY(i, pos.getX(i) / gW + 0.5, upper ? 0.5 + t * 0.5 : 0.5 - t * 0.5); } // lower: hinge = 0.5
    sg.translate(0, 0, To + 0.003);
    const m = new THREE.Mesh(sg, artMaterial(L.screen, innerCanvas, true)); m.userData.noShadow = true; m.userData.screen = true; return m;
  };
  const upper = new THREE.Group(), lower = new THREE.Group();
  upper.add(slab(), innerPart(true)); lower.add(slab(), innerPart(false)); lower.scale.y = -1; // mirrored: extends -y
  // outer display on the lower half's back (seen upright when folded)
  const om = screenMesh(L, W - 0.2, hh - 0.2, R - 0.08, deviceScreen(W - 0.2, hh - 0.2, oL, oS, 0.75, image, [0.6, oS / 2, 0.61, 1.35]), 0);
  om.rotation.set(Math.PI, 0, 0); om.scale.set(1, -1, 1); om.position.set(0, hh / 2, -0.003); lower.add(om); // faces -z, then lower's mirror makes it read upright
  // cameras on the upper half's back (~ two lenses + flash near the far corner)
  lens(upper, W / 2 - 1.4, hh - 1.4, 0, 1.3, L); lens(upper, W / 2 - 1.4, hh - 3.0, 0, 1.3, L);
  const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 32), new THREE.MeshPhysicalMaterial({ color: 0xd8d4c8, roughness: 0.3 }));
  fl.rotation.x = Math.PI / 2; fl.position.set(W / 2 - 2.6, hh - 1.4, -0.01); upper.add(fl);
  // buttons (~): side button with Touch ID + volume on the upper half's right edge, Camera Control on the lower half; USB-C at the lower half's far edge
  const key = (g, x, y, len, flush) => { const k = new THREE.Mesh(new RoundedBoxGeometry(flush ? 0.03 : 0.05, len, 0.24, 3, 0.02), flush ? lensGlass() : km); k.position.set(x, y, To / 2); g.add(k); };
  key(upper, W / 2 + 0.01, hh - 2.2, 1.4); key(upper, W / 2 + 0.01, hh - 4.1, 1.0); key(upper, W / 2 + 0.01, hh - 5.3, 1.0); key(lower, W / 2 + 0.004, hh - 2.6, 1.6, true);
  const usb = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.04, 0.3, 4, 0.015), makeMat(L.ports)); usb.position.set(0, hh + 0.003, To / 2); lower.add(usb);
  // hinge spine: a rounded capsule the full width (minus the body's corner), split into knuckles by fine dark grooves
  const hinge = (r) => {
    const g = new THREE.Group(), len = W - 0.01, grooveM = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.8 });
    const c = new THREE.Mesh(new RoundedBoxGeometry(len, 2 * r, 2 * r, 6, r * 0.999), hingeMat); g.add(c); // round in section, crisp-cornered at the ends like the body
    for (const f of [-0.3, 0.3]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r * 1.002, 0.012, 6, 48), grooveM); t.rotation.y = Math.PI / 2; t.position.x = f * len; g.add(t); }
    g.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); return g;
  };
  // crease: the inner screen dips softly across the fold (a shaded groove with a thin highlight on its far lip)
  const crease = () => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 64; const x = c.getContext('2d');
    for (let i = 0; i < 64; i++) { const t = (i - 31.5) / 31.5, v = Math.round(255 * 0.16 * Math.exp(-t * t * 5)); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, i, 4, 1); }
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.12, 1.4), new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    const hl = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.05, depthWrite: false }));
    hl.position.y = 0.3; const g = new THREE.Group(); g.add(sh, hl); g.traverse((m) => { if (m.isMesh) m.userData.noShadow = true; }); return g;
  };

  if (pose === 'stand') { // open flat, inner display toward the camera
    const h = hinge(To / 2); h.position.z = To / 2; const cr = crease(); cr.position.z = To + 0.006; grp.add(upper, lower, h, cr);
    return { grp, w: W, h: H, t: To, r: R };
  }
  if (pose === 'flat') { // folded: upper half at the bottom, lower half folded over on top, outer display facing +z
    lower.rotation.x = Math.PI; lower.position.z = 2 * To + (D.Tf - 2 * To); // flip over the hinge; inner faces meet
    const h = hinge(D.Tf / 2); h.position.z = D.Tf / 2;
    const out = new THREE.Group(); out.add(upper, lower, h); out.position.y = -hh / 2; grp.add(out);
    return { grp, w: W, h: hh, t: D.Tf, r: R };
  }
  // 'half': lower half lies flat (inner up) toward the camera, upper half opened ~105°; native, built upright on y = 0
  lower.rotation.x = -Math.PI / 2;                   // lower extends -y -> now lies on the floor, extending toward +z
  const pv = new THREE.Group(); pv.position.set(0, To / 2, To / 2); upper.position.set(0, 0, -To / 2); pv.add(upper); // upper turns about the hinge AXIS
  pv.rotation.x = THREE.MathUtils.degToRad(-15);   // 90° + 15° back
  const h = hinge(To / 2); h.position.set(0, To / 2, To / 2); // tangent to the lower half's underside and the upper half's back
  // half-open: the inner screen bends round a small radius at the fold (no sharp inner corner)
  const bend = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, W - 0.12, 32, 1, true, Math.PI, Math.PI / 2 + THREE.MathUtils.degToRad(15)), new THREE.MeshPhysicalMaterial({ color: 0x0b0b0c, roughness: 0.15, clearcoat: 1 }));
  bend.rotation.z = Math.PI / 2; bend.position.set(0, To + 0.22, To + 0.22); bend.userData.noShadow = true;
  const out = new THREE.Group(); out.add(lower, pv, h, bend); out.position.z = -hh / 2; grp.add(out);
  return { grp, w: W, h: hh * Math.cos(THREE.MathUtils.degToRad(15)) + To, t: hh, r: R, native: true, foot: [W, hh] };
}

// virtual panel: a physical slab for any flat artwork (a website, a deck). Size comes from the
// panel controls; by default its proportions follow the uploaded image.
export const PANEL_DEFAULT = { width: 40, height: 25, radius: 1.2, depth: 1.6, fit: true };
function buildPanel(L, image, pose, P) {
  const p = { ...PANEL_DEFAULT, ...(P || {}) };
  const W = p.width, H = p.fit && image ? W * image.height / image.width : p.height, D = p.depth;
  const R = Math.min(p.radius, W / 2 - 0.01, H / 2 - 0.01), b = Math.min(0.25, D / 4), grp = new THREE.Group();
  const body = new THREE.ExtrudeGeometry(rrShape(W - 2 * b, H - 2 * b, Math.max(0.01, R - b)),
    { depth: D - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 6, curveSegments: 48 });
  body.translate(0, 0, b);
  grp.add(new THREE.Mesh(body, withSides(frameMat(L, Math.max(W, H)))));
  const ins = L.inlay ? 0.8 : 1; // crystal: the design is set inside with a clear crystal rim (10% each side) you can see straight through
  const fw = (W - 0.02) * ins, fh = (H - 0.02) * ins, fg = new THREE.ShapeGeometry(rrShape(fw, fh, Math.max(0.01, R * ins - 0.01)), 48);
  const uv = fg.attributes.uv, pos = fg.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / fw + 0.5, pos.getY(i) / fh + 0.5);
  fg.translate(0, 0, L.inlay ? 0.02 : D + 0.004); // a crystal panel carries the design INSIDE, at its back: seen through the block, refracted at the edges
  const art = printCanvas('web', fw, fh, image);
  // lit like a satin print, with a faint self-glow so screen artwork stays legible in shade
  const face = new THREE.Mesh(fg, faceMat(L, art, isRelief(L.label) ? {} : { roughness: 0.4, metalness: 0, emissive: new THREE.Color(1, 1, 1), emissiveMap: artTexture(art), emissiveIntensity: 0.1, ...(L.inlay ? { alphaTest: 0.5 } : {}) })); face.userData.screen = true; face.userData.noShadow = true; grp.add(face); // a screen: Screen glass applies
  return { grp, w: W, h: H, t: D, r: R };
}

function buildBox(L, image) {
  const W = 10, H = 15, T = 4.2, grp = new THREE.Group();
  const box = new THREE.Mesh(new RoundedBoxGeometry(W, H, T, 4, 0.12), frameMat(L)); box.position.z = T / 2; grp.add(box);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.2, H - 0.2), faceMat(L, printCanvas('face', W - 0.2, H - 0.2, image)));
  face.position.z = T + 0.004; grp.add(face);
  return { grp, w: W, h: H, t: T, r: 0.12 };
}

function buildMailer(L, image) { // corrugated mailer: shallow box, printed lid, visible lid lip
  const W = 30, H = 22, T = 7, grp = new THREE.Group();
  const base = new THREE.Mesh(new RoundedBoxGeometry(W - 0.3, H - 0.3, T - 1.2, 3, 0.2), frameMat(L, 30)); base.position.z = (T - 1.2) / 2; grp.add(base);
  const lid = new THREE.Mesh(new RoundedBoxGeometry(W, H, 1.5, 3, 0.2), frameMat(L, 30)); lid.position.z = T - 0.75; grp.add(lid);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.4, H - 0.4), faceMat(L, printCanvas('face', W - 0.4, H - 0.4, image)));
  face.position.z = T + 0.004; grp.add(face);
  return { grp, w: W, h: H, t: T, r: 0.2 };
}

// lathed packaging: profile [[r, y]...] around +y, a wrapped label centred on +z
function lathed(L, prof) {
  const grp = new THREE.Group(), R = Math.max(...prof.map((p) => p[0]));
  grp.add(new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 128), frameMat(L, 2 * Math.PI * R)));
  return { grp };
}
function wrapLabel(L, image, r, y0, h, arc) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 160, 1, true, -arc / 2, arc), faceMat(L, printCanvas(arc > 6 ? 'wrap' : 'face', r * arc, h, image)));
  m.position.y = y0 + h / 2; return m;
}
function nativeOf(grp, R, H) { return { grp, w: 2 * R, h: H, t: 2 * R, r: R, native: true }; }

function buildJar(L, image) {
  const r = 4.6, H = 6.2;
  const { grp } = lathed(L, [[0, 0], [r - 0.4, 0], [r, 0.4], [r, H - 0.4], [r - 0.3, H], [0, H]]);
  // turned screw cap: sits on the rim, slight overhang, chamfered lip, rounded top edge, faintly domed top
  const R = r + 0.15, lh = 2.4, er = 0.45, y0 = H - 0.05, prof = [[0, y0], [R - 0.12, y0], [R, y0 + 0.12], [R, y0 + lh - er]];
  for (let i = 1; i <= 10; i++) { const t = (i / 10) * Math.PI / 2; prof.push([R - er + er * Math.cos(t), y0 + lh - er + er * Math.sin(t)]); }
  prof.push([R * 0.5, y0 + lh + 0.06], [0, y0 + lh + 0.08]);
  const lidGeo = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 180), lp = lidGeo.attributes.position;
  for (let i = 0; i < lp.count; i++) { // fine vertical grip ribs on the side wall only
    const x = lp.getX(i), z = lp.getZ(i), y = lp.getY(i), rad = Math.hypot(x, z);
    if (rad > R - 0.01 && y > y0 + 0.2 && y < y0 + lh - er) { const k = 1 + 0.006 * Math.cos(Math.atan2(z, x) * 90); lp.setX(i, x * k); lp.setZ(i, z * k); }
  }
  lidGeo.computeVertexNormals();
  grp.add(new THREE.Mesh(lidGeo, partMat(L)));
  grp.add(wrapLabel(L, image, r + 0.012, 1.1, 3.8, 2.8));
  return nativeOf(grp, r + 0.15, H + 2.45);
}
// glass cosmetic jar (from the user's reference): a SOLID glass shell with a thick base and walls,
// cream inside, ink printed on the glass, lid in the finish's cap material
export const GLASS = new Set(['cream_jar']);
function buildCreamJar(L, image) {
  const grp = new THREE.Group(), R = 4.6, H = 5.0, wall = 0.62, base = 1.0;
  const glass = [[0, 0], [R - 0.35, 0], [R, 0.35], [R, H - 0.15], [R - 0.12, H], [R - wall, H], [R - wall, base + 0.25], [R - wall - 0.25, base], [0, base]];
  grp.add(new THREE.Mesh(new THREE.LatheGeometry(glass.map(([x, y]) => new THREE.Vector2(x, y)), 160), makeMat('jar_glass')));
  const cr = R - wall - 0.02, cream = [[0, base + 0.01], [cr - 0.25, base + 0.01], [cr, base + 0.26], [cr, H - 0.55], [cr - 0.3, H - 0.4], [0, H - 0.32]];
  grp.add(new THREE.Mesh(new THREE.LatheGeometry(cream.map(([x, y]) => new THREE.Vector2(x, y)), 128), makeMat('cream')));
  const lid = [[0, H - 0.2], [R + 0.12, H - 0.2], [R + 0.18, H - 0.1], [R + 0.18, H + 2.3], [R - 0.05, H + 2.72], [R - 0.5, H + 2.82], [0, H + 2.82]];
  grp.add(new THREE.Mesh(new THREE.LatheGeometry(lid.map(([x, y]) => new THREE.Vector2(x, y)), 160), partMat(L)));
  const arc = 2.3, lh = 3.0, ink = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.006, R + 0.006, lh, 160, 1, true, -arc / 2, arc),
    asArt(new THREE.MeshPhysicalMaterial({ map: artTexture(printCanvas('ink', R * arc, lh, image)), transparent: true, roughness: 0.35, depthWrite: false })));
  ink.position.y = base + 0.35 + lh / 2; ink.castShadow = false; grp.add(ink);
  return { grp, w: 2 * R + 0.36, h: H + 2.82, t: 2 * R + 0.36, r: R + 0.18, native: true };
}


function buildPouch(L, image) { // stand-up doypack: pinched seal at the top, full gusset at the bottom
  const W = 14, H = 21, B = 3.6, grp = new THREE.Group();
  const shape = (x, y) => { // 0..1 puff: zero at the side seams and top seal, fullest low down
    const sx = Math.sqrt(Math.max(0, 1 - (2 * x / W) ** 2)), ty = (y + H / 2) / H;
    return sx * Math.min(1, (1 - ty) * 3.2) * Math.min(1, 0.45 + ty * 2.2);
  };
  const half = (sign, mat) => {
    const g = new THREE.PlaneGeometry(W, H, 70, 90), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, sign * B * shape(p.getX(i), p.getY(i)));
    g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.position.z = B;
    if (sign < 0) m.material.side = THREE.BackSide;
    return m;
  };
  grp.add(half(1, faceMat(L, printCanvas('face', W, H, image), { side: THREE.FrontSide })));
  grp.add(half(-1, frameMat(L, 20)));
  const seal = new THREE.Mesh(new THREE.BoxGeometry(W, 1.6, 0.12), frameMat(L, 20)); seal.position.set(0, H / 2 - 0.8, B); grp.add(seal);
  const zip = new THREE.Mesh(new THREE.BoxGeometry(W - 0.4, 0.12, 0.18), frameMat(L, 20)); zip.position.set(0, H / 2 - 3.2, B + B * shape(0, H / 2 - 3.2) + 0.05); grp.add(zip);
  return { grp, w: W, h: H, t: 2 * B, r: 0.5 };
}

function buildBook(L, image) {
  const W = 17, H = 24, T = 2.8, grp = new THREE.Group(), board = frameMat(L, 24);
  for (const z of [0.12, T - 0.12]) { const b = new THREE.Mesh(new RoundedBoxGeometry(W, H, 0.24, 2, 0.06), board); b.position.z = z; grp.add(b); }
  const spine = new THREE.Mesh(new RoundedBoxGeometry(0.4, H, T, 3, 0.15), board); spine.position.set(-W / 2 + 0.2, 0, T / 2); grp.add(spine);
  const pages = new THREE.Mesh(new THREE.BoxGeometry(W - 0.6, H - 0.5, T - 0.48), makeMat('paper', { color: lin(0.74, 0.72, 0.66) }));
  pages.position.set(0.2, 0, T / 2); grp.add(pages);
  const cover = new THREE.Mesh(new THREE.PlaneGeometry(W - 1.6, H - 1.6), faceMat(L, printCanvas('cover', W - 1.6, H - 1.6, image)));
  cover.position.z = T + 0.003; grp.add(cover);
  return { grp, w: W, h: H, t: T, r: 0.1 };
}

function buildMagazine(L, image, pose) {
  const grp = new THREE.Group();
  if (pose === 'stand') { // closed, cover to camera
    const W = 21, H = 28, T = 0.5;
    const body = new THREE.Mesh(new RoundedBoxGeometry(W, H, T, 2, 0.08), makeMat('paper')); body.position.z = T / 2; grp.add(body);
    const cov = new THREE.Mesh(new THREE.PlaneGeometry(W, H), paperFace(L, printCanvas('mag', W, H, image))); cov.position.z = T + 0.003; grp.add(cov);
    return { grp, w: W, h: H, t: T, r: 0.1 };
  }
  const W = 42, D = 28; // open spread: pages rise from the gutter
  const pages = new THREE.PlaneGeometry(W, D, 140, 1), p = pages.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = Math.abs(p.getX(i)); p.setZ(i, 0.5 + 0.6 * (1 - Math.exp(-x / 2.5)) - 0.12 * (x / 21) ** 2); }
  pages.computeVertexNormals();
  grp.add(new THREE.Mesh(pages, paperFace(L, printCanvas('spread', W, D, image))));
  const block = new THREE.Mesh(new RoundedBoxGeometry(W + 0.3, D + 0.3, 0.5, 2, 0.1), makeMat('paper')); block.position.z = 0.25; grp.add(block);
  return { grp, w: W, h: D, t: 1.2, r: 0.2 };
}

function buildPoster(L, image) { // framed print; leans back on a strut (added in placeObject)
  const W = 50, H = 70, T = 2.6, grp = new THREE.Group();
  const frame = new THREE.Mesh(new RoundedBoxGeometry(W, H, T, 2, 0.25), frameMat(L, 70)); frame.position.z = T / 2; grp.add(frame);
  const mount = new THREE.Mesh(new THREE.PlaneGeometry(W - 4, H - 4), makeMat('paper')); mount.position.z = T + 0.002; grp.add(mount);
  const art = new THREE.Mesh(new THREE.PlaneGeometry(W - 10, H - 10), paperFace(L, printCanvas('poster', W - 10, H - 10, image))); art.position.z = T + 0.005; grp.add(art);
  return { grp, w: W, h: H, t: T, r: 0.25, strut: true };
}

function buildBanner(L, image, pose) {
  const PW = 82, PH = 200, grp = new THREE.Group();
  if (pose === 'flat') { // the print alone, laid flat for the top view
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), paperFace(L, printCanvas('banner', PW, PH, image))); sheet.position.z = 0.05; grp.add(sheet);
    const back = new THREE.Mesh(new THREE.BoxGeometry(PW, PH, 0.05), makeMat('paper')); back.position.z = 0.025; grp.add(back);
    return { grp, w: PW, h: PH, t: 0.1, r: 0.1 };
  }
  const m = frameMat(L, 90);
  for (const x of [-36, 36]) { const foot = new THREE.Mesh(new RoundedBoxGeometry(4, 1.2, 36, 2, 0.4), m); foot.position.set(x, 0.6, 0); grp.add(foot); }
  const cassette = new THREE.Mesh(new RoundedBoxGeometry(86, 8, 18, 4, 2.2), m); cassette.position.set(0, 5.2, 0); grp.add(cassette);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, PH, 24), m); pole.position.set(0, 9 + PH / 2, -1.6); grp.add(pole);
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, PW + 2, 24), m); rail.rotation.z = Math.PI / 2; rail.position.set(0, 9.2 + PH, 0.4); grp.add(rail);
  const print = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), paperFace(L, printCanvas('banner', PW, PH, image))); print.position.set(0, 9 + PH / 2, 0.45); grp.add(print);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), makeMat('paper', { side: THREE.BackSide })); back.position.set(0, 9 + PH / 2, 0.44); grp.add(back);
  return { grp, w: 86, h: PH + 10, t: 36, r: 1, native: true, foot: [86, 36] };
}

function buildCard(L, image) { // a single 600 gsm card; stands in a slotted base when upright
  const W = 8.5, H = 5.5, T = 0.06, grp = new THREE.Group();
  const core = new THREE.Mesh(new RoundedBoxGeometry(W, H, T, 1, 0.02), frameMat(L, 9)); core.position.z = T / 2; grp.add(core);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), paperFace(L, printCanvas('card', W, H, image))); face.position.z = T + 0.002; grp.add(face);
  return { grp, w: W, h: H, t: T, r: 0.05, base: [W * 0.7, 1.0, 2.4] };
}

function buildLetter(L, image) { // A4 sheet with a soft curl at the top edge
  const W = 21, H = 29.7, grp = new THREE.Group();
  const g = new THREE.PlaneGeometry(W, H, 30, 60), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.6 * Math.max(0, (p.getY(i) - 8) / 6.85) ** 2);
  g.computeVertexNormals();
  const sheet = new THREE.Mesh(g, paperFace(L, printCanvas('letter', W, H, image))); sheet.position.z = 0.02; grp.add(sheet);
  const back = new THREE.Mesh(g.clone(), makeMat('paper', { side: THREE.BackSide })); back.position.z = 0.019; grp.add(back);
  return { grp, w: W, h: H, t: 0.05, r: 0.05, base: [W * 0.6, 2.0, 4.6] };
}


// ---------- poster: a 50 x 70 cm sheet of paper (Object > Paper) ----------
// stock = how the paper takes light (glossy / satin / matte / textured cold-press; the design keeps its colours on every
// stock: the art lock); state = what happened to it (smooth / crumpled and smoothed out / pasted onto a surface,
// wrinkled), with Variation picking another crumple or paste; bend = its shape (flat / out of a tube / a lifted corner /
// folded once and opened). Lying flat it shows the shape; in the Front and Low angles it stands on its own -- the poster is
// the only object (no board, no stand).
export const PAPER_DEFAULT = { finish: 'matte', state: 'normal', bend: 'flat', seed: 1 };
export const PAPER = {
  finish: { gloss: 'Glossy', satin: 'Satin', matte: 'Matte', textured: 'Textured' },
  state: { normal: 'Smooth', crumpled: 'Crumpled', pasted: 'Pasted' },
  bend: { flat: 'Flat', rolled: 'Rolled', corner: 'Corner', middle: 'Middle fold' },
};
const PAPER_WHITE = '#ebebe8';
const PAPER_STOCK = { // nm: [normal map, strength, real tile in cm]
  gloss: { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, specularIntensity: 0.5, nm: ['paper_fibre', 0.12, 10] },
  satin: { roughness: 0.48, clearcoat: 0.45, clearcoatRoughness: 0.28, specularIntensity: 0.45, nm: ['paper_fibre', 0.25, 10] },
  matte: { roughness: 0.88, specularIntensity: 0.3, nm: ['paper_fibre', 0.45, 10] },
  textured: { roughness: 0.92, specularIntensity: 0.28, nm: ['paper_tooth', 1.0, 10], rough: 'paper_tooth_rough' },
};
// map files are fetched now, at start: a clone made before its image arrives keeps an empty copy, and the first render
// of that surface came out wrong (no roughness = a white sheen over the design) until the next rebuild
for (const f of ['paper_fibre_normal.png', 'paper_tooth_normal.png', 'paper_tooth_rough.png', 'cement_albedo.jpg', 'cement_normal.png', 'cement_rough.png', 'perf_albedo.jpg', 'perf_normal.png', 'perf_rough.png']) tex('tex/' + f, 1);
// relief on the sheet itself (cm, + = up), before it bends; seed = Variation
function paperRelief(state, W, H, seed = 1) {
  const r = (i, k) => hash2(i * 1.618 + k * 0.37 + seed * 7.31, k * 2.71 - i * 0.11 + seed * 3.17);
  const ox = r(0, 91) * 100, oy = r(0, 92) * 100, sm = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  if (state === 'crumpled') { // creases: ridges and valleys with sharp spines and flat facets between, the way a crushed sheet
    // looks once it is smoothed out again. Variation steps through four ways of crumpling (1 classic, 2 crushed in one place,
    // 3 balled up hard, 4 folded then crumpled), each with its own layout
    const style = (seed - 1) % 4, C = [];
    const add = (cx, cy, a, len, A, R, bend = 0) => C.push({ cx, cy, ux: Math.cos(a), uy: Math.sin(a), len, A, R, bend, ph: r(C.length, 77) * 6 });
    const sgn = (v) => (v < 0.55 ? 1 : -1);
    if (style === 0) { // classic: short creases everywhere, a few long ones across
      for (let i = 0; i < 60; i++) { const long = i < 8;
        add((r(i, 2) - 0.5) * W, (r(i, 3) - 0.5) * H, r(i, 1) * Math.PI, long ? 60 + 40 * r(i, 4) : 6 + 22 * r(i, 4), sgn(r(i, 5)) * (long ? 0.35 : 0.12 + 0.3 * r(i, 6)), long ? 7 : 2.5 + 3 * r(i, 7), (r(i, 8) - 0.5) * 0.004); }
    } else if (style === 1) { // crushed in one place: creases crowd round a point and radiate out; the rest only rippled
      const px = (r(1, 40) - 0.5) * W * 0.6, py = (r(1, 41) - 0.5) * H * 0.6;
      for (let i = 0; i < 90; i++) { const d = 3 + 30 * r(i, 42) ** 1.5, t = r(i, 43) * 2 * Math.PI;
        add(px + d * Math.cos(t), py + d * Math.sin(t), t + (r(i, 44) - 0.5) * 1.2, 5 + 18 * r(i, 45), sgn(r(i, 46)) * (0.3 + 0.55 * r(i, 47)) * Math.max(0.25, 1 - d / 45), 2 + 3 * r(i, 48), (r(i, 49) - 0.5) * 0.03); }
      for (let i = 0; i < 6; i++) add((r(i, 50) - 0.5) * W, (r(i, 51) - 0.5) * H, r(i, 52) * Math.PI, 50 + 40 * r(i, 53), sgn(r(i, 54)) * 0.22, 6, (r(i, 55) - 0.5) * 0.003);
    } else if (style === 2) { // balled up hard: many small creases, crowded in patches, sparse elsewhere
      for (let i = 0, n = 0; n < 150 && i < 700; i++) { const cx = (r(i, 60) - 0.5) * W, cy = (r(i, 61) - 0.5) * H;
        if (fbm(cx / 16 + ox, cy / 16 + oy, 2) < 0.38 + 0.25 * r(i, 62)) continue; n++;
        add(cx, cy, r(i, 63) * Math.PI, 3 + 11 * r(i, 64), sgn(r(i, 65)) * (0.1 + 0.28 * r(i, 66)), 1.2 + 1.8 * r(i, 67), (r(i, 68) - 0.5) * 0.06); }
      for (let i = 0; i < 10; i++) add((r(i, 70) - 0.5) * W, (r(i, 71) - 0.5) * H, r(i, 72) * Math.PI, 30 + 50 * r(i, 73), sgn(r(i, 74)) * (0.2 + 0.2 * r(i, 75)), 4 + 3 * r(i, 76), (r(i, 77) - 0.5) * 0.004);
    } else { // folded, then crumpled: two or three firm folds across the sheet, softer crumple between them
      const nf = 2 + (r(3, 80) < 0.5 ? 1 : 0);
      for (let i = 0; i < nf; i++) add((r(i, 81) - 0.5) * W * 0.5, (r(i, 82) - 0.5) * H * 0.6, (i % 2 ? Math.PI / 2 : 0) + (r(i, 83) - 0.5) * 0.5, 140, (i % 2 ? 1 : -1) * 0.55, 5);
      for (let i = 0; i < 40; i++) add((r(i, 84) - 0.5) * W, (r(i, 85) - 0.5) * H, r(i, 86) * Math.PI, 5 + 16 * r(i, 87), sgn(r(i, 88)) * (0.1 + 0.25 * r(i, 89)), 2 + 3 * r(i, 90), (r(i, 91) - 0.5) * 0.03);
    }
    const p1 = r(1, 31) * 6, p2 = r(2, 32) * 6, wave = [0.25, 0.15, 0.12, 0.2][style];
    return (x, y) => { let h = 0;
      for (const c of C) { const dx = x - c.cx, dy = y - c.cy, t = dx * c.ux + dy * c.uy, e = c.len / 2 - Math.abs(t); if (e <= 0) continue;
        const d = Math.abs(-dx * c.uy + dy * c.ux - c.bend * t * t); if (d >= c.R) continue; // bend: creases are never ruler-straight
        h += c.A * (1 - d / c.R) * Math.min(1, e / (c.len * 0.3)) * (0.75 + 0.25 * Math.sin(t * 0.35 + c.ph)); } // and not even along
      return h + wave * Math.sin(x / 9 + p1) * Math.sin(y / 11 + p2); };
  }
  if (state === 'pasted') { // wheat-pasted: pressed flat. Wrinkles are where the wet paper bunched as it was smoothed: wandering,
    // branching lines (the zero lines of a smooth noise, never straight), only in some patches, mostly running one way;
    // bubbles are trapped air: irregular, lopsided lumps
    const a0 = r(5, 93) * Math.PI, ca = Math.cos(a0), sa = Math.sin(a0), B = [];
    for (let i = 0, nb = 4 + Math.floor(r(6, 94) * 4); i < nb; i++) B.push({ cx: (r(i, 21) - 0.5) * W * 0.85, cy: (r(i, 22) - 0.5) * H * 0.85, r: 2 + 5 * r(i, 23),
      A: 0.15 + 0.25 * r(i, 24), e: 0.55 + 0.6 * r(i, 25), rot: r(i, 26) * Math.PI, p0: r(i, 27) * 6, p1: r(i, 28) * 6, p2: r(i, 29) * 6 });
    return (x, y) => {
      const u = x * ca + y * sa, v = -x * sa + y * ca, mask = sm((fbm(x / 20 + ox, y / 20 + oy, 3) - 0.42) / 0.16);
      let h = 0;
      if (mask > 0) { const n1 = fbm(u / 16 + ox * 1.3, v / 5 + oy, 3) - 0.5, n2 = fbm(u / 7 + oy, v / 2.6 + ox, 2) - 0.5;
        h += mask * (0.28 * Math.exp(-((n1 / 0.022) ** 2)) + 0.12 * Math.exp(-((n2 / 0.03) ** 2)) * sm((fbm(x / 9 + ox * 2, y / 9, 2) - 0.45) / 0.15)); }
      for (const b of B) { const dx = x - b.cx, dy = y - b.cy, cr = Math.cos(b.rot), sr = Math.sin(b.rot), a = dx * cr + dy * sr, c = (-dx * sr + dy * cr) / b.e, th = Math.atan2(c, a);
        const rr = b.r * (1 + 0.28 * Math.sin(2 * th + b.p0) + 0.16 * Math.sin(3 * th + b.p1) + 0.08 * Math.sin(5 * th + b.p2)), q = (a * a + c * c) / (rr * rr);
        if (q < 1) h += b.A * (1 - q) ** 1.6; }
      return h; };
  }
  return () => 0;
}
// shapes, as paper takes them: past a line (u = the way it goes), the sheet's angle to the surface follows th(sg, q)
// (sg = distance past the line along the paper, q = position along the line); integrating it keeps the paper's length.
// up: the part rises off the surface (a curl); down: it falls from a raised line back to the surface (a fold's flank)
function paperBends(bend, W, H) {
  if (bend === 'rolled') { // out of a tube: both short ends roll back in on themselves, tightening toward the edge (a spiral,
    // the memory of the tube); the corners, free on two sides, roll furthest, curling in over the sheet
    const end = (L, R0, R1) => (sg, q) => { const c = 1 + 0.55 * (Math.abs(q) / (W / 2)) ** 4, t = Math.min(sg, L) / L;
      return c * (sg / R0 + (1 / R1 - 1 / R0) * L / 2.5 * t ** 2.5); };
    return [{ ux: 0, uy: 1, s0: H / 2 - 17, up: true, th: end(17, 15, 3.6) }, { ux: 0, uy: -1, s0: H / 2 - 15, up: true, th: end(15, 16, 4) }];
  }
  if (bend === 'corner') { // the bottom-right corner (nearest the camera) lifts and rolls over; the sheet around it gives
    // (the bend starts at nothing far back from the corner and tightens toward it), so the two edges beside it rise too
    const n = Math.hypot(W, H), ux = W / n, uy = -H / n, L = 46, R1 = 4;
    return [{ ux, uy, s0: (W / 2 * ux - H / 2 * uy) - L, up: true, th: (sg, q) => (L / (3 * R1)) * (Math.min(sg, L) / L) ** 3 * (1 - 0.18 * (q / 30) ** 2) }];
  }
  if (bend === 'middle') { // folded once across the middle, then opened: the crease stays up as a soft ridge and each half
    // slopes down and settles flat on the surface (gravity). Both halves leave the same ridge (no step at the crease) but
    // run out over different lengths, and the ridge rises and falls along the fold: uneven, as paper is
    const a = 0.1, ux = -Math.sin(a), uy = Math.cos(a), top = (q) => 4.2 * (1 + 0.25 * Math.sin(q / 14 + 0.4));
    const shape = (sg, Lc) => (sg >= Lc ? 0 : Math.min(1, sg / 1.4) * (1 - sg / Lc) ** 2);
    const flank = (Lc0, ph) => { const memo = new Map(); // th0 per place along the fold, solved so this flank drops exactly top(q)
      return (sg, q) => { const Lc = Lc0 * (1 + 0.15 * Math.sin(q / 19 + ph)), key = Math.round(q * 20); let th0 = memo.get(key);
        if (th0 === undefined) { const Z = top(q), n = 60, ds = Lc / n; th0 = 3 * Z / Lc;
          for (let it = 0; it < 3; it++) { let d = 0; for (let k = 0; k < n; k++) d += Math.sin(th0 * shape((k + 0.5) * ds, Lc)) * ds; th0 *= Z / d; }
          memo.set(key, th0); }
        return th0 * shape(sg, Lc); }; };
    return [{ ux, uy, s0: 0, up: false, top, th: flank(24, 0.4) }, { ux: -ux, uy: -uy, s0: 0, up: false, flip: true, top, th: flank(31, 2.2) }];
  }
  return [];
}
const integ = (th, s, q) => { // along-the-surface distance and height reached after s cm of paper following th
  const n = Math.max(1, Math.ceil(s / 0.5)), d = s / n; let a = 0, z = 0;
  for (let k = 0; k < n; k++) { const t = th((k + 0.5) * d, q); a += Math.cos(t) * d; z += Math.sin(t) * d; }
  return [a, z];
};
function buildSheet(L, image, pose, panel, paper) {
  const P = { ...PAPER_DEFAULT, ...(paper || {}) }, W = 50, H = 70, grp = new THREE.Group();
  const fine = CTX.detail === 'export' || P.state !== 'normal' || P.bend !== 'flat', nx = fine ? 250 : 100, ny = Math.round(nx * H / W);
  const g = new THREE.PlaneGeometry(W, H, nx, ny), p = g.attributes.position;
  const hf = paperRelief(P.state, W, H, P.seed), bends = P.state === 'pasted' ? [] : paperBends(P.bend, W, H);
  let zmin = Infinity, zmax = -Infinity;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = hf(x, y);
    for (const b of bends) { const s = x * b.ux + y * b.uy - b.s0; if (s <= 0) continue;
      const q = (-x * b.uy + y * b.ux) * (b.flip ? -1 : 1), th = b.th(s, q), [a, h] = integ(b.th, s, q), rel = z, sn = Math.sin(th), cs = Math.cos(th);
      const zz = b.up ? h : b.top(q) - h; // a curl rises from the surface; a fold's flank falls from its ridge to the surface
      const off = (b.up ? -sn : sn) * rel; // the relief rides along the bent paper's normal
      x += b.ux * (a - s + off); y += b.uy * (a - s + off); z = zz + cs * rel; break; }
    p.setXYZ(i, x, y, z); zmin = Math.min(zmin, z); zmax = Math.max(zmax, z);
  }
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - zmin + 0.01);
  g.computeVertexNormals();
  const S = PAPER_STOCK[P.finish], st = { ...S }; delete st.nm; delete st.rough;
  const nm = () => { const t = tex(`tex/${S.nm[0]}_normal.png`, 1).clone(); t.repeat.set(W / S.nm[2], H / S.nm[2]); t.needsUpdate = true; return t; };
  const face = asArt(makeMat('paper', { map: artTexture(printCanvas('poster', W, H, image, PAPER_WHITE)), color: new THREE.Color(1, 1, 1), metalness: 0, ...st,
    normalMap: nm(), normalScale: new THREE.Vector2(S.nm[1], S.nm[1]) }));
  if (S.rough) { const r = tex(`tex/${S.rough}.png`, 1).clone(); r.repeat.set(W / S.nm[2], H / S.nm[2]); r.needsUpdate = true; face.roughnessMap = r; face.roughness = 1; }
  grp.add(new THREE.Mesh(g, face));
  const back = new THREE.Mesh(g.clone(), makeMat('paper', { color: new THREE.Color(PAPER_WHITE), roughness: Math.max(0.7, S.roughness), side: THREE.BackSide, normalMap: nm(), normalScale: new THREE.Vector2(0.4, 0.4) }));
  back.position.z = -0.008; grp.add(back);
  return { grp, w: W, h: H, t: Math.max(0.05, zmax - zmin + 0.02), r: 0.05 };
}

const BUILDERS = { sheet: buildSheet, phone: buildPhone, duo: buildDuo, panel: buildPanel, box: buildBox, mailer: buildMailer, jar: buildJar, cream_jar: buildCreamJar, pouch: buildPouch,
  book: buildBook, magazine: buildMagazine, poster: buildPoster, banner: buildBanner, card: buildCard, letter: buildLetter };

// ---------- poses (fixed per object and angle) ----------
// flat = front up · stand = upright, front to camera · lean = 10° back (strut or slotted base) · side = on its side
// tilt = floating, tipped ~20° toward the camera's left (the cream-jar reference)
const POSE = {
  sheet: ['flat', 'stand', 'flat', 'stand'], phone: ['flat', 'stand', 'flat', 'stand'], duo: ['half', 'stand', 'flat', 'half'], panel: ['stand', 'stand', 'flat', 'stand'],
  box: ['stand', 'stand', 'flat', 'stand'], mailer: ['flat', 'stand', 'flat', 'stand'],
  jar: ['stand', 'stand', 'stand', 'stand'], cream_jar: ['tilt', 'tilt', 'tilt', 'stand'], pouch: ['stand', 'stand', 'flat', 'stand'],
  book: ['flat', 'stand', 'flat', 'stand'], magazine: ['flat', 'stand', 'flat', 'stand'], poster: ['lean', 'lean', 'flat', 'lean'],
  banner: ['stand', 'stand', 'flat', 'stand'], card: ['flat', 'lean', 'flat', 'lean'], letter: ['flat', 'lean', 'flat', 'lean'],
};

// soft contact occlusion: a tight, blurred footprint. Offset toward the cast shadow in objectScene.
function contactShadow(w, h, r, spread, opacity) {
  const px = 1024, pad = spread * 2.5, c = document.createElement('canvas');
  const sx = px / (w + 2 * pad); c.width = px; c.height = Math.max(8, Math.round((h + 2 * pad) * sx));
  // blur via shadowBlur (ctx.filter is ignored by some browsers, which left a hard-edged plate): the shape is drawn
  // off-canvas and only its blurred shadow lands in frame. shadowBlur = 2 sigma.
  const g = c.getContext('2d'), off = c.width * 4;
  g.shadowColor = '#fff'; g.shadowBlur = spread * sx * 2; g.shadowOffsetX = off; g.fillStyle = '#fff';
  g.beginPath(); g.roundRect(pad * sx - off, pad * sx, w * sx, h * sx, Math.min(r * sx, w * sx / 2, h * sx / 2)); g.fill();
  // alphaMap reads COLOUR (green), not transparency: bake the coverage into the colour on an opaque black canvas
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const v = d[i + 3]; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  g.putImageData(id, 0, 0);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w + 2 * pad, h + 2 * pad),
    new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: new THREE.CanvasTexture(c), transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

function placeObject(kind, lookName, image, pose, panel, paper) {
  const L = style.looks[lookName];
  const o = BUILDERS[kind](L, image, pose, panel, paper), inner = o.grp, outer = new THREE.Group();
  inner.traverse((m) => { if (m.isMesh) { m.castShadow = !m.userData.noShadow; m.receiveShadow = !m.userData.noShadow; } }); // screen glass sits 0.03 mm over the body: its own shadow test would band (acne)
  outer.add(inner);
  let foot; // [w, d, r, z-offset]
  if (o.native) {
    if (pose === 'side') { inner.rotation.z = Math.PI / 2; inner.position.set(o.h / 2, o.r, 0); foot = [o.h * 0.85, o.r * 0.7, o.r * 0.35, 0]; }
    else if (pose === 'tilt') { // hovering just above the surface; its shadow stays wide and soft
      inner.rotation.set(0.14, 0, 0.36); inner.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(inner); inner.position.y = -bb.min.y + o.r * 0.45;
      foot = [o.w * 1.05, o.w * 0.95, o.r, 0];
    }
    else foot = o.foot ? [...o.foot, 1, 0] : [o.w * 0.94, o.w * 0.94, o.r, 0];
  } else if (pose === 'stand') {
    inner.position.set(0, o.h / 2, -o.t / 2); foot = [o.w, Math.max(o.t, 0.4), 0.3, 0];
  } else if (pose === 'lean') {
    const th = THREE.MathUtils.degToRad(10), piv = new THREE.Group();
    outer.remove(inner); piv.add(inner); outer.add(piv);
    inner.position.set(0, o.h / 2, -o.t);
    let lift = o.t * Math.sin(th);
    if (o.base) { // slotted stand in the finish's secondary material
      const [bw, bh, bd] = o.base, base = new THREE.Mesh(new RoundedBoxGeometry(bw, bh, bd, 3, Math.min(0.3, bh / 3)), partMat(L));
      base.position.set(0, bh / 2, -bd * 0.2); base.castShadow = base.receiveShadow = true; outer.add(base);
      lift += bh * 0.55; foot = [bw, bd, 0.3, -bd * 0.2];
    } else foot = [o.w, o.t + 1, 0.3, -o.t];
    piv.rotation.x = -th; piv.position.y = lift;
    if (o.strut) { // a frame strut from the back to the floor, like a desk frame
      const ph = o.h * 0.55, P = new THREE.Vector3(0, ph * Math.cos(th) + lift, -ph * Math.sin(th) - o.t * Math.cos(th));
      const Q = new THREE.Vector3(0, 0, P.z - P.y * 0.42), d = Q.clone().sub(P);
      const strut = new THREE.Mesh(new RoundedBoxGeometry(4, d.length(), 0.6, 2, 0.2), frameMat(L));
      strut.position.copy(P).add(Q).multiplyScalar(0.5);
      strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      strut.castShadow = strut.receiveShadow = true; outer.add(strut);
    }
  } else { // flat, front up
    inner.rotation.x = -Math.PI / 2; foot = [o.w - 0.1, o.h - 0.1, o.r, 0];
    // settle like gravity would: anything below the back (a camera bump) props that end up, so the item rocks onto the
    // bump and its far edge. Scan small tilts both ways, lift each so its lowest point touches, keep the tilt with the
    // LOWEST centre of mass (the body's centre, not the bump-skewed bbox). A flat-backed item stays flat.
    const com = new THREE.Vector3(0, 0, (o.t ?? 0.8) / 2); let best = null;
    for (let k = -60; k <= 60; k++) {
      inner.rotation.x = -Math.PI / 2 + k * 0.0008; inner.position.y = 0; inner.updateMatrixWorld(true);
      const lift = -new THREE.Box3().setFromObject(inner).min.y, c = inner.localToWorld(com.clone()).y + lift;
      if (!best || c < best.c - 1e-6) best = { rx: inner.rotation.x, lift, c };
    }
    inner.rotation.x = best.rx; inner.position.y = best.lift;
  }
  return { obj: outer, foot, height: o.native && pose !== 'side' ? o.h : (pose === 'flat' ? o.t : o.h) };
}

// ---------- surfaces: relief on whatever the object stands on ----------
// photo textures (from /Downloads/images_textures, made seamless + depth maps): one surface each
// plus the user's own, made from their photos (pipeline/texture_import.py), served from their Textures folder
const userTextures = SERVER ? await fetch('/usertex/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => []) : (await listTextures()).map(withUrls); // web: kept in this browser
export const PHOTO = Object.fromEntries([...(await (await fetch(here('tex/photo/photo.json'))).json()), ...userTextures].map((t) => [t.id, t]));
export const texURL = (t, kind) => { if (t.urls) return t.urls[kind]; /* web: the browser's own copies */ const name = `${t.file}_${kind}.${kind === 'normal' || kind === 'rough' ? 'png' : kind === 'height' ? 'bin' : 'jpg'}`; return t.user ? `/usertex/${name}` : here(`tex/photo/${name}`); };
export function addTexture(t) { PHOTO[t.id] = t; SURFACES[t.id] = t.label; studioTex(t); }
export function dropTexture(id) { delete PHOTO[id]; delete SURFACES[id]; delete USER_RELIEF[id]; delete RELIEF_DEPTH[id]; }
// a photo texture wraps the whole set piece (Material); one added under Studio is a studio surface instead (studioTex)
const isPhoto = (k) => !!PHOTO[k] && PHOTO[k].cat !== 'studio';
export const SURFACES = { plastic: 'Plain', ribs: 'Ribs', ripple: 'Ripple', wave: 'Wave', dune: 'Dune', cloth: 'Soft cloth', pillow: 'Pillow', facets: 'Facets', folds: 'Folded slats', basin: 'Basin', scales: 'Scales', weave: 'Basket weave', hexes: 'Honeycomb', louvres: 'Grooves', stone: 'Rough stone', slate: 'Cleft slate', woodgrain: 'Wood grain', leather: 'Pebble leather', cells: 'Organic cells', rain: 'Rain ripples', chevron: 'Chevron', bricks: 'Brick bond', pyramids: 'Pyramids', rings: 'Rings', cement: 'Micro cement', perforated: 'Perforated metal', shale: 'Broken shale', jelly: 'Jelly', liquid: 'Liquid', ...Object.fromEntries(Object.values(PHOTO).filter((t) => t.cls !== 'mineral' || t.user).map((t) => [t.id, t.label])) }; // stone removed
const photoCache = new Map();
function photoMap(info, kind) {
  const key = info.file + kind;
  if (!photoCache.has(key)) {
    const t = loader.load(texURL(info, kind));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16;
    t.colorSpace = kind === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    photoCache.set(key, t);
  }
  return photoCache.get(key);
}
// a photo surface at real scale: span (cm) / tile_cm repeats; light, shadow and grade stay the house rig
// shading per material class (photo.json): fur/suede are soft-sheened fibres, brushed metal is anisotropic with a faint
// thin-film split, flat classes are matte and low-relief. Wear (dust · scratches · smudges) is a SEPARATE layer: the
// texture stays pristine and debris.png is blended on top at its own fixed scale (30 cm per tile).
let debrisTex = null;
const WEAR_CM = [18, 40, 30]; // dust, scratches, smudges: real cm per tile of debris.png (pipeline/wear.py)
function photoMat(id, span) {
  const t = PHOTO[id], rep = Math.max(1, span / (t.tile_cm * (CTX.texScale ?? 1))), ns = t.normal_scale ?? 0.6;  // texScale: Big 1 · Medium 0.5 · Small 0.25
  const map = photoMap(t, 'albedo').clone(), nrm = photoMap(t, 'normal').clone(), rgh = photoMap(t, 'rough').clone();
  for (const x of [map, nrm, rgh]) { x.repeat.set(rep, rep); x.needsUpdate = true; }
  // exposure: the de-lit albedos are scan-bright; at the house key + fill a light surface would sit in the tone
  // curve's shoulder, flattening top vs front and erasing the item's shadow. 0.5 puts them where a set is exposed.
  const sf = CTX.surf || SURF_DEFAULT, gk = sf.style === 'none' ? 0 : Math.min(2.3, sf.grain / SURF_DEFAULT.grain), gd = gloss2rough(sf.gloss) - gloss2rough(SURF_DEFAULT.gloss);
  const p = { map, color: new THREE.Color(0.5, 0.5, 0.5), normalMap: nrm, normalScale: new THREE.Vector2(ns * gk, ns * gk), roughness: Math.min(1, Math.max(0.04, t.roughness / 0.85 + gd)), roughnessMap: rgh, metalness: t.metalness, specularIntensity: t.specular ?? 0.5 }; // roughnessMap (texture_pass.py): duller in crevices and grime, map mean ~0.85
  if (t.profile === 'fluff') Object.assign(p, { sheen: 1, sheenRoughness: 0.32, sheenColor: new THREE.Color(1, 1, 1) });        // fibres: soft rim glow, no gloss
  else if (t.sheen) Object.assign(p, { sheen: t.sheen, sheenRoughness: 0.6, sheenColor: new THREE.Color(1, 1, 1) });
  if (t.profile === 'brushed') Object.assign(p, { anisotropy: 0.85, anisotropyRotation: t.brush_angle ?? 0,                    // highlight stretched across the brushing
    iridescence: 0.22, iridescenceIOR: 1.7, iridescenceThicknessRange: [180, 420] });                                          // faint spectral separation in the highlight
  const m = new THREE.MeshPhysicalMaterial(p);
  m.userData.surfPhoto = { ns, r: p.roughness, gk, gd }; // for applyLive
  // wear: only the kinds that make sense for this material (photo.json "wear")
  const allow = t.wear || ['dust', 'scratch', 'smudge'];
  const w = (CTX.debris || [0, 0, 0]).map((v, i) => (allow.includes(['dust', 'scratch', 'smudge'][i]) ? v : 0));
  const wear = w.some((v) => v > 0);
  if (wear || t.notile) {
    if (wear && !debrisTex) { debrisTex = loader.load(here('tex/photo/debris.png')); debrisTex.wrapS = debrisTex.wrapT = THREE.RepeatWrapping; debrisTex.colorSpace = THREE.NoColorSpace; }
    m.onBeforeCompile = (sh) => {
      sh.uniforms.debrisMap = { value: debrisTex }; sh.uniforms.debrisW = { value: new THREE.Vector3(...w) }; sh.uniforms.debrisMetal = { value: t.metalness };
      const tc = t.tile_cm * (CTX.texScale ?? 1); sh.uniforms.debrisRep = { value: new THREE.Vector3(...WEAR_CM.map((cm) => tc / cm)) }; // wear keeps its own real scale
      let f = `uniform sampler2D debrisMap; uniform vec3 debrisW; uniform vec3 debrisRep; uniform float debrisMetal;
        float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3. - 2. * u);
          return mix(mix(hsh(i), hsh(i + vec2(1, 0)), u.x), mix(hsh(i + vec2(0, 1)), hsh(i + vec2(1, 1)), u.x), u.y); }
        // repeat-breaking: every tile cell samples the texture at its own random offset; neighbours blend smoothly
        vec4 noTile(sampler2D tx, vec2 uv) {
          vec2 q = uv * 1.7, p = floor(q), fr = fract(q), dx = dFdx(uv), dy = dFdy(uv); vec4 acc = vec4(0.), acc2 = vec4(0.); float wt = 0., w2 = 0.;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {   // cells smaller than a tile, soft jittered falloff: no grid
            vec2 g = vec2(i, j), c = p + g, r = g - fr + vec2(hsh(c), hsh(c + 17.3));
            float k = exp(-2.2 * dot(r, r)); vec4 sm = textureGrad(tx, uv + vec2(hsh(c + 3.1), hsh(c + 9.7)), dx, dy);
            acc += k * sm; wt += k; w2 += k * k; }
          vec4 mean = textureGrad(tx, uv, dx * 64., dy * 64.);                         // blending lowers contrast:
          return mean + (acc / wt - mean) * wt / sqrt(w2);                             // restore it (variance-preserving blend)
        }
        // wear sampled at two unrelated scales/rotations, mixed by a slow patchy mask: no visible tile, uneven density
        vec3 wearAt(vec2 uv) {
          vec3 o = vec3(0.);
          for (int c = 0; c < 3; c++) {                                                    // each layer at its own real scale
            vec2 du = uv * debrisRep[c], ru = mat2(.8, -.6, .6, .8) * du * 1.618 + vec2(.37, .71);
            float mk = smoothstep(.3, .7, vnoise(du * .41 + 5.3 + float(c) * 7.));
            o[c] = mix(texture2D(debrisMap, du)[c], texture2D(debrisMap, ru)[c], mk);
          }
          float density = smoothstep(.1, .9, vnoise(uv * debrisRep.z * .23 + 11.7));      // some areas cleaner than others
          return o * debrisW * mix(.4, 1.2, density);
        }\n`;
      sh.fragmentShader = f + sh.fragmentShader;
      if (t.notile) sh.fragmentShader = sh.fragmentShader
        .replace('vec4 sampledDiffuseColor = texture2D( map, vMapUv );', 'vec4 sampledDiffuseColor = noTile( map, vMapUv );')
        .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = noTile( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;');
      if (wear) sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 dbr = wearAt(vMapUv);
          float lum0 = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
          diffuseColor.rgb = mix(diffuseColor.rgb, lum0 > .55 ? diffuseColor.rgb * .8 : vec3(.62), clamp(dbr.r * .45, 0., 1.));  // dust: a light colour shift only
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum0 > .55 ? .5 : .6), clamp(dbr.g * .12, 0., 1.));`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          // wear lives in roughness: dust and scratches scatter light; grease (prints, smears) dulls gloss but polishes matte
          roughnessFactor = clamp(roughnessFactor + dbr.r * .55 + dbr.g * (roughnessFactor < .5 ? .55 : .2), 0., 1.);
          roughnessFactor = mix(roughnessFactor, roughnessFactor < .5 ? roughnessFactor + .28 : roughnessFactor * .55, clamp(dbr.b * (debrisMetal > .5 ? .6 : .85), 0., 1.));`);
    };
    m.customProgramCacheKey = () => `photo-${t.notile ? 'nt' : ''}-${wear ? 'w' : ''}`;
  }
  return m;
}

// moulded-plastic reliefs, height 0..1. Same formulas in pipeline/relief_thumbs.py (keep in sync).
const frac = (v) => v - Math.floor(v), TAU = Math.PI * 2;
// relief depth in phone units (cm): long, gentle forms need more depth than fine ribs to read at all
// soft reliefs give under the item: it presses in by SINK cm along its own outline and the material rises back over ~2 cm
const RELIEF_SINK = { dune: 0.25, cloth: 0.3, pillow: 0.5 };
function footDist(px, pz) { // signed distance (cm) from the item's footprint, in set coordinates (CTX.foot, set in objectScene)
  const f = CTX.foot; if (!f) return 1e9;
  const c = Math.cos(f.yaw), sn = Math.sin(f.yaw), lx = px * c - pz * sn, lz = px * sn + pz * c - f.fz;
  const qx = Math.abs(lx) - (f.fw / 2 - f.fr), qz = Math.abs(lz) - (f.fd / 2 - f.fr);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - f.fr;
}
// Texture size for reliefs: pattern AND depth shrink together (a true miniature, same character)
const reliefScale = () => ({ big: 1, medium: 0.6, small: 0.35 })[CTX.texSize] ?? 1;
// depth shrinks more slowly than the pattern (square root): a finer size still reads as relief instead of going flat
const reliefDepthScale = () => Math.sqrt(reliefScale());
// contact occlusion baked into the relief's vertex colours: the fill (unshadowed IBL) is blocked near the item's edge
const reliefAO = (x, z) => (CTX.foot ? 1 - 0.6 * Math.exp(-Math.max(footDist(x, z), 0) / 1.1) : 1);
function reliefY(surface, x, z, s, dep, edge = 1) { // x, z in set coordinates; returns the surface height (<= 0)
  const rs = reliefScale(), y = -dep * Math.sqrt(rs) * (1 - reliefAt(surface, x / (s * rs), z / (s * rs))) * edge, sink = RELIEF_SINK[surface];
  if (!sink || !CTX.foot) return y;
  // under the item the material is pressed toward -sink but keeps a third of its folds (it nestles, not a flat pad);
  // it recovers over ~4 cm, so the press reads as a soft hollow, never a plateau with an edge
  const t = Math.min(1, Math.max(0, (footDist(x, z) + 0.5) / 4.5)), k = t * t * (3 - 2 * t), yin = -sink + 0.33 * (y + dep * Math.sqrt(rs) * 0.5);
  return yin + (y - yin) * k;
}
const RELIEF_DEPTH = { cement: 0.12, perforated: 0.3, shale: 2.2, jelly: 1.2, liquid: 1.0, ribs: 0.32, ripple: 0.32, wave: 0.36, dune: 0.9, facets: 2.6, folds: 0.4, basin: 1.8, louvres: 0.35, cloth: 2.4, pillow: 1.1, scales: 0.7, weave: 0.5, hexes: 0.6, stone: 1.4, slate: 1.4, woodgrain: 0.35, leather: 0.18, cells: 0.8, rain: 0.45, chevron: 0.6, bricks: 0.7, pyramids: 1.0, rings: 0.45 };
// a relief's own material character (the set paint is still the finish's plastic, tinted by the Set pad): perforated sheet is
// satin metal, jelly a wet gel, liquid a glossy pour, shale a dull stone with a little sheen on its broken faces
const RELIEF_MAT = { perforated: { color: lin(0.45, 0.45, 0.45), metalness: 0.85, roughness: 0.36 }, shale: { roughness: 0.55 },
  jelly: { color: lin(0.45, 0.45, 0.45), roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.22, sheen: 0.3, sheenRoughness: 0.4, sheenColor: new THREE.Color(1, 1, 1), specularIntensity: 0.6 }, // a mid-tone gel base: the Set colour shows at full strength
  liquid: { metalness: 0.35, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.18, specularIntensity: 1 } }; // soft coats: a studio softbox gives broad sheens, not a pinpoint glint on every bump (those read as dotted lights)
// cavities darken (vertex colour): the holes of a perforated sheet fall to black, shale cracks to deep shade. [amount, falloff]
const RELIEF_CAV = { shale: [0.45, 2] };
// surfaces that wear real texture maps (their fine detail is finer than any mesh could carry), at real scale and
// following Texture size: micro cement (pipeline/cement_tex.py, 30 cm a tile at Big) and perforated metal
// (pipeline/perforated_tex.py, one period of the staggered hole grid: pitch wide, 2 x 0.866 pitch tall; 1 cm pitch at Big)
const MAPPED = { cement: { f: 'cement', w: 30, h: 30 }, perforated: { f: 'perf', w: 1, h: 1.732 } };
// your own Studio surfaces (pipeline/texture_import.py add_studio): a photo's forms as a seamless height field, built as
// geometry like every studio relief (reliefAt) -- 30 cm a tile at Big (follows Texture size), 0.8 cm deep, in the Set's
// paint, fading toward a set's rim. The heights are fetched at start; a build waits for them (texturesSettled)
const USER_RELIEF = {};
function studioTex(t) {
  if (t.cat !== 'studio' || !t.relief) return;
  const R = USER_RELIEF[t.id] = { n: t.n || 512, T: t.tile_cm || 30, h: null }; RELIEF_DEPTH[t.id] = t.depth || 0.8;
  let done; const p = new Promise((r) => { done = r; }); texPending.add(p);
  fetch(texURL(t, 'height')).then((r) => r.arrayBuffer()).then((b) => { const u = new Uint16Array(b), h = new Float32Array(u.length); for (let k = 0; k < u.length; k++) h[k] = u[k] / 65535; R.h = h; })
    .catch(() => {}).finally(() => { texPending.delete(p); done(); });
}
const userHeight = (R, x, z) => { // bilinear, wrapping: the tile repeats seamlessly
  const n = R.n, u = x / R.T * n, v = z / R.T * n, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, w = (a) => ((a % n) + n) % n;
  const i0 = w(i), i1 = w(i + 1), j0 = w(j) * n, j1 = w(j + 1) * n, h = R.h;
  return (h[j0 + i0] * (1 - fx) + h[j0 + i1] * fx) * (1 - fz) + (h[j1 + i0] * (1 - fx) + h[j1 + i1] * fx) * fz; };
for (const t of Object.values(PHOTO)) studioTex(t);
function surfaceMaps(surface, m, uCm, vCm) { // uCm, vCm: how many cm one UV unit spans along u and v
  const M = MAPPED[surface]; if (!M) return m; const k = reliefScale();
  const t = (n, cs) => { const x = tex(`tex/${M.f}_${n}`, 1).clone(); x.repeat.set(uCm / (M.w * k), vCm / (M.h * k)); x.colorSpace = cs; x.anisotropy = 16; x.needsUpdate = true; return x; };
  m.map = t('albedo.jpg', THREE.SRGBColorSpace); m.normalMap = t('normal.png', THREE.NoColorSpace); m.roughnessMap = t('rough.png', THREE.NoColorSpace);
  m.normalScale.set(1, 1); if (m.userData.surfMat) m.userData.surfMat = { ...m.userData.surfMat, flake: true, r: m.roughness }; m.needsUpdate = true; return m; // flake: the Surface pad keeps gloss, leaves the maps alone
}
const cavity = (surface, x, z, s) => { const c = RELIEF_CAV[surface]; if (!c) return 1; const rs = reliefScale(); return 1 - c[0] * Math.pow(1 - Math.min(1, Math.max(0, reliefAt(surface, x / (s * rs), z / (s * rs)))), c[1]); };
const sstep = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
// shared pieces for the natural reliefs (pipeline/relief_thumbs.py mirrors them): a smooth value noise, its fractal sum,
// and jittered cells (distance to the nearest and second-nearest cell centre)
const hash2 = (i, j) => frac(Math.sin(i * 127.1 + j * 311.7) * 43758.5453);
const vnoise = (x, z) => { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz), a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
const fbm = (x, z, o) => { let sum = 0, amp = 0.5, f = 1, n = 0; for (let k = 0; k < o; k++) { sum += amp * vnoise(x * f + k * 17.3, z * f - k * 9.1); n += amp; amp *= 0.5; f *= 2.03; } return sum / n; };
const cellsAt = (x, z) => { const i = Math.floor(x), j = Math.floor(z); let f1 = 9, f2 = 9;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const cx = i + di + 0.15 + 0.7 * hash2(i + di, j + dj), cz = j + dj + 0.15 + 0.7 * hash2(i + di + 31.4, j + dj + 71.7), d = Math.hypot(x - cx, z - cz);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; }
  return [f1, f2]; };
// one layer of shale plates: the nearest jittered cell picks its level and tilt; neighbouring plates meet in a ledge, cracked at the seam
function shalePlate(u, v, k) { const i = Math.floor(u), j = Math.floor(v); let f1 = 9, f2 = 9, ci = 0, cj = 0, px = 0, pz = 0;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj, cx = ii + 0.15 + 0.7 * hash2(ii, jj), cz = jj + 0.15 + 0.7 * hash2(ii + 31.4, jj + 71.7), d = Math.hypot(u - cx, v - cz);
    if (d < f1) { f2 = f1; f1 = d; ci = ii; cj = jj; px = u - cx; pz = v - cz; } else if (d < f2) f2 = d; }
  const lv = hash2(ci + 5.1 + k, cj - 2.7), tx = hash2(ci - 8.3, cj + 4.4 + k) - 0.5, tz = hash2(ci + 2.9 + k, cj + 13.1) - 0.5;
  return (0.22 + 0.5 * lv + 1.1 * (tx * px + tz * pz)) * (0.9 + 0.1 * sstep((f2 - f1) / 0.04)); }
function reliefAt(kind, x, z) { // object-local, in "phone units" (scaled by the scene)
  { const U = USER_RELIEF[kind]; if (U) return U.h ? userHeight(U, x, z) : 0.5; } // your own Studio surface: its height field
  // micro cement: a gentle trowel undulation in the mesh; the fine detail (sand, pores, cracks, clouds) is in its maps
  if (kind === 'cement') return 0.5 + 0.5 * (2 * fbm(x / 9, z / 9, 3) - 1);
  // perforated metal: sheets meeting in shallow seams every 36 cm (the punched holes are texture maps: crisp at any size)
  if (kind === 'perforated') { const S = 36, e = Math.min(Math.abs(frac(x / S) - 0.5), Math.abs(frac(z / S) - 0.5)) * S; return 0.3 + 0.7 * sstep((e - 0.25) / 0.3); } // sheet seams; the holes are maps (surfaceMaps)
  // broken shale: angular plates at their own levels and tilts, sharp ledges between them, chipped faces, cracks
  if (kind === 'shale') { const P1 = shalePlate(x / 7 + 0.35 * fbm(x / 5, z / 5, 2), z / 4.2 + 0.35 * fbm(x / 5 + 9.2, z / 5, 2), 0), P2 = shalePlate(x / 2.9 + 0.3 * fbm(x / 3, z / 3, 2) + 4.1, z / 2.1 - 2.3, 7.7), r = 1 - Math.abs(2 * fbm(x / 1.4 + 3.3, z / 1.4, 3) - 1);
    return Math.min(1, Math.max(0, 0.7 * P1 + 0.3 * P2 + 0.07 * r * r + 0.04 * fbm(x * 1.7, z * 1.7, 2) + 0.1 * fbm(x / 16, z / 16, 2) - 0.08)); }
  // jelly: soft gel drops of different sizes melting into each other (a sum of round blobs, softly clipped)
  if (kind === 'jelly') { const C = 3.4, i = Math.floor(x / C), j = Math.floor(z / C); let F = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj, cx = (ii + 0.15 + 0.7 * hash2(ii, jj)) * C, cz = (jj + 0.15 + 0.7 * hash2(ii + 31.4, jj + 71.7)) * C, r = C * (0.24 + 0.18 * hash2(ii - 4.7, jj + 8.1)), d = Math.hypot(x - cx, z - cz) / r; F += Math.exp(-d * d); }
    return 1 - Math.exp(-2.6 * F); }
  // liquid: a slow glossy pour, long warped swells with no repeat
  if (kind === 'liquid') { const u = x + 7 * fbm(x / 20, z / 20, 3), v = z + 7 * fbm(x / 20 + 5.2, z / 20 + 1.3, 3); return 0.5 + 0.35 * Math.sin(u / 1.7) + 0.15 * Math.sin(v / 3.7 + u / 5); } // flowing satin bands
  // natural: split stone, sandblasted wood, pebble-grain leather, organic cells, rain on water
  // cleft slate: split plates stacked at a few levels, ragged stepped edges, a fine grain along the cleavage
  if (kind === 'slate') { const t = Math.min(4.999, Math.max(0, (fbm(x / 11 + 0.4 * fbm(x / 3.5, z / 3.5, 2), z / 11, 3) - 0.22) / 0.56 * 5)), f = t - Math.floor(t); return (Math.floor(t) + 0.4 * f + 0.6 * sstep((f - 0.74) / 0.26)) / 5 + 0.07 * fbm(x * 0.6, z * 2.4, 2) + 0.1 * fbm(x / 2.2 + 3, z / 2.2, 3); } // + a broken face on every plate // each plate tilts gently, then breaks in a step
  if (kind === 'stone') { const n = fbm(x / 7, z / 7, 5), r = 1 - Math.abs(2 * fbm(x / 3.3 + 5, z / 3.3, 3) - 1); return 0.65 * n + 0.35 * r * r; } // rock with ridged breaks
  // wood grain: the rings wander and vary in width; late wood stands up, early wood is worn low
  if (kind === 'woodgrain') { const u = x + 5.5 * fbm(x / 14, z / 34, 3) + 1.6 * Math.sin(z / 11 + x / 23), p = frac(u / 1.3 + 0.45 * fbm(x / 5, z / 16, 2)); return 0.12 + 0.8 * sstep(1 - Math.abs(p - 0.82) / 0.18) + 0.08 * fbm(x * 1.5, z / 4, 2); } // late wood stands up, early wood worn low
  if (kind === 'leather') { const [a, b] = cellsAt(x / 0.95, z / 0.95); return Math.pow(sstep((b - a) / 0.35), 0.7) * (0.85 + 0.15 * fbm(x / 2, z / 2, 2)); } // pebbles, creased between
  if (kind === 'cells') { const [a, b] = cellsAt(x / 3.6 + 0.6 * fbm(x / 9, z / 9, 2), z / 3.6 + 0.4 * fbm(x / 11 + 3, z / 11, 2)); const t = a / Math.max(1e-4, 0.5 * (a + b)); return Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.2))); } // a round dome per cell, falling to its own border (t = 1)
  if (kind === 'rain') { let h = 0; for (const [cx, cz, l, ph] of [[-5, 4, 2.6, 0], [8, -6, 3.0, 1.7], [3, 11, 2.3, 3.1]]) { const d = Math.hypot(x - cx, z - cz); h += Math.cos(d * TAU / l + ph) * Math.exp(-d / 10); } return Math.min(1, Math.max(0, 0.5 + h / 2.6)); } // drops on a pond, rings crossing
  // repeating lines and strong shapes
  if (kind === 'chevron') { const u = z + Math.abs(frac(x / 6) - 0.5) * 6, p = frac(u / 2.4); return sstep(1 - Math.abs(2 * p - 1) * 1.15); } // zigzag ridges
  if (kind === 'bricks') { const bw = 6, bh = 2.4, row = Math.floor(z / bh), xo = x + (row & 1 ? bw / 2 : 0), fx = frac(xo / bw) * bw, fz = frac(z / bh) * bh, e = Math.min(fx, bw - fx, fz, bh - fz); return sstep((e - 0.12) / 0.35); } // running bond, bevelled joints
  if (kind === 'pyramids') { const c = 3.2, fx = Math.abs(frac(x / c) - 0.5) * 2, fz = Math.abs(frac(z / c) - 0.5) * 2; return 1 - Math.max(fx, fz); } // four crisp faces per stud
  if (kind === 'rings') { const c = 5, d = Math.hypot(frac(x / c) - 0.5, frac(z / c) - 0.5) * c; return sstep(1 - Math.abs(d - 1.6) / 0.38); } // stamped circles
  if (kind === 'ribs') { const chev = 3.5 * Math.max(0, 1 - Math.abs(x) / 14); return (Math.pow(0.04 + 0.96 * (0.5 + 0.5 * Math.cos((z + chev) * Math.PI * 2 / 2.4)), 0.6) - 0.144) / 0.856; } // no needle-thin valley
  if (kind === 'wave') return 0.5 + 0.5 * Math.sin((z + 1.4 * Math.sin(x * TAU / 20)) * TAU / 3.2);                 // undulating ridges
  if (kind === 'dune') { // wind ripples: slow windward rise, steep lee face, wandering crests, a long swell underneath
    const u = z + 1.6 * Math.sin(x / 7) + 0.7 * Math.sin(x / 2.9 + 1.3), p = frac(u / 4.4);
    const r = p < 0.78 ? p / 0.78 : (1 - p) / 0.22; return 0.75 * (r * r * (3 - 2 * r)) + 0.25 * (0.5 + 0.5 * Math.sin(x / 11 + z / 17));
  }
  if (kind === 'cloth') return 0.5 + 0.22 * Math.sin(x * 0.33 + z * 0.11) + 0.16 * Math.sin(-x * 0.16 + z * 0.42 + 2) + 0.08 * Math.sin(x * 0.71 - z * 0.52 + 4) + 0.04 * Math.sin(x * 1.3 + z * 1.1); // soft drape, no sharp edges
  // from the projection-mapping references: faceted folds, folded slats, stepped terraces, a stepped basin,
  // bumps + pits, deep louvres. Hard, crisp forms (sharp light/shadow breaks) next to the soft ones above.
  if (kind === 'facets') { // continuous low-poly folds: random heights on a triangular lattice, linear across each triangle
    const a = x / 4.5, b = (x * 0.5 + z * 0.866) / 4.5, ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib;
    const hv = (i, j) => frac(Math.sin(i * 127.1 + j * 311.7) * 43758.5453);
    return fa + fb < 1 ? hv(ia, ib) + (hv(ia + 1, ib) - hv(ia, ib)) * fa + (hv(ia, ib + 1) - hv(ia, ib)) * fb
      : hv(ia + 1, ib + 1) + (hv(ia, ib + 1) - hv(ia + 1, ib + 1)) * (1 - fa) + (hv(ia + 1, ib) - hv(ia + 1, ib + 1)) * (1 - fb);
  }
  if (kind === 'folds') { const u = x + 0.55 * Math.abs(z); const p = frac(u / 2.2); return p < 0.52 ? 1 : p < 0.64 ? 1 - sstep((p - 0.52) / 0.12) : p > 0.95 ? sstep((p - 0.95) / 0.05) * 0.0 : 0; } // slats folded along one crease (bevel >= 2 verts)
  if (kind === 'basin') { const d = Math.hypot(x - 6, z + 4), t = d / 2.6, f = t - Math.floor(t); return Math.min(1, (Math.floor(t) + sstep((f - 0.8) / 0.2)) / 7); } // concentric steps down to a hole, bevelled
  if (kind === 'scales') { // overlapping fish scales: rows offset by half, each scale a dome rising from its lower rim
    const S = 3.2, j = Math.floor(z / (S * 0.6)); let h = 0;
    for (const dj of [0, -1]) { const r = j + dj, xo = x / S + (r & 1 ? 0.5 : 0), fx = xo - Math.floor(xo) - 0.5, fz = z / (S * 0.6) - r;
      const d = Math.hypot(fx, (fz - 0.05) * 0.9) / 0.62; h = Math.max(h, sstep(1 - d) * (0.55 + 0.45 * Math.min(1, fz + 0.2))); }
    return h; }
  if (kind === 'weave') { // basket weave: 3 strands per cell, cells alternate direction, strands arch over and under
    const C = 3.6, ci = Math.floor(x / C) + Math.floor(z / C), across = ci & 1, u = across ? z : x, along = across ? x : z;
    const strand = Math.pow(Math.abs(Math.sin(Math.PI * u / (C / 3))), 0.55), arch = 0.62 + 0.38 * Math.sin(Math.PI * (along / C - Math.floor(along / C)));
    return strand * arch; }
  if (kind === 'hexes') { // honeycomb: soft domed cells, rounded grooves between them
    const R = 2.6, ax = x / R, az = z / (R * 0.866), row = Math.floor(az), ox = ax + (row & 1 ? 0.5 : 0); let best = 9;
    for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1], [0, -1], [1, -1], [-1, -1]]) { const rr = row + dj, cx = Math.floor(ox) + di + 0.5 - (rr & 1 ? 0.5 : 0) + ((row & 1) ? 0 : 0), cz = rr + 0.5;
      best = Math.min(best, Math.hypot((ax - cx) , (az - cz) * 0.866)); }
    return Math.pow(sstep(1 - best / 0.62), 0.6); }
  if (kind === 'louvres') { const p = frac(z / 1.6); return p < 0.6 ? 1 : p < 0.78 ? 1 - sstep((p - 0.6) / 0.18) : p > 0.84 ? sstep((p - 0.84) / 0.16) : 0; } // deep grooves, bevelled lips (>= 3 verts: no dashed sparkle)
  if (kind === 'pillow') { const cx = frac(x / 8) - 0.5, cz = frac(z / 8) - 0.5; return (Math.pow(0.03 + 0.97 * Math.max(0, Math.cos(Math.PI * cx) * Math.cos(Math.PI * cz)), 0.45) - 0.207) / 0.793; } // quilted cushions, pinched seams (not knife-thin)
  const d = Math.hypot(x - 6, z + 4); return 0.5 + 0.5 * Math.cos(d * Math.PI * 2 / 2.6) * Math.exp(-d / 40);
}

// a slab of the finish's plastic: top at y = 0, centred at (cx, cz); `s` = scene scale
// box-projected UVs at real scale: 1 UV unit = `span` along whichever axis a face looks down, so a tall
// column's sides keep the same texel size as its top (RoundedBoxGeometry maps every face 0..1 = stretched)
function boxUV(g0, span) {
  // per TRIANGLE, not per vertex: a triangle whose corners picked different projections got a UV seam inside it,
  // and the normal map's tangent frame blew up there (sparkling streaks at the rounded corners)
  const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, uv = g.attributes.uv, n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); c.fromBufferAttribute(p, t + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)); const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let k = t; k < t + 3; k++) {
      const x = p.getX(k) / span, y = p.getY(k) / span, z = p.getZ(k) / span;
      if (ay >= ax && ay >= az) uv.setXY(k, x + 0.5, z + 0.5); else if (ax >= az) uv.setXY(k, z + 0.5, y + 0.5); else uv.setXY(k, x + 0.5, y + 0.5);
    }
  }
  uv.needsUpdate = true; return g;
}
// fur / pile: shell layers. Stacked planes share one strand texture; each layer keeps fewer strands (rising alpha
// threshold) so strands taper to tips, and lower layers are darker (self-shadowing): soft, deep pile with real
// silhouettes on the surface instead of a flat photo of fur. Heights in cm (scaled by the set scale s).
const FUR = { // H: pile height (cm) · strand: strand width (cm) · clump: how strongly strands bunch · lean: comb direction
  '18_2_7998_grey-fleece-pile': { H: 0.45, strand: 0.035, clump: 0.55, lean: [0.12, 0.06], N: 14 },
  '18_7995_ribbed-grey-carpet': { H: 0.28, strand: 0.06, clump: 0.35, lean: [0.05, -0.03], N: 10 },   // short, coarse, uneven tips
};
let strandTex = null;
function strands() { // 512² tileable: per-pixel strand roots, thinned by a soft clump field (strands bunch into tufts)
  if (strandTex) return strandTex;
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), id = g.createImageData(N, N);
  const clump = new Float32Array(N * N), K = 24, cx = [], cy = [];
  for (let i = 0; i < K; i++) { cx.push(Math.random() * N); cy.push(Math.random() * N); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let d = 1e9; for (let i = 0; i < K; i++) { const dx = Math.min(Math.abs(x - cx[i]), N - Math.abs(x - cx[i])), dy = Math.min(Math.abs(y - cy[i]), N - Math.abs(y - cy[i])); d = Math.min(d, dx * dx + dy * dy); } clump[y * N + x] = Math.exp(-d / (2 * 38 * 38)); }
  for (let i = 0; i < N * N; i++) { const v = Math.random(); id.data[i * 4] = id.data[i * 4 + 1] = v * 255; id.data[i * 4 + 2] = clump[i] * 255; id.data[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0); strandTex = new THREE.CanvasTexture(c); strandTex.wrapS = strandTex.wrapT = THREE.RepeatWrapping; strandTex.colorSpace = THREE.NoColorSpace;
  strandTex.magFilter = THREE.NearestFilter; return strandTex;
}
function furShells(surface, w, d, cx, cz, s) {
  const t = PHOTO[surface], P = t && FUR[t.file]; if (!P) return null;
  const grp = new THREE.Group(), span = Math.max(w, d) / s, rep = Math.max(1, span / (t.tile_cm * (CTX.texScale ?? 1))), srep = span / (512 * P.strand);
  for (let i = 1; i <= P.N; i++) {
    const f = i / P.N, map = photoMap(t, 'albedo').clone(), al = strands().clone();
    map.repeat.set(rep, rep); map.needsUpdate = true;
    al.repeat.set(srep, srep * d / w); al.offset.set(P.lean[0] * f * f, P.lean[1] * f * f); al.needsUpdate = true; // strands lean more toward the tips
    const m = new THREE.MeshStandardMaterial({ map, alphaMap: al, roughness: 1, color: new THREE.Color().setScalar(0.35 + 0.65 * f ** 0.8), side: THREE.DoubleSide, alphaTest: 0.5 });
    // a strand survives to height f if its root value beats f, raised where it sits in a clump (tufts are taller)
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <alphamap_fragment>',
      `{ vec4 st = texture2D(alphaMap, vAlphaMapUv); float keep = st.g * mix(1., st.b, ${P.clump.toFixed(2)}) * (1. - 0.25 * ${f.toFixed(3)}); // never above 1: no strand floats alone at the tips diffuseColor.a *= step(${f.toFixed(3)}, keep); }`); };
    m.customProgramCacheKey = () => 'fur' + f.toFixed(3) + P.clump;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(cx, P.H * s * f, cz); p.receiveShadow = true; p.castShadow = i < 3;
    grp.add(p);
  }
  return grp;
}
function slab(surface, w, h, d, cx, cz, s, r = 0.35, rim = true) {
  const grp = new THREE.Group(), photo = isPhoto(surface), relief = surface !== 'plastic' && !photo, span = Math.max(w, d);
  const b = new THREE.Mesh(boxUV(new RoundedBoxGeometry(w, h, d, 8, r * s), span), photo ? photoMat(surface, span / s) : setMat(span / s, relief ? RELIEF_MAT[surface] || {} : {}));
  b.position.set(cx, -h / 2 - (relief ? (RELIEF_DEPTH[surface] * reliefDepthScale() + (RELIEF_SINK[surface] ?? 0)) * s + 0.01 : 0), cz); grp.add(b);
  if (relief) grp.add(reliefPlate(surface, w - 2 * r * s, d - 2 * r * s, cx, cz, s, b.material, rim)); // the slab's whole top, up to its rounded edge
  const fur = photo && furShells(surface, w - 2 * r * s, d - 2 * r * s, cx, cz, s); if (fur) grp.add(fur);
  return grp;
}
function reliefPlate(surface, tw, td, cx, cz, s, base, rim = true) {
  // relief mesh density: the live preview stays light (6 verts per pattern unit, close to the old cost), the export builds
  // the full 12 (every bevel then spans >= 2 verts). CTX.detail is set per build by objectScene(o.detail)
  const k = (CTX.detail === 'export' ? 12 : 6) / reliefScale(), sx = Math.min(1000, Math.round(tw * k / s)), sz = Math.min(1000, Math.round(td * k / s));
  const g = new THREE.PlaneGeometry(tw, td, sx, sz), p = g.attributes.position;
  const H = (x, y) => { // the surface height at plane point (x, y) (set z = -y)
    const z = -y, edge = rim ? Math.min(1, Math.min(tw / 2 - Math.abs(x), td / 2 - Math.abs(z)) / (3 * s)) : 1;
    // at the rim the relief runs DOWN to the slab's top (its lowest level), so it is part of the block, not a sheet on it
    const B = -(RELIEF_DEPTH[surface] * reliefDepthScale() + (RELIEF_SINK[surface] ?? 0)) * s, e2 = Math.max(0, edge);
    return B + (reliefY(surface, x + cx, z + cz, s, RELIEF_DEPTH[surface] * s) - B) * e2 * e2 * (3 - 2 * e2);
  };
  if (surface === 'facets') return facetPlate(tw, td, cx, cz, s, base, H);
  for (let i = 0; i < p.count; i++) p.setZ(i, H(p.getX(i), p.getY(i)));
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) col.fill(reliefAO(p.getX(i) + cx, -p.getY(i) + cz) * cavity(surface, p.getX(i) + cx, -p.getY(i) + cz, s), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // shading normals from the SMOOTH height function, not from the mesh's flat triangles: the grid is capped (a wide set
  // gets only a few vertices per pattern unit), and face normals made the light's edge zigzag along the triangles at any
  // export size. Central differences over 1.5 grid steps give a smooth terminator on the same light mesh, without moire.
  { const n = new Float32Array(p.count * 3), e = 1.5 * Math.min(tw / sx, td / sz); // over 1.5 grid steps: a low-pass at the mesh's own resolution (finer ripples would alias into a moire)
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), dx = (H(x + e, y) - H(x - e, y)) / (2 * e), dy = (H(x, y + e) - H(x, y - e)) / (2 * e), l = Math.hypot(dx, dy, 1);
      n[i * 3] = -dx / l; n[i * 3 + 1] = -dy / l; n[i * 3 + 2] = 1 / l; }
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); }
  const top = new THREE.Mesh(g, setMat(Math.max(tw, td) / s, { roughness: Math.max(0.05, Math.min(1, base.roughness * 0.7)), vertexColors: true, ...(RELIEF_MAT[surface] || {}) })); // relief reads through sheen
  // shallow reliefs don't shadow themselves: at a grazing key their own shadow map aliased into bars along the crests
  surfaceMaps(surface, top.material, tw / s, td / s);
  top.rotation.x = -Math.PI / 2; top.position.set(cx, 0.001, cz); top.receiveShadow = true; top.castShadow = RELIEF_DEPTH[surface] > 0.6; top.userData.keepCast = true; top.userData.keep = true;
  return top;
}
// facets on a set: the mesh IS the lattice. Every facet is one flat triangle of the triangular lattice reliefAt('facets')
// uses (4.5 units), clipped to the plate, so each fold is a perfectly straight line however wide the set (a regular grid
// crossed the folds at an angle and broke every light line into a staircase)
function facetPlate(tw, td, cx, cz, s, base, H) {
  const u = 4.5 * s * reliefScale(), toXY = (a, b) => { const X = u * a, Z = u * (b - 0.5 * a) / 0.866; return [X - cx, -(Z - cz)]; }; // lattice (a, b) -> plate (x, y)
  const toAB = (x, y) => { const X = x + cx, Z = -y + cz; return [X / u, (0.5 * X + 0.866 * Z) / u]; };
  const cs = [[-tw / 2, -td / 2], [tw / 2, -td / 2], [tw / 2, td / 2], [-tw / 2, td / 2]].map(([x, y]) => toAB(x, y));
  const a0 = Math.floor(Math.min(...cs.map((c) => c[0]))) - 1, a1 = Math.ceil(Math.max(...cs.map((c) => c[0]))) + 1, b0 = Math.floor(Math.min(...cs.map((c) => c[1]))) - 1, b1 = Math.ceil(Math.max(...cs.map((c) => c[1]))) + 1;
  const clip = (poly) => { // Sutherland-Hodgman against the plate rectangle
    for (const [ax, sg, lim] of [[0, 1, tw / 2], [0, -1, tw / 2], [1, 1, td / 2], [1, -1, td / 2]]) {
      const out = [], inside = (q) => sg * q[ax] <= lim + 1e-9;
      for (let i = 0; i < poly.length; i++) { const P = poly[i], Q = poly[(i + 1) % poly.length], pi = inside(P), qi = inside(Q);
        if (pi) out.push(P); if (pi !== qi) { const t = (sg * lim - P[ax]) / (Q[ax] - P[ax]); out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]); } }
      poly = out; if (poly.length < 3) return poly; }
    return poly; };
  const pos = [], col = [];
  const add = (q) => { pos.push(q[0], q[1], H(q[0], q[1])); const v = reliefAO(q[0] + cx, -q[1] + cz); col.push(v, v, v); };
  for (let a = a0; a < a1; a++) for (let b = b0; b < b1; b++) for (const tri of [[[a, b], [a + 1, b], [a, b + 1]], [[a + 1, b + 1], [a, b + 1], [a + 1, b]]]) {
    let poly = clip(tri.map(([i, j]) => toXY(i, j))); if (poly.length < 3) continue;
    const area = poly.reduce((acc, q, i) => { const r = poly[(i + 1) % poly.length]; return acc + q[0] * r[1] - r[0] * q[1]; }, 0); if (Math.abs(area) < 1e-9) continue;
    if (area < 0) poly = poly.reverse(); // counter-clockwise: faces up once the plate is laid flat
    for (let i = 1; i < poly.length - 1; i++) { add(poly[0]); add(poly[i]); add(poly[i + 1]); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals(); // non-indexed: one flat normal per facet piece
  const uv = new Float32Array(pos.length / 3 * 2); for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = pos[i * 3] / tw + 0.5; uv[i * 2 + 1] = pos[i * 3 + 1] / td + 0.5; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const top = new THREE.Mesh(g, setMat(Math.max(tw, td) / s, { roughness: Math.max(0.05, Math.min(1, base.roughness * 0.7)), vertexColors: true }));
  top.rotation.x = -Math.PI / 2; top.position.set(cx, 0.001, cz); top.receiveShadow = true; top.castShadow = true; top.userData.keepCast = true; top.userData.keep = true;
  return top;
}
function plane(w, h, mat) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.receiveShadow = true; return m; }

// ---------- scenes: one object, an environment, and its own studio lighting ----------
// Built in object-local space (object at the origin on y = 0) and scaled by s so a 2 m banner
// gets a stage, not a 60 cm block. Light: key turn/height (deg), key/rim/fill multipliers, optional spot.
// a backdrop plate only shows where the set leaves the frame open: never in the top view (it looks
// down onto a floor in the finish's material) and never in scenes that bring their own walls
export const WALLED = new Set(['studio', 'niche', 'pedestal', 'shelf']);
export const backdropShows = (scene, shot, backdrop) => backdrop === 'solid' || (shot !== 'top_down' && !WALLED.has(scene)); // Solid: always the flat colour behind the set
export const SCENES = { studio: 'Studio (seamless)', plinth: 'Plinth', table: 'Table', niche: 'Niche', pedestal: 'Pedestal', shelf: 'Shelf' };
const SCENE_LIGHT = {
  studio: { turn: 18, height: 66, key: 0.8, rim: 0.45, fill: 2.0, soft: 0.16 },   // product-site look: one huge soft source, open shadows
  plinth: { turn: 0, height: 49, key: 1, rim: 1, fill: 1 },
  table: { turn: -10, height: 42, key: 1, rim: 1.2, fill: 1 },
  niche: { turn: -30, height: 34, key: 1.2, rim: 0.65, fill: 1.6 }, // lit from the front, low enough to reach the back wall under the roof
  pedestal: { turn: 0, height: 49, key: 0.25, rim: 0.6, fill: 0.35, spot: true },
  shelf: { turn: -20, height: 50, key: 1, rim: 0.6, fill: 1 },
};

// seamless cyclorama: ONE mesh, floor -> cove -> wall, UVs by arc length at real scale so the chosen
// surface bends through the sweep without a seam or stretch. A relief (ribs, wave, dune...) is displaced along
// the profile normal in (x, arc length), so it runs up the cove too. Vertex colours carry the studio falloff:
// full light on the floor near the item, dimming into the cove and up the wall (a real cyc never lights flat).
function cyclorama(surface, s) {
  const R = 60 * s, zc = -60 * s, front = 400 * s, wallH = 700 * s, half = 600 * s, SPAN = 100;
  const relief = surface !== 'plastic' && !isPhoto(surface), dep = relief ? RELIEF_DEPTH[surface] * s : 0;
  // sample spacing: fine (0.5 cm) where the camera looks when a relief needs it, coarse outside
  const rs = reliefScale(), fine = relief ? 0.5 * s * rs : 6 * s, coarse = 25 * s, near = relief ? 110 * s * Math.max(rs, 0.7) : 110 * s;
  const steps = (a, b, near) => { const out = [a]; let v = a; const dir = Math.sign(b - a); // a -> b, fine inside `near` [lo, hi]
    while ((b - v) * dir > 1e-6) { const st = v >= near[0] && v <= near[1] ? fine : coarse; v = dir > 0 ? Math.min(b, v + st) : Math.max(b, v - st); out.push(v); } return out; };
  const prof = []; // [y, z, ny, nz, arc]
  let arc = 0, prev = null;
  const push = (y, z, ny, nz) => { if (prev) arc += Math.hypot(y - prev[0], z - prev[1]); prev = [y, z]; prof.push([y, z, ny, nz, arc]); };
  for (const z of steps(front, zc, [zc, near])) push(0, z, 1, 0);
  const nArc = Math.max(48, Math.ceil(R * Math.PI / 2 / fine));
  for (let i = 1; i <= nArc; i++) { const f = i / nArc * Math.PI / 2; push(R - R * Math.cos(f), zc - R * Math.sin(f), Math.cos(f), Math.sin(f)); }
  for (const y of steps(R, R + wallH, [R, R + near * 1.2]).slice(1)) push(y, zc - R, 0, 1);
  const xs = [...steps(0, -half, [-near, 0]).reverse(), ...steps(0, half, [0, near]).slice(1)];
  const NX = xs.length - 1, P = [], N = [], U = [], C = [], I = [], l0 = front; // arc length at the item (z = 0)
  for (const [y, z, ny, nz, l] of prof) {
    const fall = y < R ? 1 - 0.18 * (y / R) : 0.82 * Math.exp(-(y - R) / (90 * s)) + 0.3 * (1 - Math.exp(-(y - R) / (90 * s))); // floor -> cove -> wall
    for (const x of xs) {
      let off = 0;
      if (relief) off = y < 1e-6 ? reliefY(surface, x, z, s, dep) : -dep * Math.sqrt(rs) * (1 - reliefAt(surface, x / (s * rs), (l0 - l) / (s * rs))); // into the surface along its normal; the item presses into soft ones
      const ao = relief && y < 1e-6 ? reliefAO(x, z) * cavity(surface, x, z, s) : 1;
      P.push(x, y + ny * off, z + nz * off); N.push(0, ny, nz); U.push(x / s / SPAN + 0.5, -(l - l0) / s / SPAN); C.push(fall * ao, fall * ao, fall * ao);
    }
  }
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  if (relief) { g.computeVertexNormals(); // cove + wall: the mesh's own normals (fine where the camera looks)
    // the floor: shading normals from the smooth relief height itself, not from the triangles (no zigzag terminator)
    if (!globalThis.__meshNormals) { // (test switch only: the old triangle normals, for before/after checks)
    // sampled over 1.5 grid steps: a low-pass at what the mesh can hold (finer ripples aliased into a moire)
    const nn = g.attributes.normal, pp = g.attributes.position, e = (surface === 'facets' ? 0.05 : 1.5) * fine, /* facets: the exact flat normal of each face (a blur rounded their folds into stairs) */ h = (x, z) => reliefY(surface, x, z, s, dep);
    let k = 0; for (const [y, z] of prof) { for (const x of xs) { if (y < 1e-6) { const dx = (h(x + e, z) - h(x - e, z)) / (2 * e), dz = (h(x, z + e) - h(x, z - e)) / (2 * e), l = Math.hypot(dx, dz, 1); nn.setXYZ(k, -dx / l, 1 / l, -dz / l); } k++; } }
    nn.needsUpdate = true; } }
  let m;
  if (isPhoto(surface)) m = photoMat(surface, SPAN);
  else { // the cyc's own paint, now following the Surface pad too (grain + gloss), like every other set
    const T = CTX.tune, r0 = relief ? 0.55 : 0.92, r = Math.min(1, Math.max(0.05, r0 + gloss2rough(T?.gloss ?? 0) - gloss2rough(T?.gloss0 ?? 0)));
    m = new THREE.MeshPhysicalMaterial({ color: lin(0.52, 0.52, 0.52), roughness: r, specularIntensity: relief ? 0.35 : 0.2 }); // relief reads through a little sheen
    if (T && T.grain !== 'none' && T.depth > 0) { m.normalMap = tex(`tex/grain_${T.grain}.png`, Math.max(1, SPAN / T.size)); m.normalScale.set(T.depth, T.depth); }
    const RM = relief && RELIEF_MAT[surface]; if (RM) { m.setValues(RM); if (RM.roughness !== undefined) m.roughness = Math.min(1, Math.max(0.04, RM.roughness + gloss2rough(T?.gloss ?? 0) - gloss2rough(T?.gloss0 ?? 0))); }
    m.userData.surfMat = { span: SPAN, r: m.roughness, gloss: T?.gloss ?? 0, flake: false };
  }
  surfaceMaps(surface, m, SPAN, SPAN);
  m.vertexColors = true;
  return new THREE.Mesh(g, m);
}

function buildScene(kind, surface, s) {
  const grp = new THREE.Group(), add = (m) => { m.traverse((o) => { if (o.isMesh) { if (!o.userData.keepCast) o.castShadow = true; o.receiveShadow = true; } }); grp.add(m); return m; };
  let floorY = null;
  const bg = (m) => { m.userData.bg = true; return m; }; // the ultimate background (walls, floor), vs the set piece
  if (kind === 'studio') { const cy = cyclorama(surface, s); cy.castShadow = false; cy.userData.keepCast = true; // the cyc never shades itself:
    // its self-shadow only existed inside the key's shadow square, so zoomed out that square showed on the floor
    bg(add(cy)); cy.userData.keep = true; } // never cut away; it still RECEIVES the item's shadow
  // set sizes on one scale, the pedestal's 30 cm top as the reference: a side table, not a dining table
  else if (kind === 'table') add(slab(surface, 80 * s, 4 * s, 45 * s, 10 * s, -10 * s, s, 0.5));
  else if (kind === 'niche') { // an opening with depth, set into a wall. Rebuilt: the floor carries the surface (relief or
    // material) flush to the walls; walls and roof overlap instead of butting (no slits, no z-fighting); the wall face is ONE
    // sheet with the opening cut out, a little in front of the floor's front edge, so the opening has a clean reveal
    const W = 44 * s, H = 38 * s, D = 30 * s, T = 4 * s, deep = 8 * s, z0 = 0, zb = z0 - D / 2, zf = z0 + D / 2;
    const floor = add(slab(surface, W + 0.4 * s, T, D, 0, z0 - 0.2 * s, s, 0.05, false)); // its front edge stays behind the wall face floor.traverse((o) => { if (o.isMesh) o.userData.keep = true; });
    const wm = () => setMat(300, {}, 0.82), box = (w, h, d, x, y, z) => { const b = add(new THREE.Mesh(boxUV(new THREE.BoxGeometry(w, h, d), 300 * s), wm())); b.position.set(x, y, z); return b; };
    box(W + 2 * T, H + deep + T, T, 0, (H - deep) / 2, zb - T / 2);                              // back, from below the floor to above the roof
    for (const x of [-1, 1]) box(T, H + deep, D + T, x * (W / 2 + T / 2), (H - deep) / 2, z0 - T / 2); // sides, overlapping the back
    box(W + 2 * T, T, D + T, 0, H + T / 2, z0 - T / 2);                                          // roof, on top of the sides
    { const F = 300 * s, sh = new THREE.Shape(); sh.moveTo(-F / 2, -F / 2); sh.lineTo(F / 2, -F / 2); sh.lineTo(F / 2, F / 2); sh.lineTo(-F / 2, F / 2); sh.lineTo(-F / 2, -F / 2);
      const hole = new THREE.Path(); hole.moveTo(-W / 2, 0); hole.lineTo(-W / 2, H); hole.lineTo(W / 2, H); hole.lineTo(W / 2, 0); hole.lineTo(-W / 2, 0); sh.holes.push(hole);
      const g = new THREE.ShapeGeometry(sh); const uv = g.attributes.uv, p = g.attributes.position; for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / F + 0.5, p.getY(k) / F + 0.5);
      const face = bg(add(new THREE.Mesh(g, setMat(300)))); face.position.z = zf + 0.05 * s; } // the wall around the opening
  } else if (kind === 'pedestal') {
    add(slab(surface, 30 * s, 95 * s, 30 * s, 0, 0, s, 0.3));
    const floor = bg(add(plane(600 * s, 400 * s, setMat(600, {}, 0.5)))); floor.rotation.x = -Math.PI / 2; floor.position.y = -95 * s;
    const wall = bg(add(plane(600 * s, 400 * s, setMat(600, {}, 0.7)))); wall.position.set(0, 100 * s, -70 * s);
  } else if (kind === 'shelf') { // a thin floating shelf on a wall
    add(slab(surface, 105 * s, 2.5 * s, 24 * s, 0, -2 * s, s, 0.15)); // 1.5x longer
    const wall = bg(add(plane(400 * s, 300 * s, setMat(400, {}, 0.85)))); wall.position.set(0, 40 * s, -14 * s);
    wall.castShadow = false; wall.userData.keepCast = true; // a backdrop: with the key behind the set it shaded the whole shelf, so the item's own shadow never showed
    floorY = -80 * s;
  } else { // plinth
    add(slab(surface, 36 * s, 60 * s, 36 * s, 6 * s, -9 * s, s)); // 36 cm top (was 60): the same family as the pedestal
    floorY = -60 * s;
  }
  if (kind === 'studio' && isPhoto(surface)) { const fur = furShells(surface, 300 * s, 460 * s, 0, 170 * s, s); if (fur) grp.add(fur); } // fur on the cyc's floor
  return { grp, floorY };
}

// ---------- angles: four fixed presets (camera only; light follows the frame) ----------
// Framing is RIGID: aim, distance and the whole set scale together with the item (unit = a 14.7 cm
// phone), so the set and backdrop sit in exactly the same place in frame whatever the item is.
export const SHOTS = {
  hero_3q: { label: 'Three-quarter', focal: 135, az: 35, el: 24, k: 8.0, at: [-4, 0, 9], yaw: 62, aim: [1, 2.5, -1], plateTy: 130 },
  standing: { label: 'Front', focal: 135, az: 18, el: 7, k: 8.8, at: [0, 0, 9], yaw: 14, aim: [0, 7.3, -1], plateTy: 270 },
  top_down: { label: 'Top', focal: 135, az: 0, el: 90, k: 8.2, at: [-5, 0, 6], yaw: -28, aim: [-3, 0, 0], plateTy: 130, keyHeight: 36 },
  low_3q: { label: 'Low three-quarter', focal: 135, az: -32, el: 3, k: 8.4, at: [0, 0, 9], yaw: 25, aim: [0, 7.3, -1], plateTy: 300 },
};
const SHOT_INDEX = { hero_3q: 0, standing: 1, top_down: 2, low_3q: 3 };

function sceneLights(scene, az, target, extent, T, SL, shot, s) {
  const dist = Math.max(300, extent * 6), jit = [];
  T = SL.soft ? { ...T, hard: T.hard * 0.5 } : T; // a soft scene halves the finish's hardness (relative: the finish still decides)
  const keyT = { ...T, turn: (T.turn || 0) + SL.turn, height: (shot.keyHeight ?? SL.height) + ((T.height ?? 49) - 49) };
  const key = new THREE.DirectionalLight(lin(1, 1, 1), Math.PI * 0.7 * SL.key); // neutral: the design's colours must stay true
  key.castShadow = true; key.shadow.mapSize.set(SHR(), SHR());
  Object.assign(key.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: 1, far: dist * 2 });
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.015 * Math.max(1, s);
  key.shadow.radius = 2.5; // PCF filter: removes stair-stepping on long, soft shadow edges
  key.target.position.copy(target); scene.add(key, key.target);
  const st = { kd: keyDir(az, keyT), kr: sourceRadius(T.hard) }; // mutable: relight() moves the key without a rebuild
  jit.push((u, v) => jitterDir(key, st.kd, st.kr, u, v, dist));
  // rim from behind-left: lifts edges and the sheen of grain on the far faces
  const rim = new THREE.DirectionalLight(lin(1, 1, 1), Math.PI * 0.28 * SL.rim);
  rim.position.copy(rigDir(RIG.rim.direction, az)).multiplyScalar(dist).add(target); rim.target.position.copy(target); scene.add(rim, rim.target);
  if (SL.spot) { // a projector spot from front-left: the pool falls on the wall behind
    // a wider cone with a fully soft edge: the light fades smoothly down the pedestal (the narrow, harder cone cut a
    // hard horizontal band across its sides)
    const sp = new THREE.SpotLight(lin(1, 1, 1), Math.PI * 1.25, 0, 0.34, 1, 0); // lights the item: neutral
    sp.castShadow = true; sp.shadow.mapSize.set(SHR(), SHR()); sp.shadow.bias = -0.0004; sp.shadow.normalBias = 0.02 * Math.max(1, s); sp.shadow.radius = 2.5;
    Object.assign(sp.shadow.camera, { near: dist * 0.4, far: dist * 3 }); // reaches the foot of the pedestal (1.6 stopped halfway down)
    sp.target.position.copy(target); scene.add(sp, sp.target);
    st.sd0 = rigDir([-0.45, 0.62, 0.64], az); st.sd = tuneDir(st.sd0, T); // follows the Light pad's angle and height
    jit.push((u, v) => jitterDir(sp, st.sd, st.kr * 0.6, u, v, dist * 0.8));
  }
  const relight = (T2) => { // light-pad drag: new key direction / size in place (env reflections refresh on release)
    T2 = SL.soft ? { ...T2, hard: T2.hard * 0.5 } : T2;
    st.kd = keyDir(az, { ...T2, turn: (T2.turn || 0) + SL.turn, height: (shot.keyHeight ?? SL.height) + ((T2.height ?? 49) - 49) }); st.kr = sourceRadius(T2.hard);
    if (st.sd0) st.sd = tuneDir(st.sd0, T2);
  };
  return { jitter: (u, v) => jit.forEach((j) => j(u, v)), keyDir: st.kd, relight };
}

// opts: { object, shot, look, scene, surface, cutout, image, aspect, tune, panel }
// the item sits square on the surface (it may press into a relief) unless tilted on X / Z or lifted
// p.q (optional): a free rotation [x, y, z, w] in WORLD space, applied before the slider angles -- the orientation a
// connected iPhone streams live, or the one Capture froze. Any real rotation counts as posed (it leaves the surface).
const hasQ = (p) => Array.isArray(p?.q) && p.q.length === 4 && Math.abs(p.q[3]) < 0.99995;
export const isPosed = (p) => !!p && (Math.abs(p.x || 0) >= 1 || Math.abs(p.z || 0) >= 1 || (p.elev || 0) >= 0.05 || hasQ(p));
export function objectScene(renderer, o) {
  CTX.detail = o.detail || 'preview'; // relief mesh: light in the preview, full for the export
  const S = SHOTS[o.shot], kind = o.object || 'phone', sceneKind = o.scene || 'plinth';
  const T = useFinish(o.look, o.tune, o.surf), SL = SCENE_LIGHT[sceneKind];
  CTX.texScale = { big: 1, medium: 0.5, small: 0.25 }[o.texSize] ?? 1; CTX.texSize = o.texSize || 'big';
  CTX.debris = o.debris ? [o.debris.dust, o.debris.scratch, o.debris.smudge].map((v) => (v ? o.debris.amount : 0)) : null;
  const scene = new THREE.Scene();
  const tints = o.cutout ? {} : { bg: o.bgTint, set: o.setTint };
  scene.environment = studioEnv(renderer, S.az, T, false, tints);
  scene.environmentIntensity = fillLevel(T.fill) * (o.cutout ? 1 : SL.fill);
  const placed = placeObject(kind, o.look, o.image, POSE[kind][SHOT_INDEX[o.shot]], o.panel, o.paper);
  const obj = placed.obj;
  obj.position.set(...S.at); obj.rotation.y = THREE.MathUtils.degToRad(S.yaw);
  obj.traverse((m) => { if (m.isMesh) m.userData.item = true; }); // the item (vs the set), for the lens's keep-object option
  scene.add(obj); obj.updateMatrixWorld(true);
  { // the item alone sees the product strips (edge highlights); the set keeps the measured key:fill balance
    const pe = studioEnv(renderer, S.az, T, true, tints), pn = studioEnv(renderer, S.az, T, true); // ONE studio for every material; the design sees it untinted
    obj.traverse((m) => { if (m.isMesh) for (const mt of [].concat(m.material)) if (mt && !mt.isMeshBasicMaterial) { mt.envMap = mt.userData?.art ? pn : pe; mt.envMapIntensity = scene.environmentIntensity; } });
  }
  { // Screen cover glass, from the physics up (Object > Glass: off / glossy / matte):
    //  1. it is a dielectric (n = 1.5): it reflects ~4% head-on, rising steeply toward grazing (Fresnel) -- so the far end
    //     of a three-quarter screen reflects more than the near end, and the reflection changes as the camera moves
    //  2. what it reflects is the real studio (the same softboxes and strips the frame reflects), mirrored per pixel, and
    //     the key light's own highlight -- never a painted glare
    //  3. the display shines through it: the reflection ADDS to the screen, so dark parts of a design show it, bright
    //     parts nearly hide it
    //  4. matte (anti-glare) glass has micro-roughness: the same reflection, blurred wide and soft, plus a faint haze
    //  5. thickness: a 0.6 mm slab with a rounded 2.5D edge -- the edge is where real cover glass gives itself away,
    //     catching the lights as a thin bright rim. (Its back surface is laminated to the display: ~1/40 of the front's
    //     reflection and, for a distant studio, exactly on top of it, so it is not drawn.)
    // the screen reflects the ROOM (key softbox, rim, walls), not the product strips: the strips' big overhead box filled
    // the whole screen with one flat veil. A real screen mostly mirrors the dark room, with the softbox only where it lands
    const pe = studioEnv(renderer, S.az, T, false, tints), T_GLASS = 0.06;
    obj.traverse((m) => {
      if (!m.userData.screen || m.userData.glassLayer) return;
      const relief = !!m.material.userData.relief, g = o.glass || 'off';
      if (!relief) { m.material.envMapIntensity = 0; m.material.specularIntensity = 0; } // the display itself is not glossy: the glass is
      if (g === 'off') return;
      const shapes = m.geometry.parameters?.shapes; if (!shapes) return;
      const bev = Math.min(0.1, T_GLASS * 0.5), geo = new THREE.ExtrudeGeometry(shapes, { depth: T_GLASS - 2 * bev * 0.6, bevelEnabled: true, bevelThickness: bev * 0.6, bevelSize: bev, bevelOffset: -bev, bevelSegments: 6, curveSegments: 64 });
      const matte = g === 'matte', mat = new THREE.MeshPhysicalMaterial({
        color: matte ? 0x060606 : 0x000000, // black: only the reflection is drawn (matte keeps a whisper of diffuse = its haze)
        metalness: 0, roughness: matte ? 0.34 : 0.03, ior: 1.5, specularIntensity: 1, envMap: pe, envMapIntensity: scene.environmentIntensity,
        userData: { glass: true },
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const gl = new THREE.Mesh(geo, mat); gl.position.copy(m.position); if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); gl.position.z += m.geometry.boundingBox.max.z + bev * 0.6 + 0.001; // on the screen's own plane (its geometry is translated there) gl.rotation.copy(m.rotation); gl.scale.copy(m.scale);
      gl.userData.noShadow = true; gl.userData.glassLayer = true; gl.castShadow = gl.receiveShadow = false; m.parent.add(gl);
      // in the artwork mask, where the glass reflects strongly it counts as SCENE, so the design's white point ignores it
      const mm = mat.clone(); mm.blending = THREE.NormalBlending; mm.transparent = false; mm.customProgramCacheKey = () => 'glassmask';
      mm.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace(/}\s*$/, '  if (dot(outgoingLight, vec3(.2126, .7152, .0722)) < .04) discard; gl_FragColor = vec4(vec3(.6), 1.);\n}'); };
      gl.userData.maskMat = mm;
    });
  }
  const ob = new THREE.Box3().setFromObject(obj), size = ob.getSize(new THREE.Vector3());
  const objMax = Math.max(size.x, size.y, size.z), sc = THREE.MathUtils.clamp(objMax / 14.7, 0.4, 14);

  if (o.cutout) {
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(400 * sc, 400 * sc), new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.75 }));
    catcher.rotation.x = -Math.PI / 2; catcher.receiveShadow = true; scene.add(catcher);
  } else {
    // posed (tilted or lifted, Object > Position): nothing presses into the surface -- no footprint carved, no sink
    const posed = isPosed(o.pose), [ffw, ffd, ffr, ffz] = placed.foot, sink = posed || POSE[kind][SHOT_INDEX[o.shot]] === 'tilt' ? 0 : (RELIEF_SINK[o.surface] ?? 0);
    const reliefSurf = o.surface !== 'plastic' && !isPhoto(o.surface) && POSE[kind][SHOT_INDEX[o.shot]] !== 'tilt';
    const ks = THREE.MathUtils.clamp(+o.sceneScale || 1, 0.5, 2); // Scene size: the set grows or shrinks around the object, which keeps its size
    CTX.foot = reliefSurf && !posed ? { fw: ffw / ks, fd: ffd / ks, fr: ffr / ks, fz: ffz / ks, yaw: THREE.MathUtils.degToRad(S.yaw) } : null; // the footprint, in the (scaled) set's own units
    var env = buildScene(sceneKind, o.surface, sc); CTX.foot = null;
    tintMeshes(env.grp, o.bgTint, (m) => m.userData.bg, 'bg'); tintMeshes(env.grp, o.setTint, (m) => !m.userData.bg, 'set');
    if (sink) { obj.position.y -= sink; obj.updateMatrixWorld(true); ob.setFromObject(obj); }
    env.grp.position.set(...S.at.map((v) => v * ks)); env.grp.scale.setScalar(ks); if (env.floorY != null) env.floorY *= ks; scene.add(env.grp); // scaled about the contact point (world origin)
    if (o.backdrop === 'solid') { // Solid: the set piece stays in its 3D world; its room (floor, walls, cyc) goes, so the flat colour shows behind
      let piece = false; env.grp.traverse((m) => { if (!m.isMesh) return; if (m.userData.bg) m.visible = false; else if (m.visible) piece = true; });
      // an item standing on no set (studio, seamless: their floor goes) still grounds with its shadow on an invisible catcher.
      // A set piece (plinth, table, niche, pedestal, shelf) takes the shadow itself and it ends at its edge: a catcher at the
      // item's height would run on past that edge and hang the shadow in the air over the flat colour
      if (!piece) { const catcher = new THREE.Mesh(new THREE.PlaneGeometry(400 * sc, 400 * sc), new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.6 }));
        catcher.rotation.x = -Math.PI / 2; catcher.position.y = -0.02 * sc; catcher.receiveShadow = true; catcher.userData.bg = true; scene.add(catcher); }
    } else if (S.el > 60) { // the top view looks past the set down to a floor in the same material: no backdrop
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(2000 * sc, 2000 * sc), setMat(2000, {}, 0.45));
      floor.rotation.x = -Math.PI / 2; floor.position.y = (env.floorY ?? -80 * sc) + S.at[1] - 0.01; floor.receiveShadow = true; scene.add(floor); tintMeshes(floor, o.bgTint);
    }
  }
  const frame = { niche: 1.25, pedestal: 1.35, shelf: 1.15 }[sceneKind] || 1;
  // aim height by pose class: lying items aim low, upright ones at mid-height; rigid within each class
  const pose = POSE[kind][SHOT_INDEX[o.shot]], upright = !['flat', 'side'].includes(pose);
  const aim = [S.aim[0], upright && S.el < 60 ? 7.3 : S.aim[1], S.aim[2]];
  const target = new THREE.Vector3(...S.at).add(new THREE.Vector3(...aim).multiplyScalar(sc));
  // a real (perspective) lens: the orthographic camera drew the item's near and far ends the same width, which the eye
  // reads as WIDER at the back (reverse perspective). 90 mm, moved in so the framing at the subject stays the same.
  const PF = o.focal || 50, camDist = S.k * 14.7 * sc * (o.cutout ? 1 : frame) * PF / S.focal; // the lens (Camera section); same framing at the subject
  const cam = makeCamera(PF, S.az, S.el, target, camDist, o.aspect, false); // perspective: near ends read nearer
  // camera fine-tune on top of the angle preset: turn/tilt orbit the aim point (degrees), x/y pan (fraction of frame
  // height), zoom scales. The up vector is computed, so it stays continuous through the 90° top view. Returns the aim.
  const frameH = 2 * camDist * Math.tan(Math.atan(12 / PF)), over = Math.max(1, o.overscan || 1);
  const placeCam = (v = {}) => {
    const a = THREE.MathUtils.degToRad(S.az + (v.turn || 0)), e = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(S.el + (v.tilt || 0), 0.5, 90));
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
    const up = new THREE.Vector3(-Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e)), right = up.clone().cross(dir);
    const aimAt = target.clone().addScaledVector(right, (v.x || 0) * frameH).addScaledVector(up, (v.y || 0) * frameH);
    cam.position.copy(aimAt).addScaledVector(dir, camDist); cam.up.copy(up); cam.lookAt(aimAt);
    cam.zoom = (v.zoom || 1) / over; cam.updateProjectionMatrix(); return aimAt;
  };
  let aimNow = placeCam(o.view);
  if (env) { // cutaway: a set piece standing between the camera and the item (niche walls from behind or above) is
    // taken out, as a photographer would pull that wall; tested from the item's centre and bbox corners toward the lens
    env.grp.updateMatrixWorld(true);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(cam.quaternion), ray = new THREE.Raycaster(), c = ob.getCenter(new THREE.Vector3());
    const pts = [c, ...[0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => new THREE.Vector3(i ? ob.max.x : ob.min.x, j ? ob.max.y : ob.min.y, k ? ob.max.z : ob.min.z))))];
    for (const p of pts) { ray.set(p.clone().addScaledVector(back, 0.05).add(new THREE.Vector3(0, 0.3 * sc, 0)), back); for (const h of ray.intersectObject(env.grp, true)) if (!h.object.userData.keep) h.object.visible = false; }
  }
  const L = sceneLights(scene, S.az, target, 45 * sc, T, o.cutout ? SCENE_LIGHT.plinth : SL, S, sc);
  let setSpot = null; // the backdrop's projector spot, when there is one: follows the Light pad
  if (!o.cutout && o.backdrop === 'spot' && S.el > 60) { // top view: no wall to light, so the spot pools on the floor around the set
    const k = o.spot ?? 1, d = 600 * sc, sp = new THREE.SpotLight(lin(1, 0.99, 0.96), Math.PI * 2.4 * Math.min(1.6, k ** 1.2), 0, 0.035 * k, 0.75, 0); // ~20 cm pool at size 1
    setSpot = (T2) => sp.position.copy(target).add(tuneDir(new THREE.Vector3(-0.15 * d, d, 0.1 * d), T2)); setSpot(T); sp.target.position.copy(target); sp.castShadow = true; sp.shadow.mapSize.set(2048, 2048);
    scene.add(sp, sp.target); scene.environmentIntensity *= 0.3; // the room falls away so the pool reads
    scene.traverse((l) => { if (l.isDirectionalLight) l.intensity *= 0.25; });
  } else if (!o.cutout && o.backdrop === 'spot' && WALLED.has(sceneKind)) { // walled sets have no plate: the spot is a real
    // pool of light on the wall / cove behind the item, from above the camera's side; size follows the Spot size slider
    const k = o.spot ?? 1, d = 520 * sc, toCam = cam.position.clone().sub(target).setY(0).normalize();
    const sp = new THREE.SpotLight(lin(1, 0.99, 0.96), Math.PI * 2.2 * Math.min(1.6, k ** 1.2), 0, 0.05 * k, 0.8, 0);
    const off = toCam.clone().multiplyScalar(0.55 * d).add(new THREE.Vector3(0, 0.85 * d, 0)); // as designed; the Light pad swings it round and up / down
    setSpot = (T2) => sp.position.copy(target).add(tuneDir(off, T2)); setSpot(T);
    sp.target.position.copy(target).addScaledVector(toCam, -30 * sc); sp.castShadow = true; sp.shadow.mapSize.set(SHR(), SHR());
    scene.add(sp, sp.target); scene.environmentIntensity *= 0.35; // the room falls away so the pool reads
    scene.traverse((l) => { if (l.isDirectionalLight) l.intensity *= 0.3; });
  }

  // contact occlusion (the fill light the item blocks; the IBL fill itself casts no shadow). Two layers, sized by the
  // item's THICKNESS (how far it shields the floor from the fill), not its footprint: a dark core right at the edge,
  // and a soft falloff over about one thickness, nudged toward the cast shadow. The key's own shadow is the real,
  // area-sampled shadow map: its penumbra follows the light's angular size and the height of each occluding edge.
  const [fw, fd, fr, fz] = placed.foot, away = new THREE.Vector3(-L.keyDir.x, 0, -L.keyDir.z);
  if (away.lengthSq() > 1e-6) away.normalize();
  const floating = POSE[kind][SHOT_INDEX[o.shot]] === 'tilt';
  const thick = Math.min(fw, fd, Math.max(size.y, 0.3)), floorY = ob.min.y; // size.y: the item's real vertical extent
  const yaw = THREE.MathUtils.degToRad(S.yaw), local = new THREE.Vector3(0, 0, fz).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  // a flat decal can't follow a relief (it slices through folds): on reliefs the real shadow map carries contact alone
  const onRelief = !o.cutout && o.surface !== 'plastic' && !isPhoto(o.surface);
  const contacts = []; // flat footprint decals: only true while the item sits square (a tilt or lift hides them; the shadow map keeps contact)
  const layers = onRelief ? [] : floating ? [[Math.min(fw, fd) * 0.14, 0.3, 0]] : [[Math.max(0.05, thick * 0.08), 0.5, 0], [thick * 0.35, 0.2, thick * 0.2]];
  for (const [spread, op, push] of layers) {
    const cs = contactShadow(fw, fd, fr, spread, op);
    cs.position.set(S.at[0], floorY + 0.006, S.at[2]).add(local).addScaledVector(away, push);
    cs.rotation.z = yaw; cs.userData.contact = true; scene.add(cs); contacts.push(cs);
  }
  const fillMul = (o.cutout ? 1 : SL.fill) * (scene.environmentIntensity / Math.max(fillLevel(T.fill) * (o.cutout ? 1 : SL.fill), 1e-6)); // keeps e.g. the top-view spot's room dimming
  const envFor = (T2) => { // the studio environment for this light, snapped to 3° / 0.05 steps so a drag reuses cached maps
    const Tq = { ...T2, turn: Math.round((T2.turn || 0) / 3) * 3, height: Math.round((T2.height ?? 49) / 3) * 3, hard: Math.round(T2.hard * 20) / 20 };
    scene.environment = studioEnv(renderer, S.az, Tq, false, tints);
    const pe = studioEnv(renderer, S.az, Tq, true, tints), pn = studioEnv(renderer, S.az, Tq, true);
    obj.traverse((m) => { if (m.isMesh) for (const mt of [].concat(m.material)) if (mt && 'envMap' in mt && mt.envMap) if (!mt.userData?.reflSet) mt.envMap = mt.userData?.art ? pn : mt.userData?.glass ? scene.environment : pe; }); // cover glass: the room; reflective set surfaces keep their own capture
  };
  const relight = (T2) => { L.relight(T2); setSpot?.(T2); envFor(T2); captureRefl(); const ei = fillLevel(T2.fill) * fillMul, k = ei / Math.max(scene.environmentIntensity, 1e-6);
    scene.environmentIntensity = ei; obj.traverse((m) => { if (m.isMesh) for (const mt of [].concat(m.material)) if (mt && mt.envMapIntensity !== undefined) mt.envMapIntensity *= k; }); };
  const focus = ob.getCenter(new THREE.Vector3()), ret = { scene, cam, relight, jitter: L.jitter, lens: null, transparent: true };
  let view = o.view, aperture = o.aperture || 0;
  // item pose (Object section): tilt on the item's own three axes, ±45° each -- Z rolls it sideways, X tips it forward /
  // back, Y turns it on the spot -- plus an elevation (cm) off the surface. Pose is measured from where it rested: the
  // lowest point stays at the resting lowest point plus the elevation (on the surface, or hovering / sunk exactly as
  // before), the shadow map carries contact, and the lens refocuses on the posed item's centre. In place: no rebuild.
  const restPos = obj.position.clone(), restQ = obj.quaternion.clone(), restMin = new THREE.Box3().setFromObject(obj, true).min.y, tb = new THREE.Box3(); // exact (vertex) boxes: no drop at small angles
  const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }, qa = new THREE.Quaternion();
  const decal0 = contacts.map((c) => [c.position.clone(), c.rotation.z]), at0 = new THREE.Vector3(...S.at);
  const P = { x: 0, y: 0, z: 0, elev: 0 };
  const applyPose = (p = {}) => {
    const c = (v) => THREE.MathUtils.clamp(+v || 0, -45, 45), r = THREE.MathUtils.degToRad;
    Object.assign(P, { x: c(p.x), y: c(p.y), z: c(p.z), elev: THREE.MathUtils.clamp(+p.elev || 0, 0, 20) });
    obj.quaternion.copy(restQ); for (const k of ['y', 'x', 'z']) obj.quaternion.multiply(qa.setFromAxisAngle(AX[k], r(P[k]))); // applied z, then x, then y
    const free = hasQ(p); if (free) obj.quaternion.premultiply(qa.set(...p.q).normalize()); // a device's orientation, in world space
    obj.position.copy(restPos); obj.updateMatrixWorld(true);
    if (P.x || P.y || P.z || P.elev || free) { tb.setFromObject(obj, true); const dy = restMin + P.elev - tb.min.y; obj.position.y += dy; obj.updateMatrixWorld(true); tb.translate(new THREE.Vector3(0, dy, 0)); focus.copy(tb.getCenter(new THREE.Vector3())); }
    else focus.copy(focus0);
    const square = !free && Math.abs(P.x) < 1 && Math.abs(P.z) < 1 && P.elev < 0.05; // the flat footprint decals only hold while it sits square on the surface
    contacts.forEach((d, i) => { d.visible = square; const [p0, rz] = decal0[i]; d.rotation.z = rz + r(P.y); d.position.copy(p0).sub(at0).applyAxisAngle(AX.y, r(P.y)).add(at0); }); // a turn carries them round
  };
  const focus0 = focus.clone();
  // the object in the set's reflections. Metal and glossy set surfaces reflected only the pre-made studio map, which has
  // no object in it: no reflection of the item and no darkening where it blocks the room -- on polished steel that read
  // as "no shadow". A 360 snapshot from the surface just under the item (the room behind it, the item itself), blurred
  // by the same roughness prefilter as the studio map, now feeds those surfaces. Retaken on pose and light changes.
  const reflMats = [];
  scene.traverse((m) => { if (!m.isMesh || m.userData.item || m.userData.contact || m.userData.glassLayer) return;
    for (const mt of [].concat(m.material)) if (mt && 'envMap' in mt && !mt.userData?.glass && ((mt.metalness ?? 0) >= 0.5 || (mt.roughness ?? 1) < 0.35) && !reflMats.includes(mt)) reflMats.push(mt); });
  let reflCam = null, reflPm = null;
  const captureRefl = () => {
    if (!reflMats.length || o.cutout) return;
    if (!reflCam) { const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); reflCam = new THREE.CubeCamera(0.05 * sc, 4000 * sc, rt); scene.userData.reflRT = rt; }
    const b = new THREE.Box3().setFromObject(obj); reflCam.position.set((b.min.x + b.max.x) / 2, floorY + 0.2 * sc, (b.min.z + b.max.z) / 2); reflCam.updateMatrixWorld();
    const bg = scene.background, bi = scene.backgroundIntensity, hid = []; scene.background = scene.environment; scene.backgroundIntensity = scene.environmentIntensity; // the room around it
    for (const mt of reflMats) mt.userData.reflSet = true;
    scene.traverse((m) => { if (m.isMesh && m.visible && [].concat(m.material).some((mt) => reflMats.includes(mt))) { hid.push(m); m.visible = false; } }); // the mirror itself is not in its own picture
    const rtWas = renderer.getRenderTarget(); reflCam.update(renderer, scene); renderer.setRenderTarget(rtWas);
    for (const m of hid) m.visible = true; scene.background = bg; scene.backgroundIntensity = bi;
    let gen = pmremOf.get(renderer); if (!gen) { gen = new THREE.PMREMGenerator(renderer); pmremOf.set(renderer, gen); }
    const old = reflPm; reflPm = gen.fromCubemap(reflCam.renderTarget.texture);
    for (const mt of reflMats) { mt.envMap = reflPm.texture; mt.envMapIntensity = scene.environmentIntensity; mt.needsUpdate = true; }
    old?.dispose();
  };
  ret.reflects = () => reflMats.length; // (for checks)
  let focusAt = o.focusAt ? new THREE.Vector3(...o.focusAt) : null; // a picked focus point (Camera > Focus), else the item's centre
  const rig = () => { aimNow = placeCam(view); cam.userData.lensShift = null; ret.lens = thinLens(cam, focusAt || focus, aperture, PF); }; // home pose first, always: no drift
  rig(); // overscan: zoom above renders past the frame so distortion samples real pixels
  ret.setAperture = (a) => { aperture = a || 0; rig(); }; // aperture drag: rebuild the lens, not the scene
  ret.setView = (v) => { view = v; rig(); }; // camera handle: move the camera in place
  ret.setFocus = (p) => { const k = JSON.stringify(p || null); if (k === ret.focusKey) return; ret.focusKey = k; focusAt = p ? new THREE.Vector3(...p) : null; rig(); };
  const pc = new THREE.PerspectiveCamera();
  ret.project = (p) => { // a scene point -> (u, v) of the shown frame (0..1, v from the top), from the lens's centre: no jitter
    pc.copy(cam); if (ret.lens?.homePos) pc.position.copy(ret.lens.homePos); pc.clearViewOffset(); pc.updateMatrixWorld(); pc.updateProjectionMatrix();
    const q = new THREE.Vector3(...p).project(pc); return [(q.x * over + 1) / 2, (1 - q.y * over) / 2, q.z < 1]; };
  ret.pick = (u, v) => { // the scene point under (u, v) of the shown frame (0..1, v from the top): the camera's ray, from its home pose
    ret.lens?.home?.(); cam.clearViewOffset(); cam.updateMatrixWorld();
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((u * 2 - 1) / over, (1 - v * 2) / over), cam); // the buffer holds an overscanned frame
    const hit = ray.intersectObject(scene, true).find((h) => h.object.isMesh && h.object.visible && !h.object.userData.glassLayer && !h.object.userData.contact && !(h.object.material?.transparent && h.object.material.opacity < 0.5));
    return hit ? hit.point.toArray().map((n) => +n.toFixed(3)) : null; };
  ret.setPose = (p, quick) => { const k = JSON.stringify(p || {}); if (k === ret.poseKey) return; ret.poseKey = k; applyPose(p); rig(); if (!quick) captureRefl(); }; // quick: a live stream (the reflections are retaken once it settles) // Object section: pose the item in place
  if (o.pose) ret.setPose(o.pose); else captureRefl(); ret.posed = isPosed(o.pose); // built pressed-in or free: a crossing needs a rebuild
  ret.setShadowRes = (n) => setShadowRes(scene, n);
  ret.itemBox = () => { // the item's rectangle on screen [x0, y0, x1, y1], 0..1 of the frame: the lens's "keep object" zone
    const box = [1, 1, 0, 0], p = new THREE.Vector3(); cam.updateMatrixWorld();
    obj.traverse((m) => {
      if (!m.isMesh || !m.visible) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox;
      for (let k = 0; k < 8; k++) {
        p.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld).project(cam);
        const u = (p.x * over + 1) / 2, v = (p.y * over + 1) / 2; // the render covers the frame x overscan
        box[0] = Math.min(box[0], u); box[1] = Math.min(box[1], v); box[2] = Math.max(box[2], u); box[3] = Math.max(box[3], v);
      }
    });
    return box;
  };
  return ret;
}

// ---------- backdrops: plates calibrated to the reference images ----------
// kept generic for now: a spot pool, a plain field, or none (transparent)
export const BACKDROPS = { spot: 'Spot', ramp: 'Ramp', plain: 'Plain', solid: 'Solid', transparent: 'None' };

let terrainGeo = null;
async function terrainGeometry() {
  if (terrainGeo) return terrainGeo;
  const N = 1024, SIZE = 2600, HEIGHT = 400;
  const hts = new Float32Array(await (await fetch(here('tex/terrain.bin'))).arrayBuffer());
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, N - 1, N - 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, hts[i] * HEIGHT);
  geo.computeVertexNormals();
  return (terrainGeo = geo);
}
function skyDome(horizon, zenith) {
  return new THREE.Mesh(new THREE.SphereGeometry(5000, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { h: { value: horizon }, z: { value: zenith } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 h; uniform vec3 z; varying vec3 d; void main(){ float t = smoothstep(-0.02, 0.32, d.y); gl_FragColor = vec4(mix(h, z, t), 1.); }',
  }));
}
export async function terrainScene(o) {
  const quiet = !!o.quiet, scene = new THREE.Scene(), SIZE = 2600;
  const terr = new THREE.Mesh(await terrainGeometry(), new THREE.MeshStandardMaterial({ color: lin(0.020, 0.021, 0.020), roughness: 0.30, metalness: 0 }));
  terr.castShadow = terr.receiveShadow = true; scene.add(terr);
  const horizon = quiet ? lin(0.020, 0.021, 0.021) : lin(0.0125, 0.0132, 0.0136);
  scene.add(skyDome(horizon, lin(0.0042, 0.0044, 0.0046)));
  scene.fog = new THREE.FogExp2(horizon, quiet ? 0.0016 : 0.00095);
  const rimDir = v3([0.22, 0.48, -0.85]);
  const rim = new THREE.DirectionalLight(lin(0.95, 0.98, 1.0), Math.PI * (quiet ? 0.55 : 1.25));
  rim.castShadow = true; rim.shadow.mapSize.set(SHR(), SHR());
  Object.assign(rim.shadow.camera, { left: -1500, right: 1500, top: 1500, bottom: -1500, near: 10, far: 6000 });
  rim.shadow.bias = -0.0008; rim.shadow.normalBias = 1.5;
  scene.add(rim, rim.target);
  const rim2 = new THREE.DirectionalLight(lin(0.9, 0.95, 1.0), Math.PI * (quiet ? 0.25 : 0.5));
  rim2.position.set(-0.6, 0.35, -0.7).multiplyScalar(3000); scene.add(rim2);
  scene.add(new THREE.HemisphereLight(lin(0.006, 0.0062, 0.0065), lin(0.001, 0.001, 0.001), Math.PI));
  const cam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(12 / 85)), o.aspect, 5, 12000);
  cam.position.set(o.cx ?? 0, o.cy ?? 130, SIZE / 2 + (o.cz ?? 650));
  cam.lookAt(o.cx ?? 0, o.ty ?? 215, -300);
  return { scene, cam, jitter: (u, v) => jitterDir(rim, rimDir, 0.02, u, v, 3000), transparent: false };
}

// a plate is shot square-on from 6 m with the house 135 mm lens: ~107 cm of wall fills the frame height
function plateScene(renderer, o, env, build) {
  const T = useFinish(o.look || 'matte_black', o.tune, o.surf);
  const scene = new THREE.Scene();
  scene.environment = studioEnv(renderer, 0, T);
  scene.environmentIntensity = env * fillLevel(T.fill);
  scene.background = lin(0.004, 0.004, 0.004);
  const cam = makeCamera(135, 0, 0, new THREE.Vector3(0, 0, 0), 600, o.aspect);
  if (o.overscan > 1) { cam.zoom = 1 / o.overscan; cam.updateProjectionMatrix(); }
  const jit = [];
  build(scene, T, jit);
  const relight = (T2) => { // light drag: the plate's room reflections + fill follow the light live
    const Tq = { ...T2, turn: Math.round((T2.turn || 0) / 3) * 3, height: Math.round((T2.height ?? 49) / 3) * 3, hard: Math.round(T2.hard * 20) / 20 };
    scene.environment = studioEnv(renderer, 0, Tq); scene.environmentIntensity = env * fillLevel(T2.fill); };
  return { scene, cam, relight, jitter: (u, v) => jit.forEach((j) => j(u, v)), transparent: false };
}
function dirLight(scene, jit, dir, power, radius, shadow = true, target = [0, 0, 0]) {
  const l = new THREE.DirectionalLight(lin(1, 0.99, 0.97), Math.PI * power);
  l.castShadow = shadow; if (shadow) { l.shadow.mapSize.set(SHR(), SHR()); Object.assign(l.shadow.camera, { left: -160, right: 160, top: 160, bottom: -160, near: 1, far: 1600 }); l.shadow.bias = -0.0004; }
  l.target.position.set(...target); scene.add(l, l.target);
  const d = v3(dir); jit.push((u, v) => jitterDir(l, d, radius, u, v, 700));
  return l;
}
// colour (single picker = hue, saturation and brightness together), applied as PAINT, not a multiply: the surface
// takes the picked colour (texture maps still modulate it), so highlights, midtones and shadows all carry it. Two
// corrections keep it true on screen: (1) brightness is scaled to the surface's own exposure key, so a near-black
// set or wall gets a rich, still-dark coat instead of blowing out, and a mid surface gets the colour as picked;
// (2) the grade's desaturation applies to near-neutrals only (see houseGrade), so the pick reads as picked. White = untouched.
export function tintMeshes(root, hex, test = () => true, role = 'bg') {
  const white = !hex || hex.toLowerCase() === '#ffffff';
  const tS = new THREE.Color(hex || '#ffffff'), L = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; // the grade spares saturated colour, so no pre-boost (boosting clipped yellow's blue and shifted its hue)
  root.traverse((m) => {
    if (!m.isMesh || !m.material?.color || m.material.isShadowMaterial || !test(m) || m.userData.item) return;
    const k = Math.min(1, Math.max(L(m.material.color), 0.06) / 0.18);
    const src = m.material; m.material = src.clone(); m.userData.tint = { role, k, c0: src.color.clone() }; // for applyLive
    m.material.userData = { ...src.userData };
    if (white) return;
    m.material.color.copy(tS).multiplyScalar(k);
    m.material.onBeforeCompile = src.onBeforeCompile; m.material.customProgramCacheKey = src.customProgramCacheKey; // clone() drops these (repeat-breaking, wear)
    if (m.material.metalness > 0.3 && m.material.specularColor) { // anodised metal: highlights carry the colour, no white spectral film
      m.material.specularColor.copy(tS); m.material.iridescence = 0;
    }
  });
}
export async function backdropScene(renderer, o) {
  const s = await backdropScene0(renderer, o); tintMeshes(s.scene, o.tint, undefined, 'bg'); s.setShadowRes = (n) => setShadowRes(s.scene, n); return s;
}
async function backdropScene0(renderer, o) {
  const K = o.kind;
  if (K === 'spot') return plateScene(renderer, o, 0.05, (scene, T, jit) => {
    // refs 6, 7: near-black wall, one soft projector pool. (The dark pilaster from the refs is gone: its edge read as a
    // stray vertical line across the backdrop, especially under a wide spot.)
    scene.add(plane(400, 300, makeMat('wall_dark', {}, 400)));
    const k = o.spot ?? 1, sp = new THREE.SpotLight(lin(1, 0.99, 0.96), Math.PI * 0.38 * Math.min(1.6, k ** 1.2), 0, 0.075 * k, 0.9, 0); // spot size k: 0.4 tight … 2.5 wide
    sp.position.set(-60, 50, 560); sp.target.position.set(-8, 4, 0); sp.castShadow = true; scene.add(sp, sp.target);
  });
  // solid: one flat, unlit colour (no floor, no wall, no light falloff); the Background pad paints it exactly
  if (K === 'solid') return plateScene(renderer, o, 0.3, (scene) => { scene.add(new THREE.Mesh(new THREE.PlaneGeometry(400, 300), new THREE.MeshBasicMaterial({ color: lin(0.18, 0.18, 0.18) }))); });
  // ramp: an evenly lit wall whose paint grades from light at the floor to deep at the top (a studio sweep lit from below)
  if (K === 'ramp') return plateScene(renderer, o, 0.3, (scene, T, jit) => {
    const g = new THREE.PlaneGeometry(400, 300, 1, 60), p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const t = Math.min(1, Math.max(0, (p.getY(i) + 55) / 110)), v = 0.1 + 0.9 * (1 - t * t * (3 - 2 * t)); c.fill(v, i * 3, i * 3 + 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const m = new THREE.Mesh(g, makeMat('room_paint', { color: lin(0.3, 0.3, 0.3), vertexColors: true }, 400)); m.receiveShadow = true; scene.add(m);
    dirLight(scene, jit, [0.1, 0.3, 1], 0.3, 0.2, false);
  });
  // plain: a graphite field with a soft falloff
  return plateScene(renderer, o, 0.3, (scene, T, jit) => {
    scene.add(plane(400, 300, makeMat('room_paint', { color: lin(0.09, 0.09, 0.09) }, 400)));
    dirLight(scene, jit, [0.6, 0.5, 0.62], 0.12, 0.2, false);
  });
}

// ---------- artwork mask: white where the design is visible (ink keeps its alpha), black elsewhere ----------
const MASK_ON = new THREE.MeshBasicMaterial({ color: 0xffffff }), MASK_OFF = new THREE.MeshBasicMaterial({ color: 0x000000 });
const maskInk = (map) => new THREE.ShaderMaterial({ uniforms: { map: { value: map } }, transparent: true, depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main(){ gl_FragColor = vec4(1., 1., 1., texture2D(map, vUv).a); }' });
// swap every material for its mask version; returns the undo
export function useMask(scene) {
  const saved = [], bg = scene.background;
  scene.background = null;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material; saved.push([o, m, o.visible]);
    if (o.userData.maskMat) o.material = o.userData.maskMat;
    else if (m.userData?.art) o.material = m.transparent ? maskInk(m.map) : MASK_ON;
    else if (m.transmission > 0 || m.transparent) o.visible = false; // glass, decals, shadow catchers: don't hide the design
    else o.material = MASK_OFF;
  });
  return () => { for (const [o, m, v] of saved) { if (o.material.isShaderMaterial) o.material.dispose(); o.material = m; o.visible = v; } scene.background = bg; };
}
// white point of the design, from averaged object + mask buffers (same rule as grade.py)
// the design's own brightest channel (linear, 99.5th percentile): what its lit render should reach. A design with
// white gives 1; one without (a crimson, a navy) must NOT be pushed to white: that clipped channels and re-hued it.
export function artPeak(image) {
  if (!image) return 1;
  const k = Math.min(1, 256 / Math.max(image.width, image.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(image.width * k)); c.height = Math.max(1, Math.round(image.height * k));
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data, V = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) V.push(Math.max(d[i], d[i + 1], d[i + 2]));
  if (!V.length) return 1;
  V.sort((a, b) => a - b);
  const v = V[Math.min(V.length - 1, Math.floor(V.length * style.grade.art.white_percentile / 100))] / 255;
  return Math.max(0.02, v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
}
export function artGain(obj, mask, peak = 1) {
  const L = [];
  for (let i = 0; i < mask.length; i += 4) if (mask[i] > 0.85) L.push(Math.max(obj[i], obj[i + 1], obj[i + 2])); // brightest CHANNEL: nothing may clip
  if (L.length < 64) return 1;
  L.sort((a, b) => a - b);
  const wp = L[Math.min(L.length - 1, Math.floor(L.length * style.grade.art.white_percentile / 100))];
  return Math.min(style.grade.art.max_gain, Math.max(1 / style.grade.art.max_gain, peak / Math.max(wp, 1e-5)));
}

// shadow-map grid jitter: every shadow-casting light is shifted, with its target, by up to +-1 shadow-map texel at right
// angles to its beam on each accumulated sample. The light's direction (and so the shadow's place) is unchanged; only
// the map's pixel grid moves, so after averaging a shadow edge is smooth instead of stair-stepped -- however coarse the
// map is for the area it covers (the backdrops' wide lights were 0.2-1.5 cm per texel). off = null puts targets back.
function shadowGrid(scene, off) {
  scene.traverse((l) => {
    if (!l.isLight || !l.castShadow || !l.target) return;
    const t0 = (l.userData.t0 ??= l.target.position.clone()), p0 = (l.userData.p0 ??= l.position.clone());
    if (!off) { l.target.position.copy(t0); l.position.copy(p0); return; } // home first: lights the scene's own jitter does not re-place never drift
    const c = l.shadow.camera, dir = l.target.position.clone().sub(l.position).normalize();
    const texel = c.isOrthographicCamera ? (c.right - c.left) / l.shadow.mapSize.x : 2 * l.position.distanceTo(l.target.position) * Math.tan((l.angle || 0.5)) / l.shadow.mapSize.x;
    const u = new THREE.Vector3(0, 1, 0).cross(dir); if (u.lengthSq() < 1e-6) u.set(1, 0, 0); u.normalize(); const v = dir.clone().cross(u).normalize();
    const d = u.multiplyScalar(off[0] * 2 * texel).addScaledVector(v, off[1] * 2 * texel);
    l.position.add(d); l.target.position.add(d); l.target.updateMatrixWorld(); l.updateMatrixWorld();
  });
}

// ---------- depth of field, filled per pixel ----------
// The thin lens averages N sharp renders from points on the lens: right occlusion and right blur SIZE, but a bright edge
// spread over a big circle of confusion shows as N separate copies (stepped streaks) until N is huge. Real defocus is a
// smooth disc. So: one depth pass gives every pixel's distance; the lens's own formula gives its circle of confusion
// c = 2R |1/z - 1/s| s / hD * H (px); each pixel is then gathered over a disc the size of the gap between copies,
// ~0.9 c / sqrt(N). In focus c = 0: untouched, perfectly sharp. A tap only counts as much as its OWN blur allows, so a
// sharp pixel is never smeared into a soft one (edges stay where they are). Few samples (a live drag) -> wider fill.
const DEPTH_MAT = new THREE.ShaderMaterial({
  vertexShader: 'varying float vz; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vz = -mv.z; gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'varying float vz; void main(){ gl_FragColor = vec4(vz, 0., 0., 1.); }',
});
export function dofDepth(renderer, s, rt) { // linear distance along the view axis, from the lens's home pose
  s.lens?.home?.(); s.cam.clearViewOffset(); s.cam.updateMatrixWorld();
  const hid = []; s.scene.traverse((o) => { const m = o.material; if (o.isMesh && o.visible && (m?.transparent || o.userData.glassLayer)) { hid.push(o); o.visible = false; } });
  const bg = s.scene.background, ov = s.scene.overrideMaterial; s.scene.background = null; s.scene.overrideMaterial = DEPTH_MAT;
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.setClearColor(new THREE.Color(1e6, 0, 0), 1); renderer.clear(); renderer.render(s.scene, s.cam);
  renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 0); s.scene.overrideMaterial = ov; s.scene.background = bg; for (const o of hid) o.visible = true;
}
const DOF_MAT = new THREE.ShaderMaterial({
  uniforms: { src: { value: null }, dep: { value: null }, res: { value: new THREE.Vector2() }, n: { value: 1 }, D: { value: 0 }, sF: { value: 1 }, hD: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D src, dep; uniform vec2 res; uniform float n, D, sF, hD; varying vec2 vUv;
    float gapAt(vec2 u) { float z = max(texture2D(dep, u).r, 1e-3); return 1.4 * D * abs(1. / z - 1. / sF) * sF / hD * res.y / sqrt(max(n, 1.)); } // 1.4 x the gap between copies: a few % of the disc, enough to close it
    void main(){ vec4 c = texture2D(src, vUv); float r = gapAt(vUv); if (r < 0.6) { gl_FragColor = c; return; }
      // 64 taps, the spiral turned by a per-pixel random angle: a very large gap (f/1.0, long lens, far wall) no longer
      // leaves a small bright source as separate dots -- what remains is fine noise, which the grain hides
      float ws = 1., rot = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
      for (int i = 0; i < 64; i++) { float t = (float(i) + .5) / 64., a = float(i) * 2.39996 + rot; vec2 q = vUv + vec2(cos(a), sin(a)) * sqrt(t) * r / res;
        float w = clamp(gapAt(q) / r, 0., 1.); c += texture2D(src, q) * w; ws += w; }
      gl_FragColor = c / ws; }`,
  depthTest: false, depthWrite: false,
});
const dofScene = new THREE.Scene(), dofCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); dofScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), DOF_MAT));
export function dofFill(renderer, srcTex, depthTex, n, lens, w, h, dst) { // srcTex: the accumulated SUM (linear, so the fill is exact)
  const U = DOF_MAT.uniforms; U.src.value = srcTex; U.dep.value = depthTex; U.res.value.set(w, h); U.n.value = n; U.D.value = 2 * lens.R; U.sF.value = lens.focusDist; U.hD.value = lens.hD;
  // two passes: the second averages away the speckle the randomly turned spiral leaves (the sum is linear, so it stays exact)
  if (!dofTmp || dofTmp.width !== w || dofTmp.height !== h) { dofTmp?.dispose(); dofTmp = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat }); }
  renderer.setRenderTarget(dofTmp); renderer.render(dofScene, dofCam);
  U.src.value = dofTmp.texture; renderer.setRenderTarget(dst); renderer.render(dofScene, dofCam); renderer.setRenderTarget(null);
}
let dofTmp = null;

// ---------- progressive float accumulation (sum of frames; divide by count on read) ----------
export class Accumulator {
  constructor(renderer, w, h) {
    this.r = renderer; this.w = w; this.h = h; this.n = 0;
    const opt = { type: THREE.FloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace };
    this.frame = new THREE.WebGLRenderTarget(w, h, { ...opt, depthBuffer: true });
    this.acc = new THREE.WebGLRenderTarget(w, h, { ...opt, depthBuffer: false });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { src: { value: this.frame.texture } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: 'uniform sampler2D src; varying vec2 vUv; void main(){ gl_FragColor = texture2D(src, vUv); }',
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      depthTest: false, depthWrite: false, transparent: true,
    }));
    this.qs = new THREE.Scene(); this.qs.add(this.quad);
  }
  reset() { this.n = 0; this.r.setRenderTarget(this.acc); this.r.setClearColor(0x000000, 0); this.r.clear(); this.r.setRenderTarget(null); }
  add(s, lensUV) { // s = { scene, cam, jitter, transparent }; lensUV overrides the lens sample
    const i = ++this.n, r = this.r;
    shadowGrid(s.scene, null); // targets back home before the light jitter places the lights
    s.jitter(halton(i, 5), halton(i, 7));
    shadowGrid(s.scene, [(0.5 + i * 0.7548776662466927 + 0.31) % 1 - 0.5, (0.5 + i * 0.5698402909980532 + 0.67) % 1 - 0.5]);
    // lens: R2 sequence (plastic-constant lattice). High-base Halton pairs (11, 13) are strongly correlated over the first
    // hundreds of samples, so the lens offsets fell on a coarse grid and the blur showed as overlapping squares.
    s.lens?.(...(lensUV ?? [(0.5 + i * 0.7548776662466927) % 1, (0.5 + i * 0.5698402909980532) % 1]));
    const ls = (s.lens && s.cam.userData.lensShift) || [0, 0]; // thin lens: the window follows the lens offset
    s.cam.setViewOffset(this.w, this.h, halton(i, 2) - 0.5 + ls[0] * this.w, halton(i, 3) - 0.5 + ls[1] * this.h, this.w, this.h);
    r.setRenderTarget(this.frame); r.setClearColor(0x000000, s.transparent ? 0 : 1); r.clear();
    r.render(s.scene, s.cam);
    r.autoClear = false; r.setRenderTarget(this.acc); r.render(this.qs, this.cam); r.autoClear = true;
    r.setRenderTarget(null);
  }
  read() { // averaged linear RGBA, bottom-up rows
    const buf = new Float32Array(this.w * this.h * 4);
    this.r.readRenderTargetPixels(this.acc, 0, 0, this.w, this.h, buf);
    const k = 1 / Math.max(this.n, 1);
    for (let i = 0; i < buf.length; i++) buf[i] *= k;
    return buf;
  }
  dispose() { this.frame.dispose(); this.acc.dispose(); }
}

// ---------- preview grade: GLSL port of pipeline/grade.py (bloom omitted in preview) ----------
const G = style.grade;
const f = (x) => Number(x).toFixed(5);
const vec = (a) => `vec3(${a.map(f).join(',')})`;
// film grain, one model for preview and export (pipeline/grade.py grain_field):
//  - size is a fraction of the FRAME HEIGHT (grain sits on the negative, so it scales with the picture, not the pixels);
//    slider 0..1 -> 0.6x .. 12x the house grain, the house size at GRAIN_S0
//  - roughness mixes in clumps 2.8x larger (silver / dye clouds cluster) and a little colour grain (each dye layer has
//    its own; blue grainiest); 0 = the house grain exactly
//  - tone response (strongest in the mids, least in deep black and clean white) is unchanged
export const GRAIN_G0 = G.grain_size_px_at_ref / (G.ref_width_px * 0.75), GRAIN_S0 = Math.log(1 / 0.6) / Math.log(20);
export const grainFrac = (s) => GRAIN_G0 * 0.6 * 20 ** (s ?? GRAIN_S0);
export function grainTexture() { // 512^2 tile: four independent gaussian fields (sigma 1 texel, wrapped), 8-bit, mipmapped
  const N = 512, rnd = ((a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(7);
  const K = [1, 2, 3].map((i) => Math.exp(-i * i / 2)), k0 = 1, ks = k0 + 2 * K.reduce((a, b) => a + b, 0), out = new Uint8Array(N * N * 4);
  for (let c = 0; c < 4; c++) {
    let a = new Float32Array(N * N); for (let i = 0; i < N * N; i += 2) { const u = Math.max(rnd(), 1e-9), v = rnd(), r = Math.sqrt(-2 * Math.log(u)); a[i] = r * Math.cos(2 * Math.PI * v); a[i + 1] = r * Math.sin(2 * Math.PI * v); }
    for (const horiz of [true, false]) { const b = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = a[y * N + x] * k0;
        for (let j = 1; j <= 3; j++) v += K[j - 1] * (horiz ? a[y * N + ((x + j) % N)] + a[y * N + ((x - j + N) % N)] : a[((y + j) % N) * N + x] + a[((y - j + N) % N) * N + x]);
        b[y * N + x] = v / ks; } a = b; }
    let m = 0, q = 0; for (const v of a) { m += v; q += v * v; } m /= a.length; const sd = Math.sqrt(q / a.length - m * m);
    for (let i = 0; i < N * N; i++) out[i * 4 + c] = Math.max(0, Math.min(255, Math.round(((a[i] - m) / sd * 0.16 + 0.5) * 255)));
  }
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export const GRADE_GLSL = `
uniform float grainK; // film grain amount (1 = house grain)
uniform float gsize, grough; uniform sampler2D grainTex; // grain size (slider 0..1) and roughness 0..1
// q: frame position in frame heights (x scaled by the aspect). Two rotated looks at the fine field break the tile's repeat;
// the clump field is the same tile 2.8x larger. Mipmaps average sub-pixel grain the way a downscaled export does.
vec3 grainAt(vec2 q, float seed){
  float g = ${GRAIN_G0.toPrecision(6)} * 0.6 * pow(20., gsize); vec2 t = q / g / 512. + seed * 0.0617;
  vec4 a = texture2D(grainTex, t) - .5, b = texture2D(grainTex, mat2(.8, -.6, .6, .8) * t + .37) - .5, c = texture2D(grainTex, t / 2.8 + .71) - .5;
  float w = .65 * grough, fine = (a.r + b.r) * .7071 / .16, mono = (fine * (1. - w) + c.r / .16 * w) / sqrt((1. - w) * (1. - w) + w * w);
  return vec3(mono) + (a.gba + b.gba) * .7071 / .16 * vec3(1., 1., 1.3) * .45 * grough;
}
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
vec3 srgbEnc(vec3 x){ x = clamp(x, 0., 1.); return mix(12.92*x, 1.055*pow(x, vec3(1./2.4)) - 0.055, step(0.0031308, x)); }
float shoulderCh(float y){ float s=${f(G.shoulder)}, span=${f(G.white_ceil)}-s; return y > s ? s + span*(1.-exp(-(y-s)/span)) : y; }
float toneCh(float y){ float s=${f(G.shoulder)}, span=${f(G.white_ceil)}-s; if (y > s) y = s + span*(1.-exp(-(y-s)/span)); return ${f(G.black_floor)} + (1.-${f(G.black_floor)})*y; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 houseGrade(vec3 lin, vec2 px, float sat, float seed){
  vec3 d = srgbEnc(lin * ${f(G.exposure)});
  d = vec3(shoulderCh(d.r), shoulderCh(d.g), shoulderCh(d.b));
  // black floor lifted on LUMINANCE with the chroma scaled along (a neutral add would grey every shadow colour)
  float l0 = dot(d, LUMA), l = ${f(G.black_floor)} + (1. - ${f(G.black_floor)}) * l0;
  d = vec3(l) + (d - vec3(l0)) * min(1.5, l / max(l0, 1e-4));
  float ws = clamp(1. - l/0.25, 0., 1.), wh = clamp((l - 0.45)/0.35, 0., 1.), wm = clamp(1. - ws - wh, 0., 1.);
  float mx = max(d.r, max(d.g, d.b)), cr = clamp((mx - min(d.r, min(d.g, d.b))) / max(mx, 1e-4) * 2.5, 0., 1.);
  // the house desaturation is for near-neutrals; a deliberately coloured surface keeps its chroma, and shadows get a
  // little extra because dark colours read duller (Hunt effect): deeper shade, never a greyed one
  d = vec3(l) + (d - vec3(l)) * mix(sat, 1., cr) * (1. + 0.35 * ws);
  float yel = clamp((min(d.r, d.g) - d.b) / max(mx, 1e-4), 0., 1.) * step(d.r * 0.6, d.g);
  d.g -= d.g * clamp(1. - l/0.6, 0., 1.) * 0.2 * yel;                   // yellow shadows lean ochre, not olive (its shade sits in the mids)
  d *= mix(ws*${vec(G.shadow_tint)} + wm*${vec(G.mid_tint)} + wh*${vec(G.high_tint)}, vec3(1.), cr); // split tone on neutrals only
  vec3 n = grainAt(px, seed); // px: frame position in frame heights
  float resp = l < 0.12 ? mix(${f(G.grain_shadow)}, 0.9, l/0.12) : l < 0.45 ? mix(0.9, 1., (l-0.12)/0.33) : l < 0.8 ? mix(1., ${f(G.grain_highlight)}, (l-0.45)/0.35) : mix(${f(G.grain_highlight)}, 0.3, (l-0.8)/0.2);
  return d + n * resp * ${f(G.grain_std)} * grainK;
}
// the design's own curve (grade.art): gain to its white point, soft shoulder reaching 1.0, lifted black
vec3 artGrade(vec3 lin, vec2 px, float gain, float seed){
  vec3 a = srgbEnc(lin * gain);
  float s = ${f(G.art.shoulder)}, K = 2.0;
  // shoulder. Colours: on the brightest channel, one scale for all three, so hue and saturation hold exactly. Near-white
  // highlights (glare, lens fringes): per channel, so an over-bright channel clips to white instead of tinting it
  float pk = max(a.r, max(a.g, a.b)), mn = min(a.r, min(a.g, a.b));
  vec3 hp = pk > s ? a * (s + (1. - s) * min(1., (1. - exp(-(pk - s) / (1. - s) * K)) / (1. - exp(-K)))) / pk : a;
  vec3 pc = mix(a, s + (1. - s) * min(vec3(1.), (1. - exp(-(a - s) / (1. - s) * K)) / (1. - exp(-K))), step(s, a));
  a = mix(hp, pc, smoothstep(.72, .97, mn));
  a = mix(a, vec3(max(a.r, max(a.g, a.b))), smoothstep(.98, 1.06, mn)); // every channel past white: it IS white, no tint
  // black lift on LUMINANCE, chroma scaled with it: the design gets brighter or darker, never greyer or re-hued
  float l0 = dot(a, LUMA), l = ${f(G.art.black)} + (1. - ${f(G.art.black)}) * l0;
  a = vec3(l) + (a - vec3(l0)) * (l / max(l0, 1e-4)) * ${f(G.art.saturation)};
  vec3 n = grainAt(px, seed);
  a /= max(1., max(a.r, max(a.g, a.b))); // the lift may not push a channel past white (that would shift the hue)
  return a + n * ${f(G.art.grain)} * ${f(G.grain_std)} * grainK;
}`;


// ---------- live (in place) updates for the Surface and Color pads: no scene rebuild while a pad is held ----------
// Surface: grain style / depth / size and gloss on the set's materials. Color: each tinted mesh repainted from its own
// base colour (the room's bounce light follows on release, when the scene is rebuilt exactly).
export function applyLive(scene, o) {
  const T = surfTune(o.surf, CTX.set), sf = { ...SURF_DEFAULT, ...(o.surf || {}) };
  const tints = { bg: o.bgTint, set: o.setTint };
  scene.traverse((m) => {
    if (!m.isMesh || m.userData.item) return;
    const mt = m.material; if (!mt || Array.isArray(mt)) return;
    const S = mt.userData?.surfMat, P = mt.userData?.surfPhoto;
    if (S) {
      mt.roughness = Math.min(1, Math.max(0.02, S.r + gloss2rough(T.gloss) - gloss2rough(S.gloss)));
      if (!S.flake) { const on = T.grain !== 'none' && T.depth > 0;
        mt.normalMap = on ? tex(`tex/grain_${T.grain}.png`, Math.max(1, S.span / T.size)) : null; if (on) mt.normalScale.set(T.depth, T.depth); mt.needsUpdate = true; }
    } else if (P) {
      const gk = sf.style === 'none' ? 0 : Math.min(2.3, sf.grain / SURF_DEFAULT.grain), gd = gloss2rough(sf.gloss) - gloss2rough(SURF_DEFAULT.gloss);
      mt.normalScale.set(P.ns * gk, P.ns * gk); mt.roughness = Math.min(1, Math.max(0.04, P.r - P.gd + gd));
    }
    const t = m.userData.tint;
    if (t && tints[t.role] !== undefined) { const hex = tints[t.role]; if (!hex || hex.toLowerCase() === '#ffffff') mt.color.copy(t.c0); else mt.color.set(hex).multiplyScalar(t.k); }
  });
}
// the item alone, as a white-on-black matte (no lights, no shadows): lets Lab effects such as bokeh skip the item
export function renderItemMatte(renderer, s, target) {
  // only the item is drawn (everything else hidden): a large set mesh in front of the camera used to black it all out
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff }), black = new THREE.MeshBasicMaterial({ color: 0x000000 }), saved = [];
  s.scene.traverse((m) => { if (m.isMesh) { saved.push([m, m.material, m.visible]); m.material = m.userData.item ? white : black; if (!m.userData.item) m.visible = false; } });
  const bg = s.scene.background, env = s.scene.environment, sh = renderer.shadowMap.enabled;
  s.scene.background = null; s.scene.environment = null; renderer.shadowMap.enabled = false;
  s.lens?.home?.(); s.cam.clearViewOffset?.(); // the matte is the sharp, centred view: not the last lens sample
  renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(s.scene, s.cam);
  renderer.setRenderTarget(null); renderer.shadowMap.enabled = sh; s.scene.background = bg; s.scene.environment = env;
  for (const [m, mt, v] of saved) { m.material = mt; m.visible = v; } white.dispose(); black.dispose();
}
