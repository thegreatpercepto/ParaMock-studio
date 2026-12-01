# Changelog

All notable changes to ParaMock. Versions follow [semantic versioning](https://semver.org).

## [Unreleased] — 0.1.0, first public release

### Added
- Web version on GitHub Pages: the full studio in the browser, with no server.
- Export in the browser: the house colour grade ported from Python (matches it to within a level).
- Your own textures and 3D relief surfaces made in the browser, kept in this browser.
- Looks kept in the browser on the web.
- 44 built-in looks (studio/looks.json), added to every browser; a built-in look you delete stays deleted.
- The studio opens on the Brass Ripple, Low Key look the first time (or whenever nothing is autosaved).
- Universal pad: a big square pad on a floating card over the render that snaps to the right-hand panel. Drag any slider's icon (tilt, elevation, scene size,
  grain, gloss, set and background hue, light angle, height, softness and fill, and every Camera slider) into
  its left-right or up-down slot; the pad and the panel move together. Drag an icon out to empty the slot. The button in the
  top bar shows or hides it.
- Universal pad: four slots in two columns, X and Y; both slots in a column follow the handle's axis. Holding a slotted
  icon over another slot shows the swap before you let go.
- Camera: a polarizer with a strength slider. It removes the glare non-metals reflect (glass, lacquer, plastic, paint,
  gloss paper); metal reflections and the screen's design are unaffected. Preview and export match.
- Camera: an infrared filter with a strength slider: a ZWB3 (Schott UG5-type) filter on a full-spectrum camera,
  computed from the glass's transmission table (pipeline/zwb3.py -> house_style.json grade.ir_zwb3), in the preview,
  the web export and the Mac app's export alike. The screen, which emits no infrared, shows only the filter's blue leak.
- Texture size (Surface) is three buttons, Small, Medium and Big, like Detail's grain styles, instead of a three-step slider.
- Light: the angle goes all the way round (−180° to 180°) and the height from 5° to 88°. The projector spots of the Pedestal
  set and of the Spot backdrop on walled sets now follow the angle and height too, so their shadows on the wall move
  (before, only the dim key light moved, and nothing visible changed).
- A colour in a universal pad slot opens the colour picker when you click its swatch.
- Universal pad feel: the ball has a little weight (it eases after the pointer and stops where it is when you let go), dots it
  passes flash bright blue, grow and fade, and a soft tick sounds as it crosses each row or column (the
  speaker in the pad's handle turns it off). Stuck to the right-hand panel's edge, the pad shrinks to a mini pad (slots
  stacked); pulled away, it grows back into the big card. The small pads in the right-hand panel move and light up the
  same way (silently: only the universal pad ticks); a tap still sets a pad at the tapped point.
- Start-up placeholders that slide into place, and the ParaMock icon.
- README: a short summary of what ParaMock offers, checked against the app.

### Not in the web version yet
- Connect device (steer with an iPhone) and the Lab effects: Mac app only for now.
