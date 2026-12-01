<img src="build/AppIcon.png" width="96" alt="ParaMock icon">

# ParaMock

Photoreal product mockups in a 3D studio, in your browser. Put your design on an iPhone, a poster or a virtual screen panel,
set it on a plinth, table, niche or seamless backdrop, light it, frame it, and export a graded PNG.

- **A texture library built in:** 27 photo materials made from real photographs (woods, metals, fabrics, leathers, card)
  and nearly 30 sculpted relief surfaces, with 18 finishes for the object itself. Add your own from any photo.
- **Ready-made scenes to start from:** 44 built-in looks, each a complete setup of set, surface, light, lens and format.
  Pick one, change anything, and save it as your own.
- **Works offline:** three.js, the fonts and every texture ship with the app, and nothing is fetched from anywhere else.
  The Mac app and a local copy run with no internet connection.
- **Private:** your designs and exports stay on your device.

<img src="docs/screenshots/gloss-on-white-facets.jpg" alt="An iPhone on a faceted plinth, the Gloss on White Facets look">

<table>
  <tr>
    <td><img src="docs/screenshots/brass-on-black-cushion.jpg" alt="Brass on Black Cushion"></td>
    <td><img src="docs/screenshots/speckled-basin-ice-blue.jpg" alt="Speckled Basin, Ice Blue"></td>
    <td><img src="docs/screenshots/black-waves-from-above.jpg" alt="Black Waves from Above"></td>
  </tr>
</table>

<sub>Each image is a straight export from ParaMock with one of its built-in looks.</sub>

## A closer look

### Light pads

The Light panel has two pads, each a grid of dots with one handle you drag on two axes at once. On the **light** pad,
left to right turns the light around the object and up and down raises or lowers it. On the **quality** pad, left to
right makes the light softer and up and down adds fill. The preview relights live while you drag, then refines when you
let go. You can also type exact values under each pad. The same pads set grain and gloss in the Surface panel, and
saturation and brightness in the Color panel.

<table>
  <tr>
    <td><img src="docs/screenshots/ui-light-left.jpg" alt="Light pad handle top left: light from the left, high"></td>
    <td><img src="docs/screenshots/ui-light-right.jpg" alt="Light pad handle top right: light from the right, high"></td>
    <td><img src="docs/screenshots/ui-light-low.jpg" alt="Light pad handle low in the middle: low raking light from the front"></td>
  </tr>
  <tr>
    <td align="center"><sub>From the left, high</sub></td>
    <td align="center"><sub>From the right, high</sub></td>
    <td align="center"><sub>From the front, low: the surface relief shows</sub></td>
  </tr>
</table>

### Universal pad

A larger square pad floats over the render, as wide as the right-hand panel, with the same dot grid as the panel's pads
(more dots, same spacing) and four slots under it in two columns, X (left-right) and Y (up-down). Drag it by its handle anywhere over the render;
near the right-hand panel it snaps against it (double-click the handle to send it back). Stuck to the
right-hand panel it shrinks to a mini pad, the size of the panel's own pads, with its slots stacked under it; pull it
away and it grows back into the big card.
Drag the icon of any slider in the panel (Position, Scene size, Grain, Gloss, Light, Camera) or a colour
swatch into a slot, and the pad drives that value. The panel follows the pad and the pad follows the panel. Two parameters in one
column move together, each from where it was. Drag a slotted icon over another slot and the two trade places as you
hold it (they settle only when you let go), or drag it out of the pad to empty its slot. A colour in a slot moves along its hue. The
pad button in the top bar shows or hides the panel, and the slots are remembered in this browser.

<table>
  <tr>
    <td><img src="docs/screenshots/upad-1-drag-in.jpg" alt="The Angle icon being dragged from the Light panel into the first X slot of the empty universal pad"></td>
    <td><img src="docs/screenshots/upad-4-moving.jpg" alt="The pad handle being dragged, with a trail of lit dots behind it and the render previewing"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Drag in:</b> drop a slider’s icon into an X or Y slot</sub></td>
    <td align="center"><sub><b>Move:</b> one handle drives both axes while the render previews</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/upad-2-axes-a.jpg" alt="Handle top left: the facets catch a high light from one side"></td>
    <td><img src="docs/screenshots/upad-3-axes-b.jpg" alt="Handle lower right: a low light from the other side, and the facets fall into shadow"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Change the axes:</b> handle top left</sub></td>
    <td align="center"><sub><b>Same four slots</b>, handle lower right</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/upad-5-rearrange.jpg" alt="The icon from the X slot held over the Y slot, the two trading places"></td>
    <td><img src="docs/screenshots/upad-6-docked.jpg" alt="The universal pad docked as a mini pad against the right-hand panel"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Rearrange:</b> hold one icon over another slot and they trade places</sub></td>
    <td align="center"><sub><b>Dock:</b> against the right-hand panel it becomes a mini pad</sub></td>
  </tr>
</table>

### Looks

<img src="docs/screenshots/ui-looks.jpg" alt="The Looks panel open beside the studio, with a grid of look thumbnails">

44 built-in looks plus the two defaults, each a full setup: object finish, set, surface, light, camera, lens and format.
One click loads a copy, so your edits never change the look itself. Save what you see as a new look with the + tile or
⌘S / Ctrl+S, and it gets its own thumbnail.

### Surface and Camera

<table>
  <tr>
    <td valign="top"><img src="docs/screenshots/ui-surface.jpg" width="288" alt="The Surface panel: relief surfaces and photo materials, scale, and the grain and gloss pad"></td>
    <td valign="top"><img src="docs/screenshots/ui-camera.jpg" width="288" alt="The Camera panel: lens choice, depth of field, focus, grain, vignette, aberration, diffusion and distortion"></td>
  </tr>
</table>

**Surface:** pick a sculpted relief or a photo material, then set its scale, texture size and grain style, its grain
and gloss on a pad, and how worn it looks (dust, scratches, smudges). Add your own surfaces from a photo with the + tile.

**Camera:** lenses from 18 to 200 mm, depth of field with a focus point you pick in the scene, film grain (amount, size
and roughness), vignette, colour fringing, diffusion, a polarizer, an infrared filter and lens distortion. The polarizer takes the glare off
glass, lacquer, plastic and paint (not metal, and not the design on the screen), as a real circular polarizer does. The
infrared filter is a ZWB3 (Schott UG5-type) filter on a full-spectrum camera, computed from the glass's measured
transmission, a 5500 K light, a bare-silicon sensor and each surface's colour extended into UV and infrared
(`pipeline/zwb3.py`): reds and warm dyes go pale, blues go dark, and the screen, which gives off no infrared, shows only
the filter's blue leak.

### Saved views

<table>
  <tr>
    <td><img src="docs/screenshots/ui-views-saved.jpg" alt="Three saved views in the bar under the image"></td>
    <td><img src="docs/screenshots/ui-views-back.jpg" alt="View 1 picked again: the camera returns to it"></td>
  </tr>
</table>

The bar under the image holds the camera angle presets. Move the camera and a + appears next to them. One click saves
the camera as it is (angle, turn, tilt, position and zoom) as a numbered view, up to nine. Click a view to go straight back to it. Views are saved
with your setup and with each look.

## What it does

- **Objects:** an iPhone, a 50 × 70 cm paper poster (stock, crumples, curls, folds), and a virtual screen panel for any flat design.
- **Sets and surfaces:** plinth, table, niche, pedestal, shelf and a seamless studio, with sculpted relief surfaces and photo materials.
- **Your own textures:** turn a photo into a tileable material, or into a 3D relief surface for the studio. Made on your device.
- **Light, camera, lens:** a studio light rig, focal lengths from 18 to 200 mm, depth of field, lens distortion, colour fringing, vignette, film grain.
- **Looks:** 44 built-in looks to start from; save any setup as your own and come back to it.
- **Export:** PNG in 16:9, 4:3 or 1:1, up to 3840 × 2160, 3600 × 2700 or 3200 × 3200 px, with the house colour grade. Your design keeps its exact hue and saturation.

## Web version and Mac app

Everything runs on your device. Nothing you make is uploaded.

| | Web | Mac app |
|---|---|---|
| Studio, objects, sets, surfaces, light, camera | ✓ | ✓ |
| Export (graded PNG) | ✓ in the browser | ✓ |
| Your own textures and surfaces | ✓ kept in this browser | ✓ kept in `Documents/vibe_mockup_studio/Textures` |
| Looks | ✓ kept in this browser | ✓ also saved to a file |
| Connect device (steer with an iPhone) | later | ✓ |
| Lab effects | later | ✓ |

Clearing your browser's site data removes the Looks and textures you made in the web version. The built-in looks come back.

## Run it locally

ParaMock is plain HTML and JavaScript with no build step.

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/studio/. This is exactly what GitHub Pages serves.

The full Mac app (with Connect device and the Lab) runs `studio/server.py` with Python 3.14, numpy, scipy and Pillow.
`build/build_app.sh` packages it as `ParaMock.app`.

## Browser support

Developed and tested in Chrome. Recent Safari, Firefox and Edge with WebGL 2 should work; please report anything that doesn't.
A large export takes a few seconds longer on a laptop with integrated graphics.
HEIC photos (from an iPhone) can be read by Safari only; elsewhere, save them as JPEG first.

## Project layout

```text
studio/        the app: index.html, app.js (UI), core.js (scenes), develop.js (export grade), texture-import.js,
               looks.json (the built-in looks), server.py (the Mac app's local server)
studio/tex/    textures, relief thumbnails, photo materials
docs/          README screenshots
pipeline/      Python: the export grade (grade.py, develop.py), texture tools, icon generator
build/         the Mac app (launcher, Info.plist, icon, build script)
house_style.json   the shared look: light rig, materials, colour grade
```

## Licence and credits

ParaMock's code is released under the [MIT licence](LICENSE). The ParaMock name and logo (`pipeline/logo-mark.svg` and the icons
made from it) are not covered by the licence.

- [three.js](https://threejs.org) (MIT), bundled in `studio/vendor/three`.
- [Inter](https://rsms.me/inter/) by Rasmus Andersson (SIL Open Font License), bundled in `studio/vendor/fonts`.
- Photo materials are made from the author's own photographs. Relief surfaces and maps are generated by the scripts in `pipeline/`.
