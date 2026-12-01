// Offline renderer for the mockup library (driven by batch.html). Scenes come from core.js,
// so a batch render and a Studio export of the same settings are the same image.
//
// render.html?scene=object|terrain|backdrop&object=<OBJECTS key>&shot=hero_3q|standing|top_down|low_3q&variant=set|cutout&kind=<BACKDROPS key>
//            &look=<any finish in house_style.looks>&set=<SCENES key>&surface=plastic|ribs|ripple
//            &w=2400&h=1800&spp=192&name=phone_hero_3q_set&send=1  (+ mode, plate, out, grain, sat, ty)
import * as THREE from 'three';
import { SHOTS, objectScene, terrainScene, backdropScene, Accumulator, useMask } from './core.js';

const P = Object.fromEntries(new URLSearchParams(location.search));
const W = +(P.w || 1200), H = +(P.h || 900), SPP = +(P.spp || 32);
const log = (s) => (document.getElementById('log').textContent = s);

const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const shot = P.shot || 'hero_3q';
const s = P.scene === 'terrain'
  ? await terrainScene({ quiet: P.variant === 'quiet', aspect: W / H, ty: P.ty !== undefined ? +P.ty : undefined })
  : P.scene === 'backdrop'
    ? await backdropScene(renderer, { kind: P.kind, look: P.look || 'matte_black', ty: SHOTS[shot].plateTy, aspect: W / H, spot: P.spot ? +P.spot : undefined, tint: P.bg ? '#' + P.bg : undefined })
    : objectScene(renderer, { object: P.object || 'phone', shot, look: P.look || 'matte_black', scene: P.set || 'plinth', surface: P.surface || 'plastic',
        cutout: P.variant === 'cutout', aspect: W / H,
        tune: Object.fromEntries(['hard', 'fill', 'turn', 'height'].filter((k) => P[k] !== undefined).map((k) => [k, +P[k]])),
        texSize: P.size, backdrop: P.bd, spot: P.spot ? +P.spot : undefined, panel: P.pw ? { width: +P.pw, height: +(P.ph || P.pw), radius: +(P.pr || 1.2), depth: +(P.pd || 1.6), fit: false } : undefined, aperture: +(P.ap || 0), glass: P.glass, bgTint: P.bg ? '#' + P.bg : undefined, setTint: P.st ? '#' + P.st : undefined,
        debris: P.wear ? { amount: +P.wear, dust: P.dust !== '0', scratch: P.scratch !== '0', smudge: P.smudge === '1' } : null });
if (s.transparent) s.scene.background = null;

const acc = new Accumulator(renderer, W, H);
acc.reset();
await new Promise((r) => setTimeout(r, 400)); // let textures upload
const t0 = performance.now();
for (let i = 0; i < SPP; i++) {
  acc.add(s);
  if (i % 16 === 15) { log(`${P.name || ''} ${i + 1}/${SPP}`); await new Promise((r) => setTimeout(r, 0)); } // rAF pauses in hidden tabs
}

let status = `${P.name || ''} done ${SPP} spp in ${((performance.now() - t0) / 1000).toFixed(1)}s`;
if (P.send === '1') {
  const pass = ['plate', 'out', 'grain', 'sat'].filter((k) => P[k]).map((k) => [k, P[k]]);
  let body = acc.read(), mask = {};
  if (P.scene !== 'terrain' && P.scene !== 'backdrop') { // the artwork mask, as the studio sends it
    const ma = new Accumulator(renderer, W, H); ma.reset();
    const undo = useMask(s.scene); for (let i = 0; i < 24; i++) ma.add(s); undo();
    const m = ma.read(), full = new Float32Array(W * H * 5); full.set(body);
    for (let i = 0; i < W * H; i++) full[W * H * 4 + i] = m[i * 4];
    body = full; mask = { mask: 1 };
  }
  const q = new URLSearchParams({ name: P.name, w: W, h: H, mode: P.mode || 'opaque', ...Object.fromEntries(pass), ...mask });
  const r = await (await fetch('/develop?' + q, { method: 'POST', body: body.buffer })).json();
  status += ` → ${r.path}`;
}
log(status);
window.__done = status;
