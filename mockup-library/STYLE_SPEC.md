# Mockup Library — Style Spec & Plan

References:
- **Egeon** phone-on-plinth (awwwards): lighting, tonal balance, and the concrete block.
- **Akio Hiroshi** phone-on-hardware: material vocabulary (section 1b).
- **GRT**: its mountain background is rebuilt procedurally as the library backdrop (section 1c).

The curtain is dropped. The concrete block is the hero surface.

All numbers below are stored in `house_style.json`. Renderers read them from there.

---

## 1b. Akio Hiroshi: how material is shown (zoomed and sampled)

The whole frame is near-black hardware, and every material is still readable. Ten things make that work:

1. **Separation by sheen, not by brightness.** The base plastic (~24), the knob rubber (~50) and the phone (~27) sit within a few steps of each other. They read as different materials because their roughness differs: matte plastic, satin rubber, gloss glass. *Rule: in dark scenes, change roughness before brightness.*
2. **Hairline edge highlights.** Each panel seam, the phone's edge and the bowl rim carry a 1–2 px bright line where a bevel catches the key. That line is the only thing describing the edge. *Rule: every object gets a small real bevel (0.1–0.35 mm on a phone, 3–4 mm on the block), never knife-sharp corners.*
3. **Micro-texture on plastic.** The flat plastic carries a very fine, low-contrast stipple (EDM/VDI texture) that is only visible where the light grazes it. *Rule: plastics get a normal map at about 0.2 mm scale, at an intensity you can barely see.*
4. **Moulded relief on the rubber knob.** The radial ribs are raised and soft-edged, with a soft shadow on the side away from the light and a highlight on the top of each rib. That's a true height difference, not a printed line.
5. **Ring-in-ring depth on the power dial.** A recessed outer ring, a raised inner cap and a thin dark gap between them. Depth is described by a 1 px shadow line plus a 1 px highlight on the opposite lip.
6. **One controlled accent colour.** The red is a muted, matte brick on the hardware (RGB ~101/44/43) and saturated only on the emissive screen button (~227/53/54). Same hue at two saturations: the surface red is "lit paint" and the UI red is "light". Everything else is exactly neutral grey (R=G=B).
7. **Machined metal discs.** The jack surrounds are mid grey (~80) with a fine concentric brush and a crisp dark bore. They're the only mid-tones in the frame, so they act as the image's "grey card".
8. **Coiled cable as a gloss study.** The cable coils are black but glossy, so each coil carries a long soft specular stripe following its curve. This is how you show "black and shiny" without lifting the blacks.
9. **Printed legends sit in the surface.** The regulatory text and icons are light grey (~60, never white), slightly soft and flat-lit. Pad printing has no relief and takes the light the same as the plastic around it.
10. **Contact shadows are tight and dark.** Where the phone overlaps the hardware, a narrow, dense shadow (~19) hugs the edge with no wide halo. Long, soft shadows would flatten the stack; tight ones give real depth.
11. **Lens and grain discipline.** The camera is a long lens, straight top-down, with no distortion. Grain is mostly absent in flat areas, so the noise floor is clean and the edges carry the detail.

What this means for the library: materials are defined as roughness + micro-normal + edge bevel; colour is a single accent; and contact shadows are applied as a tight separate pass (`contactShadow()` in `studio/render.js`).

---

## 1c. GRT: the mountain background (rebuilt, not copied)

The GRT background is a dark range of sharp, silky peaks: pyramidal massifs with knife-edge crests, flowing secondary ridges, and a backlight that picks out crest lines while the faces stay near black. Haze separates the ranges, and the sky glows slightly brighter at the horizon than overhead.

How the rebuild works (`pipeline/textures.py → terrain()` + `studio/render.js → terrainScene()`):
- **Height:** the union (max) of warped, stretched cones placed in five rows from far to near. Crests form where neighbouring cones meet. Sharp ridged spurs, scaled to height, are carved into the faces, plus faint down-slope gullies.
- **Light:** a strong rim from almost directly behind (catches nearly every crest), a weak second rim from the back left, near-zero fill.
- **Surface:** dark dielectric, roughness 0.30, so light gathers in thin lines instead of patches.
- **Haze:** exponential fog in the horizon colour; the quiet variant doubles the density and halves the rim.
- **Camera:** 85 mm, nearly level, peaks in the middle band. Per-shot plates tilt slightly so the peaks sit where the block leaves the frame open.

---

## 1. What the reference actually does (measured)

### Tonal balance, share of the frame
| Band (sRGB 0–255) | Egeon | What it is in the frame |
|---|---|---|
| Black, 0–20 | 7.5 % | curtain valleys, plinth underside |
| Dark grey, 20–46 | 46.2 % | curtain body, plinth front face |
| Mid-dark, 46–89 | 25.6 % | plinth top surface |
| Mid grey, 89–140 | 11.6 % | lit plinth edge, screen image greys |
| Light grey, 140–191 | 7.1 % | screen |
| White, 191–255 | 2.0 % | screen highlights only |

- 1st / 50th / 99th percentile: **15 / 41 / 196**. There is no true black and no clipped white, so it reads as a matte, raw-processed file.
- About 80 % of the frame is dark grey or darker. The product is the only area that is bright, so it holds the eye with no help from colour.

### Light
- **Key:** one large soft box, high, top-right, raking about 45° across the plinth top. The lit top face is 83 and the front face is 35, a ratio of about 2.4 : 1, a little over one stop.
- **Falloff** runs from the top-right to the bottom-left. It comes from the light, not from a lens vignette.
- The curtain is **top-lit**: light pools on the fold crests in the top ~20 % and dies off fast.
- Fill is weak. The shadows are soft and open but stay dark.

### Colour (split tone)
- Shadows are olive/graphite: RGB 27 / 27 / 25, so blue sits low.
- Mids are the same olive: 75 / 77 / 72.
- Highlights are slightly cool: 181 / 187 / 191.
- Overall it is nearly monochrome. The only "colour" is this warm-shadow / cool-highlight split, the classic Capture One / Phase One "neutral-matte" look.

### Camera
- Long lens: the parallel plinth edges barely converge. That is the near-isometric look.
- No chromatic aberration, no barrel distortion, no lens vignette, no visible depth of field.

### Texture and grain
- Plaster: trowelled, with sharp-edged patches and pits. The relief is only visible because the key rakes across it.
- Curtain: heavy bouclé weave, with deep rounded folds.
- Grain: fine, monochrome, and the same everywhere.

---

## 2. House rules for every mockup

1. **Lens.** 135 mm-equivalent (allowed range 100–200 mm), or orthographic when a layout needs exact parallels. CA, distortion and lens vignette are fixed at 0, and DoF is off unless a shot asks for it. This applies to billboards too: shoot them square-on or at a shallow angle with a long lens, never a wide-angle street perspective.
2. **One light rig** (`light_rig`) for every object and every material. Directions are camera-relative, so the key always sits at the top right of the frame, like a turntable studio: the product turns, the lights stay.
3. **Exposure discipline.** Every finished frame is checked against `tonal_targets` with `pipeline/analyze.py`. The product is allowed to own the light bands; the set never does.
4. **One finishing pass.** Grain, bloom, tone curve and split tone are applied **only** by `pipeline/grade.py → finish()`, as the last step. Nothing upstream adds grain or blur.
   - Grain is monochrome and weighted by brightness: strongest in the mids, about 0.75× in shadows, 0.45× in highlights. Its size is defined relative to frame width, so a 1600 px preview and a 6000 px print match once both are scaled to the same size.
   - Bloom (Gaussian) has one fixed radius, 0.45 % of frame width, and only affects highlights above about 62 % luma. It is a soft halation, not a glow effect.
   - The grain is seeded, so a re-render is identical pixel for pixel.
5. **Matte black floor** at 14/255. Highlights roll off and top out around 0.88.
6. **The Phase One / Capture One influence**, expressed as numbers rather than a LUT: low saturation (0.55), a lifted black, a soft shoulder, the olive/cool split tone, and clean fine grain in place of digital noise. If a real `.cube` LUT is wanted later, it can be baked out of `grade.py` so Photoshop or Figma can use the same look.

---

## 3. Backdrops

`backdrops/`:

| File | Role |
|---|---|
| `grt_mountains_texture_3840x2160` | **Main backdrop.** GRT-style silky peaks, rim-lit, house grade |
| `grt_mountains_quiet_3840x2160` | Faded: denser haze, half the rim. Sits behind text or UI |
| `plaster_texture_*` / `plaster_quiet_*` | The concrete-block surface as flat plates (3840×2160 and 2400×1800) |
| `curtain_*` | Superseded (curtain dropped); kept only for reference |

---

## 4. Mockups

### Phone (done, v1): `renders/phone/`, 2400×1800
| Angle | `_set` | `_quiet` | `_cutout` |
|---|---|---|---|
| `hero_3q`: 135 mm, 24° down, ¾ view, phone on the block edge | GRT plate behind | quiet plate | transparent PNG, shadow kept as alpha |
| `standing`: 135 mm, 7° down, phone upright on the block | GRT plate behind | quiet plate | transparent PNG |
| `top_down`: 135 mm, straight down, block corner + dark floor | — | lighter block relief | transparent PNG |

To use your own screen: save it as `studio/screen.png` (portrait, about 1179×2556; it is stretched to the display area) and re-run the batch.

### The concrete block
- 60 cm cube with 3.5 mm rounded edges, so it gets the hairline edge highlight (Akio rule 2).
- Normal, albedo and roughness maps come from one height field (`pipeline/textures.py`). Pits and trowel cavities are darker and rougher; trowelled high spots are slightly smoother. Dirt sits where the relief is, as on real cast concrete.
- Lit so the top face is about 2.4× the faces toward the camera (Egeon).

### How a render is made
1. Start the studio server (the `studio` entry in `.claude/launch.json`, or `python studio/server.py`). It runs on port 8777.
2. Open `http://localhost:8777/studio/batch.html` (add `?only=phone_hero` to filter jobs).
3. `render.js` builds the scene from `house_style.json`. It averages 192 jittered frames in float: the area-light jitter gives true soft shadows, and the subpixel jitter gives clean anti-aliasing.
4. It posts the linear pixels to `server.py`, then `develop.py` composites over the plate, then `grade.finish()` applies tone, split tone, grain and bloom once, as the last step.
5. A linear float16 copy of every render is kept in `renders/raw/` for re-grading or re-compositing without re-rendering.

### Next objects (same pipeline)
Box, bottle, billboard: each gets a builder in `render.js` with named material slots and the same three angle presets.

---

## 5. Mockup Studio (built)

Run it with the `studio` entry in `.claude/launch.json` (or `python studio/server.py`), then open **http://localhost:8777/studio/**. `GRAPH.md` maps every file, function and option.

**One item per frame.** Pick it from the left rail:
- **Devices:** phone, virtual panel.
- **Packaging** (from the mockups-design.com packaging set): box, mailer, bottle, wine bottle, pump bottle, jar, cream jar (glass), can, pouch.
- **Print:** book, magazine, poster, roll-up banner, business card, letterhead.

Every item carries the uploaded artwork (screen, face, label, cover, print).

**Virtual panel:** a physical slab for flat work such as a website. Width, height, corner radius and depth are adjustable, and the height follows the artwork's proportions unless you move it yourself. It is lit like everything else and casts a proportional shadow.

**Four fixed angles:** three-quarter, front, top, low three-quarter. Framing is rigid: the set, the camera aim and the distance scale with the item, so the set and backdrop sit in the same place in frame for every item. Poses are fixed per item and angle (flat, upright, leaning on a strut or slotted base, on its side).

**Finish is the master control.** 21 finishes set the item's materials, the set's plastic (colour, grain, gloss) and the light's character. Printed faces take the artwork's colour with the finish's surface response. The Adjust drawer fine-tunes light (hard, fill, angle, height) and texture (grain type, size, depth, gloss).

**Scenes, each with its own studio lighting:** plinth, table, steps, wall, sweep, niche, open box, pedestal + spot, shelf, pavement. Each scene sets the key's turn and height, the key, rim and fill levels, and a projector spot where needed. A rim light from behind lifts edges and grain sheen.

**Shadows:** the key casts a true area-light shadow. The contact shadow is tight and pushed away from the key, so it never spreads evenly round the item, top view included (the top view uses a lower key).

**Backdrops (generic for now):** Spot (a soft projector pool on a dark wall), Plain, None (transparent PNG with the shadow as alpha).

**Glass (cream jar):** a solid glass shell with a thick base and walls, cream inside, ink printed on the glass, and a white or finish-coloured lid. It is shown floating at a slight tilt. For glass items the backdrop is rendered first and placed behind the glass, so refraction picks up the real background at every angle (single-bounce raster refraction, not full path tracing).

A backdrop only applies where it can be seen. The top view always looks down onto a floor in the finish's material, and walled scenes fill the frame, so the backdrop swatches grey out there.

**The design keeps its own tones.** Wherever the artwork is visible (screens, labels, prints, ink), a mask switches the grade to `grade.art`. Its brightest 0.5% lands on white, its blacks sit just above black (about 12/255), and its colour is kept at 95% saturation. The scene's shading stays, so it still reads as a photo.

**Sizes:** 4:3, 1:1, 4:3 L, 16:9.

**Not yet:** per-part overrides beyond the finish; bloom in the live preview.

**Photo surfaces:** 36 textures from your own photos (seamless, greyscale R=G=B, with tileable normal maps) are selectable as Surfaces at real-world scale. Their normals use the OpenGL convention three.js expects, and their height follows the photo's baked shading (dark crevices = low on all 36), so bump shading agrees with the key light and the cast shadows.
