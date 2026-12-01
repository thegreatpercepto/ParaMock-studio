# Mockup Library — Graph

The map of the library. Navigate by following edges, not by searching. **Update this file whenever a node or edge changes.**

Edge types: `reads` (data), `imports` (code), `produces` (output files), `drives` (calls at runtime), `uses` (material/look by name).

```mermaid
graph LR
  HS[house_style.json] -->|reads| GR[pipeline/grade.py]
  HS -->|reads| CORE[studio/core.js]
  GR -->|imports| DEV[pipeline/develop.py]
  DEV -->|imports| SRV[studio/server.py]
  TX[pipeline/textures.py] -->|produces| TEX[studio/tex/*]
  TEX -->|reads| CORE
  CORE -->|imports| APP[studio/app.js + index.html = STUDIO]
  CORE -->|imports| REN[studio/render.js + render.html]
  CORE -->|imports| TEST[studio/test.html]
  BATCH[studio/batch.html] -->|drives| REN
  CHK[studio/checks.html] -->|drives| REN
  APP -->|POST /develop| SRV
  REN -->|POST /develop| SRV
  SRV -->|produces| OUT[renders/*, backdrops/*]
  AN[pipeline/analyze.py] -->|reads| OUT
  SPEC[STYLE_SPEC.md] -.documents.- HS
```

## core.js, the scene graph

```mermaid
graph TD
  FIN[finish = house_style.looks key] -->|useFinish| CTX[CTX: set plastic + tune]
  FIN -->|slots frame/keys/label/...| OBJ[BUILDERS: 17 objects]
  CTX -->|setMat| SC[buildScene: 10 scenes]
  SHOT[SHOTS: 4 rigid angles] -->|POSE table| OBJ
  SHOT -->|aim/k scaled by item size| CAM[camera]
  SC -->|SCENE_LIGHT| LIT[sceneLights: key + rim + optional spot]
  TUNE[Adjust drawer: hard/fill/turn/height, grain/size/depth/gloss] --> CTX
  TUNE --> LIT
  OBJ --> CS[directional contact shadow]
  LIT --> CS
  BD[BACKDROPS: spot, plain, none] -->|backdropShows scene, shot| PLATE[composited behind the set]
  PLATE -->|GLASS items: set as scene.background first| OBJ
```

| Node | Key parts | Edges |
|---|---|---|
| `makeMat(name, extra, span, tune)` | grain at real cm scale; speckle map unless artwork given | reads `house_style.materials`, `tex/grain_*.png` |
| `faceMat` / `paperFace` | printed faces: artwork colour + finish surface response; paper for print items | uses finish `frame` slot |
| `BUILDERS` | phone · panel · box · mailer · bottle · wine · pump · jar · cream_jar (glass) · can · pouch · book · magazine · poster · banner · card · letter | `OBJECT_GROUPS` = devices / packaging / print |
| `GLASS` | items with real transmission (cream_jar: solid glass shell, cream, ink on glass) | app.js `glassPlate`: plate rendered first → `scene.background`, so refraction sees the backdrop |
| `POSE` | per object × angle: flat · stand · lean (strut or slotted base) · side · tilt (floating, ~20°) | fixed |
| `placeObject` | applies the pose, returns footprint for the contact shadow | |
| `SCENES` + `buildScene(kind, surface, s)` | plinth · table · steps · wall · sweep · niche · open box · pedestal+spot · shelf · pavement; scaled by item size | `slab`/`reliefPlate` (surfaces: plain · ribs · ripple) |
| `SCENE_LIGHT` | per scene: key turn/height, key/rim/fill multipliers, spot | read by `sceneLights` |
| `SHOTS` | hero_3q · standing · top_down (lower key so shadows fall one way) · low_3q; framing rigid in item units | `objectScene` |
| `WALLED`, `backdropShows` | no plate in the top view or in walled scenes; the UI greys those swatches | `app.js plateOn` |
| `backdropScene` | spot · plain (generic for now; reference plates removed at user request) | `plateScene`, materials `wall_dark`, `room_paint` |
| `terrainScene` | GRT mountains, library batch only (not in the studio) | batch.html → render.html |
| `Accumulator`, `GRADE_GLSL` | float accumulation; preview port of grade.py | |
| `asArt` → `useMask`, `artGain` | design materials are tagged; a mask pass marks where the design shows; its white point = brightest 0.5% | preview `artGrade` (GLSL) · export: mask appended to the POST → server.py → `grade._art` |

## Data
| Node | Holds | Read by |
|---|---|---|
| `house_style.json` | camera, light rig, grade, `materials` (PBR presets incl. reference-calibrated backdrop materials), `looks` (21 finishes: object slots + set plastic + light defaults) | grade.py, core.js |
| `studio/tex/grain_{vdi,coarse,sand,soft}.png`, `speckle_albedo.png` | moulded-plastic grain library | `makeMat` |
| `studio/tex/terrain.bin` | GRT-style heightfield | `terrainGeometry` |

## Studio panel → code
| Control | Values | Code |
|---|---|---|
| Rail: object | 17 items in 3 groups | `OBJECTS`, `OBJECT_GROUPS` |
| Rail: angle | Three-quarter · Front · Top · Low three-quarter | `SHOTS` |
| Finish (master) | 21 finishes | `looks` → `useFinish` |
| Panel (virtual item only) | width · height · corner · depth · height follows artwork | `PANEL_DEFAULT`, `buildPanel` |
| Scene | 10 | `SCENES`, `SCENE_LIGHT` |
| Surface | plain · ribs · ripple | `SURFACES` |
| Backdrop | spot · plain · none (greyed where it can't show) | `BACKDROPS`, `backdropShows` |
| Adjust | light + texture fine control | `finishDefaults`, `CTX.tune` |
| Size | 4:3 · 1:1 · 4:3 L · 16:9 | `FORMATS` in app.js |

## Reference → texture lineage
| Reference | Became |
|---|---|
| Egeon render | light rig, tonal targets |
| Akio Hiroshi | base of every set: moulded plastics + grain library |
| GRT | `terrainScene` (library batch plates only) |
| Car headlight | `satin_grey_paint` (finish "Satin paint"); no glass |
| White clock | finish "Clay" (artwork embossed) |
| Projection set (refs 6–11) | backdrop `spot` (6, 7); surfaces `ribs`, `ripple`; other plates removed |
| Cream-jar reference (mockups-design) | item `cream_jar`: thick clear glass (`jar_glass`), `cream`, ink print, tilt pose |
| mockups-design.com packaging page 2 | items mailer, wine, pump, jar, can, pouch; finishes Kraft, Foil |

## Tests
| Node | Proves |
|---|---|
| `studio/test.html` | builds + renders every pair of main axes in full (finish × object × angle, scene × object × angle, surface × scene × object, backdrop × finish), cutouts, panel and Adjust extremes |
| `studio/checks.html` | graded renders: every backdrop alone (`?only=bd`), objects composited over plates (`?only=obj`) → `renders/check/` |

## Outputs
| Node | Produced by |
|---|---|
| `renders/studio/*` | Studio export |
| `renders/check/*`, `renders/plates/*` | checks.html |
| `renders/raw/*.npy` | develop.py (linear copies for re-grading) |
| `backdrops/*` | batch.html (terrain), backdrops.py (2D plates) |

## Photo textures (added)
| Node | Holds | Edges |
|---|---|---|
| `~/Downloads/images_textures/textures_seamless/` | 36 seamless albedo PNGs (≤2048), `depth/*_height.png` (16-bit) + `*_normal.png`, `INDEX.md`, `manifest.json` | made by scratchpad `make_tiles.py`, `make_depth.py` |
| `studio/tex/photo/` | web copies: `*_albedo.jpg`, `*_normal.png` (1024), `*_thumb.jpg`, `photo.json` (id, label, tile_cm, roughness, metalness, sheen) | read by core.js `PHOTO` |
| core.js `PHOTO`, `photoMat` | every photo texture is a Surface (`tex_<file>`), tiled at real size on whatever the item stands on; house light rig + grade unchanged | `SURFACES` → `slab` |
| test.html `?only=photo` | every photo surface × every scene (360), last run 0 failures | |

## Phone-only focus (current)
- Bottles, wine bottle, pump bottle and can are **removed** (builders, poses, icons, checks).
- `ACTIVE_OBJECTS` (core.js) = `{phone}`. Every other item button is disabled with a temporary red overlay (`.tool.locked` in index.html). Delete the set entry / class to unlock.
- Photo surfaces: studio albedo is greyscale with **halved fine baked shading** (de-lit), and normals run at 0.85. Relief now comes from the light, so Angle/Height/Hard visibly change the texture. Check page: `studio/texcheck.html?ids=…&turn=&height=&hard=`.
- Python venv now lives in `mockup-library/.venv` (the old one was in a temp folder that got wiped).

## Pristine textures, material classes, wear, size
- `pipeline/clean_textures.py` (persistent): textures_seamless → `clean/` (pristine colour + height + normal, 1024, tileable) and studio/tex/photo (grey de-lit albedo, normal, thumb, `photo.json`, `debris.png`).
  Specks/scratches/hairs removed with wrap-around median outlier replacement; regular patterns skipped (their peaks are the pattern).
- `photo.json` per texture: `cls`, `profile` (flat · fluff · brushed · fine), tile_cm, roughness, metalness, sheen, specular, normal_scale, `brush_angle` (brushed only). Overrides for review notes live in `OVERRIDE` in the script.
- core.js `photoMat`: fluff → sheen 1, no gloss, tiny relief; brushed → anisotropy along `brush_angle` + faint iridescence (spectral split); flat → matte, low relief.
- Wear = separate layer: `debris.png` (R dust, G scratches, B smudges) blended in-shader at a fixed 30 cm scale; studio "Wear" chips + Amount; `CTX.debris`.
- Texture size: Big (as reviewed) · Medium ×0.5 · Small ×0.25 (`CTX.texScale`).

## Repeat-breaking + wear rules
- photo.json `notile`: core.js `noTile()` samples albedo + normal with a random offset per jittered cell (1.7 cells per tile), soft-blended and variance-preserving, so tiles never line up. On: walnut laminate, walnut veneer, ginger fur, felt suede, rippled glass, black matte plastic, scratched black metal, smudged black plastic.
- `flat_low` (clean_textures.py): flattens slow light/dark patches (lattices at a finer scale): mesh foam, metal weave + the above.
- Wear: `wearAt()` mixes debris.png at two unrelated scales/rotations under a slow mask, with uneven density, so it hides the texture's repeat. debris.png sizes are log-spread (dust 0.4–3 px clumps, scratches 1–50% of a tile, multi-scale smudges).
- photo.json `wear`: allowed kinds per class (fur: dust · suede/fabric/weave/board: dust + smudge · mineral: dust + scratch · rest: all). The studio hides the chips that don't apply, and the whole Wear group on non-photo surfaces.

## Wear v2 + scene cut
- `pipeline/wear.py` → debris.png 2048 (R dust 18 cm/tile, G scratches 40 cm, B smudges 30 cm; `WEAR_CM` in core.js). Dust: sparse sub-mm specks + lint fibres, clustered. Scratches: off-centre swirl arcs, parallel wipe bundles, a few long broken scratches. Smudges: partial ridged fingerprints in handling clusters + streaked wipe smears.
- Shader: wear acts mainly on roughness (dust/scratches scatter; grease dulls gloss, polishes matte), light colour shift only.
- Scenes kept: plinth, table, niche, pedestal + spot, shelf (steps, wall, sweep, open box, pavement removed).

## Devices to spec (core.js `DEVICES`)
- iPhone 18 Pro (`phone`): 150.0 × 71.9 × 8.75 mm; screen from the 1206 × 2622 px @ 460 ppi grid, 62 pt display corners, Dynamic Island 13.5 × 6.1 mm at 11 pt; camera plateau + triple lens + flash/LiDAR; Action button + volume left, side button + flush Camera Control right; antenna bands; USB-C 9.0 × 3.3 mm, screws, speaker + mic holes. Button/port positions approximate (Apple doesn't publish them).
- iPhone Duo (`duo`): open 117.8 × 164.6 × 5.2 mm, folded 117.8 × 84.1 × 11.3 mm, 7.6″ inner / 5.4″ outer at 1.41:1, vertical Dynamic Island on the side, micro-blasted hinge. Poses: half (L-shaped ~105°) · open flat · folded (outer display up).
- `deviceScreen()` draws artwork at the panel's real active area; the artwork tile names the pixel size (phone 1206 × 2622, Duo inner 1878 × 2670 / outer 2034 × 1398).
- Scene `studio`: seamless light-grey cyclorama with a large soft source (Apple product-page look); always soft regardless of finish.
- Checks: `studio/devcheck.html?objects=&shots=&set=&look=`.

## UI layout (impeccable pass, 2026-11-26)
index.html: top bar (#status readout · #fmt · #quality · #export) / rail = items only (.objgroup ×3) / main = #view + #shots segmented under it / aside = artwork, Finish, panelGroup, Scene, Surface(+texSize, wear), Backdrop, Light & texture drawer.
app.js: readout() fills [data-val=<state key>] headers + #status after every group() pick; ranges get --p for themed fill.

## 2026-11-26 phone + render pass
- Duo locked (ACTIVE_OBJECTS = phone only). buildPhone: plateau = shape following body corners + matte glass inset below;
  lens() = ring + polished lip + sapphire + barrel + element; bottom edge = pill USB-C, flush screws, 6 speaker / 4 mic holes.
- slab(): boxUV() real-scale box-projected UVs (pedestal sides were stretched 3x by RoundedBoxGeometry's 0..1 per face).
- Pedestal spot shadow: 4096 map, normalBias, tight near/far. Screen mesh userData.noShadow (no self-shadow test).
- Grade: grain on artwork 0.2, near-white grain 0.12 (one-sided clipping made dirty specks on white screens).
- UI: surfaces = category chips (#surfaceCats) + large lit tiles (#surface .tile; tex/photo/*_lit.jpg from pipeline/thumbs.py).
  Locked rail items greyed (opacity), no red, no hairlines. Backdrop .off swatches stay clickable.
- Seamless studio = cyclorama(): one swept mesh (floor -> R 60 cove -> wall), arc-length UVs at real scale, vertex-colour
  falloff up the wall; uses photoMat for photo surfaces (reliefs fall back to plain on the cyc).
- studioEnv: + two tall side strips and a soft overhead (reflection-only edge definition for dark phones).
- Reliefs: reliefAt() + RELIEF_DEPTH (wave, zigzag, dune, cloth, pillow added); deep reliefs flatten under the item (pad).
  Thumbs: pipeline/relief_thumbs.py -> tex/relief/<k>_lit.jpg (formulas mirrored, keep in sync). devcheck.html &surfaces=.
- Camera: objectScene uses makeCamera(..., ortho=true): orthographic, framing = the 135 mm lens at the subject; verticals parallel.
  Cutaway: env meshes hit by rays from the item toward the camera are hidden (niche walls in top/back views).
  Aperture: o.aperture -> lensJitter (orbit <=1.1 deg around the item centre per sample; Accumulator calls s.lens).
- Phone: display corner concentric with glass (dispR = glassR - border); Dynamic Island 126 x 37.33 pt as its own black mesh;
  side keys = stadium extrusions (action 6.2 mm, volume 10 mm, side 15.5 mm).
- UI: plastic texture = 3-way style (Smooth/Fine/Coarse -> grain types) + Texture (size+depth together) + Gloss; Lens/Aperture.
  Surface tiles 6-up squares with tooltips; category chips on one line.
- 2026-11-26 later: back_3q removed (SHOTS, POSE 4 entries), low_3q yaw 25. Zigzag removed. All items unlocked.
  Soft reliefs (RELIEF_SINK dune/cloth/pillow): item presses in along its footprint (footDist/CTX.foot), keeps 1/3 of folds.
  Relief texture size: reliefScale() Big 1 / Medium .65 / Small .42 (pattern + depth), mesh density follows.
  Relief plates cover the slab top and run down to it at the rim (no floating sheet). Contact on reliefs = vertex-colour
  AO (reliefAO), no flat decal. Contact decal sized by bbox height (was footprint -> huge halo). Overhead env panel off-axis.
  Light & texture drawer open by default.
- Flat pose settles: placeObject tilts/lifts so the lowest point (camera bump) touches the surface (was sunk 3.3 mm,
  burying contact shadow, lit edge read as halo). Product strips now only in the item's envMap (studioEnv strips=true).
  Photo albedo x0.5 (exposure).
- Flat settle = lowest centre of mass over tilts (phone: 1.79 deg onto its camera bump + bottom edge). Side keys 0.7 mm
  proud with a dark 0.25 mm seam mesh.
- Screen glass (state.glass off|glossy|matte, #glass chips): reflection = additive canvas layer on the cover glass (ortho
  camera can't image reflections on a flat screen). Mask value 0.6 = reflection over design: graded as art (grade.py
  m = mask/0.55), excluded from the white point (mask > 0.85).
- contactShadow: blur via shadowBlur + coverage baked into colour (alphaMap reads green; ctx.filter unsupported here).
  This was the hard-edged halo ring. Duo inner display: concentric rounded far corners (no square corners poking out).
- Backdrops + spot_big, spot2, spot3 (spotPools). Tints: state.bgTint / setTint (<input type=color> in Backdrop section),
  tintMeshes() multiplies albedo; env meshes tagged userData.bg = background (cyc, walls, floors), rest = set.
- boxUV projects per triangle (non-indexed): per-vertex choice put UV seams inside corner triangles -> normal-map sparkles.
- Items trimmed to: phone, duo, panel, box, mailer, jar, cream_jar (icon added), poster ('Picture frame'), card. Unused builders (pouch, book, magazine, banner, letter) left in core.js, not listed.
- Light pad (#lightPad, 60x60, dot travel 9..51 px) drives hidden #t-turn / #t-height; drag, arrows (shift = big step), double-click = centre.
- #inTurn / #inHeight number boxes under the pad (placeholders 'Angle' / 'Height'), clamp on change; once used they follow the pad.
- Pads generalised (PADS in app.js): #lightPad angle x height(elevation deg), #softPad hard x fill (%); transparent; readouts [data-out] + boxes [data-in] under each; hidden t-* ranges keep min/max/step.
- tintMeshes = paint: albedo = picked colour pre-saturated by 1/grade.saturation, scaled by min(1, max(lum,0.06)/0.18) of the surface's own albedo (keeps exposure).
- UI pixel grid: .sw 7x30px / scenes+tiles 6x36px, gap 6, rings 2px gap + 2px accent (integers). Pads: 1px border (not inset shadow), dot travel 8..50 in the 58px inner box. Big/two/three spot backdrops removed.
- Colour + light: studioEnv(…, tints) colours the room bounce (walls = bg, floor-face = set) so shade picks up the
  surface's own colour. Grade (grade.py _tone_colour/_split_tone + GLSL houseGrade): black floor lifted on luminance
  (chroma scaled, no grey add), desaturation only on near-neutrals (sat -> 1 by chroma), +35% chroma in shadows,
  yellow shade toward ochre (green pulled in l<0.6), split tone on neutrals only. tintMeshes: no pre-boost; metals get
  specularColor = tint, iridescence off; keeps onBeforeCompile. Tint pickers rebuild live (220 ms debounce).
  studio/tintcheck.html?hex=…&surface=…&set=… renders one per colour.
- Glass v2: glass_clear near water-clear (attenuation 30 cm, ior 1.52, dispersion 3.5, thickness .45); glass look turns every opaque part of the item into glass, extruded bodies get [clear faces, frosted sides] (material array), partial shadow via alphaHash customDepthMaterial (opacity .4, averaged by light jitter); transmissive envMap x5.
- Panel v3 (impeccable critique): aside = .scroll (accordions details.acc[data-acc], open state in localStorage 'acc:*')
  + footer.exp (#fmt, #quality, #export, #log) pinned bottom-right (static on phones). Top bar = brand + status only.
  Order: Artwork + Screen glass (#glassRow, screen items only) / Finish (+ Finish detail: #grain, Grain t-tex, Gloss) /
  Panel / Scene (+ Backdrop, tints) / Surface / Light (pads + .fld fields [data-in], Lens, reset). No more readout spans.
- Edge sparkle fix: withSides() = extruded bodies' side/bevel group gets the frame material without normalMap.
- DOF lens offsets: R2 sequence (Halton 11/13 was correlated -> blocky bokeh).
- Finish/light model (C4D-style): finish = material + base light; adjustments are OFFSETS (app.js ADJ, prevLook) carried
  across finish changes; gloss is relative (tune.gloss0). One item envMap for all materials (studioEnv strips=true:
  room fill + strips + overhead softbox + horizon card), no per-class multipliers. Soft scenes halve hardness (no cap).
  Split tone ~1/3, neutral-balanced. Labels never metallic. Clay relief tagged userData.relief (screen-glass skip).
- UI: one floating #tip for every [data-tip]; slider labels are icons (.sl.ic) with tips; pads fill column width (square).
- rrShape snaps near-half radii to exact (panel ridge). render.js accepts pw/ph/pr/pd. finishcheck.html = 22-finish sheet.
- Glass v3 (laser-cut): glass_clear = frosted translucent body (roughness .6, transmission .82, 18% milky diffuse) under a
  roughness-0 clearcoat; design = glass_engrave cut layer (engraveMaps -> cut mask + edge band): transmission 1, ior 1,
  roughness 0, alphaTest = hole (sharp see-through), plus additive edge-glow mesh (userData.edge). Screen-glass streak
  forced on glassCut screens. Panel face tagged userData.screen.
- Item env (strips) keeps only 3% of bg/set tint in its bounce: mirror finishes stay neutral grey on coloured scenes.
- Design neutrality: key/rim/pedestal spot neutral white, room fill pure grey, art materials use an untinted item env (pn), art grade saturation 1.0 and luminance-based black lift (grade.py _art + GLSL artGrade). Measured: hue unchanged, chroma within 3%, greys chroma 0.007 on a blue scene.
- ART LOCK (never relax): asArt() injects ART_LOCK at <opaque_fragment>: lit result re-expressed as the design's own colour
  x lit luminance -> hue/saturation exact, only brightness follows light. Measured: red hue 3 (=src), chroma .774 vs .755,
  greys chroma .006 on blue bg + yellow set + oxblood finish.
- Texture pass (pipeline/texture_pass.py): height from normal (FFT Poisson), corr(height, albedo) all positive (+.10..+.94,
  aligned), <name>_rough.png roughness variation -> photoMat roughnessMap; carpet gets jagged strand height + new normal.
  Fur/fleece: furShells() 14 shell layers (FUR map) on slabs and the cyc floor.
- Glass cut: lip layer (dark polished, bump rolls into the hole) + inner-wall band in the edge glow (thick punch-through).
- Texture size = 3-step icon slider (#texSize range, #texSizeWrap tooltip).
- 2026-11-26 late: Stone category + mineral surfaces removed; 6 new reliefs (facets, folds, terrace, basin, dimples, louvres; refs: projection-mapping set). UI: format bar at panel top (#fmt in .fmtbar), Export bold (44px), colour wells inline in .bdrow with reset icon, icon chips (asIconChip: glass g_*, grain gr_*, wear, surface cats cat_*), new rail + angle icons, accordion rhythm 48px headers. Glass body more frosted (rough .78, trans .72); reflection layer masked out of holes (userData.solid).
- facets = continuous lattice interpolation (cell 4.5 cm, depth 2.6 cm); basin depth 1.8. Contact sheet verified: all 6 new reliefs read.
- Render cover: rebuild() freezes last frame into #ghost (blur if bg changes) and dissolves it at 16 spp; #pill 'Rendering' while resolving; Export button fills with progress (.go.busy --ep); press scale .94 on controls; accordion body fades in. CSS transitions honour prefers-reduced-motion (global rule).
- CHECKPOINT 2026-11-26: CHECKPOINT.md + studio/uicheck.js (95 controls, pass at 1440, 1024, 375). Focus rings, deferred rebuild on click, single selection style, tooltip intent delay/Esc, scoped reduced-motion, details height animation.
- Fur v2: FUR params per texture (H, strand width, clump, lean, N), 512² strand+clump texture, keep = strand*mix(1,clump) <= 1 (no floating tufts), strands lean toward tips; carpet gets short coarse shells. Duo hinge left as is (user skipped).
- Lens (Lightroom/C1 style): Film grain (grainK uniform in GRADE_GLSL + export grain), Vignette, Aberration (lateral CA), Distortion (radial k) — display shader lensUV/lensTex and pipeline/develop.py lens() share the maths; display-only (no re-render). Loupe: #loupeBtn in dock, #loupe 200px magnifier, wheel 2–8×, Esc closes.
- Render feedback v2: no frozen ghost/blur; live render dimmed (#view.resolving .72) until resolved; progress bar eased (300ms), fades on done, frame hugs image. Screen-glass reflection = 3 octagon softboxes (graded core->rim), no window.
- Spot size slider (#spotSize, state.spot -> plate cone + top-view floor pool spot). Distortion: overscan (ovs(): render 1+0.6|k| past frame; cam.zoom; shader/develop divide by ov). Bipolar sliders (.bipolar: centre mark, fill from middle, signed readout, dblclick = 0) for Distortion + Vignette. Keep object (#l-keep): item mask (useItemMask, userData.item) -> undistorted item blended over distorted scene, preview + export (6th channel item=1). develop.py writes raw npy only for plates.
- Slider re-render UX (from slider-rerender-ux.zip) on the light pads: objectScene().relight(T) moves key dir/size + fill in place; drag = 1 spp/frame at adaptive low-res ladder (1/2..1/8, 13 ms budget, hysteresis) blended into histA/histB (warm 0.3), CSS blur(max(5, .9·onscreen px)) + brightness/contrast tone, canvas scale 1.04; release = rebuild exact (keepGain), history weight 4(1-p) over 24 samples, 8 ms slices, blur out tau=clamp(3·ms/sample,20,120); badge Preview/Refining/Final. Rollback: milestones/2026-11-27_before-slider-ux.
- Live light drag v2: relight also swaps env maps (studioEnv snapped 3°/0.05, cache bounded 48) for set + item (+untinted art env) and relights the backdrop plate (bgS.relight; bgAcc reset, 1 spp/frame during drag). Light section (pads, fields, aperture, reset) all use liveDrag/liveRelease. ~21 ms/frame measured.
- body user-select:none (typed fields excepted) so pad/slider drags never highlight UI. Aperture oninput ignores unchanged values (synthetic 'input' from syncAdjust was leaving the preview stuck in drag/blur).
- Drag lock: pad pointerdown preventDefault + blur + pointer capture; lockDrag() -> body.dragging (grabbing cursor, no selection, fields/buttons pointer-events none) for pads and range sliders; idle cursor grab.
- Top bar right = #log, #quality (S M L with export pixels), compact #export; panel footer removed. SIZES[fmt][s|m|l] sets export px, QUALITY passes 128/256/512; formats 4x3/1x1/16x9 (4:3 XL folded into L).

## 2026-11-27 · save state, crash fixes, zoom slider, saved views, art colour fix
- State: app.js autosaves to localStorage `studio:state` (2 s, pagehide, error, GPU loss) + Save button / ⌘S; artwork blob in IndexedDB `studio/kv/art`. `studio:boot` counter: 2 starts without a frame → safe start (views kept, scene backed up in `studio:state:backup`).
- GPU leaks fixed: light.dispose() frees shadow maps; one PMREMGenerator per renderer; env cache LRU 16, textures marked userData.shared. webglcontextlost → save + reload.
- Zoom slider `.viewbar #zoomCtl` (log scale, live drag pipeline). Saved views `#views`: dock + only when off-preset; becomes remove on the active view; max 9.
- Art grade bug: white point came from luminance and assumed the design has white → non-white art over-exposed, clipped, re-hued (crimson 342° → 322°). Now exposure targets artPeak(image) on the brightest channel; shoulder and black lift scale all channels together (core.js GRADE_GLSL/artGain, grade.py _art, develop/server `peak`). Preview measured 341°.
- Milestones: 2026-11-27_before-views-save, 2026-11-27_before-art-gain.

## 2026-11-27 · Looks, pad cards, Color section
- Looks (app.js): whole-app presets = snapshot() keys; Current = unsaved work (stash on leave), defaults d-plinth / d-seamless, user looks in localStorage studio:looks; thumbs captured on final render (onFinal). Tiles update in place (syncLooks), rebuilt only when the set of looks changes.
- Light pads: 7 x 7 1 px accent dot grid (padGrid), 13 px slider-thumb handle, each pad + fields in a 125 px near-black card (pad 103 = 13 + 6 x 15, symmetric). Field labels are icons + tooltips.
- Color section (between Surface and Light): background + set cards, pad = hue x saturation (dots painted with the colour map, handle filled with the pick), Brightness % and Hex fields; tints stay hex in state. Drag re-renders throttled (330 ms) + exact on release. Old colour wells removed from Scene.
- uicheck tooltip test waits/re-hovers instead of a fixed 330 ms (was flaky).

## 2026-11-27 (later) · fixes
- Art grade: colours keep the shared-scale shoulder (hue exact); near-white highlights roll off per channel and pixels with every channel past white go neutral (core.js GRADE_GLSL artGrade, grade.py _art). Fixed glare tinting white screens.
- Color: one card; X = background hue, Y = set hue (0-300°, no loop); off switch per colour (white = off), off axis rests centred; swatch + hex rows; single focus rings.
- Live preview: camera changes replace (no 30 % blend), release always steps the final view, no scale-up during blur (SVG blur, edgeMode duplicate), loader bottom-left + immediate, colour drags warm-started.
- Surfaces: Studio / Material. Light slider readouts are typed fields. "Keep object" -> "Protect object".
- Reliefs: 5 verts/cm, shallow reliefs don't self-shadow (shadow acne bars on wave crests).

## 2026-11-27 · cleanup
- Removed textures: ginger fur, smudged black plastic, crinkled metallic fabric, beige matte card, grey felt suede, scratched black metal (photo.json + files; copy in milestones/2026-11-27_before-cleanup/removed_textures; clean_textures.py EXCLUDE).
- Removed modes Glass + Kraft (all engrave / glass-look code and materials) and finishes bone, oxblood, satin_grey, foil. applyState now sanitises saved looks. Screen glass control moved into Finish; cream jar keeps jar_glass refraction.
- Layout: format pill top-left of preview; Artwork above Looks; Looks is an accordion; 7 primary finishes + Show more; rail = iPhone, Virtual panel, then Show more (beta).

## 2026-11-27 · surface detail
- Grain/gloss moved Finish -> Surface: state.surf {style, grain, gloss} (SURF_DEFAULT = house set plastic). core: CTX.item = finish defaults (item never tuned), CTX.tune = surfTune() for setMat, photoMat scales normalScale / offsets roughness (unchanged at defaults). state.tune now only light (hard, fill, turn, height). UI: Detail chips + #surfPad (grain x gloss) in Surface; looks reset surf to default if missing.
- Verified: 45 item material signatures identical across surf extremes (plastic and photo surfaces).

## 2026-11-27 · Effects (Lab) + Looks file
- Effects panel (Lab, preview only, never in export): fxMat post pass in present() (posterize, rasterize/halftone, solarize, diffusion glow, bokeh disc highlights (size x intensity pad), prism leak + ghost, kaleidoscope = 6 CA-split copies, starburst on point lights only (bright vs local glow) 4/8 spikes). state.fx in SAVED. Memory: lab-effects-panel.
- Looks also in ~/Documents/vibe_mockup_studio/Looks/looks.json: server GET/POST /looks (merge by id, tombstones, .prev.json); app merges on load, pushes on change.
- Offline app fix: launcher forces arm64 (Finder launched it under Rosetta; arm64 numpy crashed the server). Info.plist LSArchitecturePriority arm64.

## 2026-11-27 · speed pass + Lab updates
- Speed: preview 960 wide; final-mode sample slice 10 ms (was 24); a settled image is not re-presented (signature check in frame()); shadow maps 2048 preview / 4096 export / 1024 while a control is held (setShadowRes); Surface + Color pads update in place (applyLive: set materials tagged surfMat / surfPhoto, tinted meshes tagged tint) and rebuild once on release; icon snapping only on element add/remove; looks canon memoised.
- Format change: no kept frame across sizes, canvas hidden (.swap) until the new size has 3 samples.
- Seamless cyc now follows the Surface pad (was ignored).
- Lab: Item excluded / 50% / included via an item matte (renderItemMatte draws the item alone); Bokeh = real background blur; Kaleidoscope = mirror folds around the item (amount x crystals pad); Prism dramatic; Set glow (SSS, set only); Posterize stepped palettes on a de-grained source. Removed Starburst, Solarize.

## 2026-11-27 · fixed looks
- Looks are immutable starting points: picking one loads a copy; edits show as "Unsaved"; thumbnails are only filled when missing (never redrawn). Current tile + stash removed. matchOf remembers the picked look (older looks gain defaults on load).

## 2026-11-27 · frame + backdrop
- Spot backdrop pilaster removed (its edge showed as a stray vertical line, Look 4).
- fitFrame(): one frame height for all formats (16:9 fit), width eases 380 ms, overlays slide; blurred residue of the last image (#ghost.residue) until the new size has samples; snapBoxes() keeps frame + dock on whole pixels.
- Lab: Anamorphic.

## 2026-11-28 · batch
- Format change: frame slides first, sizeAll+rebuild after 400 ms (main thread free during the slide). Final passes: no dim, no badge (bar only). Loupe click on the image -> camera tool. Camera range: turn +-90, tilt +-60, pan +-0.6, zoom 0.3-4. HUD turn/tilt are typed fields.
- Backdrop: Spot = real spotlight pool on the wall in walled scenes (studio, niche, pedestal, shelf); buttons never greyed.
- Niche rebuilt (flush relief floor, overlapping shell, one wall face with the opening cut out, keep-flagged floor never cut away; key lowered to 34 deg). Cove: relief mirror at floor->cove fixed (l0 - l). Shelf 105 s. buildScene add() keeps shallow reliefs' castShadow off.
- Lab: posterize = blobs (quantised soft copy, fwidth AA); prism on a diffraction x intensity pad (prismAt function); kaleidoscope mirror-tiled + samples prismAt; anamorphic rebuilt (oval bg defocus, streaks, barrel, vignette, cool highlights; whole-frame warp applied to uv first).
- Clay is a finish (mode toggle removed; mode follows look). New studio reliefs: scales, weave (Basket weave), hexes (Honeycomb); relief_thumbs.py synced with bevelled forms.

## 2026-11-28 · camera + scale
- objectScene camera: perspective 90 mm (was orthographic, which read as reverse perspective); camDist scaled by 90/focal so framing at the subject is unchanged.
- Set scale, pedestal (30 cm top) as reference: table 80x45 (was 220x110), plinth top 36 (was 60).
- Format change flash: #view has no opacity transition; the new image appears under the residue, which fades.

## 2026-11-28 · Camera section + pedestal spot
- New Camera accordion (after Light): lens chips 24/35/50/85/135 (state.focal, default 50, saved in looks; old looks -> 50) + aperture, film grain, vignette, aberration, distortion, protect object (moved from Light). objectScene PF = o.focal.
- Pedestal spot: cone 0.34 rad, penumbra 1 (was 0.2 / 0.55: hard band across the sides); shadow far 3x dist.

## 2026-11-28 · cyc shadow square
- The cyclorama no longer casts shadows (keepCast): its self-shadow existed only inside the key shadow frustum, which showed as a big square when zoomed out. It still receives the item shadow.

## 2026-11-28 · Diffusion -> Camera
- Diffusion slider moved to Camera; in the fx shader it now runs after the item rule (affects the subject always). Export: develop.py diffusion (gaussian sigma 10.4*W/960, same mix as preview), app sends diff=, server passes diffusion.

## 2026-11-28 · accordions
- One section open at a time (Looks exempt, may stay open beside one). Opening scrolls the section into view (aims at its final laid-out size; follows the height animation for up to 2 s; taller-than-panel sections align top). Startup keeps the first remembered open section. uicheck opens all via body.accAll and clears it after.

- Lens range widened: 18 / 24 / 35 / 50 / 85 / 135 / 200 mm.
