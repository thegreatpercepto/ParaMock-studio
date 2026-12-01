// UI checkpoint checklist. Run in the studio page:  (await import('/studio/uicheck.js?' + Date.now())).run()
// Returns { pass, fail: [...] } — every item is a concrete, re-runnable check.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const vis = (e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden';
const nameOf = (e) => e.getAttribute('aria-label') || e.textContent.trim() || (e.id && document.querySelector(`label[for="${e.id}"]`)?.textContent.trim()) || e.closest('label')?.textContent.trim() || '';
function lum(c) { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return [0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]), m[3] ?? 1]; }
function bgOf(e) { // composite translucent backgrounds down to the first opaque one
  const layers = []; for (let n = e; n; n = n.parentElement) { const b = getComputedStyle(n).backgroundColor; if (!b || b === 'transparent' || b.endsWith(', 0)')) continue; const m = b.match(/[\d.]+/g).map(Number); layers.push(m); if ((m[3] ?? 1) >= 1) break; }
  let c = [17, 18, 19]; for (const m of layers.reverse()) { const a = m[3] ?? 1; c = c.map((v, i) => m[i] * a + v * (1 - a)); } return `rgb(${c.join(',')})`; }

export async function run() {
  const fail = [], ok = (cond, msg) => { if (!cond) fail.push(msg); };
  document.body.classList.add('accAll'); for (const d of document.querySelectorAll('details.acc')) d.open = true; await wait(350); // test only: every section open
  const controls = [...document.querySelectorAll('button, input:not([type=hidden]):not([hidden]), [role=slider], summary, select')].filter(vis);

  // 1. accessible names
  for (const e of controls) ok(nameOf(e) || e.type === 'file', `no accessible name: ${e.outerHTML.slice(0, 80)}`);
  // 2. icon-only controls carry a tooltip
  for (const e of controls) if (e.matches('button,[role=slider]') && !e.textContent.trim()) ok(e.dataset.tip || e.closest('[data-tip]'), `icon without tooltip: ${e.id || e.className} ${e.dataset.key || ''}`);
  // 3. every tooltip shows, with the right text, on top, inside the viewport
  const tip = document.getElementById('tip');
  for (const e of [...document.querySelectorAll('[data-tip]')].filter(vis)) {
    // scrolling hides tips: when the element is off-screen, scroll it in and let the scroll end first
    { const b = e.getBoundingClientRect(); if (b.top < 0 || b.bottom > innerHeight) { e.scrollIntoView({ block: 'center' }); await new Promise((r) => { const t = setTimeout(r, 700); addEventListener('scrollend', () => { clearTimeout(t); setTimeout(r, 30); }, { once: true, capture: true }); }); } }
    e.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); await wait(320); // hover intent delay (300 ms)
    for (let t = 0; t < 1400 && !(tip.classList.contains('on') && tip.textContent === e.dataset.tip); t += 50) { await wait(50); if (t % 350 === 300) e.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); } // a late scroll event cancels the pending tip, a busy frame delays it: hover again, don't flake
    const r = tip.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    ok(tip.classList.contains('on') && tip.textContent === e.dataset.tip, `tooltip text wrong for ${e.dataset.tip}`);
    ok(r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, `tooltip off-screen: ${e.dataset.tip}`);
    ok(!top || top === tip || getComputedStyle(tip).pointerEvents === 'none', `tooltip covered: ${e.dataset.tip}`);
  }
  document.body.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
  // 4. hit targets >= 24 px (WCAG 2.5.8)
  for (const e of controls) { const r = (e.type === 'checkbox' && e.closest('label') ? e.closest('label') : e).getBoundingClientRect(); if (e.type !== 'file' && e.type !== 'range') ok(r.width >= 24 && r.height >= 24, `small target ${Math.round(r.width)}x${Math.round(r.height)}: ${e.id || e.className} ${nameOf(e).slice(0, 20)}`); }
  // 5. whole-device-pixel geometry for selectable tiles (crisp selection rings)
  /* every box that carries a selection ring */ for (const e of [...document.querySelectorAll('.sw button, .tile, .pad, .tool, .ltile .img, .csw')].filter(vis)) { const r = e.getBoundingClientRect(); const dp = devicePixelRatio; ok([r.left, r.top, r.width, r.height].every((v) => Math.abs(v * dp - Math.round(v * dp)) < 0.02), `off the device-pixel grid: ${e.className} ${e.dataset.key || e.id}`); } // crisp = whole DEVICE pixels
  // 5b. selection rings (4 px outside a tile) are never clipped by a scrolling / clipping ancestor
  for (const e of [...document.querySelectorAll('.sw button, .tile, .pad')].filter(vis)) {
    const r = e.getBoundingClientRect();
    for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const p = n.getBoundingClientRect(); ok(r.left - 4 >= p.left - 0.5 && r.right + 4 <= p.right + 0.5, `ring clipped: ${e.dataset.key || e.id} by ${n.className || n.tagName}`); break; }
    for (const d of document.querySelectorAll('details.acc[open]')) ok(getComputedStyle(d, '::details-content').overflow === 'visible', 'open accordion clips its content');
  }
  // 6. text contrast >= 4.5 and size >= 11 px
  for (const e of [...document.querySelectorAll('aside *, .top *, .angles *')].filter((n) => vis(n) && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()))) {
    const cs = getComputedStyle(e), [lf] = lum(cs.color), [lb] = lum(bgOf(e)), ratio = (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05);
    ok(ratio >= 4.5 || parseFloat(cs.fontSize) >= 18.66, `contrast ${ratio.toFixed(2)}: "${e.textContent.trim().slice(0, 24)}"`);
    ok(parseFloat(cs.fontSize) >= 11, `text < 11px: "${e.textContent.trim().slice(0, 24)}"`);
  }
  // 7. single-select groups: exactly one pressed
  { const all = [...document.querySelectorAll('#shots > *, #views > .tool[data-id]')]; ok(all.filter((b) => b.getAttribute('aria-pressed') === 'true').length === 1, 'camera: not exactly one preset or saved view selected'); }
  for (const id of ['look', 'scene', 'surface', 'backdrop', 'fmt', 'quality', 'glass', 'grain', 'surfaceCats', 'fxItem', 'lensMm']) {
    const g = document.getElementById(id); if (!g || !vis(g)) continue;
    ok([...g.children].filter((b) => b.getAttribute('aria-pressed') === 'true').length === 1, `group ${id}: not exactly one selected`);
  }
  ok([...document.querySelectorAll('.objgroup .tool')].filter((b) => b.getAttribute('aria-pressed') === 'true').length === 1, 'item rail: not exactly one selected');
  // 8. motion: transform/opacity (+ quick colour) only, no `all`, durations within the token range
  for (const e of [...document.querySelectorAll('.tool, .chip, .sw button, .tile, .iconbtn, .go, .well, #tip, .pill, #ghost, .bar i')]) {
    const cs = getComputedStyle(e), props = cs.transitionProperty.split(',').map((s) => s.trim()), durs = cs.transitionDuration.split(',').map(parseFloat);
    ok(!props.includes('all'), `transition: all on ${e.className}`);
    for (const p of props) ok(['transform', 'opacity', 'background-color', 'color', 'none'].includes(p) || (e.id === 'ghost' && p === 'filter'), `animates ${p}: ${e.id || e.className}`);
    ok(durs.every((d) => d <= 0.6), `transition too long on ${e.id || e.className}`);
  }
  const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } });
  ok(css.some((r) => r.conditionText?.includes('prefers-reduced-motion')), 'no reduced-motion rule');
  ok(css.some((r) => r.conditionText?.includes('hover: hover')), 'hover effects not gated to hover devices');
  // 9. functional: readouts follow picks, pads reach their extremes, fields clamp, accordions toggle
  const val = (k) => document.querySelector(`[data-val="${k}"]`)?.textContent;
  for (const [g, k] of [['look', 'look'], ['scene', 'scene']]) { const b = [...document.getElementById(g).children].find((x) => x.getAttribute('aria-pressed') !== 'true'); const was = val(k); b.click(); await wait(30); ok(val(k) !== was && val(k) === b.dataset.tip, `${g}: readout did not follow the pick`); }
  for (const id of ['lightPad', 'softPad']) {
    const p = document.getElementById(id), d = p.firstElementChild; p.scrollIntoView({ block: 'center' }); await wait(30); const r = p.getBoundingClientRect();
    for (const [x, y] of [[-50, -50], [r.width + 50, r.height + 50]]) {
      p.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + x, clientY: r.top + y, pointerId: 1, bubbles: true }));
      p.dispatchEvent(new PointerEvent('pointerup', { clientX: r.left + x, clientY: r.top + y, pointerId: 1, bubbles: true }));
      const r2 = p.getBoundingClientRect(), dr = d.getBoundingClientRect(), cx = dr.left + dr.width / 2 - r2.left, cy = dr.top + dr.height / 2 - r2.top, e = x < 0 ? 6.5 : r2.width - 6.5;
      ok(Math.abs(cx - e) < 0.3 && Math.abs(cy - (y < 0 ? 6.5 : r2.height - 6.5)) < 0.3, `${id}: handle does not end on the outer grid dot (${cx.toFixed(1)}, ${cy.toFixed(1)})`);
    }
    p.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  }
  const f = document.querySelector('[data-in="fill"]'); f.value = '500'; f.dispatchEvent(new Event('change')); ok(f.value === '100', `fill field did not clamp (got ${f.value})`);
  const acc = document.querySelector('details.acc'); acc.querySelector('summary').click(); await wait(20); ok(!acc.open, 'accordion did not close'); acc.querySelector('summary').click();
  // 10. keyboard: every focusable shows a focus ring when focused from the keyboard
  for (const e of controls.filter((c) => c.type !== 'file')) {
    e.focus({ focusVisible: true }); const cs = getComputedStyle(e);
    const ring = (c) => (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2) || /inset/.test(c.boxShadow) && !/0px 0px 0px 0px/.test(c.boxShadow); // an outline, or the fields' inset ring (on the field or its box)
    ok(!e.matches(':focus-visible') || ring(cs) || (e.parentElement && ring(getComputedStyle(e.parentElement))) || (e.closest('.csw') && ring(getComputedStyle(e.closest('.csw')))), `no focus ring: ${e.getAttribute('aria-label') || e.id || e.className}`);
  }
  document.activeElement?.blur();
  ok(![...document.querySelectorAll('[tabindex]')].some((e) => +e.getAttribute('tabindex') > 0), 'positive tabindex breaks tab order');
  // 12. responsiveness + review findings
  { const b = [...document.getElementById('look').children].find((x) => x.getAttribute('aria-pressed') !== 'true'); const t0 = performance.now(); b.click(); const dt = performance.now() - t0;
    ok(b.getAttribute('aria-pressed') === 'true' && dt < 50, `click handler blocks ${dt.toFixed(0)}ms before the selection paints`); }
  { const none = document.querySelector('#backdrop [data-key="transparent"]'), was = document.querySelector('#backdrop [aria-pressed="true"]'); none.click(); await wait(400);
    ok(getComputedStyle(document.querySelector('.bdrow')).opacity === '1', 'None dims the backdrop row that undoes it'); was.click(); await wait(200); }
  { const sel = [...document.querySelectorAll('.chip[aria-pressed="true"]')].filter(vis).map((c) => getComputedStyle(c).backgroundColor); ok(new Set(sel).size <= 1, `selected chips use ${new Set(sel).size} different styles`); }
  for (const e of document.querySelectorAll('[data-tip]')) ok(e.dataset.tip.split(/\s+/).length <= 3, `tooltip too wordy: "${e.dataset.tip}"`);
  // 10b. fit: every value field shows its widest value whole (+100 on centred sliders, +90 camera angles, 100 pad fields),
  // and every chip in a segmented row ends inside its row (no clipped digits, no chip running past the panel edge)
  for (const e of [...document.querySelectorAll('input.slnum, input.hudnum, .fld input[type=number], .sl output')].filter(vis)) { // (colour pickers and hex fields hold colours, not numbers)
    const w = e.matches('.hudnum') ? '+90' : e.matches('.fld input') ? '100' : '+100', inp = e.tagName === 'INPUT', was = inp ? e.value : e.textContent;
    if (inp) e.value = w; else e.textContent = w; const over = e.scrollWidth - e.clientWidth; if (inp) e.value = was; else e.textContent = was;
    ok(over <= 0, `value clipped by ${over}px: ${e.getAttribute('aria-label') || e.closest('[data-tip]')?.dataset.tip || e.className}`); }
  for (const g of [...document.querySelectorAll('.seg')].filter(vis)) { const R = g.getBoundingClientRect();
    for (const c of g.children) { const r = c.getBoundingClientRect(); ok(r.right <= R.right + 0.5 && c.scrollWidth <= c.clientWidth + 0.5, `chip past its row: ${g.id || g.className} "${c.textContent.trim()}"`); } }
  // 11. layout: no horizontal overflow, Export visible, format first in the panel
  ok(document.documentElement.scrollWidth <= innerWidth, 'horizontal overflow');
  const ex = document.getElementById('export').getBoundingClientRect(); ok(document.querySelector('.top #export') && document.querySelector('.top #quality') && ex.top >= 0 && ex.right <= innerWidth && ex.height <= 34, 'Export / size must sit compact in the top bar');
  { const f = document.getElementById('fmt').getBoundingClientRect(), v = document.querySelector('.frame').getBoundingClientRect(); ok(Math.abs(f.left - v.left - 10) < 2 && Math.abs(f.top - v.top - 10) < 2, 'format is not at the top left of the preview'); }
  document.body.classList.remove('accAll'); // the app's one-at-a-time rule is back
  return { pass: fail.length === 0, checked: controls.length, fail };
}
