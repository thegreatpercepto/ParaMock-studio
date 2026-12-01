# UI checkpoint — 2026-11-26

Re-run any time in the studio page console:
`(await import('/studio/uicheck.js?' + Date.now())).run()` → `{ pass, checked, fail[] }` (~30 s).

## Result
| Viewport | Controls | Result | Runtime errors |
|---|---|---|---|
| 1440 × 900 | 95 | pass | 0 |
| 1024 (pane) | 95 | pass | 0 |
| 375 × 812 (mobile, DPR 2) | 95 | pass | 0 |

Impeccable detector: only the three known, suppressed false positives (Inter by choice; stripes = brushed-steel swatch + transparency checkerboard; "buried raster" = two adjacent tile styles).
Independent design review: 25/40 heuristics before fixes; every concrete defect it listed is fixed or recorded below as deliberate.

## Checklist (uicheck.js)
1. Accessible name on every control; tooltip on every icon-only control
2. Every tooltip: right text, on top, inside the viewport (300 ms hover intent, instant on focus, Esc closes)
3. Hit targets ≥ 24 px
4. Swatches, tiles, pads, tools on whole device pixels (crisp selection rings)
5. Text contrast ≥ 4.5 : 1 (translucent backgrounds composited), text ≥ 11 px
6. Single-select groups: exactly one selected
7. Motion: transform / opacity (+ quick colour) only, no `transition: all`, ≤ 0.6 s; reduced-motion and hover-device rules present
8. Readouts follow picks; light pads reach their extremes with the dot ≥ 2 px inside the outline; fields clamp; accordions toggle
9. Focus ring on every focusable; no positive tabindex
10. Click paints the selection immediately (< 50 ms, rebuild deferred); None keeps the backdrop row live; one selected-chip style; tooltips ≤ 3 words
11. No horizontal overflow; Export visible and pronounced; format first in the panel

## Fixed in this checkpoint
- Focus rings were wiped by `all: unset` on most controls → one late `:focus-visible` rule for all
- Click-to-feedback 170–770 ms → selection/readout paint first, rebuild next frame
- None dimmed the row that undoes it → only the set controls dim
- Three selected styles → one (accent tint)
- Tooltips trimmed to 1–2 words; format tooltips show pixels; "4:3 L" → "4:3 XL"; Reset light is an icon
- Motion: press works while hovered; reduced-motion no longer freezes progress bar / chevrons; ghost blur fades with its opacity; progress bar never runs backwards; accordions animate height (native `::details-content`); motion tokens everywhere
- Numeric fields full 28 px; unit glyph contrast; mobile preview snapped to whole pixels; pad pointer capture hardened

## Deliberately unchanged
- Light pads keep the white 1 px outline (owner's black-and-white spec)
- Export not pinned on phones (pinned it covered ~1/5 of the screen)
- Format / quality chips sit on fractional widths: no ring, only a faint fill edge
