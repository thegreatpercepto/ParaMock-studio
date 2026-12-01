// Mockup Studio: live progressive preview + export through grade.py.
// The object scene and the backdrop plate accumulate separately (both linear) and are
// composited in the preview shader, exactly as the export composites them before grade.py.
import * as THREE from 'three';
import { useItemMask, LOOK_MODES, style, OBJECTS, OBJECT_GROUPS, ACTIVE_OBJECTS, PHOTO, DEVICES, PANEL_DEFAULT, GLASS, backdropShows, SHOTS, SCENES, SURFACES, BACKDROPS, GRAINS, finishDefaults, objectScene, backdropScene, Accumulator, GRADE_GLSL, useMask, artGain } from './core.js';

const $ = (id) => document.getElementById(id);
const LOOKS = Object.fromEntries(Object.entries(style.looks._labels).filter(([k]) => !['clay', 'glass', 'kraft'].includes(k))); // item finishes (looks are separate)
const MODES = { standard: 'Standard', clay: 'Clay', glass: 'Glass', kraft: 'Kraft' };

// swatches read as the texture itself; names only appear as tooltips
const SWATCH = {
  graphite: 'radial-gradient(circle at 30% 25%, #4a4c4b, #1a1b1a 70%)',
  satin_grey: 'radial-gradient(circle at 30% 25%, #9aa0aa, #4d525b 60%, #2c2f35)',
  clay: 'radial-gradient(circle at 30% 25%, #f4f5f6, #c9cbcd 70%)',
  glass: 'linear-gradient(135deg, rgba(255,255,255,.85) 0 7%, transparent 20%), radial-gradient(circle at 68% 72%, rgba(255,255,255,.35) 0, transparent 38%), linear-gradient(160deg, #3a3d3e, #101213 58%, #4a4e50)',
  chrome: 'linear-gradient(135deg, #f5f5f5 0%, #6d6f70 45%, #e9e9e9 55%, #3b3d3e 100%)',
  matte_black: 'radial-gradient(circle at 30% 25%, #262626, #0c0c0c 70%)',
  gunmetal: 'radial-gradient(circle at 30% 25%, #7a7e84, #2f3236 60%, #1c1e21)',
  aluminium: 'radial-gradient(circle at 30% 25%, #f0f1f2, #b7babd 55%, #8e9194)',
  brushed_steel: 'repeating-linear-gradient(90deg, #c9c9c9 0 1px, #a9a9a9 1px 2px), linear-gradient(135deg, #ddd, #888)',
  brass: 'radial-gradient(circle at 30% 25%, #f1d9a2, #b8904f 55%, #7a5d2e)',
  soft_white: 'radial-gradient(circle at 30% 25%, #f2f2f2, #d2d3d4 70%)',
  ceramic: 'radial-gradient(circle at 28% 22%, #fff 0 8%, #e6e7e8 18%, #c4c6c8 75%)',
  sand: 'radial-gradient(circle at 30% 25%, #b5a58e, #7d6e59 70%)',
  oxblood: 'radial-gradient(circle at 30% 25%, #a34a44, #5a1714 60%, #3a0d0b)',
  soft_black: 'radial-gradient(circle at 30% 25%, #1c1c1c, #0b0b0b 70%)',
  gloss_black: 'radial-gradient(circle at 28% 22%, #9a9a9a 0 6%, #2a2a2a 14%, #050505 60%)',
  coarse_black: 'radial-gradient(#2b2b2b 1px, transparent 1.5px) 0 0 / 5px 5px, radial-gradient(circle at 30% 25%, #222, #0d0d0d 70%)',
  sand_grey: 'radial-gradient(rgba(255,255,255,.12) .6px, transparent 1px) 0 0 / 3px 3px, radial-gradient(circle at 30% 25%, #7d7f82, #4a4c4f 70%)',
  speckle: 'radial-gradient(#cfcfcf 1px, transparent 1.6px) 3px 2px / 9px 7px, radial-gradient(#8a8a8a .8px, transparent 1.3px) 0 0 / 6px 5px, #161616',
  bone: 'radial-gradient(circle at 30% 25%, #f1ebde, #c9bfa9 70%)',
  kraft: 'radial-gradient(rgba(0,0,0,.18) .7px, transparent 1.2px) 0 0 / 4px 4px, radial-gradient(circle at 30% 25%, #b08a62, #7a5a3a 70%)',
  foil: 'linear-gradient(120deg, #f2f2f2 0%, #8a8b8d 30%, #e8e8e8 48%, #6f7072 70%, #d9d9d9 100%)',
  plastic: 'radial-gradient(circle at 30% 25%, #2a2a2a, #111 70%)',
  // backdrops (generic for now)
  bd_spot: 'radial-gradient(circle at 45% 48%, #3c3c3c 0, #1a1a1a 30%, #0a0a0a 55%)',
  bd_plain: '#232323',
  bd_transparent: 'repeating-conic-gradient(#3a3a3a 0 25%, #555 0 50%) 0 / 10px 10px',
};
const ICON = {
  m_kraft: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/><path d="M7 9.5l2 1" opacity=".6"/>',
  m_glass: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M9.5 9l4-4M9.5 13l6-6" opacity=".7"/><circle cx="12" cy="16" r="1.6"/>',
  m_clay: '<path d="M6 18c-1-5 1-11 6-13 5 2 7 8 6 13z"/><path d="M9 14c1 1 5 1 6 0" opacity=".6"/>',
  m_standard: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M7 12h10"/>',
  reset: '<path d="M5 12a7 7 0 1 0 2.1-5"/><path d="M5 4v4h4"/>',
  cat_metal: '<rect x="4" y="5" width="16" height="14" rx="1.5"/><path d="M4 9h16M4 13h16M4 17h16" opacity=".55"/>',
  cat_hard: '<path d="M5 6c3 2 11 2 14 0v12c-3 2-11 2-14 0z"/><path d="M8 10.5c2 1 6 1 8 0" opacity=".6"/>',
  cat_textile: '<path d="M4 8c3-2 5 2 8 0s5-2 8 0M4 12c3-2 5 2 8 0s5-2 8 0M4 16c3-2 5 2 8 0s5-2 8 0"/>',
  cat_wood: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M8 4c2 5-2 11 0 16M14 4c-1 4 2 8 0 16"/>',
  cat_studio: '<path d="M4 5v8a6 6 0 0 0 6 6h10"/>',
  w_smudge: '<path d="M7 16c-2-4 1-9 5-9s6 3 5 6-4 4-6 3"/><path d="M10 13c0-2 2-3 3-2"/>',
  w_scratch: '<path d="M5 17 15 5M9 19l10-12M6 12l4-5"/>',
  w_dust: '<circle cx="7" cy="9" r="1"/><circle cx="12" cy="6" r=".7"/><circle cx="16" cy="11" r="1.2"/><circle cx="9" cy="15" r=".8"/><circle cx="14" cy="17" r="1"/>',
  gr_coarse: '<circle cx="12" cy="12" r="7"/><circle cx="9.5" cy="10" r="1.1"/><circle cx="14.5" cy="10.5" r="1.1"/><circle cx="12" cy="14.5" r="1.1"/>',
  gr_vdi: '<circle cx="12" cy="12" r="7"/><circle cx="10" cy="10" r=".5"/><circle cx="14" cy="10" r=".5"/><circle cx="12" cy="13" r=".5"/><circle cx="9.5" cy="14" r=".5"/><circle cx="14.5" cy="14" r=".5"/>',
  gr_none: '<circle cx="12" cy="12" r="7"/>',
  g_matte: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><circle cx="10" cy="8" r=".6"/><circle cx="14" cy="10" r=".6"/><circle cx="10" cy="13" r=".6"/><circle cx="14" cy="15" r=".6"/><circle cx="11" cy="17" r=".6"/>',
  g_glossy: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M9 11l5-5M9 15l7-7"/>',
  g_off: '<rect x="6" y="3" width="12" height="18" rx="2.5"/>',
  // objects
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.6"/><rect x="10" y="4.3" width="4" height="1.4" rx=".7" fill="currentColor" stroke="none"/>',
  duo: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M12 5v14" stroke-dasharray="1.5 1.5"/><rect x="5" y="7.5" width="1.2" height="3.5" rx=".6" fill="currentColor" stroke="none"/>',
  sc_studio: '<path d="M3 4v9a7 7 0 0 0 7 7h11"/>',
  panel: '<path d="M3 7.5 17 5v12L3 19.5z"/><path d="M17 5l3 1.5v12L17 17"/><path d="M6 10l7-1.2M6 13l5-.8"/>',
  box: '<path d="M4 7.5 12 4l8 3.5v9L12 20l-8-3.5z"/><path d="M4 7.5 12 11l8-3.5M12 11v9"/>',
  mailer: '<path d="M3 11l9-3.5 9 3.5v4.5L12 19l-9-3.5z"/><path d="M3 11l9 3.5 9-3.5M12 14.5V19"/><path d="M12 7.5 9 4.5 3 7"/>',
  jar: '<rect x="6" y="4" width="12" height="4" rx="1.2"/><path d="M5.5 8h13v10a2.5 2.5 0 0 1-2.5 2.5H8A2.5 2.5 0 0 1 5.5 18z"/><path d="M8 12h8M8 15h5"/>',
  cream_jar: '<path d="M6 10.5 18 8.5" /><path d="M5.5 11.5 18.5 9.3l.8 6.6a3 3 0 0 1-2.6 3.3l-7.8 1.3a3 3 0 0 1-3.4-2.5z"/><path d="M6.5 7.5 17.5 5.6l.5 2.9-11.9 2z"/>',
  pouch: '<path d="M7 4h10l1 4v12H6V8z"/><path d="M7 8h10"/>',
  book: '<path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2z"/><path d="M5 18a2 2 0 0 1 2-2h12"/>',
  magazine: '<path d="M3 6c3-1.5 6-1.5 9 0 3-1.5 6-1.5 9 0v13c-3-1.5-6-1.5-9 0-3-1.5-6-1.5-9 0z"/><path d="M12 6v13"/>',
  poster: '<rect x="5" y="3" width="14" height="18" rx=".8"/><rect x="7.5" y="5.5" width="9" height="13"/><path d="M9.5 15l2.3-3 2.7 3.5"/>',
  banner: '<rect x="7" y="2" width="10" height="16"/><path d="M5 21h14M7 18v3M17 18v3"/>',
  card: '<rect x="3" y="6.5" width="18" height="11" rx="1.5"/><path d="M6 10.5h7M6 13.5h4"/><circle cx="17" cy="11" r="1.5"/>',
  letter: '<path d="M6 3h9l4 4v14H6z"/><path d="M8.5 9h7M8.5 12h7M8.5 15h4"/>',
  // angles
  hero_3q: '<path d="M3 13.5 13 8l8 4.5-10 5.5z"/><path d="M3 13.5v1.3l8 4.5 10-5.5v-1.3"/>',
  standing: '<rect x="8" y="3" width="8" height="15" rx="1.6"/><path d="M3 20.5h18"/>',
  top_down: '<rect x="7" y="4" width="10" height="16" rx="1.8"/><path d="M12 1v2M12 21v2" opacity=".5"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
  low_3q: '<path d="M8 5.5 15 3.5v15l-7 2z"/><path d="M15 3.5l2 1v14l-2 1.5"/><path d="M2 21h20"/>',
  // scenes (prefixed: "box" is also an object)
  sc_plinth: '<path d="M5 10 12 7l7 3v8l-7 3-7-3z"/><path d="M5 10l7 3 7-3M12 13v8"/>',
  sc_table: '<path d="M2 11h20"/><path d="M4 11v9M20 11v9"/>',
  sc_niche: '<rect x="3" y="3" width="18" height="18"/><rect x="7" y="8" width="10" height="8"/>',
  sc_pedestal: '<rect x="9" y="11" width="6" height="10"/><path d="M5 3l7 8 7-8"/>',
  sc_shelf: '<path d="M3 4v16"/><path d="M3 14h13"/>',
};
const FORMATS = { '2400x1800': '4:3', '2400x2400': '1:1', '3600x2700': '4:3 XL', '3840x2160': '16:9' };
const QUALITY = { draft: 128, fine: 256, max: 512 }; // export samples; preview uses min(q, 192)

const state = { object: 'phone', shot: 'hero_3q', look: 'matte_black', scene: 'plinth', surface: 'plastic', backdrop: 'plain', image: null, fmt: '2400x1800', quality: 'fine', panel: { ...PANEL_DEFAULT }, debris: { amount: 0, dust: true, scratch: true, smudge: false }, texSize: 'big', mode: 'standard', aperture: 0, glass: 'off', bgTint: '#ffffff', setTint: '#ffffff', spot: 1 };
const eff = () => (state.mode === 'standard' ? state.look : state.mode); // what the renderer uses
state.tune = finishDefaults(eff());
const dims = (fmt) => fmt.split('x').map(Number);
const previewDims = () => { const [w, h] = dims(state.fmt); return [1200, Math.round(h * 1200 / w)]; };
const previewSpp = () => Math.min(QUALITY[state.quality], 192);

// ---------- renderer ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

let PW, PH, objAcc, bgAcc, maskAcc, itemAcc, objS = null, bgS = null, gainDone = false;
// distortion overscan: render this much past the frame so barrel / pincushion pull in real pixels, not stretched edges
const ovs = () => (state.lens?.dist ? 1 + 0.6 * Math.abs(state.lens.dist) + 0.01 : 1);
const display = new THREE.ShaderMaterial({
  uniforms: { obj: { value: null }, bg: { value: null }, mask: { value: null }, nObj: { value: 1 }, nBg: { value: 1 }, nMask: { value: 1 }, gain: { value: 1 }, mode: { value: 0 }, sat: { value: style.grade.saturation }, seed: { value: 0 },
    grainK: { value: 1 }, ov: { value: 1 }, item: { value: null }, nItem: { value: 1 }, keep: { value: 0 }, dist: { value: 0 }, ca: { value: 0 }, vig: { value: 0 }, asp: { value: 4 / 3 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `${GRADE_GLSL}
    uniform sampler2D obj, bg, mask, item; uniform float nItem, keep, nObj, nBg, nMask, gain, sat, seed, dist, ca, vig, asp, ov; uniform int mode; varying vec2 vUv;
    // lens (same maths as pipeline/develop.py lens()): radial distortion, lateral CA per channel, vignette
    float R2, DK = 1.; vec2 lensUV(float s) { vec2 d = (vUv - .5) * vec2(asp, 1.); R2 = dot(d, d) / (.25 * (asp * asp + 1.)); return d * (1. + dist * DK * R2) * s / ov / vec2(asp, 1.) + .5; } // buffers hold an overscanned frame
    vec4 lensTex(sampler2D t) { vec4 g = texture2D(t, lensUV(1.)); if (ca == 0.) return g;
      return vec4(texture2D(t, lensUV(1. + ca * .006)).r, g.g, texture2D(t, lensUV(1. - ca * .006)).b, g.a); }
    vec4 shade();
    void main(){
      vec4 c = shade();
      if (keep > .5) { DK = 0.; float im = clamp(texture2D(item, lensUV(1.)).r / max(nItem, 1.), 0., 1.); if (im > .002) c = mix(c, shade(), im); }
      gl_FragColor = c;
    }
    vec4 shade(){
      vec4 o = lensTex(obj) / max(nObj, 1.);
      float m = clamp(texture2D(mask, lensUV(1.)).r / max(nMask, 1.) / 0.55, 0., 1.); // where the design is visible (0.6 = reflection over it)
      float vg = clamp(1. - vig * .55 * R2, 0., 2.); o.rgb *= vg;
      if (mode == 1) { // no backdrop: grade the cutout, show it over a checkerboard
        vec2 c = floor(gl_FragCoord.xy / 16.); float ck = mod(c.x + c.y, 2.) < 1. ? 0.20 : 0.26;
        vec3 u = o.a > 1e-4 ? o.rgb / o.a : vec3(0.);
        vec3 g = mix(houseGrade(u, gl_FragCoord.xy, sat, seed), artGrade(u, gl_FragCoord.xy, gain, seed), m);
        return vec4(mix(vec3(ck), g, clamp(o.a, 0., 1.)), 1.);
      } else {
        vec3 b = lensTex(bg).rgb / max(nBg, 1.) * vg;
        vec3 c = o.rgb + b * (1. - clamp(o.a, 0., 1.));
        return vec4(mix(houseGrade(c, gl_FragCoord.xy, sat, seed), artGrade(c, gl_FragCoord.xy, gain, seed), m), 1.);
      }
    }`,
  depthTest: false, depthWrite: false,
});
const dScene = new THREE.Scene(); dScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), display));
const dCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

function sizeAll() {
  [PW, PH] = previewDims(); display.uniforms.asp.value = PW / PH;
  renderer.setSize(PW, PH, false);
  objAcc?.dispose(); bgAcc?.dispose(); maskAcc?.dispose(); itemAcc?.dispose();
  objAcc = new Accumulator(renderer, PW, PH); bgAcc = new Accumulator(renderer, PW, PH); maskAcc = new Accumulator(renderer, PW, PH); itemAcc = new Accumulator(renderer, PW, PH);
  display.uniforms.obj.value = objAcc.acc.texture; display.uniforms.bg.value = bgAcc.acc.texture; display.uniforms.mask.value = maskAcc.acc.texture; display.uniforms.item.value = itemAcc.acc.texture;
}

function disposeScene(s) {
  s?.scene.background?.dispose?.(); // the glass plate texture
  s?.scene.traverse((o) => {
    o.geometry?.dispose?.();
    for (const m of [].concat(o.material || [])) {
      for (const v of Object.values(m)) if (v && v.isTexture && !v.image?.src) v.dispose(); // keep shared file textures
      m.dispose();
    }
  });
}

const noBackdrop = () => state.backdrop === 'transparent';
const plateOn = () => !noBackdrop() && backdropShows(state.scene, state.shot); // top view + walled scenes: the set fills the frame
const buildObj = (w, h) => objectScene(renderer, { object: state.object, shot: state.shot, look: eff(), scene: state.scene, surface: state.surface, cutout: noBackdrop(), image: state.image, aspect: w / h, tune: state.tune, panel: state.panel, debris: state.debris, texSize: state.texSize, aperture: state.aperture, glass: state.glass, backdrop: noBackdrop() ? null : state.backdrop, spot: state.spot, overscan: ovs(), bgTint: state.bgTint, setTint: state.setTint });
const buildBg = (w, h) => (!plateOn() ? null : backdropScene(renderer, { kind: state.backdrop, ty: SHOTS[state.shot].plateTy, aspect: w / h, look: eff(), tune: state.tune, tint: state.bgTint, spot: state.spot, overscan: ovs() }));

// Glass refracts what is behind it, so for glass items the backdrop plate is accumulated FIRST and
// set as the scene background: the transmission pass then sees the real backdrop, not empty alpha.
const glassPlate = () => (GLASS.has(state.object) || !!style.looks[eff()]?.glass) && plateOn(); // refraction needs the plate behind it
async function plateTexture(w, h, spp) {
  const sb = await buildBg(w, h), a = new Accumulator(renderer, w, h); a.reset();
  for (let i = 0; i < spp; i++) { a.add(sb); if (i % 8 === 7) await tick(); }
  const buf = a.read(); a.dispose(); disposeScene(sb);
  const t = new THREE.DataTexture(buf, w, h, THREE.RGBAFormat, THREE.FloatType); // bottom-up rows, as GL expects
  t.colorSpace = THREE.LinearSRGBColorSpace; t.needsUpdate = true;
  return t;
}

let gen = 0;
// render-time cover: freeze the last frame into #ghost (same task as a fresh present, so the drawing buffer is
// still valid), then dissolve it once the new render has ~16 samples; a quick blur while the change is large
const ghost = $('ghost'), gctx = ghost.getContext('2d'); let ghostUntil = 0;
function freeze(soft) {
  renderer.setRenderTarget(null); renderer.render(dScene, dCam);
  ghost.width = canvas.width; ghost.height = canvas.height; gctx.drawImage(canvas, 0, 0);
  ghost.classList.add('on'); ghostUntil = 16;
}
async function rebuild(which) {
  const my = ++gen;
  if (glassPlate()) { // one pass: plate first, then the object scene refracting it
    const tex = await plateTexture(PW, PH, 32);
    if (my !== gen) { tex.dispose(); return; }
    disposeScene(objS); disposeScene(bgS); bgS = null; bgAcc.reset();
    objS = buildObj(PW, PH); objS.scene.background = tex; objS.transparent = false; objAcc.reset();
  } else {
    if (which.obj || objS?.scene.background) { disposeScene(objS); objS = buildObj(PW, PH); objS.scene.background = null; objAcc.reset(); }
    if (which.bg || !bgS) {
      const next = await buildBg(PW, PH);
      if (my !== gen && !which.obj) return;
      disposeScene(bgS); bgS = next; bgAcc.reset();
    }
  }
  maskAcc.reset(); itemAcc.reset(); gainDone = false; display.uniforms.gain.value = 1;
  display.uniforms.mode.value = noBackdrop() ? 1 : 0;
  for (const el of [$('scene'), $('surfaceCats'), $('surface'), $('texSizeWrap')]) el.style.opacity = noBackdrop() ? 0.35 : 1; // no set without a backdrop (the backdrop row stays live: it undoes None)
  for (const b of $('backdrop').children) b.classList.toggle('off', b.dataset.key !== 'transparent' && !backdropShows(state.scene, state.shot) && !(b.dataset.key === 'spot' && state.shot === 'top_down'));
  $('spotRow').hidden = state.backdrop !== 'spot';
}

// ---------- progressive loop ----------
const BG_SPP = 48, MASK_SPP = 12;
const busy = { since: 0, on: false, shownAt: 0 };
function frame() {
  const t0 = performance.now(), target = previewSpp();
  while (performance.now() - t0 < 24) {
    let did = false;
    if (objS && objAcc.n < target) { objAcc.add(objS); did = true; }
    if (bgS && bgAcc.n < BG_SPP) { bgAcc.add(bgS); did = true; }
    if (objS && maskAcc.n < MASK_SPP) { const undo = useMask(objS.scene); maskAcc.add(objS); undo(); did = true; }
    if (objS && state.lens.keep && state.lens.dist && itemAcc.n < MASK_SPP) { const undo = useItemMask(objS.scene); itemAcc.add(objS); undo(); did = true; }
    if (!did) break;
  }
  if (!gainDone && objAcc.n >= 24 && maskAcc.n >= MASK_SPP) { // the design's white point, once the preview has settled
    gainDone = true;
    display.uniforms.gain.value = artGain(objAcc.read(), maskAcc.read());
  }
  display.uniforms.nObj.value = objAcc.n; display.uniforms.nBg.value = bgAcc.n; display.uniforms.nMask.value = maskAcc.n; display.uniforms.nItem.value = itemAcc.n; display.uniforms.keep.value = state.lens.keep && state.lens.dist ? 1 : 0;
  display.uniforms.seed.value = (objAcc.n % 7) * 0.37; // grain settles with the image
  renderer.setRenderTarget(null); renderer.render(dScene, dCam);
  const p = Math.min(1, objAcc.n / target);
  const pr = $('prog'); if (p < (pr._p ?? 0)) { pr.style.transition = 'none'; pr.style.transform = `scaleX(${p})`; pr.offsetWidth; pr.style.transition = ''; } else pr.style.transform = `scaleX(${p})`; pr._p = p; $('bar').classList.toggle('done', p >= 1); // a new render restarts the bar instantly; a finished one fades out
  // busy state with hysteresis: shows only if a render lasts > 250 ms, then stays >= 400 ms, so nothing blinks
  const now = performance.now(), working = p < 1 && objAcc.n > 0;
  if (working && !busy.since) busy.since = now;
  if (!working) busy.since = 0;
  const show = working ? now - busy.since > 250 : busy.on && now - busy.shownAt < 400;
  if (show !== busy.on) { busy.on = show; if (show) busy.shownAt = now; canvas.classList.toggle('resolving', show); $('pill').classList.toggle('on', show); $('bar').classList.toggle('busy', show); } // bar, dim and pill move together
  requestAnimationFrame(frame);
}

// ---------- controls ----------
function group(id, entries, key, render, onPick) {
  const el = $(id); el.innerHTML = '';
  for (const [k, label] of Object.entries(entries)) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.key = k; b.setAttribute('aria-pressed', String(state[key] === k));
    b.setAttribute('aria-label', label); b.dataset.tip = label;
    render(b, k, label);
    b.onclick = () => {
      if (state[key] === k) return;
      state[key] = k;
      for (const x of el.children) x.setAttribute('aria-pressed', String(x === b));
      readout(); requestAnimationFrame(() => setTimeout(() => onPick(k))); // selection, readout and press paint first; the rebuild follows
    };
    el.appendChild(b);
  }
}
// current-value readouts: section headers + the top-bar line say what's in frame
const NAMES = { object: () => OBJECTS, shot: () => Object.fromEntries(Object.entries(SHOTS).map(([k, v]) => [k, v.label])), look: () => LOOKS, scene: () => SCENES, surface: () => SURFACES, backdrop: () => BACKDROPS };
const nameOf = (k) => (k === 'look' ? { ...LOOKS, ...MODES }[eff()] : NAMES[k]?.()[state[k]]) ?? ''; // the look shows the effective one (Clay, Glass…)
function readout() {
  for (const el of document.querySelectorAll('[data-val]')) el.textContent = nameOf(el.dataset.val);
  const st = $('status'); if (st) st.innerHTML = ['object', 'look', 'scene', 'shot'].map((k, i) => i ? nameOf(k) : `<b>${nameOf(k)}</b>`).join(' · ');
}
// themed range fill
document.addEventListener('input', (e) => { const r = e.target; if (r.type !== 'range') return; const p = (r.value - r.min) / (r.max - r.min); r.style.setProperty('--p', p * 100 + '%');
  if (r.classList.contains('bipolar')) { // fill from the centre; readout signed, 0 = none
    r.style.setProperty('--lo', Math.min(p, 0.5) * 100 + '%'); r.style.setProperty('--hi', Math.max(p, 0.5) * 100 + '%');
    const o = r.parentElement.querySelector('output'); if (o) { const s = Math.round((p - 0.5) * 200); o.textContent = s > 0 ? '+' + s : String(s); } return; }
  const o = r.parentElement.querySelector('output'); if (o) o.textContent = +r.max - +r.min > 2 ? Math.round(r.value) : Math.round(p * 100); });
// bipolar sliders: double-click snaps back to none (the centre)
for (const r of document.querySelectorAll('input.bipolar')) r.addEventListener('dblclick', () => { r.value = (+r.min + +r.max) / 2; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
requestAnimationFrame(() => { readout(); for (const r of document.querySelectorAll('input[type=range]')) r.dispatchEvent(new Event('input', { bubbles: true })); });
const asTool = (b, k) => { b.className = 'tool'; b.innerHTML = `<svg viewBox="0 0 24 24">${ICON[k]}</svg>`; };
const asSwatch = (b, k) => { if (k.startsWith('tex_')) b.style.background = `center/cover url(tex/photo/${k.slice(4)}_thumb.jpg)`; else b.style.background = SWATCH[k]; };
const asBackdrop = (b, k) => { b.style.background = SWATCH['bd_' + k]; };
const asSceneTile = (b, k) => { b.className = 'scene'; b.innerHTML = `<svg viewBox="0 0 24 24">${ICON['sc_' + k]}</svg>`; };
const asChip = (b, k, label) => { b.className = 'chip'; b.textContent = label; delete b.dataset.tip; };
const svgOf = (k) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const asIconChip = (pre) => (b, k, label) => { b.className = 'chip ic'; b.innerHTML = svgOf(pre + k); b.dataset.tip = label; };

// the rail: devices · packaging · print. One state key, three icon groups kept in sync.
for (const [g, keys] of Object.entries(OBJECT_GROUPS)) group('obj-' + g, Object.fromEntries(keys.map((k) => [k, OBJECTS[k]])), 'object', asTool, () => { syncRail(); syncPanel(); rebuild({ obj: true }); });
// the artwork tile names the exact pixel size each screen expects (from the device specs)
const ART_HINT = { phone: () => `Screen · ${DEVICES.phone.px.join(' × ')} px`, duo: () => `Inner ${DEVICES.duo.innerPx.join(' × ')} · outer ${DEVICES.duo.outerPx.join(' × ')} px` };
function syncArtHint() { if (!state.image) $('artName').textContent = ART_HINT[state.object]?.() || 'Artwork'; }
function syncRail() { $('glassRow').hidden = !['phone', 'duo', 'panel'].includes(state.object); syncArtHint(); for (const b of document.querySelectorAll('.objgroup .tool')) b.setAttribute('aria-pressed', String(b.dataset.key === state.object)); }
for (const b of document.querySelectorAll('.objgroup .tool')) if (OBJECTS[b.dataset.key] && !ACTIVE_OBJECTS.has(b.dataset.key)) { b.classList.add('locked'); b.disabled = true; b.dataset.tip = b.dataset.tip + ' — coming later'; }
group('shots', Object.fromEntries(Object.entries(SHOTS).map(([k, v]) => [k, v.label])), 'shot', asTool, () => rebuild({ obj: true, bg: true }));
// the finish defines everything; your adjustments are OFFSETS from it and carry over when you switch finish
const ADJ = { turn: [-70, 70], height: [15, 85], hard: [0, 1], fill: [0, 1], gloss: [0, 1], depth: [0, 1.6], size: [0.5, 20] };
let prevLook = eff();
function retune(k) { // carry your adjustments (offsets) from the previous effective look to the new one
  const was = finishDefaults(prevLook), now = finishDefaults(k), t = { ...now };
  for (const [key, [lo, hi]] of Object.entries(ADJ)) t[key] = Math.min(hi, Math.max(lo, now[key] + (state.tune[key] - was[key])));
  if (state.tune.grain !== was.grain) t.grain = state.tune.grain; // a texture style you picked yourself stays
  prevLook = k; state.tune = t; syncAdjust(); rebuild({ obj: true, bg: true }); syncMode(); readout();
}
group('look', LOOKS, 'look', asSwatch, (k) => { // a finish is the item's material: picking one returns to the Standard look
  if (state.mode !== 'standard') { state.mode = 'standard'; for (const b of $('mode').children) b.setAttribute('aria-pressed', String(b.dataset.key === 'standard')); }
  retune(eff());
});
group('mode', MODES, 'mode', asIconChip('m_'), () => retune(eff()));
function syncMode() { $('look').classList.toggle('muted', state.mode !== 'standard'); }
group('scene', SCENES, 'scene', asSceneTile, () => rebuild({ obj: true, bg: true }));
// surfaces: category tabs + large lit thumbnails (tex/photo/*_lit.jpg, pipeline/thumbs.py) so relief is readable
const SURF_CATS = { studio: ['Studio', (k) => !PHOTO[k]], wood: ['Wood', (k) => ['wood', 'board'].includes(PHOTO[k]?.cls)], 
  textile: ['Textile', (k) => ['fabric', 'weave', 'fur', 'suede'].includes(PHOTO[k]?.cls)], hard: ['Leather', (k) => ['leather', 'plastic', 'glass'].includes(PHOTO[k]?.cls)],
  metal: ['Metal', (k) => ['metal', 'brushed'].includes(PHOTO[k]?.cls)] };
const catOf = (k) => Object.keys(SURF_CATS).find((c) => SURF_CATS[c][1](k)) || 'studio';
let surfCat = catOf(state.surface);
function buildSurfaces() {
  const tabs = $('surfaceCats'), grid = $('surface'); tabs.innerHTML = ''; grid.innerHTML = '';
  for (const [c, [label]] of Object.entries(SURF_CATS)) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip ic'; b.innerHTML = svgOf('cat_' + c); b.dataset.tip = label; b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', String(c === surfCat));
    b.onclick = () => { surfCat = c; buildSurfaces(); }; tabs.appendChild(b);
  }
  for (const [k, label] of Object.entries(SURFACES)) {
    if (catOf(k) !== surfCat) continue;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tile'; b.dataset.key = k; b.dataset.tip = label; b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', String(state.surface === k));
    const img = PHOTO[k] ? `center/cover url(tex/photo/${k.slice(4)}_lit.jpg)` : k === 'plastic' ? SWATCH[k] : `center/cover url(tex/relief/${k}_lit.jpg)`;
    b.innerHTML = `<span class="img" style="background:${img}"></span><span class="nm">${label}</span>`;
    b.onclick = () => { if (state.surface === k) return; state.surface = k; for (const x of grid.children) x.setAttribute('aria-pressed', String(x === b)); readout(); requestAnimationFrame(() => setTimeout(() => { syncWear(); rebuild({ obj: true }); })); };
    grid.appendChild(b);
  }
}
buildSurfaces();
group('backdrop', BACKDROPS, 'backdrop', asBackdrop, () => rebuild({ obj: true, bg: true })); // "None" also drops the block
group('fmt', FORMATS, 'fmt', (b, k, l) => { asChip(b, k, l); b.dataset.tip = k.replace('x', '×'); }, () => { sizeAll(); rebuild({ obj: true, bg: true }); });
// texture size: a 3-step slider between a fine grid (small tiles) and one large tile; the step name lives in the tooltip
const TEX_STEPS = ['small', 'medium', 'big'], TEX_NAMES = { small: 'Small', medium: 'Medium', big: 'Big' };
{ const el = $('texSize'), wrap = $('texSizeWrap');
  const sync = () => { const k = TEX_STEPS[+el.value]; wrap.dataset.tip = 'Texture size'; el.setAttribute('aria-valuetext', TEX_NAMES[k]); };
  el.value = TEX_STEPS.indexOf(state.texSize); sync();
  el.oninput = () => { state.texSize = TEX_STEPS[+el.value]; sync(); if ($('tip').classList.contains('on')) showTip(wrap); };
  el.onchange = () => rebuild({ obj: true }); }
group('quality', { draft: 'Draft', fine: 'Fine', max: 'Max' }, 'quality', asChip, () => {});
group('glass', { off: 'No glass', glossy: 'Glossy glass', matte: 'Matte glass' }, 'glass', asIconChip('g_'), () => rebuild({ obj: true }));
// backdrop colours: background (walls, floor, plate) and set (the piece the item stands on)
let tintTimer = 0; // live while the picker is open (its 'change' only fires when the picker closes), debounced
for (const k of ['bgTint', 'setTint']) { const el = $(k); el.oninput = () => { state[k] = el.value; clearTimeout(tintTimer); tintTimer = setTimeout(() => rebuild({ obj: true, bg: true }), 220); }; el.onchange = () => { clearTimeout(tintTimer); rebuild({ obj: true, bg: true }); }; }
$('tintReset').innerHTML = svgOf('reset');
$('tintReset').onclick = () => { for (const k of ['bgTint', 'setTint']) $(k).value = state[k] = '#ffffff'; rebuild({ obj: true, bg: true }); };

// ---------- Adjust drawer: fine control over the finish's light + plastic texture ----------
const SLIDERS = { hard: [0, 1, 0.01], fill: [0, 1, 0.01], turn: [-70, 70, 1], height: [15, 85, 1], gloss: [0, 1, 0.01] };
for (const [k, [min, max, step]] of Object.entries(SLIDERS)) {
  const el = $('t-' + k); Object.assign(el, { min, max, step });
  el.oninput = () => { state.tune[k] = +el.value; };
  el.onchange = () => rebuild({ obj: true, bg: true }); // rebuild on release, not on every pixel
}
// plastic texture, merged: a 3-way style + one Texture amount (grain size and depth move together) + Gloss
const STYLES = { none: ['Smooth', ['none']], vdi: ['Fine', ['vdi', 'soft']], coarse: ['Coarse', ['coarse', 'sand']] };
const styleOf = (g) => Object.keys(STYLES).find((k) => STYLES[k][1].includes(g)) || 'vdi';
const grainEl = $('grain');
for (const [k, [label]] of Object.entries(STYLES)) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip ic'; b.innerHTML = svgOf('gr_' + k); b.dataset.tip = label; b.setAttribute('aria-label', label); b.dataset.k = k;
  b.onclick = () => { if (styleOf(state.tune.grain) === k) return; state.tune.grain = k; if (k !== 'none' && !(state.tune.depth > 0)) setTex(0.4); syncAdjust(); rebuild({ obj: true, bg: true }); };
  grainEl.appendChild(b);
}
const texEl = $('t-tex'); Object.assign(texEl, { min: 0, max: 1, step: 0.01 });
const setTex = (v) => { state.tune.depth = v * 1.6; state.tune.size = 1.5 + v * 10; };  // subtle + fine ... deep + coarse
texEl.oninput = () => setTex(+texEl.value);
texEl.onchange = () => rebuild({ obj: true, bg: true });
// lens character (Lightroom / Capture One style): film grain, vignette, chromatic aberration, distortion
state.lens = { grainK: 1, vig: 0, ca: 0, dist: 0, keep: false };
{ const k = $('l-keep'); k.onchange = () => { state.lens.keep = k.checked; itemAcc.reset(); }; }
const LENS = { grainK: [0, 2, 0.05], vig: [-1, 1, 0.05], ca: [0, 1, 0.05], dist: [-0.3, 0.3, 0.01] };
for (const [k, [min, max, step]] of Object.entries(LENS)) {
  const el = $('l-' + k); Object.assign(el, { min, max, step, value: state.lens[k] });
  el.oninput = () => { state.lens[k] = +el.value; display.uniforms[k].value = +el.value; }; // a display-only change: no re-render
  if (k === 'dist') el.onchange = () => { const v = ovs(); if (v !== display.uniforms.ov.value) { display.uniforms.ov.value = v; rebuild({ obj: true, bg: true }); } }; // overscan follows the distortion
}
{ const el = $('spotSize'); Object.assign(el, { min: 0.4, max: 2.5, step: 0.05, value: state.spot });
  el.oninput = () => { state.spot = +el.value; }; el.onchange = () => rebuild({ obj: true, bg: true }); }
const apEl = $('t-aperture');
apEl.oninput = () => { state.aperture = +apEl.value; };
apEl.onchange = () => rebuild({ obj: true });
// accordions remember open / closed per viewer (a convenience: the page works the same without storage)
for (const d of document.querySelectorAll('details.acc')) {
  try { const v = localStorage.getItem('acc:' + d.dataset.acc); if (v !== null) d.open = v === '1'; } catch {}
  d.addEventListener('toggle', () => { try { localStorage.setItem('acc:' + d.dataset.acc, d.open ? '1' : '0'); } catch {} });
}
// two 2-axis pads, same design: Light = angle (x) x height (y, top = high); Quality = hard (x) x fill (y, top = more).
// Each drives hidden ranges with the original sliders' min / max / step, so every value they could reach is reachable.
// The pad is 60 px with a 1 px border, so the dot lives in the 58 px inner box: its centre travels 8..50 there (9..51
// of the outer pad), symmetric, never touching the outline; the ends of travel are the ranges' ends.
const PAD = { lo: 8, border: 1, get hi() { return PADS[0].el.clientWidth - 8; } }; // the dot stays 2 px inside the 1 px outline at any pad size
const PADS = [
  { el: $('lightPad'), x: 'turn', y: 'height', fmt: (k, v) => Math.round(v) + '°', toIn: (v) => Math.round(v), fromIn: (n) => n },
  { el: $('softPad'), x: 'hard', y: 'fill', fmt: (k, v) => Math.round(v * 100) + '%', toIn: (v) => Math.round(v * 100), fromIn: (n) => n / 100 },
];
const rng = (k) => $('t-' + k), frac = (k) => { const r = rng(k); return (r.value - r.min) / (r.max - r.min); };
function padSet(P, fx, fy, commit) { // fx 0..1 left->right, fy 0..1 top->bottom (top = the range's max)
  const rx = rng(P.x), ry = rng(P.y); fx = Math.min(1, Math.max(0, fx)); fy = Math.min(1, Math.max(0, fy));
  rx.value = +rx.min + fx * (rx.max - rx.min); ry.value = +ry.max - fy * (ry.max - ry.min);
  state.tune[P.x] = +rx.value; state.tune[P.y] = +ry.value; drawPads(); if (commit) rebuild({ obj: true, bg: true });
}
new ResizeObserver(() => drawPads()).observe($('lightPad'));
function drawPads() { // the labelled fields under each pad ARE the readout: always filled, typed values apply on Enter
  for (const P of PADS) {
    const d = P.el.firstElementChild; d.style.left = PAD.lo + frac(P.x) * (PAD.hi - PAD.lo) + 'px'; d.style.top = PAD.lo + (1 - frac(P.y)) * (PAD.hi - PAD.lo) + 'px';
    const txt = [];
    for (const k of [P.x, P.y]) {
      const inp = document.querySelector(`[data-in="${k}"]`); if (document.activeElement !== inp) inp.value = P.toIn(+rng(k).value);
      txt.push(`${inp.placeholder} ${P.fmt(k, +rng(k).value)}`);
    }
    P.el.setAttribute('aria-valuetext', txt.join(', '));
  }
}
for (const P of PADS) {
  const at = (e) => { const r = P.el.getBoundingClientRect(); return [(e.clientX - r.left - PAD.border - PAD.lo) / (PAD.hi - PAD.lo), (e.clientY - r.top - PAD.border - PAD.lo) / (PAD.hi - PAD.lo)]; };
  const cap = (fn, id) => { try { P.el[fn](id); } catch {} }; // a cancelled / synthetic pointer has nothing to capture
  P.el.onpointerdown = (e) => { cap('setPointerCapture', e.pointerId); padSet(P, ...at(e), false); };
  P.el.onpointermove = (e) => { if (P.el.hasPointerCapture(e.pointerId)) padSet(P, ...at(e), false); };
  P.el.onpointerup = (e) => { if (P.el.hasPointerCapture(e.pointerId)) cap('releasePointerCapture', e.pointerId); else rebuild({ obj: true, bg: true }); };
  P.el.onlostpointercapture = () => rebuild({ obj: true, bg: true }); // release AND an interrupted drag (cancel, blur) commit where the dot is
  P.el.ondblclick = () => padSet(P, 0.5, 0.5, true); // double-click: back to centre
  P.el.onkeydown = (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault();
    const s = e.shiftKey ? 0.1 : 0.02; padSet(P, frac(P.x) + d[0] * s, 1 - frac(P.y) + d[1] * s, true);
  };
  for (const k of [P.x, P.y]) { // exact values: Enter or leaving the box applies, clamped; empty shows the placeholder
    const inp = document.querySelector(`[data-in="${k}"]`), r = rng(k);
    inp.min = P.toIn(+r.min); inp.max = P.toIn(+r.max); inp.step = 1;
    inp.onchange = () => { if (inp.value === '') return; const v = Math.min(+r.max, Math.max(+r.min, P.fromIn(+inp.value))); r.value = v; inp.value = P.toIn(+r.value); state.tune[k] = +r.value; drawPads(); rebuild({ obj: true, bg: true }); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
  }
}
function syncAdjust() {
  for (const k of Object.keys(SLIDERS)) $('t-' + k).value = state.tune[k];
  texEl.value = Math.min(1, (state.tune.depth ?? 0) / 1.6); texEl.disabled = state.tune.grain === 'none';
  for (const b of grainEl.children) b.setAttribute('aria-pressed', String(b.dataset.k === styleOf(state.tune.grain)));
  for (const r of document.querySelectorAll('input[type=range]')) r.dispatchEvent(new Event('input', { bubbles: true }));
  drawPads();
}
$('t-reset').innerHTML = svgOf('reset'); $('t-reset').dataset.tip = 'Reset light'; $('t-reset').setAttribute('aria-label', 'Reset light');
$('t-reset').onclick = () => { state.tune = finishDefaults(eff()); prevLook = eff(); syncAdjust(); rebuild({ obj: true, bg: true }); };

// ---------- virtual panel: size, corners, depth; proportions follow the artwork unless unlocked ----------
const PANEL_SLIDERS = { width: [5, 200, 1], height: [5, 200, 1], radius: [0, 20, 0.1], depth: [0.2, 8, 0.1] };
for (const [k, [min, max, step]] of Object.entries(PANEL_SLIDERS)) {
  const el = $('p-' + k); Object.assign(el, { min, max, step });
  el.oninput = () => { state.panel[k] = +el.value; if (k === 'height') { state.panel.fit = false; $('p-fit').checked = false; } };
  el.onchange = () => { syncPanel(); rebuild({ obj: true }); };
}
$('p-fit').onchange = (e) => { state.panel.fit = e.target.checked; syncPanel(); rebuild({ obj: true }); };
function syncPanel() {
  $('panelGroup').hidden = state.object !== 'panel';
  if (state.panel.fit && state.image) state.panel.height = Math.round(state.panel.width * state.image.height / state.image.width * 10) / 10;
  for (const k of Object.keys(PANEL_SLIDERS)) $('p-' + k).value = state.panel[k];
  $('p-fit').checked = state.panel.fit;
}
syncPanel(); syncArtHint();

// ---------- wear: debris layers, separate from the (pristine) texture ----------
// only shown for photo surfaces, and only the kinds that make sense for that material
function syncWear() {
  const t = PHOTO[state.surface];
  $('wearGroup').hidden = !t;
  for (const b of $('wear').children) b.hidden = !t || !(t.wear || []).includes(b.dataset.k);
}
$('w-amount').oninput = (e) => { state.debris.amount = +e.target.value; };
$('w-amount').onchange = () => rebuild({ obj: true });
for (const b of $('wear').children) {
  b.setAttribute('aria-pressed', String(state.debris[b.dataset.k]));
  b.onclick = () => { state.debris[b.dataset.k] = !state.debris[b.dataset.k]; b.setAttribute('aria-pressed', String(state.debris[b.dataset.k])); rebuild({ obj: true }); };
}
syncWear();
syncAdjust();

$('art').onchange = (e) => {
  const f = e.target.files[0]; if (!f) return;
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => {
    state.image = img; $('artName').textContent = f.name; $('artThumb').textContent = '';
    $('artThumb').style.backgroundImage = `url(${url})`; $('artClear').hidden = false;
    syncPanel(); rebuild({ obj: true });
  };
  img.src = url;
};
$('artClear').onclick = (e) => {
  e.preventDefault(); state.image = null; $('art').value = '';
  syncArtHint(); $('artThumb').innerHTML = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'; $('artThumb').style.backgroundImage = ''; $('artClear').hidden = true;
  rebuild({ obj: true });
};

// ---------- export: full-res accumulation -> develop.py (grade.py) -> download ----------
const log = (s) => { $('log').textContent = s; const m = /^(\d+)%$/.exec(s), b = $('export'); b.classList.toggle('busy', !!m || s === 'Developing…'); if (m) b.style.setProperty('--ep', m[1] + '%'); else if (s === 'Developing…') b.style.setProperty('--ep', '100%'); };
const tick = () => new Promise((r) => setTimeout(r, 0));
$('export').onclick = async () => {
  const btn = $('export'); btn.disabled = true;
  const [w, h] = dims(state.fmt), spp = QUALITY[state.quality];
  try {
    const so = buildObj(w, h); so.scene.background = null;
    if (glassPlate()) { log('backdrop'); so.scene.background = await plateTexture(w, h, 64); so.transparent = false; }
    const a = new Accumulator(renderer, w, h); a.reset();
    for (let i = 0; i < spp; i++) { a.add(so); if (i % 8 === 7) { log(`${Math.round((i + 1) / spp * 100)}%`); await tick(); } }
    const obj = a.read(); a.dispose();
    const ma = new Accumulator(renderer, w, h); ma.reset();
    { const undo = useMask(so.scene); for (let i = 0; i < 24; i++) { ma.add(so); if (i % 8 === 7) await tick(); } undo(); }
    const keep = state.lens.keep && state.lens.dist; let itemRGBA = null;
    if (keep) { const ia = new Accumulator(renderer, w, h); ia.reset(); const undo = useItemMask(so.scene); for (let i = 0; i < 24; i++) { ia.add(so); if (i % 8 === 7) await tick(); } undo(); itemRGBA = ia.read(); ia.dispose(); }
    const maskRGBA = ma.read(); ma.dispose(); disposeScene(so);
    let mode = 'cutout';
    if (!noBackdrop()) {
      let bg = null;
      if (glassPlate()) bg = new Float32Array(obj.length); // the backdrop is already inside the render
      else if (plateOn()) {
        const sb = await buildBg(w, h), b = new Accumulator(renderer, w, h); b.reset();
        for (let i = 0; i < 64; i++) { b.add(sb); if (i % 8 === 7) await tick(); }
        bg = b.read(); b.dispose(); disposeScene(sb);
      } else bg = new Float32Array(obj.length); // the set fills the frame
      for (let i = 0; i < obj.length; i += 4) { // premultiplied "over", same as develop.py composite
        const k = 1 - Math.min(Math.max(obj[i + 3], 0), 1);
        obj[i] += bg[i] * k; obj[i + 1] += bg[i + 1] * k; obj[i + 2] += bg[i + 2] * k; obj[i + 3] = 1;
      }
      mode = 'opaque';
    }
    log('Developing…');
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const name = `${state.object}_${state.shot}_${eff()}_${noBackdrop() ? 'cutout' : `${state.scene}_${state.surface}_${state.backdrop}`}_${stamp}`;
    const body = new Float32Array(w * h * (keep ? 6 : 5)); body.set(obj); // RGBA, then the artwork mask (grade.py applies grade.art there), then the item mask
    for (let i = 0; i < w * h; i++) body[w * h * 4 + i] = maskRGBA[i * 4];
    if (keep) for (let i = 0; i < w * h; i++) body[w * h * 5 + i] = itemRGBA[i * 4];
    const q = new URLSearchParams({ name, w, h, mode, out: 'renders/studio', mask: 1, grain: state.lens.grainK, dist: state.lens.dist, ca: state.lens.ca, vig: state.lens.vig, ov: ovs(), ...(keep ? { item: 1 } : {}) });
    const r = await (await fetch('/develop?' + q, { method: 'POST', body: body.buffer })).json();
    const blob = await (await fetch('/' + r.path)).blob();
    Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name + '.png' }).click();
    log('Saved');
  } catch (err) { log('Export failed'); console.error(err); }
  btn.disabled = false;
  objAcc.reset(); bgAcc.reset(); // export borrowed the GPU; refill the preview
};

sizeAll();
await rebuild({ obj: true, bg: true });
requestAnimationFrame(frame);
window.__studio = { state, rebuild };

// ---------- tooltips: one floating element for every [data-tip] (hover and keyboard focus) ----------
const tip = $('tip');
function showTip(el) {
  const t = el.dataset.tip; if (!t) return;
  tip.textContent = t; tip.classList.add('on');
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, rail = el.closest('.rail') && innerWidth > 900;
  let x = rail ? r.right + 8 : r.left + r.width / 2 - w / 2, y = rail ? r.top + r.height / 2 - h / 2 : r.bottom + 6;
  if (y + h > innerHeight - 4) y = r.top - h - 6;                      // flip above near the bottom
  x = Math.min(innerWidth - w - 4, Math.max(4, x));
  tip.style.left = Math.round(x) + 'px'; tip.style.top = Math.round(y) + 'px';
}
const hideTip = () => { clearTimeout(tipT); tip.classList.remove('on'); };
let tipT = 0;
document.addEventListener('pointerover', (e) => { const el = e.target.closest('[data-tip]'); clearTimeout(tipT); if (!el) return hideTip(); tipT = setTimeout(() => showTip(el), tip.classList.contains('on') ? 0 : 300); }); // hover intent; moving between tips is instant
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
document.addEventListener('focusin', (e) => { const el = e.target.closest('[data-tip]'); if (el && el.matches(':focus-visible')) showTip(el); });
document.addEventListener('focusout', hideTip); document.addEventListener('pointerdown', hideTip); document.addEventListener('scroll', hideTip, true);
// icon-only controls built in markup get their tips here
for (const [sel, t] of [['#lightPad', 'Light'], ['#softPad', 'Softness'],
  ['#artClear', 'Remove artwork'], ['.drop', 'Add artwork'], ['#tintReset', 'Reset colours']]) for (const el of document.querySelectorAll(sel)) el.dataset.tip = t;

// keep the preview a whole number of pixels tall on narrow screens (4:3 / 16:9 widths that aren't multiples of 16
// give fractional heights and push everything below off the pixel grid, blurring selection rings)
{ const snap = () => { canvas.style.width = ''; if (innerWidth > 900) return; const w = canvas.getBoundingClientRect().width; canvas.style.width = Math.floor(w / 16) * 16 + 'px'; };
  addEventListener('resize', snap); snap(); new ResizeObserver(() => { if (innerWidth <= 900 && canvas.getBoundingClientRect().height % 1) snap(); }).observe(canvas); }

// ---------- loupe: a round magnifier over the preview (toggle in the dock, scroll to change 2–8×, Esc closes) ----------
{ const btn = $('loupeBtn'), lp = $('loupe'), lc = lp.querySelector('canvas'), lx = lc.getContext('2d'); let on = false, zoom = 3, at = null;
  btn.innerHTML = `<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M8 10.5h5M10.5 8v5"/></svg>`;
  const set = (v) => { on = v; btn.setAttribute('aria-pressed', String(v)); canvas.style.cursor = v ? 'none' : ''; if (!v) lp.classList.remove('on'); };
  btn.onclick = () => set(!on);
  const draw = () => {
    if (!on || !at) return;
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width, S = lc.width, src = S / zoom * k;
    lx.imageSmoothingEnabled = false; lx.fillStyle = '#000'; lx.fillRect(0, 0, S, S);
    lx.drawImage(canvas, (at.x - r.left) * k - src / 2, (at.y - r.top) * k - src / 2, src, src, 0, 0, S, S);
    lp.style.transform = `translate(${at.x - S / 2}px, ${at.y - S / 2}px)`;
  };
  canvas.addEventListener('pointermove', (e) => { if (!on) return; at = { x: e.clientX, y: e.clientY }; lp.classList.add('on'); draw(); });
  canvas.addEventListener('pointerleave', () => lp.classList.remove('on'));
  canvas.addEventListener('wheel', (e) => { if (!on) return; e.preventDefault(); zoom = Math.min(8, Math.max(2, zoom * (e.deltaY < 0 ? 1.25 : 0.8))); lp.dataset.z = Math.round(zoom * 10) / 10 + '×'; draw(); }, { passive: false });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && on) set(false); });
  (function tick() { draw(); requestAnimationFrame(tick); })(); // follows the render as it resolves
  lp.dataset.z = '3×';
}
