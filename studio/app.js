// ParaMock: live progressive preview + export through grade.py.
// The object scene and the backdrop plate accumulate separately (both linear) and are
// composited in the preview shader, exactly as the export composites them before grade.py.
import * as THREE from 'three';
import { saveTexture, deleteTexture, withUrls } from './usertex-store.js';
import { apertureF, apertureOf, dofDepth, dofFill, GRAIN_S0, grainTexture, style, OBJECTS, OBJECT_GROUPS, ACTIVE_OBJECTS, PHOTO, texURL, SERVER, WEB, texturesSettled, addTexture, dropTexture, DEVICES, PANEL_DEFAULT, PAPER, PAPER_DEFAULT, GLASS, backdropShows, SHOTS, SCENES, SURFACES, BACKDROPS, GRAINS, finishDefaults, SURF_DEFAULT, objectScene, backdropScene, Accumulator, GRADE_GLSL, applyLive, renderItemMatte, useMask, artGain, artPeak } from './core.js';

const $ = (id) => document.getElementById(id);
const camHome = () => ({ turn: 0, tilt: 0, x: 0, y: 0, zoom: 1 });
let camUi = null, syncViews = () => {}; const syncCam = () => camUi?.();
const PRIMARY_FINISHES = ['matte_black', 'gloss_black', 'chrome', 'sand', 'gunmetal', 'ceramic', 'brass']; // always visible, in this order
// finish order: blacks first, then whites, then the greys, metals and colours, Crystal last
const FINISH_ORDER = ['matte_black', 'soft_black', 'gloss_black', 'coarse_black', 'soft_white', 'ceramic', 'clay', 'sand_grey', 'graphite', 'gunmetal', 'aluminium', 'brushed_steel', 'chrome', 'speckle', 'sand', 'brass', 'gold', 'crystal'];
const LOOKS = Object.fromEntries(Object.entries(style.looks._labels).sort(([x], [y]) => ((FINISH_ORDER.indexOf(x) + 1 || 99) - (FINISH_ORDER.indexOf(y) + 1 || 99)))); // item finishes, in FINISH_ORDER
const MODES = { standard: 'Standard', clay: 'Clay' };

// swatches read as the texture itself; names only appear as tooltips
const SWATCH = {
  graphite: 'radial-gradient(circle at 30% 25%, #4a4c4b, #1a1b1a 70%)',
  clay: 'radial-gradient(circle at 30% 25%, #f4f5f6, #c9cbcd 70%)',
  chrome: 'linear-gradient(135deg, #f5f5f5 0%, #6d6f70 45%, #e9e9e9 55%, #3b3d3e 100%)',
  matte_black: 'radial-gradient(circle at 30% 25%, #262626, #0c0c0c 70%)',
  gunmetal: 'radial-gradient(circle at 30% 25%, #7a7e84, #2f3236 60%, #1c1e21)',
  aluminium: 'radial-gradient(circle at 30% 25%, #f0f1f2, #b7babd 55%, #8e9194)',
  brushed_steel: 'repeating-linear-gradient(90deg, #c9c9c9 0 1px, #a9a9a9 1px 2px), linear-gradient(135deg, #ddd, #888)',
  brass: 'radial-gradient(circle at 30% 25%, #f1d9a2, #b8904f 55%, #7a5d2e)',
  soft_white: 'radial-gradient(circle at 30% 25%, #f2f2f2, #d2d3d4 70%)',
  ceramic: 'radial-gradient(circle at 28% 22%, #fff 0 8%, #e6e7e8 18%, #c4c6c8 75%)',
  sand: 'radial-gradient(circle at 30% 25%, #b5a58e, #7d6e59 70%)',
  soft_black: 'radial-gradient(circle at 30% 25%, #1c1c1c, #0b0b0b 70%)',
  gloss_black: 'radial-gradient(circle at 28% 22%, #9a9a9a 0 6%, #2a2a2a 14%, #050505 60%)',
  coarse_black: 'radial-gradient(#2b2b2b 1px, transparent 1.5px) 0 0 / 5px 5px, radial-gradient(circle at 30% 25%, #222, #0d0d0d 70%)',
  sand_grey: 'radial-gradient(rgba(255,255,255,.12) .6px, transparent 1px) 0 0 / 3px 3px, radial-gradient(circle at 30% 25%, #7d7f82, #4a4c4f 70%)',
  speckle: 'radial-gradient(#cfcfcf 1px, transparent 1.6px) 3px 2px / 9px 7px, radial-gradient(#8a8a8a .8px, transparent 1.3px) 0 0 / 6px 5px, #161616',
  plastic: 'radial-gradient(circle at 30% 25%, #2a2a2a, #111 70%)',
  crystal: 'linear-gradient(135deg, rgba(255,255,255,.9) 0%, #9fb7d8 22%, #1a1c22 46%, #f6d29a 58%, #6fa0e8 70%, #e9eef5 100%)',
  gold: 'radial-gradient(rgba(255,255,255,.18) .6px, transparent 1px) 0 0 / 3px 3px, radial-gradient(circle at 30% 25%, #f6dc95, #c9a14a 55%, #8a6a24)',
  // backdrops (generic for now)
  bd_spot: 'radial-gradient(circle at 45% 48%, #3c3c3c 0, #1a1a1a 30%, #0a0a0a 55%)',
  bd_ramp: 'linear-gradient(0deg, #6a6a6a, #0b0b0b)',
  bd_plain: '#232323',
  bd_solid: '#5c5c5c',
  bd_transparent: 'repeating-conic-gradient(#3a3a3a 0 25%, #555 0 50%) 0 / 10px 10px',
};
const ICON = {
  sheet: '<path d="M6 3h9l3 3v15H6z"/><path d="M15 3c0 2 1 3 3 3"/><path d="M9 15l2.2-3 2.6 3.4"/>',
  pp_gloss: '<rect x="5.5" y="3.5" width="13" height="17" rx="1"/><path d="M8.5 12.5l4.5-4.5M8.5 16.5l7.5-7.5"/>',
  pp_satin: '<rect x="5.5" y="3.5" width="13" height="17" rx="1"/><path d="M9 15l6-6" opacity=".55"/>',
  pp_matte: '<rect x="5.5" y="3.5" width="13" height="17" rx="1"/>',
  pp_textured: '<rect x="5.5" y="3.5" width="13" height="17" rx="1"/><circle cx="9" cy="8" r=".7"/><circle cx="12.5" cy="10" r=".7"/><circle cx="15" cy="7.5" r=".7"/><circle cx="9.5" cy="13" r=".7"/><circle cx="14.5" cy="14" r=".7"/><circle cx="11.5" cy="17" r=".7"/>',
  pp_normal: '<rect x="5.5" y="3.5" width="13" height="17" rx="1"/><path d="M8.5 8h7M8.5 11h7M8.5 14h4"/>',
  pp_crumpled: '<path d="M6 5l4 1.5 3-2 5 1.5-1 5 1.5 4-2 4.5-4-1.5-3.5 2L5 18l1.5-5L5 9z"/><path d="M10 6.5l1.5 5 5 1M11.5 11.5L7 15"/>',
  pp_pasted: '<path d="M3 4v16M21 4v16" opacity=".5"/><rect x="6.5" y="4.5" width="11" height="15" rx=".5"/><path d="M9 10c1.5 1 3-.8 4.5.2 1 .6 1.5.3 2-.2M9 15c1.5.8 2.5-.5 4 .3"/>',
  pp_flat: '<path d="M3 15.5h18"/>',
  pp_rolled: '<path d="M7.5 16h9"/><path d="M7.5 16A3.5 3.5 0 0 1 4 12.5 2 2 0 0 1 6 10.5M16.5 16a3.5 3.5 0 0 0 3.5-3.5 2 2 0 0 0-2-2"/>',
  pp_corner: '<path d="M3 16h12"/><path d="M15 16c3 0 5-2.5 5.5-7"/>',
  pp_middle: '<path d="M3 16.5c4 0 6.5-.5 9-6.5 2.5 6 5 6.5 9 6.5"/>',
  m_clay: '<path d="M6 18c-1-5 1-11 6-13 5 2 7 8 6 13z"/><path d="M9 14c1 1 5 1 6 0" opacity=".6"/>',
  m_standard: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M7 12h10"/>',
  reset: '<path d="M5 12a7 7 0 1 0 2.1-5"/><path d="M5 4v4h4"/>',
  cat_metal: '<rect x="4" y="5" width="16" height="14" rx="1.5"/><path d="M4 9h16M4 13h16M4 17h16" opacity=".55"/>',
  cat_hard: '<path d="M5 6c3 2 11 2 14 0v12c-3 2-11 2-14 0z"/><path d="M8 10.5c2 1 6 1 8 0" opacity=".6"/>',
  cat_textile: '<path d="M4 8c3-2 5 2 8 0s5-2 8 0M4 12c3-2 5 2 8 0s5-2 8 0M4 16c3-2 5 2 8 0s5-2 8 0"/>',
  cat_wood: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M8 4c2 5-2 11 0 16M14 4c-1 4 2 8 0 16"/>',
  cat_studio: '<path d="M4 5v8a6 6 0 0 0 6 6h10"/>',
  cat_material: '<rect x="4" y="4" width="7" height="7" rx="1.2"/><rect x="13" y="4" width="7" height="7" rx="1.2"/><rect x="4" y="13" width="7" height="7" rx="1.2"/><path d="M13 15.5c2-1.5 4.5-1.5 7 0M13 18.5c2-1.5 4.5-1.5 7 0"/>',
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
  hero_3q: '<path d="M2 14 12 9l10 5-10 5z"/><path d="M7 13.7 12.6 11l4.4 2.2-5.6 2.8z" fill="currentColor" stroke="none"/><path d="M7 13.7v1l4.4 2.2 5.6-2.8v-.9l-5.6 2.8z" fill="currentColor" stroke="none" opacity=".5"/>', // surface: stroke; object: fill (+ its side at half) -- lying flat, seen from above at three-quarter
  standing: '<path d="M6.5 17.5h11l3.5 3H3z"/><rect x="9" y="3.5" width="6" height="15" rx="1.2" fill="currentColor" stroke="none"/>', // upright on a surface seen almost edge-on
  top_down: '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><rect x="9" y="6.5" width="6" height="11" rx="1" fill="currentColor" stroke="none" transform="rotate(-24 12 12)"/>', // straight down: the surface square, the object flat on it, turned as in the shot
  low_3q: '<path d="M2 19.5 12.5 17.5 22 19.5 11.5 21.5z"/><path d="M6.5 6.5 13 4.5v14.3L6.5 20.3z" fill="currentColor" stroke="none"/><path d="M13 4.5l2.6 1.3v13.4l-2.6-.4z" fill="currentColor" stroke="none" opacity=".5"/>', // upright, turned, from just above the surface
  // scenes (prefixed: "box" is also an object)
  sc_plinth: '<path d="M5 10 12 7l7 3v8l-7 3-7-3z"/><path d="M5 10l7 3 7-3M12 13v8"/>',
  sc_table: '<path d="M2 11h20"/><path d="M4 11v9M20 11v9"/>',
  sc_niche: '<rect x="3" y="3" width="18" height="18"/><rect x="7" y="8" width="10" height="8"/>',
  sc_pedestal: '<rect x="9" y="11" width="6" height="10"/><path d="M5 3l7 8 7-8"/>',
  sc_shelf: '<path d="M3 4v16"/><path d="M3 14h13"/>',
};
const FORMATS = { '16x9': '16:9', '4x3': '4:3', '1x1': '1:1' }; // widest first
// export pixels per format and size; S M L also set the render passes (QUALITY)
const SIZES = { '4x3': { s: [1600, 1200], m: [2400, 1800], l: [3600, 2700] }, '1x1': { s: [1600, 1600], m: [2400, 2400], l: [3200, 3200] }, '16x9': { s: [1920, 1080], m: [2560, 1440], l: [3840, 2160] } };
const QUALITY = { s: 128, m: 256, l: 512 }; // export samples; preview uses min(q, 192)

// web mode: features that need the Mac app's server are hidden (index.html html.web), and the Lab is off
if (WEB) document.documentElement.classList.add('web');
const state = { object: 'phone', shot: 'hero_3q', look: 'matte_black', scene: 'plinth', surface: 'plastic', backdrop: 'plain', image: null, fmt: '4x3', quality: 'm', panel: { ...PANEL_DEFAULT }, paper: { ...PAPER_DEFAULT }, debris: { amount: 0, dust: true, scratch: true, smudge: false }, texSize: 'big', view: camHome(), pose: { x: 0, y: 0, z: 0, elev: 0 }, focus: null, mode: 'standard', aperture: 0, glass: 'off', bgTint: '#ffffff', setTint: '#ffffff', spot: 1 };
const eff = () => (state.mode === 'standard' ? state.look : state.mode); // what the renderer uses
state.tune = finishDefaults(eff());
state.fx = { poster: 0, raster: 0, diff: 0, sss: 0, ana: 0, bokS: 0.5, bokI: 0, prism: 0, prismD: 0.5, kal: 0, kalN: 0.4, item: 0 }; // Lab effects (preview only)
state.focal = '50'; // lens, mm (a perfect 50 by default)
state.surf = { ...SURF_DEFAULT }; // surface grain + gloss (the set only, never the item)
state.views = []; state.viewId = null; // saved camera views (dock), and which one is on
state.sceneSize = 100; // Scene size, percent: the set's scale around the object (the object never changes size)
const BASE_STATE = JSON.parse(JSON.stringify(state));
let gyroPose = null; // the live pose while a phone is connected and moving (never written to state until Capture)
const LENS0 = { grainK: 1, gsize: GRAIN_S0, grough: 0, vig: 0, ca: 0, dist: 0, keep: false, pol: 0, ir: 0 }; // Camera defaults: house grain (size and roughness at the house look) // pristine defaults (the default Looks build on it)

// ---------- save state: autosaved every 2 s (and on leave / error / GPU loss), Save button, restored on load ----------
// The artwork file lives in IndexedDB (too big for localStorage). A boot counter skips the restore after two starts
// in a row that never reached a first frame, so a bad saved state can't crash-loop the page.
const SAVE_KEY = 'studio:state', BOOT_KEY = 'studio:boot';
const SAVED = ['sceneSize', 'object', 'shot', 'look', 'mode', 'scene', 'surface', 'backdrop', 'fmt', 'quality', 'panel', 'paper', 'debris', 'texSize', 'view', 'pose', 'focus', 'aperture', 'glass', 'bgTint', 'setTint', 'spot', 'lens', 'tune', 'surf', 'fx', 'focal', 'views', 'viewId'];
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } } };
const boots = +(store.get(BOOT_KEY) || 0); store.set(BOOT_KEY, String(boots + 1));
const safeStart = boots >= 2;
// First start (nothing autosaved yet): the studio opens on the built-in look START_LOOK instead of the bare defaults.
// It goes through the same checks as a restored state below, so a missing finish or surface can't break the start.
const START_LOOK = 'u-mwzm8ojq'; // Brass Ripple, Low Key (studio/looks.json)
const startLook = store.get(SAVE_KEY) ? null : await fetch(new URL('looks.json', import.meta.url)).then((r) => (r.ok ? r.json() : null))
  .then((f) => f?.looks?.find((l) => l && l.id === START_LOOK && l.s) || null).catch(() => null);
{ let r = null; try { r = JSON.parse(store.get(SAVE_KEY) || 'null'); } catch {}
  if (!r && startLook) r = JSON.parse(JSON.stringify(startLook.s));
  const ok = { object: (v) => ACTIVE_OBJECTS.has(v), shot: (v) => v in SHOTS, look: (v) => v in LOOKS, mode: (v) => v in MODES, scene: (v) => v in SCENES, surface: (v) => v in SURFACES,
    backdrop: (v) => v in BACKDROPS, fmt: (v) => v in FORMATS, quality: (v) => v in QUALITY, glass: (v) => ['off', 'glossy', 'matte'].includes(v), texSize: (v) => ['small', 'medium', 'big'].includes(v),
    aperture: (v) => typeof v === 'number', focus: (v) => v === null || (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)), pose: (v) => v && typeof v === 'object' && ['x', 'y', 'z', 'elev'].every((k) => typeof (v[k] ?? 0) === 'number'), focal: (v) => ['18', '24', '35', '50', '85', '135', '200'].includes(String(v)), spot: (v) => typeof v === 'number', sceneSize: (v) => typeof v === 'number' && v >= 50 && v <= 200, bgTint: (v) => /^#[0-9a-f]{6}$/i.test(v), setTint: (v) => /^#[0-9a-f]{6}$/i.test(v) };
  if (r && safeStart) store.set(SAVE_KEY + ':backup', JSON.stringify(r)); // the skipped scene is kept, autosave would overwrite it
  if (r && typeof r === 'object' && !safeStart) {
    for (const [k, test] of Object.entries(ok)) if (k in r && test(r[k])) state[k] = r[k];
    for (const k of ['panel', 'paper', 'debris', 'view', 'lens', 'surf', 'fx']) if (r[k] && typeof r[k] === 'object') state[k] = { ...(state[k] || {}), ...r[k] };
    state.pose = { x: 0, y: 0, z: 0, elev: 0, ...(typeof r.tilt === 'number' ? { z: r.tilt } : {}), ...(r.pose && typeof r.pose === 'object' ? r.pose : {}) }; // a save from the one-axis tilt: its roll is Z
    state.tune = { ...finishDefaults(eff()), ...(r.tune || {}) };
    if (Array.isArray(r.views)) state.views = r.views.filter((v) => v && v.shot in SHOTS && v.view).slice(0, 9);
    state.viewId = state.views.some((v) => v.id === r.viewId) ? r.viewId : null;
    if (state.mode === 'clay') state.look = 'clay'; else if (state.look === 'clay') state.mode = 'clay'; // Clay is a finish now
  } else if (r && safeStart) { if (Array.isArray(r.views)) state.views = r.views.filter((v) => v && v.shot in SHOTS && v.view).slice(0, 9); } // safe start: keep the views, drop the scene
}
const snapshot = () => JSON.stringify(Object.fromEntries(SAVED.map((k) => [k, state[k]])));
let lastSaved = '';
function saveNow() { const j = snapshot(); if (j === lastSaved) return true; const done = store.set(SAVE_KEY, j); if (done) lastSaved = j; return done; }
setInterval(saveNow, 2000);
addEventListener('pagehide', saveNow); document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
addEventListener('error', saveNow); addEventListener('unhandledrejection', saveNow);
// artwork: one blob in IndexedDB
const idb = (mode, fn) => new Promise((res, rej) => { const o = indexedDB.open('studio', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('kv');
  o.onsuccess = () => { const tx = o.result.transaction('kv', mode), q = fn(tx.objectStore('kv')); tx.oncomplete = () => { res(q?.result); o.result.close(); }; tx.onerror = () => rej(tx.error); };
  o.onerror = () => rej(o.error); });
const artSave = (blob, name) => idb('readwrite', (s) => s.put({ blob, name }, 'art')).catch(() => {});
const artDrop = () => idb('readwrite', (s) => s.delete('art')).catch(() => {});
const dims = () => SIZES[state.fmt][state.quality];
const PREVIEW_W = 960; // preview only (36% fewer pixels than 1200): smoother controls; exports keep their full size
const previewDims = () => { const [w, h] = state.fmt.split('x').map(Number); return [PREVIEW_W, Math.round(h * PREVIEW_W / w)]; };
const previewSpp = () => Math.min(QUALITY[state.quality], 192);

// ---------- renderer ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

let PW, PH, objAcc, bgAcc, maskAcc, objS = null, bgS = null, gainDone = false;
// distortion overscan: render this much past the frame so barrel / pincushion pull in real pixels, not stretched edges
const ovs = () => (state.lens?.dist > 0 ? 1 + state.lens.dist * (1 + 0.006 * (state.lens.ca || 0)) + 0.01 : 1); // barrel reaches out to (1 + k) of the frame: render exactly that far; pincushion samples inward
const display = new THREE.ShaderMaterial({
  uniforms: { obj: { value: null }, bg: { value: null }, mask: { value: null }, nObj: { value: 1 }, nBg: { value: 1 }, nMask: { value: 1 }, gain: { value: 1 }, mode: { value: 0 }, sat: { value: style.grade.saturation }, seed: { value: 0 },
    grainK: { value: 1 }, gsize: { value: GRAIN_S0 }, grough: { value: 0 }, grainTex: { value: grainTexture() }, hist: { value: null }, gw: { value: 0 }, ov: { value: 1 }, keep: { value: 0 }, kbox: { value: new THREE.Vector4() }, dist: { value: 0 }, ca: { value: 0 }, vig: { value: 0 }, ir: { value: 0 }, irS: { value: new THREE.Matrix3().set(...(style.grade.ir_zwb3?.scene || [[1, 0, 0], [0, 1, 0], [0, 0, 1]]).flat()) }, irE: { value: new THREE.Matrix3().set(...(style.grade.ir_zwb3?.screen || [[1, 0, 0], [0, 1, 0], [0, 0, 1]]).flat()) }, asp: { value: 4 / 3 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `${GRADE_GLSL}
    uniform sampler2D obj, bg, mask, hist; uniform float gw; uniform vec4 kbox; uniform float keep, nObj, nBg, nMask, gain, sat, seed, dist, ca, vig, asp, ov; uniform int mode; varying vec2 vUv;
    // infrared filter (Camera): a ZWB3 (Schott UG5-type) filter on a full-spectrum camera. Built from the spectra
    // (pipeline/zwb3.py: 5500 K light x reflectance rebuilt from RGB and extended into UV / IR x the UG5 transmission x
    // a bare-silicon Bayer sensor), white-balanced on grey; irS for reflected light, irE for the screen's own light
    // (it has no infrared, so through this filter it goes dark). Same maths as develop.js / grade.py
    uniform mat3 irS, irE;
    vec3 irMix(vec3 c, float k, mat3 M) { return k <= 0. ? c : mix(c, max(M * c, 0.), k); }
    uniform float ir;
    // lens (same maths as pipeline/develop.py lens()): radial distortion, lateral CA per channel, vignette
    const float KEEP_FALL = 0.4; // ease-in distance, in frame heights (wide enough that the warp never folds)
    float R2, DK = 1.; vec2 lensUV(float s) { vec2 d = (vUv - .5) * vec2(asp, 1.); R2 = dot(d, d) / (.25 * (asp * asp + 1.));
      // keep object: no distortion inside the item's rectangle, easing to full strength outside it (one image, so no second
      // bent copy of the item and its contact shadow stays attached). Same maths as develop.py lens()
      if (keep > .5) DK = smoothstep(0., KEEP_FALL, length(max(abs(d - (kbox.xy - .5) * vec2(asp, 1.)) - kbox.zw * vec2(asp, 1.), 0.)));
      float k = dist * DK, f = k >= 0. ? 1. + k * R2 : 1. / (1. - k * R2); // barrel: polynomial; pincushion: division model (never folds over, even at -300%)
      return d * f * s / ov / vec2(asp, 1.) + .5; } // buffers hold an overscanned frame
    vec4 lensTex(sampler2D t) { vec4 g = texture2D(t, lensUV(1.)); if (ca == 0.) return g;
      return vec4(texture2D(t, lensUV(1. + ca * .006)).r, g.g, texture2D(t, lensUV(1. - ca * .006)).b, g.a); }
    // the object layer = fresh samples + drag history (warm start while dragging; fades to 0 by the last sample on release)
    vec4 objAt(vec2 uv) { return (step(.5, nObj) * texture2D(obj, uv) + gw * texture2D(hist, uv)) / max(nObj + gw, 1e-4); } // drag: nObj = 0, the stale full-res sum must not leak in
    vec4 lensObj() { vec4 g = objAt(lensUV(1.)); if (ca == 0.) return g; return vec4(objAt(lensUV(1. + ca * .006)).r, g.g, objAt(lensUV(1. - ca * .006)).b, g.a); }
    vec4 shade();
    void main(){
      vec4 c = shade();
      gl_FragColor = c;
    }
    vec4 shade(){
      vec2 gq = vec2(vUv.x * asp, vUv.y); // grain lives on the frame (frame heights), not on the preview's pixels
      vec4 o = lensObj();
      float m = clamp(texture2D(mask, lensUV(1.)).r / max(nMask, 1.) / 0.55, 0., 1.); // where the design is visible (0.6 = reflection over it)
      float vg = clamp(1. - vig * .55 * R2, 0., 2.); o.rgb *= vg;
      if (mode == 1) { // no backdrop: grade the cutout, show it over a checkerboard
        vec2 c = floor(gl_FragCoord.xy / 16.); float ck = mod(c.x + c.y, 2.) < 1. ? 0.20 : 0.26;
        vec3 u = o.a > 1e-4 ? o.rgb / o.a : vec3(0.);
        vec3 g = mix(houseGrade(irMix(u, ir, irS), gq, sat, seed), artGrade(irMix(u, ir, irE), gq, gain, seed), m);
        return vec4(mix(vec3(ck), g, clamp(o.a, 0., 1.)), 1.);
      } else {
        vec3 b = lensTex(bg).rgb / max(nBg, 1.) * vg;
        vec3 c = o.rgb + b * (1. - clamp(o.a, 0., 1.));
        return vec4(mix(houseGrade(irMix(c, ir, irS), gq, sat, seed), artGrade(irMix(c, ir, irE), gq, gain, seed), m), 1.);
      }
    }`,
  depthTest: false, depthWrite: false,
});
const dScene = new THREE.Scene(); dScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), display));
// live blur: a true Gaussian on the GPU, cheap because it runs on a shrunken copy. The frame is halved until the
// remaining radius is small, then blurred in two straight passes (horizontal, vertical) and scaled back up smoothly.
// Every texel in range is sampled, so there are no speckles or repeated copies; edges are clamped (solid, no zoom).
const blurMat = new THREE.ShaderMaterial({
  uniforms: { src: { value: null }, dir: { value: new THREE.Vector2() }, sigma: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D src; uniform vec2 dir; uniform float sigma; varying vec2 vUv;
    void main(){ if (sigma < .05) { gl_FragColor = texture2D(src, vUv); return; }
      vec4 c = texture2D(src, vUv); float w = 1., k = .5 / (sigma * sigma);
      for (int i = 1; i <= 8; i++) { float x = float(i), g = exp(-x * x * k); c += (texture2D(src, vUv + dir * x) + texture2D(src, vUv - dir * x)) * g; w += 2. * g; }
      gl_FragColor = c / w; }`,
  depthTest: false, depthWrite: false });
const blurScene = new THREE.Scene(); blurScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat));
let postRT = null, chain = [], ping = [], chainKey = '', bokP = [], bokQ = [];
const bokRadius = (s) => 0.004 * 250 ** (s ?? 0.5); // Lab bokeh size -> disc radius in frame heights: 0% = 0.4%, 50% = 6%, 100% = the whole frame height
const newRT = (w, h) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
function blurPass(src, dst, dx, dy, sigma) { blurMat.uniforms.src.value = src.texture; blurMat.uniforms.dir.value.set(dx, dy); blurMat.uniforms.sigma.value = sigma;
  renderer.setRenderTarget(dst); renderer.render(blurScene, dCam); }
// ---------- Effects (Lab): one post pass on the finished preview image. Preview only, never in the export, and
// instant (no re-render). Everything here is experimental: easy to switch off or remove. ----------
const FX_DEFAULT = { poster: 0, raster: 0, diff: 0, sss: 0, ana: 0, bokS: 0.5, bokI: 0, prism: 0, prismD: 0.5, kal: 0, kalN: 0.4, item: 0 }; // item: 0 excluded, .5 half, 1 included
const fxMat = new THREE.ShaderMaterial({
  uniforms: { src: { value: null }, low: { value: null }, glow: { value: null }, itm: { value: null }, res: { value: new THREE.Vector2(1, 1) }, item: { value: 0 },
    poster: { value: 0 }, raster: { value: 0 }, sss: { value: 0 }, ana: { value: 0 }, diff: { value: 0 }, bokS: { value: 0.5 }, bokI: { value: 0 }, bok: { value: null }, bokR: { value: 0.06 }, prism: { value: 0 }, prismD: { value: 0.5 }, kal: { value: 0 }, kalN: { value: 0.4 }, kcen: { value: new THREE.Vector2(.5, .5) }, krad: { value: .3 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D src, low, glow, itm, bok; uniform vec2 res; uniform float bokR, item, poster, raster, diff, sss, ana, bokS, bokI, prism, prismD, kal, kalN, krad; uniform vec2 kcen; varying vec2 vUv;
    const vec3 LU = vec3(.2126, .7152, .0722);
    vec3 hi(vec2 u) { vec3 c = texture2D(low, u).rgb; return c * smoothstep(.72, .95, dot(c, LU)); } // bright areas
    vec3 hiB(vec2 u) { vec3 c = texture2D(bok, u).rgb; return c * smoothstep(.72, .95, dot(c, LU)); } // bright areas of the bokeh source
    vec3 prismAt(vec2 u) { // a glass prism at the lens edge: a shifted, rainbow-split copy floods one side (diffraction
      // = how far it shifts and splits), a spectral streak along the prism's edge, a warm leak from the corner (intensity)
      vec3 c = texture2D(src, u).rgb; if (prism <= 0.) return c;
      vec2 dir = normalize(vec2(1., .38)), nrm = vec2(-dir.y, dir.x); float side = dot(u - vec2(.5, .62), nrm);
      float band = smoothstep(-.02, .22, side), sp = .08 + .3 * prismD, disp = .015 + .09 * prismD; vec2 o = dir * sp;
      vec3 g = vec3(texture2D(src, clamp(u - o * (1. + disp * 4.), 0., 1.)).r, texture2D(src, clamp(u - o, 0., 1.)).g, texture2D(src, clamp(u - o * (1. - disp * 4.), 0., 1.)).b);
      c = mix(c, max(c * .85, g * 1.2), band * min(1., prism * 1.15));
      float wd = .02 + .06 * prismD, e = smoothstep(-wd, 0., side + .01) * (1. - smoothstep(0., wd, side + .01)), h = clamp((side + .01 + wd) / (2. * wd), 0., 1.) * .8;
      c += clamp(abs(fract(h + vec3(0., .333, .667)) * 6. - 3.) - 1., 0., 1.) * e * prism * .9;
      float lk = pow(clamp(1. - length((u - vec2(-.05, 1.05)) * vec2(1., 1.2)), 0., 1.), 2.); return c + vec3(1., .5, .2) * lk * prism * .7; }
    vec2 rot(vec2 v, float a) { return vec2(v.x * cos(a) - v.y * sin(a), v.x * sin(a) + v.y * cos(a)); }
    void main() {
      vec2 uv = vUv, px = 1. / res; float asp = res.x / res.y;
      vec3 c;
      if (ana > 0.) uv = vec2(.5) + (vUv - .5) * (1. + ana * .06 * vec2(1., .5) * dot((vUv - .5) * vec2(asp, 1.), (vUv - .5) * vec2(asp, 1.))) * vec2(1. - .04 * ana, 1.); // anamorphic barrel, mostly horizontal
      c = prismAt(clamp(uv, 0., 1.));
      if (kal > 0.) { // children's kaleidoscope around the item: mirror-tiled out to the edges and beyond, folded again and
        // again into sharp facets; each sample goes through the prism, so its rainbow split is folded into the crystals
        float N = floor(mix(3., 8.5, kalN)), it = floor(mix(2., 6.5, kalN)), sa = 3.14159265 / N;
        vec2 nrm = vec2(cos(sa), -sin(sa)), p = (uv - kcen) * vec2(asp, 1.) / max(krad, .18); float seam = 9.;
        p = abs(mod(p + 1., 2.) - 1.);                                                 // mirror tiling: the whole frame is crystal
        for (int i = 0; i < 6; i++) { if (float(i) >= it) break;
          p = abs(p); float d = dot(p, nrm); if (d < 0.) p -= 2. * d * nrm;
          seam = min(seam, min(min(abs(p.x), abs(p.y)), abs(dot(p, nrm))));
          p = p * 1.32 - vec2(.42, .18); }
        vec2 q = p * max(krad, .18) * .62; q.x /= asp; vec2 kuv = clamp(kcen + q, 0., 1.);
        float ca = (.006 + .03 * kal + .05 * prism * prismD) * (1. + 3. * exp(-seam * 18.));
        vec3 kc = vec3(prismAt(clamp(kuv + (kuv - kcen) * ca, 0., 1.)).r, prismAt(kuv).g, prismAt(clamp(kuv - (kuv - kcen) * ca, 0., 1.)).b);
        kc += exp(-seam * 60.) * .18 * kal;
        c = mix(c, kc, kal); }
      if (ana > 0.) { // anamorphic glass (research recipe): vertical-oval background defocus that grows to the edges (cat-eye
        // there), long thin blue streaks from background highlights, a soft bloom, a wide oval vignette, cool highlights.
        // The item is kept sharp by its matte; the warp above applies to the whole frame
        float bg = 1. - texture2D(itm, uv).r, r2 = dot((uv - .5) * vec2(asp, 1.), (uv - .5) * vec2(asp, 1.)), sq = mix(1., 2., ana);
        float R = .03 * ana * (1. + 1.5 * r2 * 4.); vec3 bk = vec3(0.); float wsum = 0.;
        for (int i = 0; i < 28; i++) { float t = (float(i) + .5) / 28., a = float(i) * 2.39996; vec2 o = vec2(cos(a) / sq * (1. - .4 * r2 * 4.), sin(a) * sq) * sqrt(t) * R;
          vec2 q = uv + vec2(o.x / asp, o.y); vec3 s = texture2D(src, clamp(q, 0., 1.)).rgb; float wq = (1. - texture2D(itm, q).r) * (1. + 4. * smoothstep(.8, 1., dot(s, LU)));
          bk += s * wq; wsum += wq; }
        if (wsum > 0.) c = mix(c, bk / wsum, bg * min(1., ana * 1.3));
        vec3 st = vec3(0.); float L = mix(.1, .6, ana), j = fract(sin(dot(uv * res, vec2(12.9898, 78.233))) * 43758.5);
        for (int i = 0; i < 48; i++) { float t = (float(i) + j) / 48., o = t * L; vec2 q1 = uv + vec2(o, 0.), q2 = uv - vec2(o, 0.);
          vec3 a1 = texture2D(low, q1).rgb, a2 = texture2D(low, q2).rgb;
          st += (max(dot(a1, LU) - .85, 0.) * (1. - texture2D(itm, q1).r) + max(dot(a2, LU) - .85, 0.) * (1. - texture2D(itm, q2).r)) * exp(-t * 4.); }
        c += st / 48. * vec3(.35, .6, 1.) * .8 * ana * ana * 18.;
        c += max(texture2D(glow, uv).rgb - .8, 0.) * .15 * ana;
        c = mix(c, c * vec3(.95, 1., 1.06) + .02 * ana, .5 * ana * bg);
        c *= 1. - .35 * ana * smoothstep(.4, 1.2, length((uv - .5) * vec2(1., 1.6))); }
      if (sss > 0.) { // set glow (subsurface scattering): light soaks into the set and spreads under its surface, warm and
        // soft, the shapes kept. The item is never touched, whatever the Item setting
        vec3 g = texture2D(glow, uv).rgb * vec3(1.04, .99, .94), s = c * .8 + g * .28 + max(g - c, 0.) * .35; // soft, not washed out
        c = mix(c, s, sss * (1. - texture2D(itm, uv).r)); }
      if (bokI > 0.) { // background blur with round bright discs; taps on the item are skipped (no halo) unless it is included
        // disc radius bokR in frame heights (100% = 1: wider than a 4:3 frame); 64 golden-angle taps on a source pre-blurred
        // to the tap spacing, so even a frame-sized disc reads as smooth defocus, not as copies of the image
        float keep = 1. - item; vec3 b = vec3(0.), bh = vec3(0.); float wsum = 0.; vec2 rr = vec2(bokR * res.y / res.x, bokR);
        for (int i = 0; i < 64; i++) { float t = (float(i) + .5) / 64., a = float(i) * 2.39996; vec2 q = uv + vec2(cos(a), sin(a)) * sqrt(t) * rr;
          float wq = 1. - texture2D(itm, q).r * keep; b += texture2D(bok, q).rgb * wq; bh += hiB(q) * wq; wsum += wq; }
        b /= max(wsum, 1e-3); c = mix(c, b + bh / max(wsum, 1e-3) * .9, bokI); }
      if (poster > 0.) { // colour blobs: quantise a soft copy (no grain, no dither), with anti-aliased, smooth boundaries;
        // the palette snaps to set sizes: 64, 32, 16, 8, 6, 4, 3, 2 levels per channel
        float st = floor(poster * 7.999), n = st < 1. ? 64. : st < 2. ? 32. : st < 3. ? 16. : st < 4. ? 8. : st < 5. ? 6. : st < 6. ? 4. : st < 7. ? 3. : 2.;
        vec3 b = mix(texture2D(low, uv).rgb, texture2D(glow, uv).rgb, .65), x = clamp(b, 0., 1.) * (n - 1.), fl = floor(x), w = fwidth(x) * .75 + 1e-3;
        vec3 pq = (fl + smoothstep(.5 - w, .5 + w, x - fl)) / (n - 1.); c = mix(c, pq, min(1., poster * 8.)); }
      if (raster > 0.) { // halftone dots: a dot per cell, its size from the cell's brightness
        float cell = mix(3., 16., raster); vec2 p = uv * res, ctr = (floor(p / cell) + .5) * cell;
        vec3 cc = texture2D(src, ctr * px).rgb; float rad = sqrt(clamp(dot(cc, LU), 0., 1.)) * cell * .62, d = length(p - ctr);
        c = mix(c, cc * smoothstep(rad + .8, rad - .8, d), min(1., raster * 3.)); }
      float m = texture2D(itm, uv).r; c = mix(c, texture2D(src, uv).rgb, m * (1. - item)); // the item: excluded, half, or included
      // Diffusion is a Camera setting (a filter on the lens): it applies after the Lab's item rule, to everything, the subject too
      if (diff > 0.) { vec3 g = texture2D(glow, uv).rgb; c = mix(c, max(c, g), diff * .65) + g * diff * .18; } // soft focus: the highlights bloom, blacks lift a touch
      gl_FragColor = vec4(c, 1.); }`,
  depthTest: false, depthWrite: false });
const fxScene = new THREE.Scene(); fxScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fxMat));
let fxRT = null, lowRT = null, glowRT = null, glowPing = null, matteRT = null, matteKey = '', matteGen = 0, matteObj = null, kalKey = '';
const fxOn = () => { const f = state.fx; return f && (f.diff || (!WEB && (f.poster || f.raster || f.sss || f.ana || f.bokI || f.prism || f.kal))); }; // web: the Lab is not there yet (Camera > Diffusion is)
// depth of field, filled per pixel (core dofFill): the depth pass is redone only when what it sees changes
let dofDep = null, dofOut = null, dofKey = '', dofObj = null;
function dofPrepare() {
  const L = objS?.lens, on = !!(L && state.aperture > 0 && live.mode !== 'drag' && objAcc.n > 0 && !globalThis.__noDofFill); // (__noDofFill: test switch only)
  if (!on) { display.uniforms.obj.value = objAcc.acc.texture; return; }
  const opt = { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true };
  if (!dofDep || dofDep.width !== PW || dofDep.height !== PH) { dofDep?.dispose(); dofOut?.dispose(); dofDep = new THREE.WebGLRenderTarget(PW, PH, opt); dofOut = new THREE.WebGLRenderTarget(PW, PH, { ...opt, depthBuffer: false }); dofKey = ''; }
  const k = JSON.stringify([state.view, state.pose, state.focus, PW, PH]);
  if (k !== dofKey || dofObj !== objS) { dofKey = k; dofObj = objS; dofDepth(renderer, objS, dofDep); }
  dofFill(renderer, objAcc.acc.texture, dofDep.texture, objAcc.n, L, PW, PH, dofOut); display.uniforms.obj.value = dofOut.texture;
}
function present() { // the preview to screen: through the Lab effects if any are on, then through the blur while it is soft
  if (performance.now() < (live.holdUntil || 0)) return false; // a view change is fading out: the old picture stays until it is gone
  dofPrepare();
  const fx = fxOn();
  if (!fx && live.blur < 0.2) { renderer.setRenderTarget(null); renderer.render(dScene, dCam); return; }
  const key = PW + 'x' + PH;
  if (chainKey !== key) { [postRT, fxRT, lowRT, glowRT, glowPing, ...chain, ...ping, ...bokP, ...bokQ].forEach((t) => t?.dispose()); chain = []; ping = []; bokP = []; bokQ = []; chainKey = key;
    postRT = newRT(PW, PH); fxRT = newRT(PW, PH); matteRT?.dispose(); matteRT = newRT(PW >> 1, PH >> 1); matteKey = ''; lowRT = newRT(PW >> 2, PH >> 2); glowRT = newRT(PW >> 2, PH >> 2); glowPing = newRT(PW >> 2, PH >> 2); }
  renderer.setRenderTarget(postRT); renderer.render(dScene, dCam);
  let img = postRT;
  if (fx) {
    const f = state.fx, w4 = PW >> 2, h4 = PH >> 2;
    if (f.diff || f.sss || f.ana || f.bokI || f.prism || f.poster) { // a quarter-size copy for the highlights, a blurred one for the glow
      if (!chain[1]) { chain[1] = newRT(PW >> 1, PH >> 1); ping[1] = newRT(PW >> 1, PH >> 1); }
      blurPass(postRT, chain[1], 0, 0, 0); blurPass(chain[1], lowRT, 0, 0, 0);
      blurPass(lowRT, glowPing, 1 / w4, 0, 2.6); blurPass(glowPing, glowRT, 0, 1 / h4, 2.6); // glow: diffusion, ghosts, and the point-light test
    }
    const mk = JSON.stringify([state.view, state.pose]) + '|' + PW; // the item matte follows the scene object and the camera
    if (objS && (mk !== matteKey || matteObj !== objS)) { matteKey = mk; matteObj = objS; renderItemMatte(renderer, objS, matteRT); matteGen++; }
    if (f.kal && objS?.itemBox && kalKey !== matteKey + matteGen) { kalKey = matteKey + matteGen; const [x0, y0, x1, y1] = objS.itemBox();
      fxMat.uniforms.kcen.value.set((x0 + x1) / 2, (y0 + y1) / 2); fxMat.uniforms.krad.value = Math.max(.08, Math.hypot((x1 - x0) * PW / PH, y1 - y0) / 2); }
    if (f.bokI) { // bokeh source: downsample until the needed pre-blur (an eighth of the radius) fits one blur pass, then blur there
      const R = bokRadius(f.bokS), want = R * PH / 8; let L = 1; while (L < 6 && want / (1 << L) > 2.7) L++;
      let s = postRT; for (let l = 1; l <= L; l++) { if (!bokP[l]) bokP[l] = newRT(Math.max(1, PW >> l), Math.max(1, PH >> l)); blurPass(s, bokP[l], 0, 0, 0); s = bokP[l]; }
      if (!bokQ[L]) bokQ[L] = newRT(Math.max(1, PW >> L), Math.max(1, PH >> L));
      const sg = Math.min(2.7, want / (1 << L)); blurPass(bokP[L], bokQ[L], 1 / (PW >> L), 0, sg); blurPass(bokQ[L], bokP[L], 0, 1 / (PH >> L), sg);
      fxMat.uniforms.bok.value = bokP[L].texture; fxMat.uniforms.bokR.value = R;
    }
    const U = fxMat.uniforms; U.itm.value = matteRT.texture; U.src.value = postRT.texture; U.low.value = lowRT.texture; U.glow.value = glowRT.texture; U.res.value.set(PW, PH);
    for (const k of Object.keys(FX_DEFAULT)) U[k].value = f[k] ?? FX_DEFAULT[k];
    renderer.setRenderTarget(fxRT); renderer.render(fxScene, dCam); img = fxRT;
  }
  if (live.blur < 0.2) { blurPass(img, null, 0, 0, 0); return; }
  const full = live.blur * PW / Math.max(1, canvas.getBoundingClientRect().width); // CSS px of blur -> canvas px (Gaussian sigma)
  let level = 0; while (level < 3 && full / (1 << level) > 2.7) level++; // 8 taps a side cover 3 sigma up to 2.7
  let src = img;
  for (let l = 0; l <= level; l++) {
    const w = Math.max(1, PW >> l), h = Math.max(1, PH >> l);
    if (!chain[l]) { chain[l] = newRT(w, h); ping[l] = newRT(w, h); }
    if (l) { blurPass(src, chain[l], 0, 0, 0); src = chain[l]; }
  }
  const sig = full / (1 << level), w = Math.max(1, PW >> level), h = Math.max(1, PH >> level);
  blurPass(src, ping[level], 1 / w, 0, sig);
  blurPass(ping[level], chain[level], 0, 1 / h, sig);
  blurPass(chain[level], null, 0, 0, 0);
}
const dCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// the preview frame: one height for every format (what 16:9 fits in), only the width changes, eased in CSS; whole pixels
function fitFrame() {
  const f = document.querySelector('.frame'), m = document.querySelector('main');
  if (innerWidth <= 900) { f.classList.remove('fitted'); f.style.width = f.style.height = ''; return; } // phones: the stacked layout
  const cs = getComputedStyle(m), dock = document.querySelector('.dockrow').offsetHeight, gap = parseFloat(cs.rowGap) || 18;
  const aw = m.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), ah = m.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - dock - gap;
  const [w, h] = state.fmt.split('x').map(Number), H = Math.max(120, Math.floor(Math.min(ah, aw * 9 / 16)));
  f.classList.add('fitted'); f.style.height = H + 'px'; f.style.width = Math.min(Math.floor(aw), Math.round(H * w / h)) + 'px';
  requestAnimationFrame(snapBoxes);
}
// the centred column (frame + dock) can land on half pixels: nudge each onto whole device pixels (crisp rings and icons)
// ---------- rulers + guides (preview aid, never exported) ----------
// Rulers along the top and left of the render, in the export's pixels (0 at the top-left corner), with markers at the
// composition stops (50%, thirds, quarters). Drag out of a ruler to pull a guide, like Illustrator / Photoshop: from the
// top ruler a horizontal guide, from the left a vertical one. Guides move by drag or arrow keys (Shift = 10x), snap to
// the stops (Alt drags free), and go away when dragged off the render or with Delete. Kept per browser, as fractions,
// so they survive format and size changes. Everything lands on whole device pixels.
let rulersOn = store.get('studio:rulers') !== '0'; // rulers + guides together, remembered per browser
const TH = 26, RG = 2, STOPS = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1];
let guides = (() => { try { const g = JSON.parse(store.get('studio:guides') || '[]'); return Array.isArray(g) ? g.filter((x) => x && (x.a === 'x' || x.a === 'y') && x.p >= 0 && x.p <= 1) : []; } catch { return []; } })();
const saveGuides = () => store.set('studio:guides', JSON.stringify(guides.map(({ a, p }) => ({ a, p }))));
function rulerTicks(len, out) { // len: CSS px of the edge, out: export px; a labelled major every >= 56 px, minor ticks between
  const k = len / out, major = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find((s) => s * k >= 80) || 5000;
  const sub = major * k / 10 >= 5 ? 10 : major * k / 5 >= 5 ? 5 : 2, d = devicePixelRatio || 1, px = (v) => Math.round(v * d) / d, t = [];
  for (let i = 0; i * major / sub <= out + 1e-6; i++) { const v = i * major / sub; t.push({ at: px(v * k), kind: i % sub === 0 ? 'maj' : sub === 10 && i % 5 === 0 ? 'mid' : 'min', v }); }
  return t;
}
function drawMarks() {
  // four rulers, the same on every side, mirrored. Measured outward from the artwork's edge (depth d):
  //   0..6   ticks (lines, not dots) and the composition-stop triangles, apex on the artwork's edge
  //   6..16  each stop's fraction, centred on its triangle
  //   16..26 the export-pixel numbers
  const f = document.querySelector('.frame'), m = document.querySelector('main'), R = { t: $('rulerX'), l: $('rulerY'), b: $('rulerX2'), r: $('rulerY2') }; if (!R.t || !f) return;
  const off = innerWidth <= 900, fr = f.getBoundingClientRect(), mr = m.getBoundingClientRect(), W = fr.width, H = fr.height;
  const tog = $('rulerTog'); tog.hidden = off; $('guides').hidden = !rulersOn;
  for (const el of Object.values(R)) el.hidden = off || W < 60 || !rulersOn; layoutGuides();
  { // the Rulers switch sits in the top-left corner where the two rulers meet, the loupe in the top-right corner
    const d0 = devicePixelRatio || 1, q = (v) => Math.round(v * d0) / d0, cx = q(fr.left - mr.left + m.scrollLeft), cy = q(fr.top - mr.top + m.scrollTop);
    for (const [b, x] of [[$('rulerTog'), cx - RG - TH], [$('loupeBtn'), cx + W + RG]]) { if (!b) continue; if (b.parentElement !== m) m.appendChild(b); b.classList.add('corner'); b.hidden = off;
      Object.assign(b.style, { left: x + 'px', top: cy - RG - TH + 'px' }); } }
  if (R.t.hidden) return;
  const d = devicePixelRatio || 1, px = (v) => Math.round(v * d) / d, L = px(fr.left - mr.left + m.scrollLeft), T = px(fr.top - mr.top + m.scrollTop), [OW, OH] = dims();
  Object.assign(R.t.style, { left: L + 'px', top: T - RG - TH + 'px', width: W + 'px', height: TH + 'px' });
  Object.assign(R.b.style, { left: L + 'px', top: T + H + RG + 'px', width: W + 'px', height: TH + 'px' });
  Object.assign(R.l.style, { left: L - RG - TH + 'px', top: T + 'px', width: TH + 'px', height: H + 'px' });
  Object.assign(R.r.style, { left: L + W + RG + 'px', top: T + 'px', width: TH + 'px', height: H + 'px' });
  const FR = { [1 / 4]: '¼', [1 / 3]: '⅓', [1 / 2]: '½', [2 / 3]: '⅔', [3 / 4]: '¾' };
  const draw = (side, len, out) => {
    const horiz = side === 't' || side === 'b', near = side === 't' || side === 'l', D = (dd) => (near ? TH - dd : dd); // depth -> coordinate across the band
    const pt = (along, dd) => (horiz ? [along, D(dd)] : [D(dd), along]);
    let o = '';
    for (const t of rulerTicks(len, out)) { const n = t.kind === 'maj' ? 6 : t.kind === 'mid' ? 4 : 2.5, at = Math.min(t.at, len - 1), a0 = Math.min(D(0), D(n));
      o += horiz ? `<rect class="${t.kind}" x="${at}" y="${a0}" width="1" height="${n}"/>` : `<rect class="${t.kind}" x="${a0}" y="${at}" width="${n}" height="1"/>`;
      if (t.kind === 'maj' && t.at <= len - 48) { const [x, y] = pt(t.at + 2, 21);
        o += horiz ? `<text class="num" data-at="${t.at}" x="${x}" y="${y}" dominant-baseline="central">${t.v}</text>` : `<text class="num" data-at="${t.at}" transform="translate(${x} ${y}) rotate(-90)" text-anchor="end" dominant-baseline="central">${t.v}</text>`; } }
    { const [ex, ey] = pt(len - 2, 21); // the full size in export pixels, at the far end of every ruler (never cut off)
      { const e0 = Math.min(D(0), D(15)); o += horiz ? `<rect class="maj endln" x="${len - 1}" y="${e0}" width="1" height="15"/>` : `<rect class="maj endln" x="${e0}" y="${len - 1}" width="15" height="1"/>`; } // the image's edge, drawn out to its size number
      o += horiz ? `<text class="num end" x="${ex}" y="${ey}" text-anchor="end" dominant-baseline="central">${out}</text>` : `<text class="num end" transform="translate(${ex} ${ey}) rotate(-90)" text-anchor="start" dominant-baseline="central">${out}</text>`; }
    if (len >= 120) for (const p of STOPS.slice(1, -1)) { const c = px(p * len), cls = p === 1 / 2 ? 's50' : 'sx', [ax, ay] = pt(c, 0.5), [b1x, b1y] = pt(c - 4, 5.5), [b2x, b2y] = pt(c + 4, 5.5), [fx, fy] = pt(c, 11);
      o += `<path class="${cls}" d="M${ax} ${ay}L${b1x} ${b1y}L${b2x} ${b2y}z"/><text class="fr ${cls}" x="${fx}" y="${fy}" text-anchor="middle" dominant-baseline="central">${FR[p]}</text>`; } // apex on the artwork's edge
    o += horiz ? `<text class="cur" text-anchor="middle" dominant-baseline="central" y="${D(21)}"></text>` : `<text class="cur" text-anchor="middle" dominant-baseline="central"></text>`; // the live readout under the pointer
    return o; };
  for (const [k, len, out] of [['t', W, OW], ['b', W, OW], ['l', H, OH], ['r', H, OH]]) Object.assign(R[k].dataset, { len, out, cd: (k === 't' || k === 'l') ? TH - 21 : 21 });
  R.t.querySelector('svg').innerHTML = draw('t', W, OW); R.b.querySelector('svg').innerHTML = draw('b', W, OW);
  R.l.querySelector('svg').innerHTML = draw('l', H, OH); R.r.querySelector('svg').innerHTML = draw('r', H, OH);
  rulerFocus();
}
// ruler numbers are hidden until the pointer is on a ruler. Then, like the centre row of an iOS picker, the exact export
// pixel under the pointer rides along with it, full size; the fixed marks either side shrink and fade with distance
// (a Gaussian over the mark spacing) and step aside where the readout passes. Every move redraws at once, no lag.
let rulerHover = null; // { el, at }: the hovered ruler and the pointer's position along it (px)
function rulerFocus() { return; // the numbers are static now (the hover magnifier is retired; drawMarks writes them in place)
  for (const el of document.querySelectorAll('.ruler')) {
    const on = rulerHover?.el === el, at = on ? rulerHover.at : 0, nums = [...el.querySelectorAll('text.num')], ats = nums.map((t) => +t.dataset.at), gap = ats.length > 1 ? Math.abs(ats[1] - ats[0]) : 100, sg = 0.9 * gap;
    nums.forEach((t, i) => { const d = Math.abs(at - ats[i]), w = on ? Math.exp(-((d / sg) ** 2)) * Math.min(1, Math.max(0, (d - 14) / 18)) : 0;
      t.style.opacity = Math.min(1, w).toFixed(3); t.style.fontSize = (5 + 3.5 * w).toFixed(2) + 'px'; });
    const cur = el.querySelector('text.cur'); if (!cur) continue;
    cur.classList.toggle('on', on); if (!on) continue;
    const len = +el.dataset.len, out = +el.dataset.out, v = Math.round(Math.min(len, Math.max(0, at)) / len * out), cd = +el.dataset.cd;
    cur.textContent = v; if (el.classList.contains('rx')) cur.setAttribute('x', at); else cur.setAttribute('transform', `translate(${cd} ${at}) rotate(-90)`);
  }
}
let rulerRaf = 0; const rulerTick = () => { cancelAnimationFrame(rulerRaf); rulerRaf = requestAnimationFrame(rulerFocus); };
for (const el of document.querySelectorAll('.ruler')) {
  el.addEventListener('pointermove', (e) => { const r = el.getBoundingClientRect(); rulerHover = { el, at: el.classList.contains('rx') ? e.clientX - r.left : e.clientY - r.top }; rulerTick(); });
  el.addEventListener('pointerleave', () => { rulerHover = null; rulerTick(); });
}
new ResizeObserver(() => drawMarks()).observe(document.querySelector('.frame'));
{ const t = $('rulerTog'); t.setAttribute('aria-pressed', String(rulersOn));
  t.onclick = () => { rulersOn = !rulersOn; t.setAttribute('aria-pressed', String(rulersOn)); store.set('studio:rulers', rulersOn ? '1' : '0'); drawMarks(); }; }
addEventListener('resize', () => drawMarks());
// guides: one element per guide inside the frame; a 24 px grab zone around a 1 px line
const gpill = $('guidePill');
function layoutGuides() {
  const f = document.querySelector('.frame'), box = $('guides'), W = f.clientWidth, H = f.clientHeight, d = devicePixelRatio || 1, px = (v) => Math.round(v * d) / d, [OW, OH] = dims();
  while (box.children.length < guides.length) { const g = document.createElement('div'); g.tabIndex = 0; g.setAttribute('role', 'slider'); g.dataset.tip = 'Guide'; box.appendChild(g); wireGuide(g); }
  while (box.children.length > guides.length) box.lastChild.remove();
  guides.forEach((gd, i) => { const g = box.children[i], horiz = gd.a === 'y', at = px(gd.p * (horiz ? H : W));
    g.className = 'guide ' + (horiz ? 'gy' : 'gx') + (gd.out ? ' out' : ''); g.style.transform = horiz ? `translateY(${at - 12}px)` : `translateX(${at - 12}px)`;
    g.setAttribute('aria-orientation', horiz ? 'horizontal' : 'vertical'); g.setAttribute('aria-label', horiz ? 'Horizontal guide' : 'Vertical guide');
    g.setAttribute('aria-valuemin', 0); g.setAttribute('aria-valuemax', horiz ? OH : OW); g.setAttribute('aria-valuenow', Math.round(gd.p * (horiz ? OH : OW))); g.dataset.i = i; });
}
function guideDrag(gd, e) { // pointer -> fraction, snapped to a stop within 5 px unless Alt; off the render = remove on release
  const r = document.querySelector('.frame').getBoundingClientRect(), horiz = gd.a === 'y', len = horiz ? r.height : r.width, c = (horiz ? e.clientY - r.top : e.clientX - r.left);
  let p = c / len; gd.out = p < -0.002 || p > 1.002;
  if (!e.altKey) for (const s of STOPS) if (Math.abs(p - s) * len < 5) { p = s; break; }
  gd.p = Math.min(1, Math.max(0, p)); layoutGuides();
  const [OW, OH] = dims(); gpill.textContent = gd.out ? 'Remove' : (horiz ? 'Y ' : 'X ') + Math.round(gd.p * (horiz ? OH : OW)) + ' px';
  gpill.style.transform = `translate(${Math.round(e.clientX - r.left + 12)}px, ${Math.round(e.clientY - r.top + 14)}px)`; gpill.classList.add('on');
}
function endGuide(gd) { gpill.classList.remove('on'); if (gd.out) guides.splice(guides.indexOf(gd), 1); delete gd.out; layoutGuides(); saveGuides(); }
function wireGuide(g) {
  g.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); const gd = guides[+g.dataset.i]; g.setPointerCapture(e.pointerId);
    const mv = (ev) => guideDrag(gd, ev), up = () => { g.removeEventListener('pointermove', mv); g.removeEventListener('lostpointercapture', up); endGuide(gd); };
    g.addEventListener('pointermove', mv); g.addEventListener('lostpointercapture', up); });
  g.addEventListener('keydown', (e) => { const gd = guides[+g.dataset.i]; if (!gd) return; const horiz = gd.a === 'y', f = document.querySelector('.frame'), len = horiz ? f.clientHeight : f.clientWidth;
    const dir = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (dir) { e.preventDefault(); gd.p = Math.min(1, Math.max(0, gd.p + dir * (e.shiftKey ? 10 : 1) / len)); layoutGuides(); saveGuides(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); guides.splice(guides.indexOf(gd), 1); layoutGuides(); saveGuides(); } });
}
for (const [id, a] of [['rulerX', 'y'], ['rulerY', 'x'], ['rulerX2', 'y'], ['rulerY2', 'x']]) { const el = $(id);
  el.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); const gd = { a, p: 0 }; guides.push(gd); el.setPointerCapture(e.pointerId); guideDrag(gd, e);
    const mv = (ev) => guideDrag(gd, ev), up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('lostpointercapture', up); endGuide(gd); };
    el.addEventListener('pointermove', mv); el.addEventListener('lostpointercapture', up); });
  el.addEventListener('dblclick', () => { guides = guides.filter((g) => g.a !== a); layoutGuides(); saveGuides(); }); } // double-click a ruler: clear its guides
function snapBoxes() { const d = devicePixelRatio || 1;
  for (const el of [document.querySelector('.frame'), document.querySelector('.dockrow')]) { el.style.translate = ''; const r = el.getBoundingClientRect();
    const dx = Math.round(r.left * d) / d - r.left, dy = Math.round(r.top * d) / d - r.top; if (Math.abs(dx) > .005 || Math.abs(dy) > .005) el.style.translate = `${dx.toFixed(3)}px ${dy.toFixed(3)}px`; } drawMarks(); }
document.querySelector('.frame').addEventListener('transitionend', (e) => { if (e.propertyName === 'width') snapBoxes(); });
// the blurred residue held while a new size resolves, drawn at the NEW proportions: the camera keeps its height of view
// across formats, so the old image keeps its height (subject at its final size) and only gains or loses width. Sides
// it doesn't cover repeat its edge columns outward (clamp to edge): no empty bars, and the subject can't smear into them.
function holdResidue() {
  const [w, h] = state.fmt.split('x').map(Number), ch = canvas.height, cw = canvas.width, gw = Math.round(ch * w / h), ox = Math.round((gw - cw) / 2);
  ghost.width = gw; ghost.height = ch;
  if (ox > 0) { gctx.drawImage(canvas, 0, 0, 1, ch, 0, 0, ox + 1, ch); gctx.drawImage(canvas, cw - 1, 0, 1, ch, ox + cw - 1, 0, gw - ox - cw + 1, ch); }
  gctx.drawImage(canvas, ox, 0); ghost.classList.add('residue');
}
function sizeAll() {
  if (objS && canvas.width && !ghost.classList.contains('residue')) holdResidue(); // keep a blurred copy of the last image while the new proportions resolve
  [PW, PH] = previewDims(); display.uniforms.asp.value = PW / PH; fitFrame();
  renderer.setSize(PW, PH, false);
  objAcc?.dispose(); bgAcc?.dispose(); maskAcc?.dispose();
  objAcc = new Accumulator(renderer, PW, PH); bgAcc = new Accumulator(renderer, PW, PH); maskAcc = new Accumulator(renderer, PW, PH);
  if (histA) histInit();
  live.mode = 'final'; live.camDrag = false; display.uniforms.gw.value = 0; lastSig = ''; // no kept frame across sizes
  canvas.classList.add('swap'); // hidden until the new size has its first samples (frame() fades it in)
  display.uniforms.obj.value = objAcc.acc.texture; display.uniforms.bg.value = bgAcc.acc.texture; display.uniforms.mask.value = maskAcc.acc.texture;
}

function disposeScene(s) {
  s?.scene.background?.dispose?.(); // the glass plate texture
  s?.scene.userData.reflRT?.dispose?.(); // the reflective set's 360 snapshot
  s?.scene.traverse((o) => {
    if (o.isLight) o.dispose?.(); // frees the 2–4K shadow maps: material dispose never did, every rebuild leaked them (GPU crashes)
    o.geometry?.dispose?.();
    for (const m of [].concat(o.material || [])) {
      for (const v of Object.values(m)) if (v && v.isTexture && !v.image?.src && !v.userData?.shared) v.dispose(); // keep shared file + cached env textures
      m.dispose();
    }
  });
}

const noBackdrop = () => state.backdrop === 'transparent';
const plateOn = () => !noBackdrop() && backdropShows(state.scene, state.shot, state.backdrop); // top view + walled scenes: the set fills the frame
// polarizer (Camera): a circular polarizing filter. It removes the glare a NON-metal reflects -- the shine on glass,
// lacquer, plastic, paint, gloss paper, a wet or coated surface -- so colours underneath read deeper and the phone's
// cover glass stops mirroring the room; metal reflections are not polarized and stay as they are, and nothing that
// emits light (the design on the screen) changes. Done on the materials (their specular and clear-coat layers), so the
// preview and the export agree. At full strength ~3% of the glare is left, the best a good filter does at its best angle.
const polBase = new WeakMap();
function polarize(s) { if (!s?.scene) return s; const f = 1 - 0.97 * (+state.lens?.pol || 0), seen = new Set(); // full strength: ~3% of the glare left
  s.scene.traverse((m) => { if (!m.isMesh) return; for (const mt of [].concat(m.material)) { if (!mt || seen.has(mt) || !('metalness' in mt) || mt.userData?.art) continue; seen.add(mt);
    let b = polBase.get(mt); if (!b) { b = { si: mt.specularIntensity, cc: mt.clearcoat, sh: mt.sheen }; polBase.set(mt, b); }
    const k = mt.metalness >= 0.5 ? 1 : f; // metals keep their reflections
    if (b.si !== undefined) mt.specularIntensity = b.si * k; if (b.cc) mt.clearcoat = b.cc * k; if (b.sh) mt.sheen = b.sh * k; } });
  return s; }
const buildObj = (w, h, detail = 'preview') => polarize(objectScene(renderer, { detail, surf: state.surf, focal: +state.focal || 50, object: state.object, shot: state.shot, look: eff(), scene: state.scene, surface: state.surface, cutout: noBackdrop(), image: state.image, aspect: w / h, tune: state.tune, panel: state.panel, paper: state.paper, debris: state.debris, texSize: state.texSize, view: state.view, pose: gyroPose || state.pose, sceneScale: (state.sceneSize || 100) / 100, focusAt: state.focus, aperture: state.aperture, glass: state.glass, backdrop: noBackdrop() ? null : state.backdrop, spot: state.spot, overscan: ovs(), bgTint: state.bgTint, setTint: state.setTint }));
const buildBg = (w, h) => (!plateOn() ? null : backdropScene(renderer, { kind: state.backdrop, ty: SHOTS[state.shot].plateTy, aspect: w / h, look: eff(), tune: state.tune, surf: state.surf, tint: state.bgTint, spot: state.spot, overscan: ovs() }).then(polarize));

// Glass refracts what is behind it, so for glass items the backdrop plate is accumulated FIRST and
// set as the scene background: the transmission pass then sees the real backdrop, not empty alpha.
const glassPlate = () => GLASS.has(state.object) && plateOn(); // refraction (the cream jar) needs the plate behind it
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
let thumbDone = false, onFinal = null;
// changing view (dock angles, saved views): the whole scene fades out, the new one builds unseen, then fades in
let fadeT = 0;
function viewChange(go) {
  // the fade is render time, not decoration: the new scene starts building as the old one starts to fade (0.36 s), the
  // screen keeps the old picture until it is gone, and the new one fades in (0.54 s) while samples keep arriving
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  clearTimeout(fadeT); canvas.classList.remove('vin'); canvas.classList.add('vout'); live.holdUntil = performance.now() + (rm ? 0 : 360);
  fadeT = setTimeout(() => rebuild({ obj: true, bg: true, fade: true }), rm ? 0 : 40); // one beat for the fade to start on the compositor
  clearTimeout(live.vsafe); live.vsafe = setTimeout(() => { if (canvas.classList.contains('vout')) { live.fadeIn = false; canvas.classList.remove('vout'); } }, 10000); // never left dark
}
async function rebuild(which) {
  await texturesSettled(); // every map this scene uses is in (a map still loading rendered as blank on the first build)
  const my = ++gen; thumbDone = false; live.viewKey = JSON.stringify(state.view); // the camera this render is built with
  if (live.mode === 'refine' && live.histGeo !== geoKey()) { live.mode = 'final'; display.uniforms.gw.value = 0; setBadge('Rendering'); } // (the badge said Preview until the next refine) // kept frame shows another camera / item: drop it (no ghosting)
  if (live.mode === 'final') { // feedback first: badge + bar paint before the (blocking) scene build. Never after a live change
    // (zoom, pads, sliders): there the accumulator still holds the pre-change render and that frame would flash
    const t = performance.now(); busy.since = busy.since || t; if (!busy.on) { busy.on = true; busy.shownAt = t; }
    $('bar').classList.add('busy'); // a quiet start: the bar only (no badge, no dim)
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    if (my !== gen) return;
  }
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
  if (which.fade) live.fadeIn = true; // a view change: the new scene fades in once it has its first samples
  maskAcc.reset(); if (!which.keepGain) { gainDone = false; display.uniforms.gain.value = 1; } // a light drag keeps the design's white point: no pop on release
  display.uniforms.mode.value = noBackdrop() ? 1 : 0;
  for (const el of [$('scene'), $('surfaceCats'), $('surface'), $('texSizeWrap'), $('colorPads'), $('surfPad').parentElement, $('grain')]) el.style.opacity = noBackdrop() ? 0.35 : 1; // no set without a backdrop (the backdrop row stays live: it undoes None)
  for (const b of $('backdrop').children) b.classList.remove('off'); // spot and plain now work in every scene and angle
  $('spotRow').hidden = state.backdrop !== 'spot';
}

// ---------- slider re-render UX (slider-rerender-ux package): drag = live low-res preview, release = exact render ----------
// Drag: 1 sample / frame at an adaptive low resolution, blended into a full-size history (warm start 0.3), shown under
// a blur that grows as resolution drops, with a slight dim + grey. Release: exact full-res samples at the final value;
// the history fades out (weight 4·(1−p)), blur and tone ease out at a speed set by the measured ms per sample.
const LIVE = { LV: [1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 8], BUDGET: 13, BM: 6, PASSES: 24 }; // BM: the blur floor while live (a touch more)
const live = { mode: 'final', level: 2, cost: 8, cool: 0, blur: 0, target: 0, msPerSample: 6, low: [], last: 0, pending: false };
let histA, histB; const blendMat = new THREE.ShaderMaterial({
  uniforms: { prev: { value: null }, src: { value: null }, n: { value: 1 }, w: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: 'uniform sampler2D prev, src; uniform float n, w; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(prev, vUv), texture2D(src, vUv) / max(n, 1.), w); }',
  depthTest: false, depthWrite: false });
const blendScene = new THREE.Scene(); blendScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blendMat));
function histInit() { const opt = { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false };
  histA?.dispose(); histB?.dispose(); histA = new THREE.WebGLRenderTarget(PW, PH, opt); histB = new THREE.WebGLRenderTarget(PW, PH, opt);
  for (const l of live.low) l?.dispose(); live.low = []; }
function blendInto(srcTex, n, w) { blendMat.uniforms.prev.value = histA.texture; blendMat.uniforms.src.value = srcTex; blendMat.uniforms.n.value = n; blendMat.uniforms.w.value = w;
  renderer.setRenderTarget(histB); renderer.render(blendScene, dCam); renderer.setRenderTarget(null); [histA, histB] = [histB, histA]; display.uniforms.hist.value = histA.texture; }
const geoKey = () => JSON.stringify([state.object, state.shot, state.view, state.pose, state.scene, state.fmt, state.panel, state.paper]); // what moves the item on screen
function liveDrag() { // any Light-section control moved: relight / re-aim in place, preview next frame
  if (!objS?.relight) return false;
  const vk = JSON.stringify([state.view, gyroPose || state.pose]); if (vk !== live.viewKey) { live.viewKey = vk; live.camMove = true; live.camDrag = true; } // geometry moved: no blending with the old picture
  objS.relight(state.tune); objS.setAperture?.(state.aperture); objS.setView?.(state.view); objS.setPose?.(gyroPose || state.pose, !!gyroPose); objS.setFocus?.(state.focus);
  // Light section + camera handle update the scene in place; a connected phone streams its pose live (quick: no reflection recapture per sample)
  const lv = { surf: state.surf, bgTint: state.bgTint, setTint: state.setTint }; applyLive(objS.scene, lv); // Surface + Color pads, in place
  if (bgS?.relight) { bgS.relight(state.tune); applyLive(bgS.scene, { ...lv, setTint: undefined }); bgAcc.reset(); } // and the backdrop plate
  if (live.mode !== 'drag') { objS.setShadowRes?.(1024); bgS?.setShadowRes?.(1024); } // while held: lighter shadows (release rebuilds exact)
  if (live.mode !== 'drag') { // entering drag: fold what is on screen into history
    if (!histA) histInit();
    blendInto(objAcc.acc.texture, objAcc.n || 1, 1); live.mode = 'drag'; live.first = !objAcc.n; live.camDrag = false; if (!live.camMove) live.histGeo = geoKey(); // a light drag: the kept frame is this camera's
  }
  live.pending = true; return true;
}
function dragStep() {
  // a connected phone steering the object: full preview resolution, no blur (the user is watching the object, not a drag)
  const sharp = !!gyroPose, t0 = performance.now(), f = sharp ? 1 : LIVE.LV[live.level], w = Math.max(16, Math.round(PW * f)), h = Math.max(12, Math.round(PH * f)), li = sharp ? 'full' : live.level;
  let low = live.low[li]; if (!low || low.w !== w || low.h !== h) low = live.low[li] = new Accumulator(renderer, w, h);
  low.reset();
  // depth of field in the live preview: 6 lens samples per frame, two opposed triangles, so their average sits dead
  // centre. One sample per frame is always off-centre, which read as the scene rotating as the aperture opened.
  if (objS.lens && state.aperture > 0) for (let k = 0; k < 6; k++) low.add(objS, [k % 2 ? 0.75 : 0.2, k / 6]);
  else low.add(objS);
  if (bgS) { bgAcc.add(bgS); display.uniforms.nBg.value = bgAcc.n; } // backdrop: one live sample per frame (cheap scene), counted in the frame cost
  // light: warm blend; camera or a phone-driven frame: the new view only (no trail)
  blendInto(low.acc.texture, low.n, sharp || live.first || live.camMove ? 1 : 0.3); live.first = false; live.camMove = false; live.stepKey = JSON.stringify(state.view); live.histGeo = geoKey();
  if (sharp && maskAcc) { maskAcc.reset(); const undo = useMask(objS.scene); maskAcc.add(objS); undo(); display.uniforms.nMask.value = 1; } // the design's mask follows the moving phone (else the old screen showed as a pale ghost)
  display.uniforms.nObj.value = 0; display.uniforms.gw.value = 1;
  const ms = performance.now() - t0; live.cost = 0.6 * live.cost + 0.4 * ms;
  if (live.cool > 0) live.cool--;
  else if (live.cost > LIVE.BUDGET && live.level < LIVE.LV.length - 1) { live.level++; live.cool = 4; }
  else if (live.level > 0) { const pred = live.cost * (0.35 + 0.65 * (LIVE.LV[live.level - 1] / f) ** 2); if (pred < 0.65 * LIVE.BUDGET) { live.level--; live.cool = 10; } }
  const onScreenPx = canvas.getBoundingClientRect().width / w;
  live.target = sharp ? 0 : Math.max(LIVE.BM, 0.9 * onScreenPx); if (sharp) live.blur = 0;
}
let settleQ = 0; const settleSoon = () => { clearTimeout(settleQ); settleQ = setTimeout(liveRelease, 300); }; // keys / wheel have no release event
function liveRelease() { // exact render at the final value; history fades as samples arrive
  if (live.mode !== 'drag') return rebuild({ obj: true, bg: true });
  if (objS && (live.pending || live.stepKey !== JSON.stringify(state.view))) { live.pending = false; live.camMove ||= live.stepKey !== JSON.stringify(state.view); dragStep(); } // the history must hold the NEW view, never an older frame (it would flash), even if few live frames ran
  live.mode = 'refine'; live.pending = false; rebuild({ obj: true, bg: true, keepGain: true });
}
function liveTick(dt) { // ease the blur, badge
  const tau = live.target > live.blur ? 90 : Math.min(120, Math.max(20, 3 * live.msPerSample));
  live.blur += (live.target - live.blur) * (1 - Math.exp(-dt / tau));
  // the blur itself is drawn by present() (GPU pass): blur only, no dimmed whites or lifted shadows, no scale-up
  canvas.classList.toggle('live', live.blur >= 0.2);
}

// ---------- progressive loop ----------
const BG_SPP = 48, MASK_SPP = 12;
const busy = { since: 0, on: false, shownAt: 0 };
const setBadge = (t) => { const s = $('pill').querySelector('span'); if (s.textContent !== t) s.textContent = t; if (t !== 'Final') { $('pill').classList.add('on'); } };
// keep object: the zone follows the item (camera handle, angle, item size). Padded for the contact shadow
const KEEP_PAD = 0.02;
function keepZone(s = objS) { // [cx, cy, halfW, halfH] in 0..1 frame coords, or null when off
  if (!(state.lens?.keep && state.lens.dist && s?.itemBox)) return null;
  const [x0, y0, x1, y1] = s.itemBox();
  return [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 + KEEP_PAD, (y1 - y0) / 2 + KEEP_PAD];
}
let booted = false, lastSig = '';
function frame() {
  placeMark();
  // never fade back in while the old picture is still held
  if (live.fadeIn && objAcc.n >= 4 && performance.now() >= (live.holdUntil || 0)) { live.fadeIn = false; canvas.classList.remove('vout'); canvas.classList.add('vin'); clearTimeout(live.vinT); live.vinT = setTimeout(() => canvas.classList.remove('vin'), 600); }
  if (canvas.classList.contains('swap') && objAcc.n >= 3) { canvas.classList.remove('swap'); ghost.classList.remove('residue'); } // the new image fades in over the residue
  if (!booted && objAcc.n >= 8) { booted = true; store.set(BOOT_KEY, '0'); } // reached a real frame: this start was good
  const kz = keepZone(); display.uniforms.keep.value = kz ? 1 : 0; if (kz) display.uniforms.kbox.value.set(...kz);
  const tn = performance.now(), dt = Math.min(100, tn - (live.last || tn)); live.last = tn;
  if (live.mode === 'drag') { if (live.pending && objS) { live.pending = false; dragStep(); } liveTick(dt); setBadge('Preview'); present(); requestAnimationFrame(frame); return; }
  const t0 = performance.now(), target = previewSpp();
  while (performance.now() - t0 < (live.mode === 'refine' ? 8 : 10)) { // refine: time-sliced ~8 ms (package rule) so the UI stays live
    let did = false;
    if (objS && objAcc.n < target) { const ts = performance.now(); objAcc.add(objS); live.msPerSample = 0.8 * live.msPerSample + 0.2 * (performance.now() - ts); did = true; }
    if (bgS && bgAcc.n < BG_SPP) { bgAcc.add(bgS); did = true; }
    if (objS && maskAcc.n < MASK_SPP) { const undo = useMask(objS.scene); maskAcc.add(objS); undo(); did = true; }
    if (!did) break;
  }
  if (!gainDone && objAcc.n >= 24 && maskAcc.n >= MASK_SPP) { // the design's white point, once the preview has settled
    gainDone = true;
    display.uniforms.gain.value = artGain(objAcc.read(), maskAcc.read(), artPeak(state.image));
  }
  if (live.mode === 'refine') { // history fades out by the last of PASSES samples; blur/tone follow the same progress
    // after a camera move the kept preview frame goes as soon as the first exact sample lands (fading it out over the
    // new render read as a burnt-in ghost); the blur covers the early noise and eases out. Light / colour keep the warm fade
    const p = Math.min(1, objAcc.n / LIVE.PASSES); display.uniforms.gw.value = live.camDrag ? (objAcc.n ? 0 : 1) : 4 * (1 - p);
    live.target = p >= 1 ? 0 : LIVE.BM * (1 - p) ** 1.4; setBadge('Refining');
    if (p >= 1 && live.blur < 0.2) { live.mode = 'final'; live.camDrag = false; display.uniforms.gw.value = 0; setBadge('Final'); }
  } else { display.uniforms.gw.value = 0; live.target = 0; }
  // a finished render never keeps a live blur
  liveTick(dt);
  display.uniforms.nObj.value = objAcc.n; display.uniforms.nBg.value = bgAcc.n; display.uniforms.nMask.value = maskAcc.n;
  display.uniforms.seed.value = (objAcc.n % 7) * 0.37; // grain settles with the image
  { const u = display.uniforms, sig = [objAcc.n, bgAcc.n, maskAcc.n, live.blur.toFixed(2), u.gw.value, u.gain.value.toFixed(5), u.keep.value, u.ov.value, u.kbox.value.toArray().join(','), JSON.stringify(state.fx), JSON.stringify(state.lens), PW, PH, matteGen].join('|');
    if (sig !== lastSig && present() !== false) lastSig = sig; } // a settled image is not redrawn 60 times a second
  const p = Math.min(1, objAcc.n / target);
  const pr = $('prog'); if (p < (pr._p ?? 0)) { pr.style.transition = 'none'; pr.style.transform = `scaleX(${p})`; pr.offsetWidth; pr.style.transition = ''; } else pr.style.transform = `scaleX(${p})`; pr._p = p; $('bar').classList.toggle('done', p >= 1); // a new render restarts the bar instantly; a finished one fades out
  // busy state with hysteresis: shows only if a render lasts > 250 ms, then stays >= 400 ms, so nothing blinks
  const now = performance.now(), working = p < 1 && !!objS; // also while the first samples are on their way
  if (working && !busy.since) busy.since = now;
  if (!working) busy.since = 0;
  const show = working ? now - busy.since > 100 : busy.on && now - busy.shownAt < 400; // shows sooner; the fade eases it in
  if (p >= 1 && objAcc.n > 0 && !thumbDone && live.mode !== 'drag') { thumbDone = true; onFinal?.(); }
  if (show !== busy.on) { busy.on = show; if (show) busy.shownAt = now; /* finishing passes (final mode): never dimmed, no badge; the thin bar alone */ $('pill').classList.toggle('on', show && live.mode !== 'final'); $('bar').classList.toggle('busy', show); } // bar, dim and pill move together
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
const nameOf = (k) => (k === 'look' ? { ...LOOKS, ...MODES }[eff()] : NAMES[k]?.()[state[k]]) ?? ''; // the look shows the effective one (Clay)
function readout() {
  for (const el of document.querySelectorAll('[data-val]')) el.textContent = nameOf(el.dataset.val);
  const st = $('status'); if (st) st.innerHTML = ['object', 'look', 'scene', 'shot'].map((k, i) => i ? nameOf(k) : `<b>${nameOf(k)}</b>`).join(' · ');
}
// themed range fill
const paintRange = (r) => { if (r.type !== 'range') return; const p = (r.value - r.min) / (r.max - r.min); r.style.setProperty('--p', p * 100 + '%');
  if (r.id === 't-aperture') { const o = outOf(r), N = apertureF(+r.value); if (o) putOut(o, N ? 'f/' + fstop(N) : 'Off'); return; } // the aperture reads in f-stops
  if (r.classList.contains('bipolar')) { // fill from the centre; readout signed, 0 = none
    r.style.setProperty('--lo', Math.min(p, 0.5) * 100 + '%'); r.style.setProperty('--hi', Math.max(p, 0.5) * 100 + '%');
    const o = outOf(r); if (o) { const s = r.dataset.raw ? Math.round(+r.value) : r.id === 'l-dist' ? Math.round(+r.value / 0.003) : Math.round((p - 0.5) * 200); putOut(o, s > 0 ? '+' + s : String(s)); } return; } // distortion reads +-300 (100 = the old full strength)
  const o = outOf(r); if (o) putOut(o, r.dataset.raw ? String(+(+r.value).toFixed(1)) : +r.max - +r.min > 2 ? Math.round(r.value) : Math.round(p * 100)); };
const outOf = (r) => r.parentElement.querySelector('output:not([data-own]), input.slnum');
const putOut = (o, v) => { if (o.tagName !== 'INPUT') o.textContent = v; else if (document.activeElement !== o) o.value = v; };
document.addEventListener('input', (e) => paintRange(e.target));
// Light section: the numbers beside the sliders are typed fields, on the readout's own scale (0-100, signed -100..+100
// for the centred ones). Enter or leaving applies (clamped) exactly like moving the slider; Esc puts the value back.
for (const o of document.querySelectorAll('details[data-acc="light"] .sl output, details[data-acc="camera"] .sl output, details[data-acc="fx"] .sl output, #poseGroup .sl output')) {
  const r = o.parentElement.querySelector('input[type=range]'), inp = document.createElement('input');
  Object.assign(inp, { type: 'text', inputMode: 'numeric', className: 'slnum', spellcheck: false, autocomplete: 'off' });
  inp.setAttribute('aria-label', (r.getAttribute('aria-label') || 'Value') + ', type a value'); o.replaceWith(inp);
  inp.onchange = () => {
    if (r.id === 't-aperture') { // type an f-number (2.8, f/2.8) or off / 0: the nearest stop
      const t = inp.value.trim().toLowerCase().replace(',', '.').replace(/^f\/?/, ''), n = parseFloat(t);
      r.value = !Number.isFinite(n) || n <= 0 ? (/^off$/.test(t) || n === 0 ? 0 : +r.value) : apertureOf(n);
      r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); paintRange(r); return; }
    const n = parseFloat(inp.value.replace(',', '.')); if (!Number.isFinite(n)) return paintRange(r);
    const span = +r.max - +r.min, cl = (v, a, b) => Math.min(b, Math.max(a, v));
    r.value = r.dataset.raw ? cl(n, +r.min, +r.max) : r.id === 'l-dist' ? cl(n * 0.003, +r.min, +r.max) : r.classList.contains('bipolar') ? +r.min + (cl(n, -100, 100) / 200 + 0.5) * span : span > 2 ? cl(n, +r.min, +r.max) : +r.min + cl(n, 0, 100) / 100 * span;
    r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); paintRange(r);
  };
  inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); else if (e.key === 'Escape') { inp.blur(); paintRange(r); } };
  inp.onblur = () => paintRange(r); // shows the applied (clamped, stepped) value
}
// bipolar sliders: double-click snaps back to none (the centre)
for (const r of document.querySelectorAll('input.bipolar')) r.addEventListener('dblclick', () => { r.value = (+r.min + +r.max) / 2; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
requestAnimationFrame(() => { readout(); for (const r of document.querySelectorAll('input[type=range]')) paintRange(r); });
const asTool = (b, k) => { b.className = 'tool'; b.innerHTML = `<svg viewBox="0 0 24 24">${ICON[k]}</svg>`; };
const asSwatch = (b, k) => { if (k.startsWith('tex_') && PHOTO[k]) b.style.background = `center/cover url(${texURL(PHOTO[k], 'thumb')})`; else b.style.background = SWATCH[k]; };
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
function syncRail() { if (!OBJECT_GROUPS.main.includes(state.object)) railOpen(true); $('glassRow').hidden = !['phone', 'duo', 'panel'].includes(state.object); syncArtHint(); for (const b of document.querySelectorAll('.objgroup .tool')) b.setAttribute('aria-pressed', String(b.dataset.key === state.object)); }
const railOpen = (v) => { $('railMore').hidden = !v; $('railMoreBtn').setAttribute('aria-expanded', String(v)); };
$('railMoreBtn').onclick = () => railOpen($('railMore').hidden);
if (!OBJECT_GROUPS.main.includes(state.object)) railOpen(true); // a restored beta item must be visible
for (const b of document.querySelectorAll('.objgroup .tool')) if (OBJECTS[b.dataset.key] && !ACTIVE_OBJECTS.has(b.dataset.key)) { b.classList.add('locked'); b.disabled = true; b.dataset.tip = b.dataset.tip + ' — coming later'; }
group('shots', Object.fromEntries(Object.entries(SHOTS).map(([k, v]) => [k, v.label])), 'shot', asTool, () => { state.view = camHome(); syncCam(); rebuild({ obj: true, bg: true }); }); // each angle preset starts untouched
// the finish defines everything; your adjustments are OFFSETS from it and carry over when you switch finish
const ADJ = { turn: [-180, 180], height: [5, 88], hard: [0, 1], fill: [0, 1] };
let prevLook = eff();
function retune(k) { // carry your adjustments (offsets) from the previous effective look to the new one
  const was = finishDefaults(prevLook), now = finishDefaults(k), t = { ...now };
  for (const [key, [lo, hi]] of Object.entries(ADJ)) t[key] = Math.min(hi, Math.max(lo, now[key] + (state.tune[key] - was[key])));
  prevLook = k; state.tune = t; syncAdjust(); rebuild({ obj: true, bg: true }); syncMode(); readout();
}
const asFinish = (b, k) => { asSwatch(b, k); if (!PRIMARY_FINISHES.includes(k)) b.dataset.more = '1'; };
const moreOpen = (v) => { $('look').classList.toggle('all', v); const m = $('lookMore'); m.setAttribute('aria-expanded', String(v)); m.querySelector('span').textContent = v ? 'Show less' : 'Show more'; };
$('lookMore').onclick = () => moreOpen(!$('look').classList.contains('all'));
group('look', LOOKS, 'look', asFinish, (k) => { // Clay is just a finish now (it also turns the design into an emboss)
  state.mode = k === 'clay' ? 'clay' : 'standard';
  retune(eff());
});
function syncMode() { if (!PRIMARY_FINISHES.includes(state.look)) moreOpen(true); } // a chosen finish is never hidden
group('scene', SCENES, 'scene', asSceneTile, () => rebuild({ obj: true, bg: true }));
// surfaces: category tabs + large lit thumbnails (tex/photo/*_lit.jpg, pipeline/thumbs.py) so relief is readable
const SURF_CATS = { studio: ['Studio', (k) => !PHOTO[k] || PHOTO[k].cat === 'studio'], material: ['Material', (k) => !!PHOTO[k] && PHOTO[k].cat !== 'studio'] }; // your own textures sit where you added them // sculpted studio sets vs real materials (wood, textile, leather, metal)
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
    const img = PHOTO[k] ? `center/cover url(${texURL(PHOTO[k], 'lit')})` : k === 'plastic' ? SWATCH[k] : `center/cover url(tex/relief/${k}_lit.jpg)`;
    b.innerHTML = `<span class="img" style="background:${img}"></span><span class="nm">${label}</span>`;
    b.onclick = () => { if (state.surface === k) return; state.surface = k; for (const x of grid.children) if (x.dataset.key) x.setAttribute('aria-pressed', String(x === b)); readout(); syncUtex(); requestAnimationFrame(() => setTimeout(() => { syncWear(); rebuild({ obj: true }); })); };
    grid.appendChild(b);
  }
  { // + : your own texture from a photo, into this category (its own window)
    const a = document.createElement('button'); a.type = 'button'; a.className = 'tile add'; a.dataset.tip = 'Add texture'; a.setAttribute('aria-label', `Add a ${surfCat} texture from a photo`); a.setAttribute('aria-haspopup', 'dialog');
    a.innerHTML = '<span class="img"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg></span>';
    a.onclick = () => utexOpen(surfCat); grid.appendChild(a);
  }
  syncUtex();
}
// ---------- your own textures: a photo -> a surface, made on this Mac (pipeline/texture_import.py) ----------
// the + at the end of Studio or Material opens a window; the texture lands in that category and stays (Textures folder)
const UTEX_CM = { stone: 60, wood: 25, fabric: 25, weave: 12, leather: 35, paper: 40, plastic: 35, metal: 40, brushed: 40, fur: 20 };
const utex = { file: null, busy: false, cat: 'material', url: '', done: false };
const utexSay = (t, err) => { const el = $('utexSay'); el.textContent = t; el.classList.toggle('err', !!err); };
function utexShow(bg, label, result) { const d = $('utexDrop'); d.style.backgroundImage = bg ? `url("${bg}")` : ''; d.classList.toggle('has', !!bg); d.classList.toggle('result', !!result); $('utexPick').lastChild.textContent = label; }
const utexHint = () => (utex.cat === 'studio' ? 'Its shapes become a 3D studio surface in the Set colour. Soft, even light works best.' : (WEB ? 'Shoot straight on, in soft even light. The photo stays in this browser.' : 'Shoot straight on, in soft even light. The photo stays on this Mac.'));
function utexReset() {
  if (utex.url) URL.revokeObjectURL(utex.url); Object.assign(utex, { file: null, url: '', done: false });
  $('utexFile').value = ''; $('utexName').value = ''; $('utexMake').textContent = utex.cat === 'studio' ? 'Make surface' : 'Make texture'; $('utexMake').disabled = true;
  utexShow('', 'Choose or drop a photo'); utexSay(utexHint());
}
function utexOpen(cat) {
  utex.cat = cat; $('utexTitle').textContent = cat === 'studio' ? 'Add studio surface' : 'Add material texture';
  $('utexSize').closest('.utpair').hidden = cat === 'studio'; $('utexScaleRow').hidden = cat !== 'studio'; // a Studio surface is shape only: no material; you pick its scale
  if (!utex.busy) utexReset(); $('utexSize').placeholder = UTEX_CM[$('utexType').value]; $('utexDlg').showModal();
}
function syncUtex() { $('utexLinks').hidden = !PHOTO[state.surface]?.user; }
function utexPick(f) {
  if (!f || utex.busy) return; if (utex.url) URL.revokeObjectURL(utex.url);
  utex.file = f; utex.done = false; utex.url = URL.createObjectURL(f); $('utexMake').textContent = utex.cat === 'studio' ? 'Make surface' : 'Make texture'; $('utexMake').disabled = false;
  const img = new Image(); img.onload = () => utexShow(utex.url, f.name); img.onerror = () => utexShow('', f.name); img.src = utex.url; // HEIC: no browser preview, the name only
  if (!$('utexName').value) $('utexName').value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 40);
  utexSay(utex.cat === 'studio' ? 'Ready: Make surface turns its shapes into 3D.' : 'Pick the material, then Make texture.');
}
$('utexFile').onchange = (e) => utexPick(e.target.files[0]);
{ const d = $('utexDrop');
  d.ondragover = (e) => { e.preventDefault(); e.stopPropagation(); d.classList.add('over'); };
  d.ondragleave = () => d.classList.remove('over');
  d.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); d.classList.remove('over'); utexPick(e.dataTransfer.files[0]); }; }
$('utexType').onchange = () => { $('utexSize').placeholder = UTEX_CM[$('utexType').value]; };
// Scale (Studio surfaces): cm per repeat at Big Texture size; double-click the knob for the default 30
{ const sc = $('utexScale'), show = () => { $('utexScaleOut').textContent = sc.value + ' cm'; paintRange(sc); };
  sc.oninput = show; sc.addEventListener('dblclick', () => { sc.value = 30; show(); }); show(); }
$('utexInv').onclick = () => { const b = $('utexInv'); b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); };
$('utexDlg').addEventListener('cancel', (e) => { if (utex.busy) e.preventDefault(); }); // Esc waits for a texture being made
$('utexMake').onclick = async () => {
  if (utex.done) return $('utexDlg').close();
  if (!utex.file || utex.busy) return;
  utex.busy = true; const b = $('utexMake'); b.disabled = true; b.textContent = 'Making…'; utexSay(utex.cat === 'studio' ? 'Evening the light, joining the edges, sculpting the relief… about 10 seconds.' : 'Evening the light, joining the edges, building depth… about 10 seconds.');
  const q = new URLSearchParams({ name: $('utexName').value, type: $('utexType').value, size: utex.cat === 'studio' ? $('utexScale').value : $('utexSize').value, cat: utex.cat, invert: $('utexInv').getAttribute('aria-pressed') === 'true' ? '1' : '0', ext: (utex.file.name.match(/\.(\w{1,5})$/) || [, 'img'])[1] });
  try {
    let r;
    if (WEB) { // no Python on the web: the same steps, ported (texture-import.js), in a worker; kept in this browser
      r = await new Promise((res) => { const wk = new Worker(new URL('texture-import.js', import.meta.url), { type: 'module' });
        wk.onmessage = (e) => { wk.terminate(); res(e.data); }; wk.onerror = (e) => { wk.terminate(); res({ ok: false, error: e.message || 'This photo could not be processed.' }); };
        wk.postMessage({ blob: utex.file, o: Object.fromEntries([...q].map(([k, v]) => [k, k === 'invert' ? v === '1' : k === 'size' ? +v || null : v])) }); });
      if (r.ok) { await saveTexture(r.entry, r.files); r.entry = withUrls({ entry: r.entry, files: r.files }); }
    } else r = await (await fetch('/texture/import?' + q, { method: 'POST', body: utex.file })).json();
    if (!r.ok) throw new Error(r.error || 'This photo could not be processed.');
    addTexture(r.entry); state.surface = r.entry.id; surfCat = catOf(r.entry.id);
    buildSurfaces(); readout(); syncWear(); rebuild({ obj: true });
    utexShow(texURL(r.entry, 'lit'), 'Tiled 2 × 2', true); utex.done = true; b.textContent = 'Done';
    utexSay(`Added “${r.entry.label}” to ${surfCat === 'studio' ? 'Studio' : 'Material'} · ${r.note}`);
  } catch (e) { utexSay(e.message === 'Failed to fetch' ? 'The studio could not be reached.' : e.message, true); b.textContent = utex.cat === 'studio' ? 'Make surface' : 'Make texture'; }
  utex.busy = false; b.disabled = false;
};
$('utexRemove').onclick = async () => {
  const t = PHOTO[state.surface]; if (!t?.user) return;
  if (!confirm(WEB ? `Remove “${t.label}” from the studio?\nIt is deleted from this browser and can’t be brought back.` : `Remove “${t.label}” from the studio?\nIts files move to Textures/removed, so you can get them back.`)) return;
  if (WEB) { await deleteTexture(t.id).catch(() => {}); for (const u of Object.values(t.urls || {})) URL.revokeObjectURL(u); }
  else { const r = await fetch('/texture/remove?' + new URLSearchParams({ id: t.id }), { method: 'POST' }).then((x) => x.json()).catch(() => ({})); if (!r.ok) return; }
  dropTexture(t.id); state.surface = BASE_STATE.surface; buildSurfaces(); readout(); syncWear(); rebuild({ obj: true });
};
buildSurfaces();
group('backdrop', BACKDROPS, 'backdrop', asBackdrop, () => rebuild({ obj: true, bg: true })); // "None" also drops the block
let fmtQ = 0;
group('fmt', FORMATS, 'fmt', asChip, () => { // the frame slides first (CSS, main thread free); the new size renders after it settles
  if (objS && canvas.width) holdResidue();
  fitFrame(); sizeLabels(); clearTimeout(fmtQ);
  fmtQ = setTimeout(() => { sizeAll(); rebuild({ obj: true, bg: true }); }, 400);
});
// texture size: three steps, a fine grid (small tiles), medium, one large tile. Three buttons like Detail's grain styles;
// they drive the (hidden) range the looks and resets still read and write
const TEX_STEPS = ['small', 'medium', 'big'], TEX_NAMES = { small: 'Small', medium: 'Medium', big: 'Big' };
const TEX_ICON = { small: '<rect x="5" y="5" width="3.5" height="3.5" rx=".6"/><rect x="10.25" y="5" width="3.5" height="3.5" rx=".6"/><rect x="15.5" y="5" width="3.5" height="3.5" rx=".6"/><rect x="5" y="10.25" width="3.5" height="3.5" rx=".6"/><rect x="10.25" y="10.25" width="3.5" height="3.5" rx=".6"/><rect x="15.5" y="10.25" width="3.5" height="3.5" rx=".6"/><rect x="5" y="15.5" width="3.5" height="3.5" rx=".6"/><rect x="10.25" y="15.5" width="3.5" height="3.5" rx=".6"/><rect x="15.5" y="15.5" width="3.5" height="3.5" rx=".6"/>',
  medium: '<rect x="5" y="5" width="6" height="6" rx="1"/><rect x="13" y="5" width="6" height="6" rx="1"/><rect x="5" y="13" width="6" height="6" rx="1"/><rect x="13" y="13" width="6" height="6" rx="1"/>', big: '<rect x="5" y="5" width="14" height="14" rx="1.5"/>' };
function syncTexSize() { const el = $('texSize'), k = TEX_STEPS[+el.value] || state.texSize; el.setAttribute('aria-valuetext', TEX_NAMES[k]);
  for (const b of $('texSizeWrap').children) b.setAttribute('aria-pressed', String(b.dataset.k === k)); }
{ const el = $('texSize'), wrap = $('texSizeWrap');
  for (const k of TEX_STEPS) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip ic'; b.dataset.k = k; b.dataset.tip = 'Texture size: ' + TEX_NAMES[k]; b.setAttribute('aria-label', 'Texture size: ' + TEX_NAMES[k]);
    b.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${TEX_ICON[k]}</svg>`;
    b.onclick = () => { if (state.texSize === k) return; el.value = TEX_STEPS.indexOf(k); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    wrap.appendChild(b); }
  el.value = TEX_STEPS.indexOf(state.texSize); syncTexSize();
  el.oninput = () => { state.texSize = TEX_STEPS[+el.value]; syncTexSize(); };
  el.onchange = () => rebuild({ obj: true }); }
group('quality', { s: 'S', m: 'M', l: 'L' }, 'quality', asChip, () => {});
function sizeLabels() { requestAnimationFrame(drawMarks); // ruler numbers follow the export size // each size shows the pixels it will export in the current format
  for (const b of $('quality').children) { const k = b.dataset.key, [w, h] = SIZES[state.fmt][k];
    b.innerHTML = `<b>${k.toUpperCase()}</b><span>${w}×${h}</span>`; b.setAttribute('aria-label', `${{ s: 'Small', m: 'Medium', l: 'Large' }[k]}, ${w} by ${h} pixels`); }
}
sizeLabels();
const LENSES = { 18: '18', 24: '24', 35: '35', 50: '50', 85: '85', 135: '135', 200: '200' };
group('lensMm', LENSES, 'focal', (b, k) => { b.className = 'chip'; b.textContent = k; b.dataset.tip = k + ' mm'; b.setAttribute('aria-label', k + ' millimetre lens'); }, () => { lensLabel(); rebuild({ obj: true, bg: true }); });
const fstop = (N) => (N === 1 ? '1.0' : String(N)); // lens-style: f/1.0, not f/1
function lensLabel() { const N = apertureF(state.aperture); $('lensName').textContent = (state.focal || '50') + ' mm' + (N ? ' · f/' + fstop(N) : ''); $('t-aperture').setAttribute('aria-valuetext', N ? 'f/' + fstop(N) : 'Off'); }
group('glass', { off: 'No glass', glossy: 'Glossy glass', matte: 'Matte glass' }, 'glass', asIconChip('g_'), () => rebuild({ obj: true }));
// backdrop colours: background (walls, floor, plate) and set (the piece the item stands on)
$('tintReset').innerHTML = svgOf('reset');
$('tintReset').onclick = () => { for (const k of ['bgTint', 'setTint']) state[k] = '#ffffff'; syncColor(); rebuild({ obj: true, bg: true }); };

// ---------- Adjust drawer: fine control over the finish's light + plastic texture ----------
const SLIDERS = { hard: [0, 1, 0.01], fill: [0, 1, 0.01], turn: [-180, 180, 1], height: [5, 88, 1] }; // all the way round the subject; from grazing to overhead
for (const [k, [min, max, step]] of Object.entries(SLIDERS)) {
  const el = $('t-' + k); Object.assign(el, { min, max, step });
  el.oninput = () => { state.tune[k] = +el.value; };
  el.onchange = () => rebuild({ obj: true, bg: true }); // rebuild on release, not on every pixel
}
// ---------- surface detail: a grain style + a dot pad (left-right = grain, bottom-top = gloss), like the Light pads.
// These drive the SURFACE only (state.surf); the item keeps its finish exactly as defined.
const STYLES = { none: 'Smooth', vdi: 'Fine', coarse: 'Coarse' };
const grainEl = $('grain');
for (const [k, label] of Object.entries(STYLES)) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip ic'; b.innerHTML = svgOf('gr_' + k); b.dataset.tip = label; b.setAttribute('aria-label', label); b.dataset.k = k;
  b.onclick = () => { if (state.surf.style === k) return; state.surf.style = k; if (k !== 'none' && !(state.surf.grain > 0)) state.surf.grain = 0.4; syncSurf(); liveDrag(); liveRelease(); };
  grainEl.appendChild(b);
}
const SPAD = $('surfPad'), cl01 = (n) => Math.min(1, Math.max(0, n));
function syncSurf() {
  const s = state.surf, span = PAD.hi - PAD.lo, d = SPAD.firstElementChild, flat = s.style === 'none';
  d.style.left = PAD.lo + (flat ? 0 : s.grain) * span + 'px'; d.style.top = PAD.lo + (1 - s.gloss) * span + 'px';
  for (const b of grainEl.children) b.setAttribute('aria-pressed', String(b.dataset.k === s.style));
  for (const k of ['grain', 'gloss']) { const i = document.querySelector(`[data-sin="${k}"]`); if (document.activeElement !== i) i.value = Math.round((k === 'grain' && flat ? 0 : s[k]) * 100); }
  SPAD.setAttribute('aria-valuetext', `Grain ${Math.round((flat ? 0 : s.grain) * 100)}%, gloss ${Math.round(s.gloss * 100)}%`);
}
{ const set = (g, gl, now) => { const s = state.surf; s.grain = cl01(g); s.gloss = cl01(gl); if (s.style === 'none' && s.grain > 0.02) s.style = 'vdi'; syncSurf(); now ? (liveDrag(), liveRelease()) : liveDrag(); };
  const at = (e) => { const r = SPAD.getBoundingClientRect(), span = PAD.hi - PAD.lo; return [(e.clientX - r.left - PAD.lo) / span, 1 - (e.clientY - r.top - PAD.lo) / span]; };
  const cap = (fn, id) => { try { SPAD[fn](id); } catch {} };
  SPAD.onpointerdown = (e) => { if (e.button > 0) return; e.preventDefault(); document.activeElement?.blur?.(); SPAD.focus({ preventScroll: true, focusVisible: false }); lockDrag(true); cap('setPointerCapture', e.pointerId); set(...at(e), false); };
  SPAD.onpointermove = (e) => { if (SPAD.hasPointerCapture(e.pointerId)) set(...at(e), false); };
  SPAD.onpointerup = (e) => { if (SPAD.hasPointerCapture(e.pointerId)) cap('releasePointerCapture', e.pointerId); };
  SPAD.onlostpointercapture = () => { lockDrag(false); liveRelease(); };
  SPAD.ondblclick = () => { Object.assign(state.surf, SURF_DEFAULT); syncSurf(); liveDrag(); liveRelease(); };
  SPAD.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault();
    const m = e.shiftKey ? 0.1 : 0.02, s = state.surf; set((s.style === 'none' ? 0 : s.grain) + d[0] * m, s.gloss + d[1] * m, false); settleSoon(); };
  for (const k of ['grain', 'gloss']) { const i = document.querySelector(`[data-sin="${k}"]`);
    i.onchange = () => { if (i.value === '') return syncSurf(); const v = cl01(+i.value / 100); set(k === 'grain' ? v : (state.surf.style === 'none' ? 0 : state.surf.grain), k === 'gloss' ? v : state.surf.gloss, true); };
    i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); }; }
}
// lens character (Lightroom / Capture One style): film grain, vignette, chromatic aberration, distortion
state.lens = { ...LENS0, ...state.lens }; // a restored save wins
{ const k = $('l-keep'); k.checked = !!state.lens.keep; k.onchange = () => { state.lens.keep = k.checked; }; }
function syncKeep() { $('keepRow')?.classList.toggle('idle', !+state.lens.dist); } // Exclude object only acts on distortion
const LENS = { grainK: [0, 2, 0.05], gsize: [0, 1, 0.01], grough: [0, 1, 0.05], vig: [-1, 1, 0.05], ca: [0, 1, 0.05], dist: [-0.9, 0.9, 0.01] }; // distortion: three times the old +-0.3 (reads +-300)
for (const [k, [min, max, step]] of Object.entries(LENS)) {
  const el = $('l-' + k); Object.assign(el, { min, max, step, value: state.lens[k] }); display.uniforms[k].value = state.lens[k];
  el.oninput = () => { state.lens[k] = +el.value; display.uniforms[k].value = +el.value; if (k === 'dist') syncKeep(); }; // a display-only change: no re-render
  if (k === 'dist') el.onchange = () => { const v = ovs(); if (v !== display.uniforms.ov.value) { display.uniforms.ov.value = v; rebuild({ obj: true, bg: true }); } }; // overscan follows the distortion
}
{ const el = $('l-ir'); el.value = state.lens.ir || 0; display.uniforms.ir.value = state.lens.ir || 0; // infrared: a display-side mix, instant (no re-render)
  el.oninput = () => { state.lens.ir = +el.value; display.uniforms.ir.value = +el.value; }; }
{ const el = $('l-pol'); el.value = state.lens.pol || 0; // polarizer: live on the preview while held, exact on release
  el.oninput = () => { if (+el.value === (state.lens.pol || 0)) return; state.lens.pol = +el.value; polarize(objS); polarize(bgS); liveDrag(); };
  el.onchange = () => liveRelease(); }
{ const el = $('spotSize'); Object.assign(el, { min: 0.4, max: 2.5, step: 0.05, value: state.spot });
  el.oninput = () => { state.spot = +el.value; }; el.onchange = () => rebuild({ obj: true, bg: true }); }
{ const el = $('sceneSize'); el.value = state.sceneSize; el.oninput = () => { state.sceneSize = +el.value; }; el.onchange = () => rebuild({ obj: true, bg: true }); }
const apEl = $('t-aperture'); apEl.value = state.aperture; lensLabel(); syncKeep();
// focus picker (Camera > Depth of field): the crosshair arms a one-shot pick; a click in the render traces the camera's ray
// into the scene and the lens focuses exactly there (depth of field switches on at f/2.8 if it was off). X: back to the object.
let picking = false;
// the placed focus marker belongs to the Camera section: it shows only while that section is open, and only until
// another tool is taken (rotation, move, loupe); opening Camera, the picker or placing a point brings it back
const camSec = document.querySelector('details[data-acc="camera"]'); let markOn = true;
function syncFocus() { $('focusVal').textContent = state.focus ? 'Point' : 'Object'; $('focusClear').hidden = !state.focus; $('focusPick').setAttribute('aria-pressed', String(picking)); canvas.classList.toggle('picktool', picking); if (typeof placeMark === 'function') placeMark(); }
$('focusPick').onclick = () => { picking = !picking; markOn = true; syncFocus(); };
camSec?.addEventListener('toggle', () => { markOn = camSec.open; if (!camSec.open) picking = false; syncFocus(); });
document.addEventListener('tool', () => { markOn = false; picking = false; syncFocus(); });
$('focusClear').onclick = () => { state.focus = null; syncFocus(); liveDrag(); liveRelease(); };
// the crosshair is picked up from the panel and placed on the image: it is the cursor until placed (click to arm, or
// drag it straight out of the panel), then it stays ON the image as the focus point -- drag it to move it, drag it off
// the image (or press the panel's X) to give focus back to the object
{ const pc = (w) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' fill='none' stroke-linecap='round'><g stroke='rgba(0,0,0,.55)' stroke-width='3.5'><circle cx='14' cy='14' r='7.5'/><path d='M14 3v5M14 20v5M3 14h5M20 14h5'/></g><g stroke='#fff' stroke-width='${w}'><circle cx='14' cy='14' r='7.5'/><circle cx='14' cy='14' r='1.3'/><path d='M14 3v5M14 20v5M3 14h5M20 14h5'/></g></svg>`)}") 14 14`;
  document.documentElement.style.setProperty('--pickcursor', pc(1.5) + ', crosshair'); }
function placeFocus(cx, cy) { // drop the crosshair at a screen point: on the image it becomes the focus point, off it nothing changes
  const r = canvas.getBoundingClientRect(); picking = false; markOn = true;
  if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom && objS?.pick) { const p = objS.pick((cx - r.left) / r.width, (cy - r.top) / r.height);
    if (p) { state.focus = p; if (!(state.aperture > 0)) { state.aperture = 0.76; apEl.value = 0.76; paintRange(apEl); lensLabel(); } liveDrag(); liveRelease(); } }
  syncFocus();
}
canvas.addEventListener('pointerdown', (e) => { if (!picking || e.button > 0) return; e.stopImmediatePropagation(); e.preventDefault(); placeFocus(e.clientX, e.clientY); }, true); // capture: ahead of the camera tools
{ const b = $('focusPick'); let down = null, dragged = false; // drag straight out of the panel onto the image
  b.addEventListener('pointerdown', (e) => { if (e.button > 0) return; down = [e.clientX, e.clientY]; dragged = false; b.setPointerCapture(e.pointerId); });
  b.addEventListener('pointermove', (e) => { if (!down) return; if (!dragged && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) { dragged = true; document.body.classList.add('focusdrag'); } });
  b.addEventListener('pointerup', (e) => { if (!down) return; down = null; document.body.classList.remove('focusdrag'); if (dragged) { placeFocus(e.clientX, e.clientY); b.dataset.noclick = '1'; } });
  b.addEventListener('click', (e) => { if (b.dataset.noclick) { delete b.dataset.noclick; e.stopImmediatePropagation(); } }, true); }
const fmark = $('focusMark');
function placeMark() { // keep the placed crosshair on its point as the camera, format or zoom changes
  if (!state.focus || !markOn || !camSec?.open) { fmark.hidden = true; return; }
  if (!objS?.project || document.body.classList.contains('focusdrag')) return;
  const [u, v, front] = objS.project(state.focus), f = document.querySelector('.frame'), W = f.clientWidth, H = f.clientHeight, d = devicePixelRatio || 1;
  const show = front && u >= 0 && u <= 1 && v >= 0 && v <= 1; fmark.hidden = !show;
  if (show) fmark.style.transform = `translate(${Math.round((u * W - 14) * d) / d}px, ${Math.round((v * H - 14) * d) / d}px)`;
}
{ let drag = false; // move the placed crosshair: drag it; off the image = back to the object
  fmark.addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); e.stopPropagation(); drag = true; fmark.setPointerCapture(e.pointerId); document.body.classList.add('focusdrag'); });
  fmark.addEventListener('pointermove', (e) => { if (!drag) return; const f = document.querySelector('.frame').getBoundingClientRect(); fmark.style.transform = `translate(${Math.round(e.clientX - f.left - 14)}px, ${Math.round(e.clientY - f.top - 14)}px)`; });
  fmark.addEventListener('pointerup', (e) => { if (!drag) return; drag = false; document.body.classList.remove('focusdrag');
    const r = canvas.getBoundingClientRect(), inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (inside) placeFocus(e.clientX, e.clientY); else { state.focus = null; syncFocus(); liveDrag(); liveRelease(); } placeMark(); });
  fmark.addEventListener('keydown', (e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); state.focus = null; syncFocus(); liveDrag(); liveRelease(); } }); }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picking) { picking = false; syncFocus(); } });
syncFocus();
display.uniforms.ov.value = ovs();
$('w-amount').value = state.debris.amount;
apEl.oninput = () => { if (+apEl.value === state.aperture) return; state.aperture = +apEl.value; lensLabel(); liveDrag(); }; // panel refreshes also fire 'input': only a real change is a drag (else the preview sticks, blurred)
apEl.onchange = () => liveRelease();
// item pose (Object section): tilt on the item's own X / Y / Z axes (±45°) and elevation off the surface (cm); live
// while held (the scene poses the item in place, no rebuild), exact on release
const POSE_KEYS = ['x', 'y', 'z', 'elev'];
function syncPose() { for (const k of POSE_KEYS) { const r = $('pose-' + k); r.value = state.pose[k] || 0; paintRange(r); } }
for (const k of POSE_KEYS) { const r = $('pose-' + k);
  r.addEventListener('input', () => { const v = +r.value; if (v === (state.pose[k] || 0)) return; state.pose = { ...state.pose, [k]: v }; liveDrag(); }); // panel refreshes also fire 'input': only a real change drags
  r.addEventListener('change', () => liveRelease()); } // release rebuilds the scene: a posed item no longer presses into a relief
syncPose();
// accordions remember open / closed per viewer (a convenience: the page works the same without storage)
// ONE section open at a time: opening one closes the others, and once it has expanded the panel scrolls so the whole
// section is in view (or its top, if it is taller than the panel). The UI checklist opens all at once (body.accAll).
const accBox = document.querySelector('aside .scroll'), accs = [...document.querySelectorAll('details.acc')], solo = (d) => d.dataset.acc !== 'looks'; // Looks may stay open beside one other
const revealAcc = (d) => { // keep the section in view while it expands (it grows over its height animation), then stop
  // the contents are laid out at full size as soon as it opens (only revealed over the animation): aim for where the
  // section WILL end, not its height mid-animation
  const fit = () => { const c = accBox.getBoundingClientRect(), r = d.getBoundingClientRect(), pad = 8;
    let end = r.bottom; for (const k of d.children) if (k.tagName !== 'SUMMARY' && !k.hidden) end = Math.max(end, k.getBoundingClientRect().bottom + 16);
    let dy = 0; if (r.top < c.top + pad) dy = r.top - c.top - pad; else if (end > c.bottom - pad) dy = Math.min(end - c.bottom + pad, r.top - c.top - pad);
    if (Math.abs(dy) > 1) accBox.scrollTop += dy; };
  const ro = new ResizeObserver(fit); ro.observe(d); setTimeout(fit, 60); setTimeout(() => { fit(); ro.disconnect(); }, 2000); // follows the 0.3 s animation, with slack for slow machines
};
for (const d of accs) d.open = false; // the studio always opens with every panel on the right closed
for (const d of accs) {
  d.addEventListener('toggle', () => {
    if (d.open && !document.body.classList.contains('accAll')) { if (solo(d)) for (const o of accs) if (o !== d && o.open && solo(o)) o.open = false; revealAcc(d); }
    try { localStorage.setItem('acc:' + d.dataset.acc, d.open ? '1' : '0'); } catch {} });
}
// two 2-axis pads, same design: Light = angle (x) x height (y, top = high); Quality = hard (x) x fill (y, top = more).
// Each drives hidden ranges with the original sliders' min / max / step, so every value they could reach is reachable.
// The pad is 60 px with a 1 px border, so the dot lives in the 58 px inner box: its centre travels 8..50 there (9..51
// of the outer pad), symmetric, never touching the outline; the ends of travel are the ranges' ends.
const PAD = { lo: 6.5, border: 0, get hi() { const w = Math.max(...[...document.querySelectorAll('.pad')].map((p) => p.clientWidth)); return PAD.lo + 6 * Math.floor((w - 12) / 6); } }; // travel ends on the outer grid dots (whole-pixel steps); measured on whichever pad is open (a collapsed one is 0 px)
const PADS = [
  { el: $('lightPad'), x: 'turn', y: 'height', fmt: (k, v) => Math.round(v) + '°', toIn: (v) => Math.round(v), fromIn: (n) => n },
  // the light's quality reads as SOFTNESS (the field shows 100 - hardness, right = softer); the finish still stores hardness
  { el: $('softPad'), x: 'hard', y: 'fill', flipX: true, fmt: (k, v) => Math.round((k === 'hard' ? 1 - v : v) * 100) + '%', toIn: (v, k) => Math.round((k === 'hard' ? 1 - v : v) * 100), fromIn: (n, k) => (k === 'hard' ? 1 - n / 100 : n / 100) },
];
const rng = (k) => $('t-' + k), frac = (k) => { const r = rng(k); return (r.value - r.min) / (r.max - r.min); };
function padSet(P, fx, fy, commit) { // fx 0..1 left->right, fy 0..1 top->bottom (top = the range's max)
  const rx = rng(P.x), ry = rng(P.y); fx = Math.min(1, Math.max(0, fx)); fy = Math.min(1, Math.max(0, fy));
  rx.value = +rx.min + (P.flipX ? 1 - fx : fx) * (rx.max - rx.min); ry.value = +ry.max - fy * (ry.max - ry.min);
  state.tune[P.x] = +rx.value; state.tune[P.y] = +ry.value; drawPads();
  if (commit) liveRelease(); else liveDrag(); // drag: live relit preview; release: exact render
}
// 7 x 7 dot grid, accent blue, on EVERY XY pad, each drawn at its own pixel size so every 1 px dot sits on a whole pixel.
// Redrawn when a pad appears or resizes (a pad in a collapsed section is 0 px wide and gets its grid when it opens).
function padGrid(el) {
  if (!el) { for (const p of document.querySelectorAll('.pad')) padGrid(p); return; }
  const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
  const sx = Math.floor((w - 12) / 6), sy = Math.floor((h - 12) / 6), c = [], key = w + 'x' + h; if (el.dataset.grid === key) return; el.dataset.grid = key;
  for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) c.push(`<circle cx="${PAD.lo + i * sx}" cy="${PAD.lo + j * sy}" r="0.5"/>`); // centred on half pixels: crisp
  el.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}' fill='${getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()}'>${c.join('')}</svg>`)}")`;
}
{ const ro = new ResizeObserver((es) => { for (const e of es) padGrid(e.target); }); for (const p of document.querySelectorAll('.pad')) ro.observe(p); }
new ResizeObserver(() => { padGrid(); drawPads(); syncColor?.(); }).observe($('lightPad'));
function drawPads() { // the labelled fields under each pad ARE the readout: always filled, typed values apply on Enter
  for (const P of PADS) {
    const d = P.el.firstElementChild; d.style.left = PAD.lo + (P.flipX ? 1 - frac(P.x) : frac(P.x)) * (PAD.hi - PAD.lo) + 'px'; d.style.top = PAD.lo + (1 - frac(P.y)) * (PAD.hi - PAD.lo) + 'px';
    const txt = [];
    for (const k of [P.x, P.y]) {
      const inp = document.querySelector(`[data-in="${k}"]`); if (document.activeElement !== inp) inp.value = P.toIn(+rng(k).value, k);
      txt.push(`${inp.placeholder} ${P.fmt(k, +rng(k).value)}`);
    }
    P.el.setAttribute('aria-valuetext', txt.join(', '));
  }
}
// while a pad or slider is held, the rest of the UI is inert (no hover, tooltips, focus or selection) and the hand stays closed
const lockDrag = (on) => { document.body.classList.toggle('dragging', on); if (on) getSelection().removeAllRanges(); };
document.addEventListener('pointerdown', (e) => { if (e.target.matches?.('input[type=range]:not(:disabled)')) lockDrag(true); });
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => lockDrag(false));
addEventListener('blur', () => lockDrag(false));
for (const P of PADS) {
  const at = (e) => { const r = P.el.getBoundingClientRect(); return [(e.clientX - r.left - PAD.border - PAD.lo) / (PAD.hi - PAD.lo), (e.clientY - r.top - PAD.border - PAD.lo) / (PAD.hi - PAD.lo)]; };
  const cap = (fn, id) => { try { P.el[fn](id); } catch {} }; // a cancelled / synthetic pointer has nothing to capture
  P.el.onpointerdown = (e) => {
    if (e.button > 0) return;
    e.preventDefault(); // the browser must not run its own drag (that selected text and focused the number fields)
    document.activeElement?.blur?.(); P.el.focus({ preventScroll: true, focusVisible: false }); // arrows still work after a click
    lockDrag(true); cap('setPointerCapture', e.pointerId); padSet(P, ...at(e), false);
  };
  P.el.onpointermove = (e) => { if (P.el.hasPointerCapture(e.pointerId)) padSet(P, ...at(e), false); };
  P.el.onpointerup = (e) => { if (P.el.hasPointerCapture(e.pointerId)) cap('releasePointerCapture', e.pointerId); else liveRelease(); };
  P.el.onlostpointercapture = () => { lockDrag(false); liveRelease(); }; // release AND an interrupted drag (cancel, blur) commit where the dot is
  P.el.ondblclick = () => { const D = finishDefaults(eff()); for (const k of [P.x, P.y]) { rng(k).value = D[k]; state.tune[k] = +rng(k).value; } drawPads(); liveDrag(); liveRelease(); }; // double-click: back to this finish's defaults
  P.el.onkeydown = (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault();
    const s = e.shiftKey ? 0.1 : 0.02; padSet(P, (P.flipX ? 1 - frac(P.x) : frac(P.x)) + d[0] * s, 1 - frac(P.y) + d[1] * s, true);
  };
  for (const k of [P.x, P.y]) { // exact values: Enter or leaving the box applies, clamped; empty shows the placeholder
    const inp = document.querySelector(`[data-in="${k}"]`), r = rng(k);
    const ends = [P.toIn(+r.min, k), P.toIn(+r.max, k)]; inp.min = Math.min(...ends); inp.max = Math.max(...ends); inp.step = 1;
    inp.onchange = () => { if (inp.value === '') return; const v = Math.min(+r.max, Math.max(+r.min, P.fromIn(+inp.value, k))); r.value = v; inp.value = P.toIn(+r.value, k); state.tune[k] = +r.value; drawPads(); liveDrag(); liveRelease(); }; // typed value: same live pipeline, straight to refine
    inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
  }
}
// ---------- Color: one card like the Light pads. Pad: left -> right = background hue, bottom -> top = set hue (each keeps
// its own saturation and brightness). Under it, Background and Set rows: the sampled colour (click = the swatches)
// and its hex. Tints are baked into the scene, so a drag re-renders at most ~3x a second and exactly on release.
const hexToHsv = (hex) => { const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0, v: mx }; };
const hsvToHex = ({ h, s, v }) => { const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); };
const CPADS = [...document.querySelectorAll('.cpad')].map((el) => ({ el, k: el.dataset.tint })), chsv = { bgTint: { h: 0, s: 0, v: 1 }, setTint: { h: 0, s: 0, v: 1 } };
// white = no colour (the surface's own neutral paint): the swatch shows empty and the field reads "Monochrome". A pad with
// no colour -- or a near-grey -- works in black-and-white terms, as a darkroom printer thinks of a grey: up/down = TONE
// (the Zone System, Zone 0 black .. Zone V middle grey .. Zone X white), left/right = PAPER TONE (cool blue-black <-
// neutral -> warm brown-black, at most ~10% saturation, so it always reads as black and white). Each pad decides on
// its own: one colour and one monochrome surface together are fine.
const offOf = (k) => state[k].toLowerCase() === '#ffffff';
const MONO_S = 0.12, PAPER_S = 0.10, WARM_H = 32, COOL_H = 215; // below MONO_S a colour is read as a toned grey
const monoOf = (k) => offOf(k) || chsv[k].s < MONO_S;
const ZONES = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const paperOf = (c) => (c.s < 0.008 ? 0 : (Math.cos((c.h - WARM_H) * Math.PI / 180) >= 0 ? 1 : -1) * Math.min(1, c.s / PAPER_S)); // -1 cool .. +1 warm
const cmem = { bgTint: { h: 20, s: 0.5, v: 0.85 }, setTint: { h: 20, s: 0.5, v: 0.85 } }; // what "on" brings back
function syncColor() { // state -> pads + rows. Pad: x = saturation, y = brightness (top = bright); the hue comes from the swatch
  const span = PAD.hi - PAD.lo;
  for (const P of CPADS) {
    const k = P.k, hex = state[k].toLowerCase(); if (hsvToHex(chsv[k]) !== hex) { const n = hexToHsv(hex); chsv[k] = { h: n.s ? n.h : chsv[k].h, s: n.s, v: n.v }; }
    const off = offOf(k); if (!off) cmem[k] = { ...chsv[k] };
    const sw = document.querySelector(`[data-cin="${k}:pick"]`), x = document.querySelector(`[data-cin="${k}:hex"]`), t = document.querySelector(`[data-cin="${k}:off"]`);
    sw.parentElement.style.setProperty('--c', hex); sw.parentElement.classList.toggle('off', off); if (sw.value !== hex) sw.value = hex;
    if (document.activeElement !== x) x.value = off ? '' : hex.slice(1).toUpperCase();
    x.placeholder = off ? 'Monochrome' : 'FFFFFF'; t.hidden = off; t.dataset.tip = 'Remove colour'; t.setAttribute('aria-label', 'Remove ' + (k === 'bgTint' ? 'background' : 'set') + ' colour');
    const mono = monoOf(k), c = chsv[k], d = P.el.firstElementChild;
    const fx = mono ? (off ? 0.5 : 0.5 + paperOf(c) / 2) : c.s, fy = mono && off ? 0.5 : c.v; // monochrome: x = paper tone (centre neutral), y = tone
    d.style.left = PAD.lo + fx * span + 'px'; d.style.top = PAD.lo + (1 - fy) * span + 'px';
    P.el.classList.toggle('mono', mono); P.el.dataset.tip = mono ? 'Warmth / Tone' : 'Saturation / Lightness'; // first / second, whichever pair this pad is in
    const pt = paperOf(c), paper = off || Math.abs(pt) < 0.15 ? 'neutral' : pt > 0 ? 'warm' : 'cool';
    P.el.setAttribute('aria-valuetext', mono ? `Monochrome, ${off ? 'own paint' : 'Zone ' + ZONES[Math.round(c.v * 10)]}, ${paper} paper tone` : `Saturation ${Math.round(c.s * 100)}%, brightness ${Math.round(c.v * 100)}%`);
    P.el.setAttribute('aria-label', (k === 'bgTint' ? 'Background' : 'Set') + (mono ? ': up-down is tone, left-right is paper tone' : ': left-right is saturation, up-down is brightness'));
  }
}
for (const P of CPADS) {
  const k = P.k, cl = (n) => Math.min(1, Math.max(0, n));
  const set = (s, v, now) => {
    if (P.mono) { const w = Math.max(-1, Math.min(1, s * 2 - 1)); chsv[k] = { h: w >= 0 ? WARM_H : COOL_H, s: Math.abs(w) < 0.04 ? 0 : Math.abs(w) * PAPER_S * 0.999, v: cl(v) }; } // tone + paper tone
    else chsv[k] = { ...chsv[k], s: cl(s), v: cl(v) };
    state[k] = hsvToHex(chsv[k]); if (offOf(k)) state[k] = '#fefefe'; syncColor(); now ? (liveDrag(), liveRelease()) : liveDrag(); }; // pure white would read as "off"
  const at = (e) => { const r = P.el.getBoundingClientRect(), span = PAD.hi - PAD.lo; return [(e.clientX - r.left - PAD.lo) / span, 1 - (e.clientY - r.top - PAD.lo) / span]; };
  const cap = (fn, id) => { try { P.el[fn](id); } catch {} };
  P.el.onpointerdown = (e) => { if (e.button > 0) return; e.preventDefault(); document.activeElement?.blur?.(); P.el.focus({ preventScroll: true, focusVisible: false });
    P.mono = monoOf(k); lockDrag(true); cap('setPointerCapture', e.pointerId); set(...at(e), false); }; // the mode is fixed for the whole drag
  P.el.onpointermove = (e) => { if (P.el.hasPointerCapture(e.pointerId)) set(...at(e), false); };
  P.el.onpointerup = (e) => { if (P.el.hasPointerCapture(e.pointerId)) cap('releasePointerCapture', e.pointerId); };
  P.el.onlostpointercapture = () => { lockDrag(false); liveRelease(); };
  P.el.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault();
    const m = e.shiftKey ? 0.1 : 0.02; P.mono = monoOf(k);
    if (P.mono) { const x0 = offOf(k) ? 0.5 : 0.5 + paperOf(chsv[k]) / 2, y0 = offOf(k) ? 0.5 : chsv[k].v; set(x0 + d[0] * m, y0 + d[1] * m, false); } else set(chsv[k].s + d[0] * m, chsv[k].v + d[1] * m, false);
    settleSoon(); };
  const sw = document.querySelector(`[data-cin="${k}:pick"]`), x = document.querySelector(`[data-cin="${k}:hex"]`);
  sw.oninput = () => { state[k] = sw.value; syncColor(); liveDrag(); }; // live while the swatches are open
  sw.onchange = () => { state[k] = sw.value; syncColor(); liveDrag(); liveRelease(); };
  x.onchange = () => { const t = x.value.trim().replace(/^#/, ''); if (!/^[0-9a-f]{6}$/i.test(t)) return syncColor(); state[k] = '#' + t.toLowerCase(); syncColor(); liveDrag(); liveRelease(); };
  x.onkeydown = (e) => { if (e.key === 'Enter') x.blur(); };
  x.addEventListener('focus', () => x.parentElement.classList.add('tfocus')); x.addEventListener('blur', () => x.parentElement.classList.remove('tfocus'));
  document.querySelector(`[data-cin="${k}:off"]`).onclick = () => { state[k] = '#ffffff'; syncColor(); liveDrag(); liveRelease(); }; // X: no colour (pick or type one to bring colour back)
}
syncColor();

// ---------- Effects (Lab) controls: display-only, so they update the preview at once and never re-render ----------
const FX_SL = ['poster', 'raster', 'diff', 'sss', 'ana'];
const BPAD = $('bokehPad');
function syncFx() {
  const f = state.fx;
  for (const k of FX_SL) { const el = $('fx-' + k); if (+el.value !== f[k]) { el.value = f[k]; paintRange(el); } }
  const span = PAD.hi - PAD.lo;
  for (const [el, kx, ky, tx, ty] of [[BPAD, 'bokS', 'bokI', 'Size', 'intensity'], [$('kalPad'), 'kal', 'kalN', 'Amount', 'crystals'], [$('prismPad'), 'prismD', 'prism', 'Diffraction', 'intensity']]) {
    const d = el.firstElementChild; d.style.left = PAD.lo + (f[kx] ?? 0) * span + 'px'; d.style.top = PAD.lo + (1 - (f[ky] ?? 0)) * span + 'px';
    el.setAttribute('aria-valuetext', `${tx} ${Math.round((f[kx] ?? 0) * 100)}%, ${ty} ${Math.round((f[ky] ?? 0) * 100)}%`); }
  for (const k of ['bokS', 'bokI', 'kal', 'kalN', 'prismD', 'prism']) { const i = document.querySelector(`[data-fin="${k}"]`); if (document.activeElement !== i) i.value = Math.round((f[k] ?? 0) * 100); }
  for (const b of $('fxItem').children) b.setAttribute('aria-pressed', String(+b.dataset.k === (f.item ?? 0)));
}
for (const k of FX_SL) $('fx-' + k).addEventListener('input', (e) => { state.fx[k] = +e.target.value; });
function fxPad(el, kx, ky, dflt) { // a Lab dot pad: two state.fx values, display-only (instant, no re-render)
  const cl = (n) => Math.min(1, Math.max(0, n)), set = (x, y) => { state.fx[kx] = cl(x); state.fx[ky] = cl(y); syncFx(); };
  const at = (e) => { const r = el.getBoundingClientRect(), span = PAD.hi - PAD.lo; return [(e.clientX - r.left - PAD.lo) / span, 1 - (e.clientY - r.top - PAD.lo) / span]; };
  const cap = (fn, id) => { try { el[fn](id); } catch {} };
  el.onpointerdown = (e) => { if (e.button > 0) return; e.preventDefault(); document.activeElement?.blur?.(); el.focus({ preventScroll: true, focusVisible: false }); lockDrag(true); cap('setPointerCapture', e.pointerId); set(...at(e)); };
  el.onpointermove = (e) => { if (el.hasPointerCapture(e.pointerId)) set(...at(e)); };
  el.onpointerup = (e) => { if (el.hasPointerCapture(e.pointerId)) cap('releasePointerCapture', e.pointerId); };
  el.onlostpointercapture = () => lockDrag(false);
  el.ondblclick = () => set(...dflt);
  el.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault(); const m = e.shiftKey ? 0.1 : 0.02; set(state.fx[kx] + d[0] * m, state.fx[ky] + d[1] * m); };
  for (const k of [kx, ky]) { const i = document.querySelector(`[data-fin="${k}"]`);
    i.onchange = () => { if (i.value === '') return syncFx(); state.fx[k] = cl(+i.value / 100); syncFx(); }; i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); }; }
}
fxPad(BPAD, 'bokS', 'bokI', [FX_DEFAULT.bokS, 0]);
fxPad($('kalPad'), 'kal', 'kalN', [0, FX_DEFAULT.kalN]);
fxPad($('prismPad'), 'prismD', 'prism', [FX_DEFAULT.prismD, 0]);
for (const [v, label, icon] of [[0, 'Item excluded', '<rect x="8" y="3" width="8" height="18" rx="2"/><path d="M4 20 20 4"/>'], [0.5, 'Item 50%', '<rect x="8" y="3" width="8" height="18" rx="2"/><path d="M12 3h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-2z" fill="currentColor" stroke="none"/>'], [1, 'Item included', '<rect x="8" y="3" width="8" height="18" rx="2" fill="currentColor"/>']]) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip ic'; b.dataset.k = v; b.dataset.tip = label; b.setAttribute('aria-label', label);
  b.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`; b.onclick = () => { state.fx.item = v; syncFx(); }; $('fxItem').appendChild(b);
}
$('fx-reset').innerHTML = svgOf('reset'); $('fx-reset').onclick = () => { state.fx = { ...FX_DEFAULT }; syncFx(); };
syncFx();

function syncAdjust() {
  for (const k of Object.keys(SLIDERS)) $('t-' + k).value = state.tune[k];
  syncSurf();
  for (const r of document.querySelectorAll('input[type=range]')) paintRange(r); // fills only: never re-runs the value handlers
  drawPads();
}
$('t-reset').innerHTML = svgOf('reset'); $('t-reset').dataset.tip = 'Reset light'; $('t-reset').setAttribute('aria-label', 'Reset light');
$('t-reset').onclick = () => { state.tune = finishDefaults(eff()); prevLook = eff(); syncAdjust(); liveDrag(); liveRelease(); };

// ---------- virtual panel: size, corners, depth; proportions follow the artwork unless unlocked ----------
const PANEL_SLIDERS = { width: [5, 200, 1], height: [5, 200, 1], radius: [0, 20, 0.1], depth: [0.2, 8, 0.1] };
for (const [k, [min, max, step]] of Object.entries(PANEL_SLIDERS)) {
  const el = $('p-' + k); Object.assign(el, { min, max, step });
  el.oninput = (e) => { if (!e.isTrusted) return; state.panel[k] = +el.value; if (k === 'height') { state.panel.fit = false; $('p-fit').checked = false; } };
  el.onchange = () => { syncPanel(); rebuild({ obj: true }); };
}
$('p-fit').onchange = (e) => { state.panel.fit = e.target.checked; syncPanel(); rebuild({ obj: true }); };
// ---------- poster: paper stock, shade, state and shape (Object section, Poster only) ----------
const PAPER_ROWS = { finish: 'paper-finish', state: 'paper-state', bend: 'paper-bend' };
for (const [k, id] of Object.entries(PAPER_ROWS)) for (const [v, label] of Object.entries(PAPER[k])) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip ic'; b.dataset.key = v; b.dataset.tip = label; b.setAttribute('aria-label', label);
  b.innerHTML = svgOf('pp_' + v);
  b.onclick = () => { if (state.paper[k] === v || b.disabled) return; state.paper = { ...state.paper, [k]: v }; syncPaper(); rebuild({ obj: true }); };
  $(id).appendChild(b);
}
// Variation: another crumple or paste of the same kind (a seed), only while the sheet is crumpled or pasted
$('paper-seed').oninput = (e) => { state.paper.seed = Math.round(+e.target.value); };
$('paper-seed').onchange = () => rebuild({ obj: true });
function syncPaper() {
  $('paperGroup').hidden = state.object !== 'sheet';
  const { shade, ...kept } = { ...PAPER_DEFAULT, ...(state.paper || {}) }; state.paper = kept; // Shade was retired
  for (const k of Object.keys(PAPER)) if (!(state.paper[k] in PAPER[k])) state.paper[k] = PAPER_DEFAULT[k];
  if (!(state.paper.seed >= 1 && state.paper.seed <= 100)) state.paper.seed = 1;
  $('paperSeedRow').hidden = state.paper.state === 'normal'; $('paper-seed').value = state.paper.seed; paintRange($('paper-seed'));
  const pasted = state.paper.state === 'pasted'; // a pasted sheet is pressed flat: no shape to choose
  for (const [k, id] of Object.entries(PAPER_ROWS)) for (const b of $(id).children) {
    b.setAttribute('aria-pressed', String(state.paper[k] === b.dataset.key && !(k === 'bend' && pasted)));
    if (k === 'bend') { b.disabled = pasted; b.dataset.tip = pasted ? 'Pasted lies flat' : PAPER.bend[b.dataset.key]; }
  }
}
function syncPanel() {
  syncPaper();
  $('panelGroup').hidden = state.object !== 'panel';
  if (state.panel.fit && state.image) state.panel.height = Math.round(state.panel.width * state.image.height / state.image.width * 10) / 10;
  for (const k of Object.keys(PANEL_SLIDERS)) $('p-' + k).value = state.panel[k];
  $('p-fit').checked = state.panel.fit;
}
syncPanel(); syncArtHint();

// double-click a slider's knob (right panel): that slider goes back to its default -- the app's own starting value, which
// may sit at the left (0), part-way along (house grain, spot size) or in the middle (tilts, vignette, distortion)
const sliderDefault = (id) => {
  if (id.startsWith('pose-')) return 0;
  if (id === 'l-grainK' || id === 'l-gsize' || id === 'l-grough') return 0; // Camera grain: a double-click clears it (no grain, smallest size, no roughness)
  if (id.startsWith('l-')) return LENS0[id.slice(2)];
  if (id.startsWith('fx-')) return FX_DEFAULT[id.slice(3)];
  return { 'paper-seed': 1, sceneSize: 100, spotSize: BASE_STATE.spot, 'w-amount': BASE_STATE.debris?.amount ?? 0, 't-aperture': BASE_STATE.aperture ?? 0, texSize: TEX_STEPS.indexOf(BASE_STATE.texSize) }[id];
};
function resetSlider(r) {
  if (r.id.startsWith('p-')) { const k = r.id.slice(2); state.panel = { ...state.panel, [k]: PANEL_DEFAULT[k], ...(k === 'height' ? { fit: PANEL_DEFAULT.fit } : {}) }; syncPanel(); paintRange(r); rebuild({ obj: true }); return true; }
  const v = sliderDefault(r.id); if (v == null || !Number.isFinite(+v)) return false;
  r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); paintRange(r); return true;
}
function resetField(inp) { // a number field under an XY pad: that one axis back to its default, through the field's own handler
  let v = null;
  if (inp.dataset.in) { const k = inp.dataset.in, P = PADS.find((q) => q.x === k || q.y === k); v = P.toIn(finishDefaults(eff())[k]); }
  else if (inp.dataset.sin) { v = Math.round(SURF_DEFAULT[inp.dataset.sin] * 100); if (inp.dataset.sin === 'grain' && state.surf.style === 'none') { state.surf = { ...state.surf, style: SURF_DEFAULT.style }; syncSurf(); } } // grain at 0 had switched its style off: the default brings both back
  else if (inp.dataset.fin) v = Math.round((FX_DEFAULT[inp.dataset.fin] ?? 0) * 100);
  if (v == null || !Number.isFinite(v)) return false;
  inp.value = v; inp.dispatchEvent(new Event('change', { bubbles: true })); return true;
}
document.addEventListener('dblclick', (e) => {
  const fi = e.target.closest?.('aside .fld > svg.i'); if (fi) { const inp = fi.parentElement.querySelector('input'); if (inp && resetField(inp)) { e.preventDefault(); getSelection()?.removeAllRanges(); } return; }
  // sliders: double-click the KNOB (the slider itself, not its icon) to send it back to its default
  const r = e.target.closest?.('aside input[type=range]'); if (!r || r.classList.contains('bipolar')) return;
  if (resetSlider(r)) { e.preventDefault(); getSelection()?.removeAllRanges(); }
});

// ---------- wear: debris layers, separate from the (pristine) texture ----------
// only shown for photo surfaces, and only the kinds that make sense for that material
function syncWear() {
  const t = PHOTO[state.surface]?.cat === 'studio' ? null : PHOTO[state.surface]; // a Studio texture is a studio surface: no wear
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

const setArt = (blob, name) => new Promise((res) => { // resolves once the image is in state (no rebuild)
  const img = new Image(), url = URL.createObjectURL(blob);
  img.onload = () => {
    state.image = img; $('artName').textContent = name; $('artThumb').textContent = '';
    $('artThumb').style.backgroundImage = `url(${url})`; $('artClear').hidden = false;
    syncPanel(); res(true);
  };
  img.onerror = () => res(false);
  img.src = url;
});
$('art').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  if (await setArt(f, f.name)) { artSave(f, f.name); rebuild({ obj: true }); }
};
$('artClear').onclick = (e) => {
  e.preventDefault(); state.image = null; $('art').value = ''; artDrop();
  syncArtHint(); $('artThumb').innerHTML = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'; $('artThumb').style.backgroundImage = ''; $('artClear').hidden = true;
  rebuild({ obj: true });
};

// ---------- export: full-res accumulation -> develop.py (grade.py) -> download ----------
// export finished: a card with the picture, its name and where it went; Show in Finder asks the local server to reveal
// it (only files in the export folder). Fades after 10 s, stays while hovered; the button flashes a check-green moment.
let toastT = 0;
function savedToast(url, file, where, path) {
  const t = $('saveToast'); $('stThumb').style.backgroundImage = `url("${url}")`; $('stName').textContent = file; $('stWhere').textContent = 'in ' + where;
  t.hidden = false; requestAnimationFrame(() => t.classList.add('on'));
  const b = $('export'); b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 1400);
  const hide = () => { t.classList.remove('on'); setTimeout(() => { if (!t.classList.contains('on')) t.hidden = true; }, 300); };
  const arm = () => { clearTimeout(toastT); toastT = setTimeout(hide, 10000); }; arm();
  t.onmouseenter = () => clearTimeout(toastT); t.onmouseleave = arm; $('stClose').onclick = hide;
  $('stShow').onclick = () => fetch('/reveal?' + new URLSearchParams({ path }), { method: 'POST' }).catch(() => {});
}
const log = (s) => { $('log').textContent = s; const m = /^(\d+)%$/.exec(s), b = $('export'); b.classList.toggle('busy', !!m || s === 'Developing…'); if (m) b.style.setProperty('--ep', m[1] + '%'); else if (s === 'Developing…') b.style.setProperty('--ep', '100%'); };
const tick = () => new Promise((r) => setTimeout(r, 0));
$('export').onclick = async () => {
  const btn = $('export'); btn.disabled = true;
  const [w, h] = dims(), spp = QUALITY[state.quality];
  try {
    const so = buildObj(w, h, 'export'); so.scene.background = null; // full relief detail only here
    if (glassPlate()) { log('backdrop'); so.scene.background = await plateTexture(w, h, 64); so.transparent = false; }
    const a = new Accumulator(renderer, w, h); a.reset();
    for (let i = 0; i < spp; i++) { a.add(so); if (i % 8 === 7) { log(`${Math.round((i + 1) / spp * 100)}%`); await tick(); } }
    if (so.lens && state.aperture > 0) { // the same per-pixel depth-of-field fill as the preview, at the export's size and sample count
      const opt = { type: THREE.FloatType, format: THREE.RGBAFormat }, dr = new THREE.WebGLRenderTarget(w, h, { ...opt, depthBuffer: true }), fr = new THREE.WebGLRenderTarget(w, h, opt);
      dofDepth(renderer, so, dr); dofFill(renderer, a.acc.texture, dr.texture, a.n, so.lens, w, h, fr);
      const t = a.acc; a.acc = fr; t.dispose(); dr.dispose(); // read() now returns the filled image (and a.dispose() frees it)
    }
    const obj = a.read(); a.dispose();
    const ma = new Accumulator(renderer, w, h); ma.reset();
    { const undo = useMask(so.scene); for (let i = 0; i < 24; i++) { ma.add(so); if (i % 8 === 7) await tick(); } undo(); }
    const zone = keepZone(so); // the export's own camera
    let mask1 = null; { const m4 = ma.read(); mask1 = new Float32Array(w * h); for (let i = 0; i < w * h; i++) mask1[i] = m4[i * 4]; } ma.dispose(); disposeScene(so); /* one channel kept: the RGBA read is dropped right away */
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
    if (WEB) { // no Python on the web: the same grade, ported (develop.js), in a worker; the PNG downloads straight away
      const px = await developWeb(obj, mask1, w, h, { mode, peak: artPeak(state.image), diff: state.fx?.diff || 0, grain: +state.lens.grainK, gsize: state.lens.gsize ?? GRAIN_S0, grough: state.lens.grough ?? 0,
        dist: +state.lens.dist || 0, ca: +state.lens.ca || 0, vig: +state.lens.vig || 0, ir: +state.lens.ir || 0, ov: ovs(), keep: zone || null });
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
      const blob = await new Promise((res) => cv.toBlob(res, 'image/png')), url = URL.createObjectURL(blob);
      Object.assign(document.createElement('a'), { href: url, download: name + '.png' }).click();
      log('Saved'); savedToast(url, name + '.png', 'Downloads', '');
      btn.disabled = false; objAcc.reset(); bgAcc.reset(); return;
    }
    const body = new Float32Array(w * h * 5); body.set(obj); // RGBA, then the artwork mask (grade.py applies grade.art there)
    body.set(mask1, w * h * 4); mask1 = null;
    const q = new URLSearchParams({ name, w, h, mode, out: 'renders/studio', peak: artPeak(state.image).toFixed(5), diff: (state.fx?.diff || 0).toFixed(3), ir: (+state.lens.ir || 0).toFixed(3), mask: 1, grain: state.lens.grainK, gsize: state.lens.gsize ?? GRAIN_S0, grough: state.lens.grough ?? 0, dist: state.lens.dist, ca: state.lens.ca, vig: state.lens.vig, ov: ovs(), ...(zone ? { keep: zone.map((v) => v.toFixed(4)).join(',') } : {}) });
    const r = await (await fetch('/develop?' + q, { method: 'POST', body: body.buffer })).json();
    const blob = await (await fetch('/' + r.path)).blob();
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href: url, download: name + '.png' }).click();
    log('Saved'); savedToast(url, name + '.png', r.where || 'Exports', r.path);
  } catch (err) { log('Export failed'); console.error(err); }
  btn.disabled = false;
  objAcc.reset(); bgAcc.reset(); // export borrowed the GPU; refill the preview
};


// web export: develop.js in a worker (the buffers move there, nothing is copied)
function developWeb(rgba, mask, w, h, o) {
  return new Promise((res, rej) => {
    const wk = new Worker(new URL('develop-worker.js', import.meta.url), { type: 'module' });
    wk.onmessage = (e) => { wk.terminate(); e.data.error ? rej(new Error(e.data.error)) : res(e.data.px); };
    wk.onerror = (e) => { wk.terminate(); rej(e); };
    wk.postMessage({ rgba, w, h, o: { ...o, mask }, G: style.grade, S0: GRAIN_S0 }, [rgba.buffer, ...(mask ? [mask.buffer] : [])]);
  });
}

// ---------- Looks: whole-app presets (camera + saved views, scene, surface, light, lens, format…; the artwork stays yours).
// "Current" is your unsaved work: live while you edit, kept aside when you jump to a look, one click brings it back.
// Two defaults; Save (button, ⌘S or the + tile) stores what you see as a new look with a thumbnail of the render.
const LOOKS_KEY = 'studio:looks', THUMB_KEY = 'studio:thumbs';
const canon = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v));
const nowLook = () => JSON.parse(snapshot());
const readJ = (k, d) => { try { return JSON.parse(store.get(k) || 'null') ?? d; } catch { return d; } };
const DEF = (over) => { const s = { ...JSON.parse(JSON.stringify(Object.fromEntries(SAVED.map((k) => [k, BASE_STATE[k]])))), ...over };
  s.tune = finishDefaults(s.mode === 'standard' ? s.look : s.mode); s.lens = { ...LENS0 }; return s; };
const DEFAULT_LOOKS = [
  { id: 'd-plinth', name: 'Plinth', s: DEF({}) },
  { id: 'd-seamless', name: 'Seamless', s: DEF({ scene: 'studio', shot: 'standing', ...(LOOKS.aluminium ? { look: 'aluminium' } : {}) }) },
];
let userLooks = readJ(LOOKS_KEY, []).filter((l) => l && l.id && l.s), thumbs = readJ(THUMB_KEY, {});
// order: Plinth, then the looks marked top (in their saved order), then Seamless and the rest
const allLooks = () => [DEFAULT_LOOKS[0], ...userLooks.filter((l) => l.top), ...DEFAULT_LOOKS.slice(1), ...userLooks.filter((l) => !l.top)];
const canonOf = new WeakMap(), canonLook = (s) => { if (!canonOf.has(s)) canonOf.set(s, canon(s)); return canonOf.get(s); };
let loaded = null; // { id, sig }: the look last picked, and the state it loaded as (older looks gain new defaults on load)
if (startLook) loaded = { id: startLook.id, sig: canon(nowLook()) }; // first start: the opening look shows as picked
const matchOf = () => { const c = canon(nowLook());
  if (loaded && loaded.sig === c) return allLooks().find((l) => l.id === loaded.id) || null;
  return allLooks().find((l) => canonLook(l.s) === c) || null; };
// Looks are kept twice: browser storage (instant) and ~/Documents/vibe_mockup_studio/Looks/looks.json via the server
// (survives a cleared browser, shared by every browser). Nothing is written to the file until the file and this
// browser have been merged once, so a fresh browser can never overwrite a full file with an empty list.
let looksDeleted = readJ('studio:looksDeleted', []), looksFileReady = false, looksPushQ = 0;
const pushLooks = () => { if (!looksFileReady) return; clearTimeout(looksPushQ); looksPushQ = setTimeout(() =>
  fetch('/looks', { method: 'POST', body: JSON.stringify({ app: 'mockup-studio', saved: new Date().toISOString(), looksRev: +(store.get('studio:looksRev') || 0), looks: userLooks, deleted: looksDeleted, thumbs }) }).catch(() => {}), 400); };
const persistLooks = () => { store.set(LOOKS_KEY, JSON.stringify(userLooks)); store.set(THUMB_KEY, JSON.stringify(thumbs)); store.set('studio:looksDeleted', JSON.stringify(looksDeleted)); pushLooks(); };
function capture() { // the preview as a small jpeg
  const c = document.createElement('canvas'), w = 192; c.width = w; c.height = Math.round(w * canvas.height / canvas.width);
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); try { return c.toDataURL('image/jpeg', 0.8); } catch { return null; }
}
const LOOK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="1.5"/><path d="M7 15l3-3.5 2.5 2.5 2-2L17 15"/></svg>';
let lastStruct = '';
const thumbOf = (id) => allLooks().find((l) => l.id === id)?.thumb || thumbs[id];
function syncLooks(force) { // tiles are built once per set of looks; pressed state and thumbnails update in place (hover / focus survive)
  const m = matchOf(), el = $('looks'), struct = allLooks().map((l) => l.id + ':' + l.name).join(',');
  if (force || struct !== lastStruct) { lastStruct = struct; buildLooks(el, m); }
  for (const b of el.querySelectorAll('.ltile[data-id]')) {
    const id = b.dataset.id, on = String(m?.id === id), t = thumbOf(id), img = b.firstElementChild; // pressed only while the view still IS that look
    if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on);
    if ((img.dataset.t || '') !== (t || '')) { img.dataset.t = t || ''; img.style.backgroundImage = t ? `url(${t})` : ''; img.innerHTML = t ? '' : LOOK_ICON; }
  }
  $('lookName').textContent = m ? m.name : 'Unsaved'; // edited since: a separate, unsaved state (Save makes it a new look)
}
function buildLooks(el, m) {
  el.innerHTML = '';
  const tile = (id, name, thumb, pressed, onclick, del) => {
    const w = document.createElement('div'); w.className = 'lwrap';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ltile'; b.setAttribute('aria-pressed', String(pressed)); b.dataset.id = id;
    b.innerHTML = `<span class="img">${LOOK_ICON}</span><span class="nm"><span class="nmi">${name}</span></span>`; // thumbnail + pressed: syncLooks
    b.onmouseenter = () => { const nm = b.querySelector('.nm'), i = nm.firstChild; nm.classList.add('tick'); const dx = i.scrollWidth - nm.clientWidth; // a name too long for its tile scrolls (like a music player's ticker)
      if (dx > 1) { nm.style.setProperty('--dx', -dx + 'px'); nm.style.setProperty('--t', (2.4 + dx / 22) + 's'); } else nm.classList.remove('tick'); };
    b.onmouseleave = () => b.querySelector('.nm').classList.remove('tick');
    b.onclick = onclick; w.appendChild(b);
    if (del) { const x = document.createElement('button'); x.type = 'button'; x.className = 'iconbtn del'; x.setAttribute('aria-label', 'Delete ' + name); x.dataset.tip = 'Delete look';
      x.innerHTML = '<svg class="i" viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg>'; x.onclick = del; w.appendChild(x); }
    el.appendChild(w);
  };
  for (const l of allLooks()) tile(l.id, l.name, l.thumb || thumbs[l.id], m?.id === l.id, () => goLook(l),
    l.id.startsWith('d-') ? null : () => { userLooks = userLooks.filter((x) => x !== l); looksDeleted = [...new Set([...looksDeleted, l.id])]; persistLooks(); syncLooks(true); });
  const w = document.createElement('div'); w.className = 'lwrap';
  w.innerHTML = `<button type="button" class="ltile add" aria-label="Save look" data-tip="Save look"><span class="img"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v10M7 12h10"/></svg></span><span class="nm">Save</span></button>`;
  w.firstChild.onclick = () => addLook(); el.appendChild(w);
}
function goLook(l) {
  if (matchOf()?.id === l.id) return;
  applyState(l.s); loaded = { id: l.id, sig: canon(nowLook()) }; syncLooks(true);
}
function addLook() {
  const n = userLooks.reduce((a, l) => Math.max(a, +(/^Look (\d+)$/.exec(l.name)?.[1] || 0)), 0) + 1;
  const l = { id: 'u-' + Date.now().toString(36), name: 'Look ' + n, s: nowLook(), thumb: capture() };
  userLooks.push(l); persistLooks(); saveNow(); syncLooks(true); return l;
}
function sanitise() {
  let fixed = false;
  if (!(state.mode in MODES)) { state.mode = 'standard'; fixed = true; }
  if (state.mode === 'clay' && state.look !== 'clay') { state.look = 'clay'; fixed = true; } // old Clay toggle -> the Clay finish
  if (state.look === 'clay') state.mode = 'clay'; else if (state.mode === 'clay') state.mode = 'standard';
  if (!(state.look in LOOKS)) { state.look = BASE_STATE.look; fixed = true; }
  if (!(state.surface in SURFACES)) state.surface = BASE_STATE.surface;
  if (fixed) state.tune = finishDefaults(eff());
}
function applyState(s) {
  state.surf = { ...SURF_DEFAULT }; // looks saved before Surface detail existed
  state.fx = { ...FX_DEFAULT }; // looks saved before the Lab // every control follows the state, then one render
  const fmtWas = state.fmt;
  for (const k of SAVED) if (k in s) state[k] = JSON.parse(JSON.stringify(s[k]));
  sanitise(); // a saved look may name a finish, mode or surface that has since been removed
  state.lens = { ...LENS0, ...state.lens };
  lensLabel();
  if (!('focus' in s)) state.focus = null; syncFocus(); // looks from before the focus picker: focus on the object
  if (!('pose' in s)) state.pose = { x: 0, y: 0, z: typeof s.tilt === 'number' ? s.tilt : 0, elev: 0 }; syncPose(); // older looks: level, or their one-axis tilt as Z
  if (!('paper' in s)) state.paper = { ...PAPER_DEFAULT }; // looks from before the Poster
  if (!('sceneSize' in s)) state.sceneSize = 100; // looks from before Scene size: the set at its own size
  if (!('focal' in s)) state.focal = '50'; // looks from before the lens choice: the default 50 mm
  for (const id of ['look', 'scene', 'backdrop', 'fmt', 'quality', 'glass', 'lensMm']) for (const b of $(id).children) b.setAttribute('aria-pressed', String(b.dataset.key === String(state[id === 'lensMm' ? 'focal' : id])));
  syncRail(); surfCat = catOf(state.surface); buildSurfaces(); syncWear();
  for (const b of $('wear').children) b.setAttribute('aria-pressed', String(!!state.debris[b.dataset.k])); $('w-amount').value = state.debris.amount;
  for (const k of Object.keys(LENS)) { $('l-' + k).value = state.lens[k]; display.uniforms[k].value = state.lens[k]; } $('l-pol').value = state.lens.pol || 0; paintRange($('l-pol')); $('l-ir').value = state.lens.ir || 0; display.uniforms.ir.value = state.lens.ir || 0; paintRange($('l-ir'));
  $('l-keep').checked = !!state.lens.keep; syncKeep(); display.uniforms.ov.value = ovs();
  apEl.value = state.aperture; $('spotSize').value = state.spot; $('sceneSize').value = state.sceneSize ?? 100; paintRange($('sceneSize')); $('texSize').value = TEX_STEPS.indexOf(state.texSize); syncTexSize();
  syncColor();
  state.fx = { ...FX_DEFAULT, ...(state.fx || {}) }; syncFx();
  prevLook = eff(); syncPanel(); syncAdjust(); syncMode(); sizeLabels(); readout(); syncCam();
  if (state.fmt !== fmtWas) sizeAll();
  saveNow(); syncLooks(); rebuild({ obj: true, bg: true });
}
// ---------- undo / redo (Cmd/Ctrl+Z; Shift+Cmd/Ctrl+Z or Ctrl+Y) ----------
// Whole-state snapshots (the same ones autosave keeps; the artwork is not part of them, so undo never removes it). A
// change is recorded once it has settled -- not while a pointer is held or a live drag is running -- so one slider drag
// is one step. Stepping back restores through applyState, the path a Look loads by: every control follows, one render.
const hist = { undo: [], redo: [], last: snapshot(), down: false };
document.addEventListener('pointerdown', () => { hist.down = true; }, true);
document.addEventListener('pointerup', () => { hist.down = false; }, true); addEventListener('blur', () => { hist.down = false; });
setInterval(() => {
  if (hist.down || live.mode === 'drag') return;
  const j = snapshot(); if (j === hist.last) return;
  hist.undo.push(hist.last); if (hist.undo.length > 100) hist.undo.shift(); hist.redo = []; hist.last = j;
}, 250);
function travel(from, to) {
  const j = snapshot(); if (j !== hist.last) { hist.undo.push(hist.last); hist.last = j; } // a change not yet recorded counts first
  if (!from.length) return;
  to.push(hist.last); const s = from.pop(); applyState(JSON.parse(s)); hist.last = snapshot();
}
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return; const k = e.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return;
  if (e.target.closest?.('input[type=text], input[type=number], input:not([type]), textarea, [contenteditable]')) return; // typing: the field's own undo
  e.preventDefault();
  if (k === 'y' || e.shiftKey) travel(hist.redo, hist.undo); else travel(hist.undo, hist.redo);
});
// Looks are fixed starting points: picking one loads a COPY into the work area; editing never touches the look, and its
// thumbnail is never redrawn. The only thumbnail ever filled in is a missing one (the two defaults, on first view).
onFinal = () => {
  const m = matchOf(); if (!m || m.thumb || thumbs[m.id]) return;
  const t = capture(); if (!t) return; if (m.id.startsWith('d-')) thumbs[m.id] = t; else m.thumb = t; persistLooks(); syncLooks();
};
setInterval(() => syncLooks(), 700);
syncLooks(true);
// once per browser: every look preview is re-made with the sample screen (no artwork), and the artwork last loaded is
// dropped -- previews made before showed whatever design was loaded at the time. New previews come from the Looks file
const THUMB_REV = 3; // 3: previews re-made one by one, each after its own look had fully rendered
if (+(store.get('studio:thumbRev') || 0) < THUMB_REV) {
  for (const l of userLooks) delete l.thumb; thumbs = {}; idb('readwrite', (s) => s.delete('art')).catch(() => {});
  store.set(LOOKS_KEY, JSON.stringify(userLooks)); store.set(THUMB_KEY, '{}'); store.set('studio:thumbRev', String(THUMB_REV));
}
// Built-in looks ship with the app (studio/looks.json): every browser gets the ones it doesn't have yet. A built-in look
// you delete stays deleted (looksDeleted), and one made on a surface this browser doesn't have (your own imported
// texture) is left out rather than shown with the wrong surface.
const builtinLooks = fetch(new URL('looks.json', import.meta.url)).then((r) => (r.ok ? r.json() : null)).then((f) => {
  if (!f || !Array.isArray(f.looks)) return;
  const have = new Set(userLooks.map((l) => l.id)), gone = new Set(looksDeleted);
  const add = f.looks.filter((l) => l && l.id && l.s && !have.has(l.id) && !gone.has(l.id) && (l.s.surface in SURFACES));
  for (const [k, v] of Object.entries(f.thumbs || {})) if (!thumbs[k]) thumbs[k] = v;
  if (add.length) userLooks = [...userLooks, ...add];
  persistLooks(); syncLooks(true);
}).catch(() => {}); // no built-in file: only your own looks
if (SERVER) builtinLooks.then(() => fetch('/looks')).then((r) => r.json()).then((f) => { // merge the file with this browser, then keep the file current
  if (!f || !Array.isArray(f.looks)) return;
  looksDeleted = [...new Set([...looksDeleted, ...(f.deleted || [])])];
  const have = new Set(userLooks.map((l) => l.id)), gone = new Set(looksDeleted);
  if ((f.looksRev || 0) > +(store.get('studio:looksRev') || 0)) { // once: the file's names and order win (looks renamed and reordered there)
    const mine = new Map(userLooks.map((l) => [l.id, l]));
    userLooks = [...f.looks.filter((l) => l && l.id && l.s).map((l) => ({ ...l, thumb: l.thumb || (l.s.object === mine.get(l.id)?.s?.object ? mine.get(l.id)?.thumb : undefined) })), ...userLooks.filter((l) => !f.looks.some((x) => x && x.id === l.id))].filter((l) => !gone.has(l.id));
    store.set('studio:looksRev', String(f.looksRev)); }
  else userLooks = [...userLooks, ...f.looks.filter((l) => l && l.id && l.s && !have.has(l.id))].filter((l) => !gone.has(l.id));
  for (const [k, v] of Object.entries(f.thumbs || {})) if (!thumbs[k]) thumbs[k] = v;
  for (const l of userLooks) if (!l.thumb) { const fl = f.looks.find((x) => x && x.id === l.id); if (fl?.thumb) l.thumb = fl.thumb; } // a preview missing here, kept in the file
  looksFileReady = true; persistLooks(); syncLooks(true);
}).catch(() => {}); // an older server without /looks: browser storage only, as before

sizeAll(); syncMode();
new ResizeObserver(() => fitFrame()).observe(document.querySelector('main')); // the window or panels resize: the frame refits
if (!safeStart) { // the saved artwork, if any (never blocks the start for more than 1.5 s)
  const a = await Promise.race([idb('readonly', (s) => s.get('art')).catch(() => null), new Promise((r) => setTimeout(r, 1500))]);
  if (a?.blob) await setArt(a.blob, a.name || 'Artwork');
}
await rebuild({ obj: true, bg: true });
requestAnimationFrame(frame);
// start-up: the UI has been waiting under its grey placeholders (index.html .skel); once the first picture is in (a few
// samples), it all fades in together and the placeholders fade out
// Each placeholder first slides and stretches onto the control it stands for (the frame resizes like a format change:
// its width and height ease over 380 ms), then the real controls fade in over them: a move, never a jump
const MORPH = [['.sk-frame', '#view', 'box'], ['.sk-main .v', '.dockrow', 'fit'], ['.sk-top .t', '#status', 'fit'], ['.sk-top .b', '#saveBtn', 'fit'], ['.sk-top .q', '#quality', 'fit'],
  ['.sk-top .e', '#export', 'fit'], ['.sk-aside .ar', '.sec.art .drop', 'move'], ...[...document.querySelectorAll('.sk-aside .hd b')].map((e, i) => [e, document.querySelectorAll('details[data-acc] > summary h2')[i], 'fit']), ...[...document.querySelectorAll('.sk-rail i')].map((e, i) => [e, [...document.querySelectorAll('#obj-main .tool'), $('railMoreBtn')][i], 'fit'])];
function morphSkeleton() {
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const [a, b, how] of MORPH) {
    const s = typeof a === 'string' ? document.querySelector(a) : a, t = typeof b === 'string' ? document.querySelector(b) : b; if (!s || !t) continue;
    const r0 = s.getBoundingClientRect(), r1 = t.getBoundingClientRect(); if (!r0.width || !r1.width) continue;
    const ease = motion ? '600ms var(--e-smooth)' : '0s';
    if (how === 'box') { // the frame: real width and height (the blurred set inside re-lays out, as a format change does)
      s.style.width = r0.width + 'px'; s.style.height = r0.height + 'px'; s.getBoundingClientRect();
      s.style.transition = `width ${ease}, height ${ease}, transform ${ease}`;
      s.style.width = r1.width + 'px'; s.style.height = r1.height + 'px';
      s.style.transform = `translate(${r1.left + r1.width / 2 - (r0.left + r0.width / 2)}px, ${r1.top + r1.height / 2 - (r0.top + r0.height / 2)}px)`;
    } else { s.style.transformOrigin = '0 0'; s.style.transition = `transform ${ease}`;
      s.style.transform = `translate(${r1.left - r0.left}px, ${r1.top - r0.top}px)` + (how === 'fit' ? ` scale(${r1.width / r0.width}, ${r1.height / r0.height})` : ''); }
  }
}
// the moment the studio is ready, the real interface simply takes over (no holding, no frozen placeholders)
function bootIn() { const h = document.documentElement; if (!h.classList.contains('boot')) return;
  h.classList.add('ready'); setTimeout(() => h.classList.remove('boot', 'ready'), 550); } // the last part (toolbar) starts at 0.3 s, 0.175 s long
{ const t0 = performance.now(), show = bootIn;
  const wait = () => (objAcc.n >= 4 || performance.now() - t0 > 4000 ? show() : requestAnimationFrame(wait)); requestAnimationFrame(wait); }
lastSaved = store.get(SAVE_KEY) || '';
if (safeStart) log('Safe start');
// ---------- crisp icons: every icon box starts on a whole device pixel (segmented chips share fractional widths) ----------
{ const SEL = 'svg.i, .tool svg, .sw button.scene svg, .ltile .img svg, .iconbtn svg, .chip.ic svg';
  let q = 0;
  // selection frames: every box that can carry the blue ring starts AND ends on a whole device pixel, and the gap and ring
  // are whole device pixels too -- on a scaled display or a zoomed browser a 2 px ring fell between pixels and one side
  // came out 3 px, another 2. Done before the icons, which then snap inside the moved boxes
  const RING = '.ltile .img, .tile .img, .sw > button';
  const snap = () => { q = 0; const d = devicePixelRatio || 1, P = (v) => Math.round(v * d) / d;
    document.documentElement.style.setProperty('--rg', Math.max(1, Math.round(2 * d)) / d + 'px');
    for (const e of document.querySelectorAll(RING)) {
      e.style.translate = e.style.width = e.style.height = ''; const r = e.getBoundingClientRect(); if (!r.width) continue;
      const dx = P(r.left) - r.left, dy = P(r.top) - r.top, w = P(r.width), h = P(r.height);
      if (Math.abs(dx) > 0.005 || Math.abs(dy) > 0.005) e.style.translate = `${dx.toFixed(3)}px ${dy.toFixed(3)}px`;
      if (Math.abs(w - r.width) > 0.005) e.style.width = w + 'px'; if (Math.abs(h - r.height) > 0.005) e.style.height = h + 'px';
    }
    for (const s of document.querySelectorAll(SEL)) {
      s.style.translate = ''; const r = s.getBoundingClientRect(); if (!r.width) continue;
      const dx = Math.round(r.left * d) / d - r.left, dy = Math.round(r.top * d) / d - r.top;
      if (Math.abs(dx) > 0.005 || Math.abs(dy) > 0.005) s.style.translate = `${dx.toFixed(3)}px ${dy.toFixed(3)}px`;
    } };
  const later = () => { if (!q) q = requestAnimationFrame(snap); };
  addEventListener('resize', later); document.addEventListener('toggle', later, true); document.querySelector('aside .scroll')?.addEventListener('scroll', later, { passive: true });
  new MutationObserver((ms) => { if (ms.some((m) => [...m.addedNodes, ...m.removedNodes].some((n) => n.nodeType === 1))) later(); }).observe(document.body, { childList: true, subtree: true }); new ResizeObserver(later).observe(document.body);
  later(); }

window.__studio = { state, rebuild, renderer, saveNow, retakeThumb: (id) => { const l = allLooks().find((x) => x.id === id); const t = capture(); if (!l || !t) return false; if (id.startsWith('d-')) thumbs[id] = t; else l.thumb = t; persistLooks(); syncLooks(true); return true; }, /* retakeThumb: maintenance (re-make a preview from the current render) */ developWeb, /* developWeb: test only (parity with Python) */ replayBoot: () => { for (const e of document.querySelectorAll('.skel, .skel *')) { e.style.transform = e.style.transition = e.style.transformOrigin = ''; if (e.classList.contains('sk-frame')) e.style.width = e.style.height = ''; } document.documentElement.classList.add('boot'); requestAnimationFrame(() => requestAnimationFrame(bootIn)); }, /* replayBoot: test only */ get objS() { return objS; }, get matte() { return matteRT; }, live };

// ---------- Save: the whole state, now (autosave also runs every 2 s). ⌘S / Ctrl+S too ----------
{ const b = $('saveBtn');
  b.innerHTML = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/></svg>';
  const save = async () => { lastSaved = ''; const done = saveNow(); const l = done ? addLook() : null; if (state.image) { const blob = await fetch(state.image.src).then((r) => r.blob()).catch(() => null); if (blob) await artSave(blob, $('artName').textContent); }
    log(l ? l.name + ' saved' : 'Not saved'); b.classList.add('ok'); setTimeout(() => b.classList.remove('ok'), 900); };
  b.onclick = save;
  document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } });
}

// ---------- crash mitigation: a lost GPU context saves and reloads into the same state ----------
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); saveNow(); store.set(BOOT_KEY, '0'); // a GPU reset is not a bad state: restore it
  setBadge('GPU reset · restoring'); $('pill').classList.add('on');
  setTimeout(() => location.reload(), 1200);
});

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
// an XY pad's tip names its two axes, first / second (left-right / up-down); colour pads set theirs in syncColor
for (const [sel, t] of [['#lightPad', 'Angle / Height'], ['#bokehPad', 'Size / Intensity'], ['#kalPad', 'Kaleidoscope / Crystals'], ['#prismPad', 'Diffraction / Intensity'], ['#surfPad', 'Grain / Gloss'], ['#softPad', 'Softness / Fill'],
  ['#artClear', 'Remove artwork'], ['.drop', 'Add artwork'], ['#tintReset', 'Reset colours']]) for (const el of document.querySelectorAll(sel)) el.dataset.tip = t;

// keep the preview a whole number of pixels tall on narrow screens (4:3 / 16:9 widths that aren't multiples of 16
// give fractional heights and push everything below off the pixel grid, blurring selection rings)
{ const snap = () => { canvas.style.width = ''; if (innerWidth > 900) return; const w = canvas.getBoundingClientRect().width; canvas.style.width = Math.floor(w / 16) * 16 + 'px'; };
  addEventListener('resize', snap); snap(); new ResizeObserver(() => { if (innerWidth <= 900 && canvas.getBoundingClientRect().height % 1) snap(); }).observe(canvas); }

// ---------- loupe: a round magnifier over the preview (toggle in the dock, scroll to change 2–8×, Esc closes) ----------
{ const btn = $('loupeBtn'), lp = $('loupe'), lc = lp.querySelector('canvas'), lx = lc.getContext('2d'); let on = false, zoom = 3, at = null;
  // a photographer's loupe, kept to its silhouette so it reads at 1x: lens ring on top, straight body flaring to a wide base
  btn.innerHTML = `<svg viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="5" ry="1.6"/><path d="M7 5v5c0 3.5-2.5 5.5-2.5 9M17 5v5c0 3.5 2.5 5.5 2.5 9"/><ellipse cx="12" cy="19" rx="7.5" ry="2"/></svg>`;
  const set = (v) => { on = v; btn.setAttribute('aria-pressed', String(v)); canvas.style.cursor = v ? 'none' : ''; if (!v) lp.classList.remove('on'); };
  btn.onclick = () => { set(!on); if (on) document.dispatchEvent(new CustomEvent('tool', { detail: 'loupe' })); };
  document.addEventListener('tool', (e) => { if (e.detail !== 'loupe' && on) set(false); });
  const draw = () => {
    if (!on || !at) return;
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width, S = lc.width, src = S / zoom * k;
    lx.imageSmoothingEnabled = false; lx.fillStyle = '#000'; lx.fillRect(0, 0, S, S);
    lx.drawImage(canvas, (at.x - r.left) * k - src / 2, (at.y - r.top) * k - src / 2, src, src, 0, 0, S, S);
    lp.style.transform = `translate(${at.x - S / 2}px, ${at.y - S / 2}px)`;
  };
  canvas.addEventListener('pointermove', (e) => { if (!on) return; at = { x: e.clientX, y: e.clientY }; lp.classList.add('on'); draw(); });
  canvas.addEventListener('pointerleave', () => lp.classList.remove('on'));
  canvas.addEventListener('pointerdown', (e) => { if (!on || e.button > 0) return; e.stopImmediatePropagation(); set(false); $('camBtn').click(); }); // loupe away, camera on
  canvas.addEventListener('wheel', (e) => { if (!on) return; e.preventDefault(); zoom = Math.min(8, Math.max(2, zoom * (e.deltaY < 0 ? 1.25 : 0.8))); lp.dataset.z = Math.round(zoom * 10) / 10 + '×'; draw(); }, { passive: false });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && on) set(false); });
  (function tick() { draw(); requestAnimationFrame(tick); })(); // follows the render as it resolves
  lp.dataset.z = '3×';
}

// ---------- camera handle: fine-tune the angle preset. Drag = orbit, Shift-drag = pan, scroll = zoom, arrows nudge,
// double-click (or the pill's reset) = back to the preset. Live preview while moving, exact render on release ----------
{ const btn = $('camBtn'), mbtn = $('moveBtn'), hud = $('camHud'); let on = false, mode = 'rotate', from = null, idle = 0; // two tools, one camera: rotation (turn / tilt) and move (up / down / left / right, in / out)
  const LIM = { turn: 90, tilt: 60, x: 0.6, y: 0.6, zoom: [0.3, 4] }; // wider; costs nothing extra (same render, new camera)
  const cl = (v, m) => Math.max(-m, Math.min(m, v));
  btn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M10 14V4M10 14h10M10 14l-5.5 5.5"/><path d="M7.5 6.5 10 4l2.5 2.5M17.5 11.5 20 14l-2.5 2.5M4.5 16.2v3.3h3.3"/></svg>`; // camera rotation: three axis arrows from one point (up, right, toward you)
  mbtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/><path d="M9.5 5.5 12 3l2.5 2.5M9.5 18.5 12 21l2.5-2.5M5.5 9.5 3 12l2.5 2.5M18.5 9.5 21 12l-2.5 2.5"/></svg>`; // camera move: four ways in the picture plane
  $('camReset').innerHTML = svgOf('reset');
  const set = (v, m = mode) => { on = v; mode = m; btn.setAttribute('aria-pressed', String(v && m === 'rotate')); mbtn.setAttribute('aria-pressed', String(v && m === 'move')); canvas.classList.toggle('camtool', v); canvas.classList.toggle('movetool', v && m === 'move'); syncCam(); };
  const move = (v) => { // apply a new view live
    v.turn = cl(v.turn, LIM.turn); v.tilt = cl(v.tilt, LIM.tilt); v.x = cl(v.x, LIM.x); v.y = cl(v.y, LIM.y);
    v.zoom = Math.max(LIM.zoom[0], Math.min(LIM.zoom[1], v.zoom));
    // keep tilt honest: no dead travel past the floor or straight down
    const el = SHOTS[state.shot].el; v.tilt = Math.max(0.5 - el, Math.min(90 - el, v.tilt));
    state.view = v; syncCam(); liveDrag();
  };
  const later = () => { clearTimeout(idle); idle = setTimeout(liveRelease, 260); }; // wheel and keys have no release event
  btn.onclick = () => { set(!(on && mode === 'rotate'), 'rotate'); if (on) document.dispatchEvent(new CustomEvent('tool', { detail: 'camera' })); };
  mbtn.onclick = () => { set(!(on && mode === 'move'), 'move'); if (on) document.dispatchEvent(new CustomEvent('tool', { detail: 'camera' })); };
  document.addEventListener('tool', (e) => { if (e.detail !== 'camera' && on) set(false); });
  canvas.addEventListener('pointerdown', (e) => {
    if (!on || e.button > 0) return; e.preventDefault(); document.activeElement?.blur?.(); clearTimeout(idle);
    canvas.setPointerCapture(e.pointerId); lockDrag(true); from = { x: e.clientX, y: e.clientY, v: { ...state.view } };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!from) return; const dx = e.clientX - from.x, dy = e.clientY - from.y, r = canvas.getBoundingClientRect(), v = { ...from.v };
    if (mode === 'move' && e.shiftKey) v.zoom = from.v.zoom * Math.exp(-dy * 0.006); // move tool, Shift: up / down = in / out
    else if (mode === 'move' || e.shiftKey) { v.x -= dx / r.height / v.zoom; v.y += dy / r.height / v.zoom; } // the scene follows the hand
    else { v.turn -= dx * 0.1; v.tilt += dy * 0.1; } // 10 px = 1°: fine on purpose
    move(v);
  });
  canvas.addEventListener('lostpointercapture', () => { if (!from) return; from = null; lockDrag(false); liveRelease(); });
  canvas.addEventListener('wheel', (e) => { if ($('loupeBtn').getAttribute('aria-pressed') === 'true') return; e.preventDefault(); // two fingers / pinch zoom any time (the loupe uses the wheel for its own strength)
    move({ ...state.view, zoom: state.view.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0012)) }); later(); }, { passive: false }); // ctrlKey = trackpad pinch: small deltas, scaled up
  const reset = () => { state.view = camHome(); syncCam(); // and the lens back to the default 50 mm
    if (String(state.focal) !== '50') { state.focal = '50'; for (const b of $('lensMm').children) b.setAttribute('aria-pressed', String(b.dataset.key === '50')); lensLabel(); rebuild({ obj: true }); }
    liveDrag(); liveRelease(); };
  for (const [k, el] of [['turn', $('camTurn')], ['tilt', $('camTilt')]]) { // type an exact angle (Enter applies, Esc puts it back)
    el.onchange = () => { const n = parseFloat(el.value.replace(',', '.')); if (Number.isFinite(n)) { move({ ...state.view, [k]: n }); later(); } syncCam(); };
    el.onkeydown = (e) => { if (e.key === 'Enter') el.blur(); else if (e.key === 'Escape') { el.blur(); syncCam(); } }; }
  canvas.addEventListener('dblclick', () => { if (on) reset(); });
  $('camReset').onclick = reset;
  document.addEventListener('keydown', (e) => {
    if (!on || e.target.closest?.('input, [role=slider]')) return;
    if (e.key === 'Escape') return set(false);
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault();
    const v = { ...state.view }; if (e.shiftKey) { v.x += d[0] * 0.01; v.y += d[1] * 0.01; } else { v.turn += d[0] * 0.5; v.tilt += d[1] * 0.5; }
    move(v); later();
  });
  camUi = () => { // the pill shows while the handle is on, or whenever the view differs from the preset
    const v = state.view, moved = v.turn || v.tilt || v.x || v.y || v.zoom !== 1, sg = (n) => (n > 0 ? '+' : '') + Math.round(n) + '°';
    hud.classList.toggle('on', !!(on || moved)); // zoom reads on its slider; turn and tilt are typed fields
    for (const [k, el] of [['turn', $('camTurn')], ['tilt', $('camTilt')]]) if (document.activeElement !== el) el.value = (v[k] > 0 ? '+' : '') + Math.round(v[k]);
    if (!zEl.matches(':active')) { zEl.value = Math.log2(v.zoom); paintRange(zEl); }
    { const zv = $('zoomVal'); if (document.activeElement !== zv) zv.value = Math.round(v.zoom * 100); }
    syncViews();
  };

  // zoom slider, top right of the preview: log scale so in and out feel even; live while held, exact on release
  const zEl = $('zoom'); Object.assign(zEl, { min: Math.log2(LIM.zoom[0]), max: Math.log2(LIM.zoom[1]), step: 0.01 });
  zEl.addEventListener('input', (e) => { if (!e.isTrusted) return; const z = 2 ** +zEl.value; if (Math.abs(z - state.view.zoom) > 1e-4) move({ ...state.view, zoom: z }); });
  zEl.addEventListener('change', () => liveRelease());
  zEl.addEventListener('dblclick', () => { move({ ...state.view, zoom: 1 }); later(); });
  $('zoomLess').onclick = () => { move({ ...state.view, zoom: state.view.zoom / 1.25 }); later(); };
  $('zoomMore').onclick = () => { move({ ...state.view, zoom: state.view.zoom * 1.25 }); later(); };
  { const zv = $('zoomVal'); // type an exact zoom in percent (Enter applies, Esc puts it back); clamped to the slider's range
    zv.onchange = () => { const n = parseFloat(zv.value.replace(',', '.').replace('%', '')); if (Number.isFinite(n) && n > 0) { move({ ...state.view, zoom: n / 100 }); later(); } syncCam(); };
    zv.onkeydown = (e) => { if (e.key === 'Enter') zv.blur(); else if (e.key === 'Escape') { zv.blur(); syncCam(); } }; zv.onblur = () => syncCam(); }

  // saved views: the dock's + appears only while the camera is off its preset (and not saved yet); one click stores
  // the shot + camera as a numbered view icon. On a saved view the same slot removes it.
  const VF = '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/>';
  const add = $('viewAdd'), box = $('views');
  const same = (a, b) => ['turn', 'tilt', 'x', 'y', 'zoom'].every((k) => Math.abs((a[k] || 0) - (b[k] || 0)) < 1e-4);
  const exactOf = () => state.views.find((w) => w.shot === state.shot && same(w.view, state.view));
  const pick = (w) => { state.shot = w.shot; state.view = { ...w.view }; state.viewId = w.id; syncCam(); readout(); viewChange(); };
  syncViews = (fresh) => {
    { const cur = state.views.find((w) => w.id === state.viewId); if (cur && !(cur.shot === state.shot && same(cur.view, state.view))) state.viewId = null; } // moved off a saved view: it is no longer that view
    for (const b of [...box.querySelectorAll('.tool[data-id]')]) b.remove();
    state.views.forEach((w, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'tool' + (w.id === fresh ? ' new' : ''); b.dataset.id = w.id;
      const nm = `View ${i + 1}`; b.dataset.tip = nm; b.setAttribute('aria-label', `${nm}, ${SHOTS[w.shot].label}`);
      b.innerHTML = `<svg viewBox="0 0 24 24">${VF}</svg><span class="vn">${i + 1}</span>`;
      b.setAttribute('aria-pressed', String(w.id === state.viewId)); b.onclick = () => pick(w);
      box.insertBefore(b, add);
    });
    const ex = exactOf(), cur = state.views.find((w) => w.id === state.viewId), moved = !same(state.view, camHome());
    const mode = cur && ex === cur ? 'remove' : moved && !ex && state.views.length < 9 ? 'add' : '';
    add.hidden = !mode; add.dataset.mode = mode;
    const t = mode === 'remove' ? 'Remove view' : 'Save view'; add.dataset.tip = t; add.setAttribute('aria-label', t);
    add.innerHTML = `<svg viewBox="0 0 24 24">${VF}${mode === 'remove' ? '<path d="M9 12h6"/>' : '<path d="M9 12h6M12 9v6"/>'}</svg>`;
    box.hidden = !state.views.length && !mode;
    for (const b of $('shots').children) b.setAttribute('aria-pressed', String(!state.viewId && b.dataset.key === state.shot));
  };
  add.onclick = () => {
    if (add.dataset.mode === 'remove') { state.views = state.views.filter((w) => w.id !== state.viewId); state.viewId = null; syncViews(); return; }
    const w = { id: Date.now().toString(36), shot: state.shot, view: { ...state.view } };
    state.views.push(w); state.viewId = w.id; syncViews(w.id); saveNow(); // instant: no render, the camera is already there
  };
  // presets: a click always returns to the untouched preset (also when it is already the base of the current view)
  for (const b of $('shots').children) b.onclick = () => {
    if (state.shot === b.dataset.key && !state.viewId && same(state.view, camHome())) return;
    state.shot = b.dataset.key; state.viewId = null; state.view = camHome(); syncCam(); readout();
    viewChange();
  };
  // hold Space: Camera move for as long as it is held, then back to whatever was on (like the hand tool in design apps).
  // Not while typing or when a control has focus (there Space presses it), nor over the loupe.
  let held = null;
  const spaceOK = (e) => e.code === 'Space' && !e.target.closest?.('input, textarea, select, button, summary, [role=slider], [contenteditable]') && $('loupeBtn').getAttribute('aria-pressed') !== 'true';
  document.addEventListener('keydown', (e) => { if (!spaceOK(e)) return; e.preventDefault(); if (e.repeat || held) return; held = { on, mode }; set(true, 'move'); });
  const back = () => { if (!held) return; const h = held; held = null; set(h.on, h.mode); };
  document.addEventListener('keyup', (e) => { if (e.code === 'Space' && held) { e.preventDefault(); back(); } });
  addEventListener('blur', back); // the window lost focus mid-hold: never leave Move stuck on
  set(true, 'rotate'); // the Camera rotation tool is on from the start: the preview can be turned, panned and zoomed right away
}

// ---------- Connect device (Object section): an iPhone steers the virtual one ----------
// The studio opens a secure page on this Wi-Fi (QR code or link). On the phone: Start (iOS asks for motion access), then it
// streams its orientation. The object follows RELATIVE to where the phone was when it started (Recentre re-zeroes), with
// the phone's axes taken as the camera's: tilt the phone toward you and the object tilts toward the camera. Nothing is
// saved until Capture, which freezes the orientation into the pose (undo, autosave and Looks keep it); Clear removes it.
{ const btn = $('devBtn'), card = $('devCard'), st = $('devState'), cv = $('devQr');
  const dev = { es: null, zero: null, now: null, evid: null, settle: 0, url: '', ca: '', trust: false };
  const qOf = (o) => { const r = Math.PI / 180, x = o.b * r / 2, y = o.g * r / 2, z = o.a * r / 2, cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    const q = new THREE.Quaternion(sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz, cx * cy * sz + sx * sy * cz, cx * cy * cz - sx * sy * sz); // W3C: Z(alpha) X(beta) Y(gamma), earth frame
    return q; }; // the device's own frame: turning the phone sideways turns the object (the phone page holds itself upright)
  const capQ = () => (Array.isArray(state.pose.q) ? new THREE.Quaternion(...state.pose.q) : new THREE.Quaternion());
  const say = (t, live) => { st.textContent = t; st.classList.toggle('live', !!live); };
  const follow = () => { // the live pose from the newest sample
    if (!dev.now || !objS?.cam) return;
    dev.zero ??= dev.now.clone();
    const d = dev.zero.clone().invert().multiply(dev.now), qc = objS.cam.quaternion, w = qc.clone().multiply(d).multiply(qc.clone().invert()); // phone frame = camera frame
    gyroPose = { ...state.pose, q: w.multiply(capQ()).toArray().map((v) => +v.toFixed(5)) };
    liveDrag(); clearTimeout(dev.settle); dev.settle = setTimeout(liveRelease, 350); };
  const capture = () => { if (!gyroPose) return; state.pose = { ...gyroPose }; dev.zero = dev.now?.clone() ?? null; gyroPose = null; syncPose(); liveRelease();
    const b = $('devCap'); b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 700); };
  const recentre = () => { dev.zero = dev.now?.clone() ?? null; gyroPose = null; liveRelease(); };
  const clearRot = () => { const { q, ...rest } = state.pose; state.pose = rest; dev.zero = dev.now?.clone() ?? null; gyroPose = null; syncPose(); liveRelease(); };
  // temporary flat top view: straight down (no turn / tilt / pan), the Position rotations flat -- an aid while the phone
  // steers; turning it off (or Disconnect) puts back the shot, camera and Position exactly. A captured rotation is kept.
  let flat = null;
  const setShot = (k) => { state.shot = k; for (const b of $('shots').children) b.setAttribute('aria-pressed', String(b.dataset.key === k)); };
  const flatTop = (on) => {
    if (on === !!flat) return;
    if (on) { flat = { shot: state.shot, view: { ...state.view }, pose: { x: state.pose.x || 0, y: state.pose.y || 0, z: state.pose.z || 0 } }; store.set('studio:flatPrev', JSON.stringify(flat)); // survives a reload / restart
      setShot('top_down'); state.view = { ...camHome(), turn: 0, tilt: 0, x: 0, y: 0 }; state.pose = { ...state.pose, x: 0, y: 0, z: 0 }; }
    else { setShot(flat.shot); state.view = flat.view; state.pose = { ...state.pose, ...flat.pose }; flat = null; try { localStorage.removeItem('studio:flatPrev'); } catch {} }
    $('devFlat').setAttribute('aria-pressed', String(!!flat)); gyroPose = null; dev.zero = dev.now?.clone() ?? null; syncCam(); syncPose(); rebuild({ obj: true, bg: true }); };
  $('devFlat').onclick = () => flatTop(!flat);
  { let prev = null; try { prev = JSON.parse(store.get('studio:flatPrev') || 'null'); } catch {} // the app closed while the flat view was on: put the real view back
    if (prev?.shot) { flat = prev; flatTop(false); } }
  const stop = () => { flatTop(false); dev.es?.close(); dev.es = null; dev.zero = dev.now = null; dev.evid = null; if (gyroPose) { gyroPose = null; liveRelease(); }
    fetch('/device/stop').catch(() => {}); card.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('on'); btn.lastChild.textContent = 'Connect device'; };
  btn.onclick = async () => {
    if (!card.hidden) { card.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; } // the card folds away; the phone stays connected
    card.hidden = false; btn.setAttribute('aria-expanded', 'true');
    if (dev.es) return;
    say('Starting…');
    try { const r = await (await fetch('/device/start')).json(); if (r.error) throw new Error(r.error); dev.url = r.url; dev.ca = r.ca; if (r.caName) $('devCaName').textContent = r.caName; /* the name the iPhone shows (an older certificate keeps its own) */ $('devTrust').dataset.tip = 'Fingerprint ' + (r.fp || '').slice(0, 23) + '…'; }
    catch (e) { say('Could not open the device link'); console.error(e); return; }
    await showQR(); say('Scan with the iPhone camera');
    dev.es = new EventSource('/device/stream');
    dev.es.onmessage = (m) => { const d = JSON.parse(m.data);
      if (d.live) { say('Live · ' + (d.o?.name || 'iPhone'), true); btn.classList.add('on'); btn.lastChild.textContent = 'Device live'; }
      else { say(dev.now ? 'Phone paused — reopen the page' : 'Scan with the iPhone camera'); btn.classList.remove('on'); btn.lastChild.textContent = 'Connect device'; }
      if (d.o) { const q = qOf(d.o); // deadband: a resting phone's sensor jitter (< 0.25 deg) is not motion, so the image can settle and refine
        if (!dev.now || !dev.shown || dev.shown.angleTo(q) > 0.25 * Math.PI / 180) { dev.now = q; dev.shown = q.clone(); follow(); } else dev.now = q; }
      if (dev.evid === null) dev.evid = d.evid; // taps from before this connection are not replayed
      else if (d.evid !== dev.evid) { dev.evid = d.evid; if (d.ev === 'capture') capture(); else if (d.ev === 'zero') recentre(); } };
    dev.es.onerror = () => say('Reconnecting…');
  };
  // one-time trust: the QR switches to the studio's own certificate (plain download, public file); AirDrop works too
  const showQR = async () => { const { drawQR } = await import('./qr.js'), u = dev.trust ? dev.ca : dev.url; drawQR(cv, u, 112); $('devUrl').value = u;
    $('devHint').hidden = dev.trust; $('devSteps').hidden = !dev.trust; $('devAir').hidden = !dev.trust; $('devTrust').textContent = dev.trust ? 'Back to the link' : 'Trust this Mac (once)'; };
  $('devTrust').onclick = () => { if (!dev.url) return; dev.trust = !dev.trust; showQR(); };
  $('devAir').onclick = () => fetch('/device/reveal-ca').catch(() => {});
  $('devForget').onclick = async () => { // retire the studio's certificate on this Mac (the phone's copy is removed on the phone)
    if (!confirm('Remove the ParaMock certificate from this Mac?\n\nIts private key is deleted, so nothing can be signed with it again. The phone link stops until you connect again (a new certificate is made, and the iPhone needs Trust this Mac once more).\n\nOn the iPhone, also delete it: Settings › General › VPN & Device Management › ' + $('devCaName').textContent + ' › Remove Profile.')) return;
    await fetch('/device/forget', { method: 'POST' }).catch(() => {}); stop(); dev.trust = false; dev.url = ''; };
  $('devCap').onclick = capture; $('devZero').onclick = recentre; $('devClear').onclick = clearRot; $('devStop').onclick = stop;
  $('devUrl').onfocus = (e) => e.target.select();
  addEventListener('beforeunload', () => { if (dev.es) navigator.sendBeacon?.('/device/stop'); });
}

// ---------- Universal pad: a docked panel beside the right-hand one, one big XY pad and two axis slots. Pick up any
// slider's icon in the right-hand panel and drop it on a slot: the pad's left-right (slot 1) or up-down (slot 2) then
// drives that value. Dragging an icon out of a slot empties it. The pad reads the value back every frame, so the panel
// and the pad always agree, whichever one moved it.
{
  const panel = $('upanel'), UP = $('uPad'), slots = [...panel.querySelectorAll('.uslot')], AX = ['Left – right', 'Up – down'];
  const STEP = 15, span = () => STEP * Math.floor((UP.clientWidth - 13) / STEP); // the panel pads' matrix: dots 15 px apart, as many as fit
  // the matrix lights up where the ball passes. The resting dots are the panel pads' svg; each lit dot is a small round
  // element over its dot, flashed with a Web Animation of OPACITY and SCALE only. Those run on the compositor, so the
  // fade carries on, smooth, while the page is busy with the exact render after you let go -- the pad stays the thing
  // that moves, which is the point. (No per-frame drawing after release at all.)
  const M = { n: 0, w: 0, run: 0, bx: null, by: null, L: null };
  const ACC = [61, 139, 255]; // the matrix blue; the light itself is a light neon turquoise (css .ulit .lt)
  // a little light just in front of the moving handle, in its direction of travel: the dots it is about to cross
  const ahead = (x0, y0, bx, by, mx, my) => { const m = Math.hypot(mx, my); if (m < 0.5) return 0; const ax = bx + mx / m * 16, ay = by + my / m * 16, d = Math.hypot(x0 - ax, y0 - ay); return d < 24 ? 0.5 * (1 - d / 24) ** 1.5 : 0; };
  const streak = (d) => Math.max(0, 1 - d / 48) ** 1.6; // narrow: the dots on the path shine, a cell out they are nearly dark
  // the exact render takes the page's whole attention for a moment. A fade only runs on its own (on the compositor)
  // once the page has drawn a frame with it, so on release the render waits just that long -- until every lit dot's
  // fade has started -- and then the fade plays on, live and smooth, WHILE the render is busy.
  const LIT = { until: 0 }, afterLight = (fn) => { let t = 0; const go = () => { t = setTimeout(fn, 0); }; const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(go); }); let r2 = 0;
    return { cancel: () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); clearTimeout(t); } }; };
  function lights(host, pts) { // pts: [[x, y], ...] dot centres in the pad (css px)
    host.querySelector(':scope > .ulit')?.remove(); const box = document.createElement('div'); box.className = 'ulit'; box.setAttribute('aria-hidden', 'true');
    const els = pts.map(([x, y]) => { const d = document.createElement('b'); d.style.left = x - 2.5 + 'px'; d.style.top = y - 2.5 + 'px'; d.innerHTML = '<span class="lb"></span><span class="lt"></span>'; box.appendChild(d); return d; }); // each lit dot: a turquoise and a blue layer
    host.appendChild(box); const g0 = new Float32Array(pts.length), t0 = new Float64Array(pts.length);
    return { hit(k, g, o = {}) { // light dot k to g (0..1), unless it is already brighter; it then dims and shrinks back on its own. o: { delay, dur } (ms)
      const now = performance.now() + (o.delay || 0), dur = o.dur || (g > 0.6 ? 1600 : 1870), cur = g0[k] * Math.max(0, 1 - (now - t0[k]) / dur); if (g < 0.06 || g <= cur + 0.04) return;
      g0[k] = g; t0[k] = now; LIT.until = Math.max(LIT.until, now + dur); const e = g * g * (3 - 2 * g), s = (1 + 4 * e) / 5; // 5 px at the brightest, back to the 1 px dot
      const d = els[k], B = d.firstChild, T = d.lastChild; for (const x of [d, T, B]) x.getAnimations().forEach((y) => y.cancel()); // (the turquoise sits on top of the blue)
      // opacity and scale only (the compositor plays them, render or not), no echoes: the dot jumps to its size and
      // a saturated neon turquoise; the COLOUR leaves first (by ~40%), handing over to the matrix blue, and the SIZE
      // lingers longest, shrinking back to the 1 px dot as the blue goes out
      const tm = { duration: dur, delay: o.delay || 0 };
      d.animate([{ transform: `scale(${s})`, easing: 'cubic-bezier(.5, 0, .5, 1)' }, { transform: 'scale(0.2)' }], tm);
      T.animate([{ opacity: e, easing: 'cubic-bezier(.3, .6, .4, 1)' }, { offset: 0.4, opacity: 0 }, { opacity: 0 }], tm);
      B.animate([{ opacity: e }, { offset: 0.7, opacity: e * 0.8 }, { opacity: 0 }], { ...tm, easing: 'cubic-bezier(.4, 0, .6, 1)' }); },
      wave() { // a small, soft wave of light up the matrix, row by row from the bottom: something just clicked into place
        // it starts turquoise and bright at the bottom and fades out as it rises; its pace eases in and out, slowing as it nears the top
        const n = Math.round(Math.sqrt(els.length)), T = 620, io = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const r = n - 1 - j, f = r / Math.max(1, n - 1); this.hit(j * n + i, 0.08 + 0.62 * (1 - f) ** 1.3, { delay: Math.round(T * io(f)), dur: Math.round(820 - 300 * f) }); } } }; // biggest and most turquoise at the bottom (a little short of the trail's peak), smaller and fainter row by row as it rises
  }
  function grid() {
    const w = UP.clientWidth, dpr = devicePixelRatio || 1; if (!w) return;
    if (w !== M.w) { M.w = w; M.n = Math.floor((w - 13) / STEP) + 1; const pts = []; for (let j = 0; j < M.n; j++) for (let i = 0; i < M.n; i++) pts.push([PAD.lo + i * STEP, PAD.lo + j * STEP]); M.L = lights(UP, pts); }
    if (UP.dataset.grid !== w + 'x' + dpr) { UP.dataset.grid = w + 'x' + dpr; const c = []; // the resting matrix: the SAME svg the panel's pads use (r 0.5 dots on half-pixel centres), so the two render alike
      for (let j = 0; j < M.n; j++) for (let i = 0; i < M.n; i++) c.push(`<circle cx="${PAD.lo + i * STEP}" cy="${PAD.lo + j * STEP}" r="0.5"/>`);
      UP.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${w}' viewBox='0 0 ${w} ${w}' fill='${getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()}'>${c.join('')}</svg>`)}")`; }
  }
  function dotsTick() { // while the ball moves: light the dots along the path it took this frame (a fast ball still lights every dot it crossed)
    const { n } = M; if (!n || !ball.on) { M.bx = M.by = null; return (M.run = 0); }
    const sp = span(), bx = PAD.lo + ball.x[0] * sp, by = PAD.lo + (1 - ball.x[1]) * sp, px = M.bx ?? bx, py = M.by ?? by, sx = bx - px, sy = by - py, sl = sx * sx + sy * sy; M.bx = bx; M.by = by;
    if (sl > 0.25) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x0 = PAD.lo + i * STEP, y0 = PAD.lo + j * STEP;
      const u = Math.max(0, Math.min(1, ((x0 - px) * sx + (y0 - py) * sy) / sl)), d = Math.hypot(x0 - (px + u * sx), y0 - (py + u * sy)); if (d < 48) M.L.hit(j * n + i, streak(d)); const l = ahead(x0, y0, bx, by, sx, sy); if (l) M.L.hit(j * n + i, l); }
    M.run = requestAnimationFrame(dotsTick);
  }
  const dotsGo = () => { if (!M.run && !matchMedia('(prefers-reduced-motion: reduce)').matches) M.run = requestAnimationFrame(dotsTick); };
  const fire = (el, t) => el.dispatchEvent(new Event(t, { bubbles: true }));
  const tipOf = (el) => (el?.closest('[data-tip]')?.dataset.tip || '').replace(/:.*$/, '');
  const LIGHT_U = { turn: '°', height: '°', hard: '%', fill: '%' };
  // one channel per control: a value 0..1, how to set it while dragging, how to commit it on release, and its readout
  function chan(id) {
    const [kind, k] = id.split(':');
    if (kind === 'r') { const r = $(k); if (!r || r.hidden) return null; const src = r.closest('.sl'); // a hidden range (texture size: three buttons) is not a slider
      // pose and aperture commit through the live pipeline (their 'change' is a liveRelease); the rest rebuild on 'change'
      const live = k.startsWith('pose-') || k === 't-aperture';
      return { id, src, label: tipOf(r) || r.getAttribute('aria-label'), icon: () => src.querySelector('svg')?.outerHTML || '',
        get: () => (r.value - r.min) / (r.max - r.min || 1),
        set: (f) => { const v = +r.min + f * (r.max - r.min); if (Math.abs(v - r.value) < 1e-9) return; r.value = v; fire(r, 'input'); },
        commit: () => live ? 'live' : (fire(r, 'change'), ''),
        text: () => { const o = outOf(r); return o ? (o.tagName === 'INPUT' ? o.value : o.textContent) : ''; } }; }
    if (kind === 'light') { const r = rng(k), inp = document.querySelector(`[data-in="${k}"]`); if (!r || !inp) return null; const flip = k === 'hard';
      return { id, src: inp.closest('.fld'), label: tipOf(inp), icon: () => inp.closest('.fld').querySelector('svg').outerHTML,
        get: () => flip ? 1 - frac(k) : frac(k),
        set: (f) => { r.value = +r.min + (flip ? 1 - f : f) * (r.max - r.min); state.tune[k] = +r.value; drawPads(); }, live: true, // the pad relights once per frame for both axes
        commit: () => 'live', text: () => inp.value + LIGHT_U[k] }; }
    if (kind === 'surf') { const inp = document.querySelector(`[data-sin="${k}"]`); if (!inp) return null;
      return { id, src: inp.closest('.fld'), label: tipOf(inp), icon: () => inp.closest('.fld').querySelector('svg').outerHTML,
        get: () => (k === 'grain' && state.surf.style === 'none') ? 0 : state.surf[k],
        set: (f) => { const s = state.surf; s[k] = cl01(f); if (k === 'grain' && s.style === 'none' && s.grain > 0.02) s.style = 'vdi'; syncSurf(); }, live: true,
        commit: () => 'live', text: () => inp.value + '%' }; }
    if (kind === 'fx') { const inp = document.querySelector(`[data-fin="${k}"]`); if (!inp) return null;
      return { id, src: inp.closest('.fld'), label: tipOf(inp), icon: () => inp.closest('.fld').querySelector('svg').outerHTML,
        get: () => state.fx[k] ?? 0, set: (f) => { state.fx[k] = cl01(f); syncFx(); }, commit: () => '', text: () => inp.value + '%' }; }
    if (kind === 'tint') { const sw = document.querySelector(`[data-cin="${k}:pick"]`); if (!sw) return null; const name = k === 'bgTint' ? 'Background hue' : 'Set hue';
      // a colour on one axis is its hue: the colour keeps its saturation and brightness (a grey or no colour picks up the last colour used)
      return { id, src: sw.closest('.csw'), label: name, swatch: k,
        icon: () => `<span class="ucsw${offOf(k) ? ' off' : ''}" style="--c:${state[k]}"><input type="color" value="${state[k]}" data-ucin="${k}" aria-label="${name}: pick a colour"></span>`, // a click opens the swatches, like the panel's
        get: () => chsv[k].h / 360,
        set: (f) => { const c = monoOf(k) ? { ...cmem[k] } : { ...chsv[k] }; c.h = Math.min(359.9, Math.max(0, f * 360)); chsv[k] = c; state[k] = hsvToHex(c); if (offOf(k)) state[k] = '#fefefe'; syncColor(); }, live: true,
        commit: () => 'live', text: () => offOf(k) ? 'Off' : state[k].slice(1).toUpperCase() }; }
    return null;
  }
  // which control an icon in the right-hand panel belongs to
  function idOf(el) {
    const csw = el.closest('.csw'); if (csw) { const k = csw.querySelector('input')?.dataset.cin?.split(':')[0]; return k ? 'tint:' + k : null; }
    const svg = el.closest('svg'); if (!svg) return null; const host = svg.parentElement;
    if (host.matches('.sl.ic')) { const r = host.querySelector('input[type=range]'); return r?.id ? 'r:' + r.id : null; }
    if (host.matches('.padcol .fld')) { const i = host.querySelector('input'); if (!i) return null;
      return i.dataset.in ? 'light:' + i.dataset.in : i.dataset.sin ? 'surf:' + i.dataset.sin : i.dataset.fin ? 'fx:' + i.dataset.fin : null; }
    return null;
  }
  // four slots, two columns: X (left-right) and Y (up-down), two slots in each. Slot i sits in column i % 2: 0 X, 1 Y,
  // 2 X, 3 Y. The one handle drives every slot in a column: the first filled one exactly (the dot shows it), the other
  // keeps its own value and moves by the same amount, so two parameters on one axis travel together.
  const NS = 4, axOf = (i) => i % 2, AXN = ['X', 'Y'];
  let ids = Array(NS).fill(null); try { const v = JSON.parse(localStorage.getItem('upad:slots') || '[]'); if (Array.isArray(v)) ids = ids.map((_, i) => (typeof v[i] === 'string' && chan(v[i]) ? v[i] : null)); } catch {}
  for (let i = 0; i < NS; i++) if (ids[i] && ids.indexOf(ids[i]) !== i) ids[i] = null; // one control, one slot
  let C = ids.map((id) => id && chan(id));
  const save = () => { try { localStorage.setItem('upad:slots', JSON.stringify(ids)); } catch {} };
  const usable = (c) => !!c && !c.src?.closest('[hidden]'); // a slider hidden for this item stays in its slot, but the pad leaves it
  const prim = (ax) => [ax, ax + 2].map((i) => C[i]).find(usable) || null; // the slot the dot shows on this axis
  let shown = Array(NS).fill(''), dot = '';
  function paintSlot(i, pop, c = C[i]) {
    const s = slots[i];
    s.classList.toggle('empty', !c); s.classList.toggle('idle', !!c && !usable(c));
    s.querySelector('.uic').innerHTML = c ? c.icon() : '';
    s.querySelector('.unm').textContent = c ? '' : panel.classList.contains('docked') ? 'Drag ' + AXN[axOf(i)] : 'Drag here'; // docked, the slots are one column: each says its axis
    s.querySelector('.uval').textContent = c ? c.text() : '';
    s.setAttribute('aria-label', AXN[axOf(i)] + ' slot ' + (i < 2 ? 1 : 2) + ': ' + (c ? c.label : 'empty'));
    if (c) s.dataset.tip = c.label; else delete s.dataset.tip;
    shown[i] = '';
  }
  function paint() { // value -> dot + readouts (cheap: runs every frame while the panel is open)
    const sp = span(), f = [0, 1].map((a) => { const p = prim(a); return p ? cl01(ball.on ? ball.x[a] : p.get()) : 0.5; }); // while the ball moves it is drawn where it IS, unstepped
    if (UP.classList.contains('none') !== !C.some(Boolean)) UP.classList.toggle('none');
    const key = f.join(); if (key !== dot) { dot = key; const d = UP.querySelector("i"); d.style.left = PAD.lo + f[0] * sp + 'px'; d.style.top = PAD.lo + (1 - f[1]) * sp + 'px'; }
    if (preview) return; // a swap is being previewed: the slots show the preview
    for (let i = 0; i < NS; i++) { const c = C[i]; if (!c) continue; const t = c.text() + '|' + (c.swatch ? state[c.swatch] : '') + usable(c);
      if (t !== shown[i]) { shown[i] = t; slots[i].querySelector('.uval').textContent = c.text(); slots[i].classList.toggle('idle', !usable(c)); if (c.swatch) { const w = slots[i].querySelector('.ucsw'), inp = w?.querySelector('input'); if (!w) slots[i].querySelector('.uic').innerHTML = c.icon(); else { w.style.setProperty('--c', state[c.swatch]); w.classList.toggle('off', offOf(c.swatch)); if (inp && document.activeElement !== inp) inp.value = state[c.swatch]; } } } } // updated in place: an open picker stays open
    const vt = C.map((c, i) => `${AXN[axOf(i)]} ${c ? c.label + ' ' + c.text() : 'empty'}`).join(', '); if (UP.getAttribute('aria-valuetext') !== vt) UP.setAttribute('aria-valuetext', vt);
  }
  const loop = () => { if (document.documentElement.classList.contains('upad')) paint(); requestAnimationFrame(loop); };
  let preview = null; // { from, to }: while an icon from a slot hovers another slot, the two show swapped
  function place(i, id) { // put a control in slot i (null empties it); a control already in another slot leaves it
    if (id) { const j = ids.indexOf(id); if (j >= 0 && j !== i) { ids[j] = null; C[j] = null; paintSlot(j); } }
    ids[i] = id; C[i] = id ? chan(id) : null; paintSlot(i, !!id); save(); dot = ''; paint();
  }
  for (let i = 0; i < NS; i++) paintSlot(i);
  grid(); new ResizeObserver(() => { grid(); dot = ''; }).observe(UP);
  requestAnimationFrame(loop);

  // the pad: x drives slot 1, y slot 2 (top = the slider's maximum); release commits, exactly like the slider would
  const at = (e) => { const r = UP.getBoundingClientRect(), sp = span(); return [(e.clientX - r.left - PAD.lo) / sp, 1 - (e.clientY - r.top - PAD.lo) / sp]; };
  // the control ball has a little weight: it follows the pointer on a critically damped spring (no overshoot, ~0.25 s to
  // settle), and the values follow the BALL, once per frame. A burst of pointer events (120 Hz trackpads send two or
  // three a frame) is one update, the two axes relight together, and the ease gives the preview the frames it needs.
  // Letting go, the ball glides to where you left it and the exact render starts when it comes to rest.
  const W = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 15; // spring rate (1/s): 0 = no weight, instant
  const ball = { on: false, x: [0.5, 0.5], v: [0, 0], to: [0.5, 0.5], held: false, raf: 0, t: 0 };
  const drive = (f) => { let live = false; for (let i = 0; i < NS; i++) { const c = C[i]; if (!usable(c)) continue; const a = axOf(i);
      c.set(cl01(c === prim(a) ? f[a] : ball.base[i] + f[a] - ball.x0[a])); live ||= !!c.live; } if (live) liveDrag(); paint(); }; // the second slot on an axis moves by the same amount from where it was
  const commit = () => { let live = false; for (const c of C) if (usable(c)) live = c.commit() === 'live' || live; if (live) liveRelease(); };
  function roll(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - ball.t) / 1000)); ball.t = now;
    for (const i of [0, 1]) { const d = ball.to[i] - ball.x[i]; if (!W) { ball.x[i] = ball.to[i]; ball.v[i] = 0; continue; }
      ball.v[i] += (W * W * d - 2 * W * ball.v[i]) * dt; ball.x[i] += ball.v[i] * dt; } // semi-implicit Euler: stable at any frame rate
    const rest = [0, 1].every((i) => Math.abs(ball.to[i] - ball.x[i]) < 0.0015 && Math.abs(ball.v[i]) < 0.02);
    if (rest) ball.x = [...ball.to];
    if (ball.x[0] !== ball.last?.[0] || ball.x[1] !== ball.last?.[1]) { ball.last = [...ball.x]; drive(ball.x); } // a still ball costs nothing
    ticker();
    if (rest && !ball.held) { ball.on = false; ball.raf = 0; dot = ''; paint(); ball.cq?.cancel(); ball.cq = afterLight(commit); return; } // at rest and let go: the light's fade gets going, then the exact render runs under it
    ball.raf = requestAnimationFrame(roll);
  }
  // the ticker: a soft, warm tick each time the ball crosses a row or column of the matrix (every 15 px), so it ticks
  // faster as you move faster and stops when the ball rests -- the time picker's detent, quieter and lower. Made with
  // Web Audio on the spot (nothing to load); the speaker in the handle turns it off, remembered.
  let actx = null, lastTick = 0, cell = null, sound = true; try { sound = localStorage.getItem('upad:sound') !== '0'; } catch {}
  function tick(speed, vol = 1, after = 0) { // after: seconds from now, in the AUDIO clock (it keeps time while the page is busy)
    if (!sound) return; const now = performance.now(); if (!after) { if (now - lastTick < 22) return; lastTick = now; } // at most ~45 a second
    try { actx ||= new AudioContext(); if (actx.state === 'suspended') actx.resume();
      const t = actx.currentTime + after, q = Math.min(1, speed), f = actx.createBiquadFilter(), g = actx.createGain();
      f.type = 'lowpass'; f.frequency.value = 4200; f.Q.value = 0.5; // keeps the harmonics, no ring, no bright click
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.085 * vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.038); // dry, with a short soft tail
      f.connect(g).connect(actx.destination);
      const k = panel.classList.contains('docked') ? 1 : 0.8409; // the big card ticks a minor third lower than the mini pad
      const b0 = (329.63 + q * 20) * k, b1 = 246.94 * k; // a musical drop, E4 to the B3 a fourth below (barely higher when quick): easy on the ear // a warm fundamental with its 2nd and 3rd harmonics, softer each: one rounded tone, not a click
      for (const [m, lvl] of [[1, 1], [2, 0.38], [3, 0.14], [6, 0.1]]) { const f0 = b0 * m, f1 = b1 * m; const o = actx.createOscillator(), og = actx.createGain(); o.type = 'sine'; // + a high overtone (~2 kHz) on top, for a little sparkle
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.03); og.gain.value = lvl; o.connect(og).connect(f); o.start(t); o.stop(t + 0.045); } } catch {}
  }
  // letting go of a moving ball: the ball stops (the value is what you see), but the ticks run down like a wheel
  // coming to rest -- a few more, further apart and softer, scaled by how fast it was going
  function tickTail(speed) { // like a train coming to a stop: it starts at the pace the handle had, and each gap grows
    // by a steady factor (a smooth deceleration), quieter as it goes, until it is a slow, last few clicks
    if (!sound || speed < 0.1) return; let iv = Math.min(0.12, Math.max(0.03, 1 / (speed * 40))), at = 0, vol = 0.8;
    const ts = []; for (let i = 0, extra = 2; i < 16 && (iv < 0.5 || extra-- > 0); i++) { at += iv; ts.push([at, vol]); iv *= 1.24; vol *= 0.86; }
    // the last, slowest clicks drop off: it never runs on long after the handle has stopped
    const end = ts.length ? ts[ts.length - 1][0] : 0, cut = Math.min(end, 1.2); // the run-down is over ~1.2 s after the handle stops
    ts.forEach(([t, v], i) => { if (t <= cut + 1e-6) tick(speed * 0.6 ** (i + 1), v, t); }); } // all scheduled now, in the audio clock
  function ticker() { const sp = span(), px = ball.x[0] * sp, py = ball.x[1] * sp, c = [Math.round(px / STEP), Math.round(py / STEP)];
    if (cell && (c[0] !== cell[0] || c[1] !== cell[1])) tick(Math.hypot(ball.v[0], ball.v[1]) / 3); cell = c; }
  const sBtn = $('uSound'), syncSound = () => { sBtn.setAttribute('aria-pressed', String(sound)); sBtn.dataset.tip = sound ? 'Sound on' : 'Sound off'; sBtn.setAttribute('aria-label', sound ? 'Turn the pad sound off' : 'Turn the pad sound on');
    sBtn.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h3l4 3.5v-11L7 10z"/>${sound ? '<path d="M15 9.5a3.5 3.5 0 0 1 0 5M17.5 7.5a6.5 6.5 0 0 1 0 9"/>' : '<path d="M15.5 10l4 4M19.5 10l-4 4"/>'}</svg>`; };
  sBtn.addEventListener('pointerdown', (e) => e.stopPropagation()); // not a handle drag
  sBtn.onclick = () => { sound = !sound; try { localStorage.setItem('upad:sound', sound ? '1' : '0'); } catch {} syncSound(); if (sound) tick(0.3); }; syncSound();
  const aim = (f, held) => { ball.to = f.map(cl01); ball.held = held; dotsGo(); ball.cq?.cancel(); // taken again before the render began: it waits for this release
    if (!ball.on) { ball.on = true; ball.x = [0, 1].map((a) => { const p = prim(a); return p ? cl01(p.get()) : 0.5; }); ball.x0 = [...ball.x]; ball.base = C.map((c) => (usable(c) ? c.get() : 0)); ball.v = [0, 0]; ball.last = null; cell = null; }
    if (!ball.raf) { ball.t = performance.now(); ball.raf = requestAnimationFrame(roll); } };
  const cap = (fn, id) => { try { UP[fn](id); } catch {} };
  UP.onpointerdown = (e) => { if (e.button > 0 || !C.some(usable)) return; e.preventDefault(); document.activeElement?.blur?.(); UP.focus({ preventScroll: true, focusVisible: false });
    lockDrag(true); cap('setPointerCapture', e.pointerId); ball.down = [e.clientX, e.clientY]; ball.moved = false; aim(at(e), true); };
  UP.onpointermove = (e) => { if (!UP.hasPointerCapture(e.pointerId)) return; if (ball.down && Math.hypot(e.clientX - ball.down[0], e.clientY - ball.down[1]) > 3) ball.moved = true; aim(at(e), true); };
  UP.onpointerup = (e) => { if (UP.hasPointerCapture(e.pointerId)) cap('releasePointerCapture', e.pointerId); };
  UP.onlostpointercapture = () => { lockDrag(false); if (!ball.on) return; if (ball.moved) { tickTail(Math.hypot(ball.v[0], ball.v[1]) / 3); ball.to = [...ball.x]; ball.v = [0, 0]; } ball.held = false; }; // let go after a drag: the ball stops where it is (what you see is what you get); after a tap it glides to the tapped point; then it commits
  UP.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault();
    const m = e.shiftKey ? 0.1 : 0.02, f = ball.on ? ball.to : [0, 1].map((a) => prim(a)?.get() ?? 0.5); aim([f[0] + d[0] * m, f[1] + d[1] * m], false); };

  // drag an icon: from the right-hand panel into a slot, from one slot to the other (they swap), or out of a slot (it empties)
  let pick = null;
  const slotAt = (x, y) => slots.find((s) => { const r = s.getBoundingClientRect(); return x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6; });
  function start(e, id, from, srcEl, html) {
    if (e.button > 0) return; e.preventDefault(); e.stopPropagation();
    pick = { id, from, srcEl, html, x: e.clientX, y: e.clientY, on: false, pid: e.pointerId };
  }
  document.addEventListener('pointerdown', (e) => {
    if (!document.documentElement.classList.contains('upad')) return;
    const sl = e.target.closest?.('.uslot'); if (sl) { const i = +sl.dataset.slot; if (!C[i]) return;
      // a colour's swatch is also its picker: grabbing it and moving picks the colour up (the swatch is the icon you
      // carry); a plain click still opens the picker
      if (e.target.closest('input')) { if (e.button > 0) return; pick = { id: ids[i], from: i, srcEl: sl, html: C[i].icon(), x: e.clientX, y: e.clientY, on: false, pid: e.pointerId, soft: true }; return; }
      start(e, ids[i], i, sl, C[i].icon()); return; } // a filled slot picks up anywhere
    if (!e.target.closest?.('aside')) return;
    const t = e.target.closest('.csw') || e.target.closest('svg'); if (!t) return;
    const id = idOf(t); if (!id) return; const c = chan(id); if (!c) return;
    // a colour swatch is also its picker: only a drag picks it up, a plain click still opens the swatches
    if (t.matches('.csw')) { pick = { id, from: -1, srcEl: t, html: c.icon(), x: e.clientX, y: e.clientY, on: false, pid: e.pointerId, soft: true }; return; }
    start(e, id, -1, t, c.icon());
  }, true);
  addEventListener('pointermove', (e) => {
    if (!pick || e.pointerId !== pick.pid) return;
    if (!pick.on) { if (Math.hypot(e.clientX - pick.x, e.clientY - pick.y) < 4) return;
      pick.on = true; const g = pick.ghost = document.createElement('div'); g.className = 'ughost'; g.innerHTML = pick.html; document.body.appendChild(g);
      document.body.classList.add('icondrag'); lockDrag(true); hideTip?.();
      if (pick.from >= 0) slots[pick.from].classList.add('from'); else pick.srcEl.classList.add('srcdrag'); }
    e.preventDefault();
    pick.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; // at its own size: the icon never grows or shrinks on the way
    const s = slotAt(e.clientX, e.clientY); for (const o of slots) o.classList.toggle('over', o === s);
    pick.ghost.classList.toggle('out', !s && pick.from >= 0);
    if (pick.from >= 0) { const to = s && s !== slots[pick.from] ? +s.dataset.slot : -1; if (to !== (preview?.to ?? -1)) showPreview(pick.from, to); }
  }, { passive: false });
  // the swap preview: hovering a slot with an icon taken from another slot, the hovered slot's occupant slides over
  // into the slot you took it from, and the hovered slot shows what you hold (dimmed: not yet placed). Move off and it
  // slides back. Nothing changes until you let go.
  function slide(el, fromRect) { const r = el.getBoundingClientRect(), dx = Math.round(fromRect.left - r.left), dy = Math.round(fromRect.top - r.top); if (!dx && !dy) return;
    for (const k of el.children) { k.style.transition = 'none'; k.style.transform = `translate(${dx}px, ${dy}px)`; } void el.offsetWidth;
    for (const k of el.children) { k.style.transition = 'transform var(--t-state) var(--e-state)'; k.style.transform = ''; } }
  function showPreview(from, to) {
    const old = preview; preview = to >= 0 ? { from, to } : null;
    const rFrom = slots[from].getBoundingClientRect(), rTo = to >= 0 ? slots[to].getBoundingClientRect() : old ? slots[old.to].getBoundingClientRect() : null;
    for (let k = 0; k < NS; k++) { paintSlot(k); slots[k].classList.remove('incoming'); }
    if (old && !preview) { slots[from].classList.add('from'); if (C[old.to]) slide(slots[old.to], rFrom); return; } // back: the occupant slides home
    if (!preview) { slots[from].classList.add('from'); return; }
    if (old) { paintSlot(old.to); } // a different target: the previous one is back as it was
    slots[from].classList.remove('from');
    paintSlot(from, false, C[to]); if (C[to]) slide(slots[from], rTo); // the occupant moves over to where the icon came from
    paintSlot(to, false, C[from]); slots[to].classList.add('incoming'); // and the held icon shows where it would land
  }
  const end = (e, cancel) => {
    if (!pick || e.pointerId !== pick.pid) return; const p = pick; pick = null;
    if (!p.on) return; // a plain click: nothing was dragged
    const s = cancel ? null : slotAt(e.clientX, e.clientY);
    p.ghost.remove(); document.body.classList.remove('icondrag'); lockDrag(false); p.srcEl.classList.remove('srcdrag');
    for (const o of slots) o.classList.remove('over', 'from');
    const pv = preview; preview = null; for (const o of slots) o.classList.remove('incoming');
    if (s) { const i = +s.dataset.slot; if (p.from >= 0 && p.from !== i) { const other = ids[i]; ids[i] = p.id; C[i] = chan(p.id); ids[p.from] = other; C[p.from] = other ? chan(other) : null; paintSlot(i, !pv); paintSlot(p.from); save(); dot = ''; paint(); M.L?.wave(); } // the swap you saw is the swap you get
      else if (p.from < 0) { place(i, p.id); M.L?.wave(); } else for (let k = 0; k < NS; k++) paintSlot(k); }
    else if (p.from >= 0 && !cancel) { for (let k = 0; k < NS; k++) paintSlot(k); place(p.from, null); } // dragged out of its slot: the slot is empty again
    else for (let k = 0; k < NS; k++) paintSlot(k);
    // the click that follows a drag must not open the colour swatches or focus the slider
    const eat = (ev) => { ev.preventDefault(); ev.stopPropagation(); }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 0); // only the click this release makes
  };
  addEventListener('pointerup', (e) => end(e, false));
  addEventListener('pointercancel', (e) => end(e, true));
  // a colour swatch drag: its picker must not open when the pointer was dragged away
  document.addEventListener('click', (e) => { if (e.target.closest?.('.csw') && pick?.on) e.preventDefault(); }, true);


  // floating: the card sits over the render, at whole pixels. Dragged by its handle; within 24 px of the right-hand
  // panel (or of its top) it snaps there, 8 px off. Where it was left is remembered; a snapped card follows the panel.
  const GAP = 8, MAG = 24, aside = document.querySelector('aside'), handle = $('uHandle');
  let pos = { snapX: true, snapY: true, x: 0, y: 0 }; try { Object.assign(pos, JSON.parse(localStorage.getItem('upad:pos') || '{}')); } catch {}
  function bounds() { const m = document.querySelector('main').getBoundingClientRect(), a = aside.getBoundingClientRect();
    return { l: Math.round(m.left) + GAP, t: Math.round(m.top) + GAP, r: Math.round(a.left) - GAP, b: Math.round(m.bottom) - GAP, sx: Math.round(a.left) - GAP - panel.offsetWidth, sy: Math.round(a.top) + GAP }; }
  // stuck to the right-hand panel, the card is a mini pad (the size of the panel's own pads: 103 px, 7 x 7 dots, its
  // slots stacked); pulled away from the panel it grows back into the big card. It is never inside the panel: it sits
  // against its edge, over the render, like the big card does.
  const MINI_OUT = 80; // px the pointer must travel left of the mini card before it lets go and grows (no flicker at the edge)
  function setMini(on) { pos.mini = on; if (panel.classList.contains('docked') === on) return; panel.classList.toggle('docked', on); for (let k = 0; k < NS; k++) paintSlot(k); }
  function put(x, y, snap) { const B0 = bounds(), w = panel.offsetWidth, h = panel.offsetHeight, by = B0.b - h; // by: resting on the bottom
    const sx = Math.round(aside.getBoundingClientRect().left) - GAP - w;
    if (snap) { pos.snapX = Math.abs(x - sx) <= MAG || (pos.mini && x > sx - MINI_OUT); pos.snapY = Math.abs(y - B0.sy) <= MAG ? true : Math.abs(y - by) <= MAG ? 'bottom' : false; }
    if (pos.snapX) x = sx; if (pos.snapY === true) y = B0.sy; else if (pos.snapY === 'bottom') y = by;
    x = Math.round(Math.min(Math.max(x, B0.l), B0.r - w)); y = Math.round(Math.min(Math.max(y, B0.t), Math.max(B0.t, by)));
    const dp = devicePixelRatio || 1; x = Math.round(x * dp) / dp; y = Math.round(y * dp) / dp; // on whole DEVICE pixels, at any scale
    // placed with left / top, not a transform: a transformed (or fixed) card is drawn in its own compositor layer, and
    // on a Retina screen that resampled the matrix -- its dots came out softer than the panel pads'
    pos.x = x; pos.y = y; panel.style.left = x + 'px'; panel.style.top = y + 'px'; panel.classList.add('placed'); }
  // the size follows the stickiness: stuck = mini, free = big (re-placed so it stays against the panel / under the pointer)
  function fitSize(px, py, g) { const want = !!pos.snapX; if (want === !!pos.mini) return false; const w0 = panel.offsetWidth; setMini(want); const w1 = panel.offsetWidth;
    if (g) { g.dx = Math.max(12, Math.min(w1 - 12, g.dx * w1 / w0));
      if (!want) { const sxB = Math.round(aside.getBoundingClientRect().left) - GAP - w1, x = Math.min(px - g.dx, sxB - MAG - 16); g.dx = px - x; } } // grown: clear of the snap zone, so it does not stick straight back
    return true; }
  const place0 = () => requestAnimationFrame(() => { put(pos.x, pos.y, false); if (fitSize()) put(pos.x, pos.y, false); });
  setMini(!!pos.snapX);
  addEventListener('resize', place0); new ResizeObserver(place0).observe(document.querySelector('main')); place0();
  { let g = null; const savePos = () => { try { localStorage.setItem('upad:pos', JSON.stringify(pos)); } catch {} };
    handle.addEventListener('pointerdown', (e) => { if (e.button > 0 || e.target.closest('button')) return; e.preventDefault();
      g = { dx: e.clientX - pos.x, dy: e.clientY - pos.y, id: e.pointerId }; handle.setPointerCapture(e.pointerId); panel.classList.add('moving'); lockDrag(true); hideTip?.(); });
    handle.addEventListener('pointermove', (e) => { if (!g || e.pointerId !== g.id) return;
      put(e.clientX - g.dx, e.clientY - g.dy, true);
      if (fitSize(e.clientX, e.clientY, g)) { put(e.clientX - g.dx, e.clientY - g.dy, false); if (pos.mini) { g.dx = e.clientX - pos.x; g.dy = e.clientY - pos.y; } } }); // just shrunk: it sits against the panel, and the pointer keeps hold where it is
    const drop = () => { if (!g) return; g = null; panel.classList.remove('moving'); lockDrag(false); savePos(); };
    handle.addEventListener('pointerup', drop); handle.addEventListener('lostpointercapture', drop);
    handle.addEventListener('dblclick', () => { pos.snapX = pos.snapY = true; put(0, 0, false); if (fitSize()) put(0, 0, false); savePos(); }); } // double-click: back against the panel (mini)
  // a colour in a slot: its swatch is a colour picker too, and it drives the panel's own picker (one pipeline, both in step)
  for (const t of ['input', 'change']) panel.addEventListener(t, (e) => { const k = e.target.dataset?.ucin; if (!k) return;
    const sw = document.querySelector(`[data-cin="${k}:pick"]`); sw.value = e.target.value; sw.dispatchEvent(new Event(t, { bubbles: true })); });
  // ---------- every small pad in the right-hand panel feels the same as the universal pad: the handle has the same weight
  // (it follows the pointer on the same spring and stops where it is on release), the dots round it light up and fade,
  // and it ticks as it crosses the matrix. Done as a layer in front of each pad's own handlers: the pad still does
  // exactly what it did, it is just fed the ball's eased position instead of the raw pointer.
  const fake = new WeakSet(), FEEL = { el: null, pid: 0, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, raf: 0, t: 0, cell: null };
  const send = (el, type, x, y, src) => { const e = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: src.pointerId, pointerType: src.pointerType, isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: 1 }); fake.add(e); el.dispatchEvent(e); };
  const ballAt = (el) => { const r = el.querySelector('i').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const lit = new Map(); // pad -> { L, w, run, px, py }
  function litOf(el) { const w = el.clientWidth, h = el.clientHeight; let P = lit.get(el); if (P && P.w === w && P.h === h) return P;
    const sx = Math.floor((w - 12) / 6), sy = Math.floor((h - 12) / 6), pts = []; for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) pts.push([PAD.lo + i * sx, PAD.lo + j * sy]);
    P = { L: lights(el, pts), pts, w, h, run: 0, px: null, py: null }; lit.set(el, P); return P; }
  function litTick(el) { // while its handle moves: light the dots along the path (the fade itself runs on the compositor)
    const P = litOf(el); if (FEEL.el !== el || !P.w) { P.px = P.py = null; return (P.run = 0); }
    const r = el.getBoundingClientRect(), [bxC, byC] = ballAt(el), bx = bxC - r.left, by = byC - r.top, px = P.px ?? bx, py = P.py ?? by, mx = bx - px, my = by - py, sl = mx * mx + my * my; P.px = bx; P.py = by;
    if (sl > 0.25) P.pts.forEach(([x0, y0], k) => { const u = Math.max(0, Math.min(1, ((x0 - px) * mx + (y0 - py) * my) / sl)), d = Math.hypot(x0 - (px + u * mx), y0 - (py + u * my)); if (d < 48) P.L.hit(k, streak(d)); const l = ahead(x0, y0, bx, by, mx, my); if (l) P.L.hit(k, l); });
    P.run = requestAnimationFrame(() => litTick(el));
  }
  const litGo = (el) => { const P = litOf(el); if (!P.run && W) P.run = requestAnimationFrame(() => litTick(el)); };
  function feelRoll(now) {
    const F = FEEL; if (!F.el) return (F.raf = 0); const dt = Math.min(0.05, Math.max(0.001, (now - F.t) / 1000)); F.t = now;
    F.vx += (W * W * (F.tx - F.x) - 2 * W * F.vx) * dt; F.x += F.vx * dt; F.vy += (W * W * (F.ty - F.y) - 2 * W * F.vy) * dt; F.y += F.vy * dt;
    send(F.el, 'pointermove', F.x, F.y, F.src);
    const sx = Math.floor((F.el.clientWidth - 12) / 6) || 15, r = F.el.getBoundingClientRect(), cell = [Math.round((F.x - r.left) / sx), Math.round((F.y - r.top) / sx)];
    F.cell = cell; // the panel's small pads are silent: only the universal pad ticks
    F.raf = requestAnimationFrame(feelRoll);
  }
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest?.('aside .pad'); if (!el || fake.has(e) || e.button > 0 || !W) return;
    if (heldRel) { heldRel.t.cancel(); heldRel = null; }
    e.stopImmediatePropagation(); e.preventDefault(); const [x, y] = ballAt(el); // the pad takes hold where its handle IS: no jump
    Object.assign(FEEL, { el, pid: e.pointerId, src: e, x, y, vx: 0, vy: 0, tx: e.clientX, ty: e.clientY, t: performance.now(), cell: null, dx: e.clientX, dy: e.clientY, moved: false });
    send(el, 'pointerdown', x, y, e); litGo(el); if (!FEEL.raf) FEEL.raf = requestAnimationFrame(feelRoll);
  }, true);
  document.addEventListener('pointermove', (e) => { if (!FEEL.el || fake.has(e) || e.pointerId !== FEEL.pid) return; e.stopImmediatePropagation(); FEEL.tx = e.clientX; FEEL.ty = e.clientY; if (Math.hypot(e.clientX - FEEL.dx, e.clientY - FEEL.dy) > 3) FEEL.moved = true; }, true);
  // a small pad commits in its own 'lostpointercapture'; after a drag, hold that until the light has faded (the page
  // stays responsive: the drag lock is lifted at once)
  let heldRel = null;
  document.addEventListener('lostpointercapture', (e) => { const el = e.target.closest?.('aside .pad'); if (!el || fake.has(e) || !FEEL.relMoved || FEEL.relEl !== el) return;
    e.stopImmediatePropagation(); lockDrag(false); FEEL.relEl = null; heldRel?.t.cancel();
    heldRel = { el, t: afterLight(() => { heldRel = null; const l = new Event('lostpointercapture'); fake.add(l); el.dispatchEvent(l); }) }; }, true);
  const feelEnd = (e) => { if (!FEEL.el || fake.has(e) || e.pointerId !== FEEL.pid) return; cancelAnimationFrame(FEEL.raf); FEEL.raf = 0; const el = FEEL.el, tap = !FEEL.moved && e.type === 'pointerup'; FEEL.el = null; FEEL.relEl = el; FEEL.relMoved = !tap;
    // let go after a drag: the handle stays where it is and the pad's own release commits it. A tap: the value goes to
    // the tapped point, as it always did (the pad takes it, then commits)
    if (tap) setTimeout(() => { send(el, 'pointerdown', FEEL.tx, FEEL.ty, FEEL.src); const l = new Event('lostpointercapture'); fake.add(l); el.dispatchEvent(l); }, 0); };
  document.addEventListener('pointerup', feelEnd, true); document.addEventListener('pointercancel', feelEnd, true);
  // the universal pad's ball uses the same dot light (its canvas) and tick; nothing more to share
  // show / hide the panel (remembered); the frame refits to the space left
  const btn = $('upadBtn'), setOpen = (on) => { document.documentElement.classList.toggle('upad', on); btn.setAttribute('aria-pressed', String(on)); try { localStorage.setItem('upad:open', on ? '1' : '0'); } catch {} if (on) { place0(); grid(); dot = ''; } };
  btn.onclick = () => setOpen(!document.documentElement.classList.contains('upad'));
  btn.setAttribute('aria-pressed', String(document.documentElement.classList.contains('upad')));
}
