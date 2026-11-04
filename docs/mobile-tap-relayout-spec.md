# FIX SPEC: OmniChart Studio — global mobile tap reliability + bottom dock layout

Project dir: current working directory (git repo, branch main).
Edit ONLY: `web/app.js`, `web/styles.css`. No git commands. No dev server.

## Verified diagnosis (do not re-diagnose)
On mobile (<=900px), taps inside the three horizontally-interactive containers often fail because the
native scroll consumes the tap and the synthesized `click` never fires (or fires unreliably):
1. `.header-controls` (top toolbar, overflow-x:auto) — symbol search, Compare, Indicators, Replay,
   Workspaces, Theme, Cmd palette, Magnet, Screenshot buttons all rely on `click` only. The current
   per-button touch fallback `setupMobileDropdownTaps()` in app.js (~line 3140) covers ONLY the
   4 dropdown buttons — insufficient.
2. `.dock-header` (bottom dock tab bar, scrollWidth 470 > clientWidth 390) — Script Studio / Paper
   Trading / Strategy Tester / Screener / Journal tabs and the dock minimize (▼) button: same tap risk,
   and on 390px wide screens the last tab and the ▼ toggle are cut off / require horizontal scrolling.
3. `.mobile-bottom-nav` (Chart / Markets / Indicators / Draw / Trade tabs) — taps rely on `click` only;
   when a tap is swallowed the Draw drawer (`.drawing-toolbar.mobile-open`) never opens, which users
   report as "drawing tools don't work" (the drawer CSS itself is verified correct — do not touch it).
4. Paper trading panel: the `#order-tp-price` input's right edge extends past the 390px viewport
   (row does not wrap).

## REQUIRED CHANGES

### 1. `web/app.js` — replace `setupMobileDropdownTaps()` with a generic delegated version
Replace the ENTIRE existing `setupMobileDropdownTaps` function (the pairs loop and the header-scroll
closer) with ONE function named `setupMobileTapReliability()`:

```js
  function setupMobileTapReliability() {
    const CONTAINERS = '.header-controls, .dock-header, .mobile-bottom-nav';
    const starts = new Map(); // touch identifier -> {x, y, t}
    document.addEventListener('touchstart', (e) => {
      const t = e.changedTouches && e.changedTouches[0];
      if (t) starts.set(t.identifier, { x: t.clientX, y: t.clientY, t: Date.now() });
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const s = starts.get(t.identifier);
      starts.delete(t.identifier);
      if (!s) return;
      const btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!btn || !btn.closest(CONTAINERS)) return;
      const dist = Math.hypot(t.clientX - s.x, t.clientY - s.y);
      const dt = Date.now() - s.t;
      if (dist < 12 && dt < 600) {
        // A clean tap: guarantee exactly one activation even if native scrolling
        // swallowed the synthesized click. preventDefault stops the browser's own
        // click, preventing a double toggle.
        e.preventDefault();
        btn.click();
      }
    }, { passive: false });
    // Close menus when the top toolbar is horizontally scrolled (fixed menus would drift)
    const hc = document.querySelector('.header-controls');
    if (hc) {
      let lastScrollLeft = hc.scrollLeft;
      hc.addEventListener('scroll', () => {
        if (Math.abs(hc.scrollLeft - lastScrollLeft) > 4) {
          lastScrollLeft = hc.scrollLeft;
          closeAllDropdowns();
        }
      }, { passive: true });
    }
  }
```
- Update the call site in `setupTopToolbar()`: `setupMobileDropdownTaps();` -> `setupMobileTapReliability();`
- `closeAllDropdowns` already exists in scope — use it, do not redefine.
- Do NOT add any handling for `<select>` elements (native pickers must stay native).
- Dropdown menus are portaled to `document.body` (outside the three containers), so taps on menu
  items are NOT intercepted — verify this stays true.

### 2. `web/styles.css` — bottom dock fit + paper trading wrap
Inside the existing `@media (max-width: 900px)` block (near the other mobile rules ~line 2340+):
- Add a rule so the dock tab bar fits 390px: for `.dock-header button` reduce horizontal padding
  (e.g. `padding-left: 0.45rem; padding-right: 0.45rem;`) and `font-size: 0.68rem;`, and reduce the
  `.dock-header` `gap` (e.g. `gap: 0.25rem;`). Do NOT remove the existing rules; ADD a new block.
  Goal: `.dock-header` `scrollWidth <= clientWidth` at 390px viewport.
- Add a rule so the paper-trading order form wraps instead of clipping:
  find the container of the order form inputs (the row holding `#order-tp-price`) — if it is a flex
  row, give it `flex-wrap: wrap;` in the mobile media query (a class-level rule such as
  `.order-form-row, .order-inputs-row { flex-wrap: wrap; }` — inspect web/index.html for the real
  class names around the `order-tp-price` input and use THOSE; if the row has no class, add
  `min-width: 0;` + `flex-wrap: wrap;` on the closest wrapper via an id selector `#panel-paper-trading ...`
  path). The requirement: at 390px, `#order-tp-price` right edge <= viewport width.

## VERIFICATION (do before finishing)
- `node --check web/app.js` passes.
- grep confirms: `setupMobileDropdownTaps` no longer exists anywhere; `setupMobileTapReliability` is
  defined once and called once; `preventDefault` appears in the touchend handler.
- Confirm `.drawing-toolbar` / `.mobile-open` CSS rules were NOT modified.
- Verify the files exist; print a change summary.
