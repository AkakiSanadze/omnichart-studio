# FIX SPEC: OmniChart Studio — mobile dropdown reliability + stale service worker

Project dir: current working directory (a git repo, branch main, remote origin = https://github.com/AkakiSanadze/omnichart-studio.git).
Files to edit: `web/sw.js`, `web/app.js`, `web/styles.css`, `web/index.html` (only where told).
Do NOT touch any other file. Do NOT run git commands. Do NOT run a dev server.

## Diagnosis (already verified — do not re-diagnose)
1. In the OLD deployed version, dropdown menus (`.dropdown-menu`, position:absolute, top:100%) lived inside
   `.header-controls` which has `overflow-x:auto; overflow-y:hidden` — the open menu was clipped and invisible
   on mobile. The CURRENT version already portals the 4 menus (`menu-tf-dropdown`, `menu-chart-type`,
   `menu-workspaces`, `menu-theme-switcher`) to `document.body` via `portalDropdownMenusToBody()` in app.js
   (~line 3118) — keep that, do not regress it.
2. REMAINING BUG A — stale service worker: `web/sw.js` serves `.css`/`.js`/`.json` **cache-first**
   (stale-while-revalidate). After a deploy, the phone's first reload still gets the OLD app.js from cache,
   so users see a broken/mixed old app and conclude dropdowns are broken. Fix it.
3. REMAINING BUG B — tap reliability: `.header-controls` is a horizontal scroller on mobile. A touch with
   1-2px of finger drift starts a native scroll and the synthesized `click` never fires on the dropdown
   buttons (they only listen to `click`). Add an explicit tap fallback.

## REQUIRED CHANGES

### 1. `web/sw.js`
- Change `CACHE_NAME` from `'omnichart-pwa-v17'` to `'omnichart-pwa-v18'`.
- In the static-assets branch (section 2), switch from cache-first to **network-first with cache fallback**:
  respond with `fetch(req)`; if it succeeds, `cache.put` a clone; if the network throws, fall back to
  `caches.match(req)`. Remove the stale-while-revalidate background-update block.
- Keep the navigation branch (network-first) and the `/api/` branch (network-first) exactly as they are.
- Keep `skipWaiting()` and `clients.claim()`.

### 2. `web/app.js` — tap fallback + scroll-close (add right after `portalDropdownMenusToBody()` definition)
Add a new function `setupMobileDropdownTaps()` and call it inside `setupTopToolbar()` right after
`portalDropdownMenusToBody();`:

```js
  function setupMobileDropdownTaps() {
    const pairs = [
      ['btn-tf-dropdown', 'menu-tf-dropdown'],
      ['btn-chart-type', 'menu-chart-type'],
      ['btn-workspaces', 'menu-workspaces'],
      ['btn-theme-switcher', 'menu-theme-switcher']
    ];
    pairs.forEach(([btnId, menuId]) => {
      const btn = document.getElementById(btnId);
      if (!btn) return;
      let startX = 0, startY = 0, startT = 0;
      btn.addEventListener('touchstart', (e) => {
        const t = e.changedTouches && e.changedTouches[0];
        if (t) { startX = t.clientX; startY = t.clientY; startT = Date.now(); }
      }, { passive: true });
      btn.addEventListener('touchend', (e) => {
        const t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        const dist = Math.hypot(t.clientX - startX, t.clientY - startY);
        const dt = Date.now() - startT;
        // A real tap: small movement, short press. If the browser suppresses the
        // synthesized click (scroll consumed the gesture), open the menu ourselves.
        if (dist < 12 && dt < 500) {
          setTimeout(() => {
            // if the click already fired and opened the menu, do nothing
            const menu = document.getElementById(menuId);
            if (menu && !menu.classList.contains('hidden')) return;
            btn.click();
          }, 120);
        }
      }, { passive: true });
    });
    // Close menus when the header is horizontally scrolled (fixed menus would drift off their buttons)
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
Notes: `closeAllDropdowns` already exists in the same IIFE scope — use it directly. Do not duplicate it.
The `btn.click()` inside the timeout goes through the EXISTING click handlers (they toggle + position),
so no new open logic is needed.

### 3. `web/styles.css` — kill tap delay and improve hit targets
- Add `touch-action: manipulation;` to the `.btn` rule (and to `.header-controls`).
- Inside the existing mobile media query that styles `.header-controls` (~line 2343), add:
  `.header-controls { -webkit-overflow-scrolling: touch; }` (keep the existing rules in that block).

### 4. `web/index.html` — no structural changes needed. Do not edit unless a one-line version comment
`<!-- build: dropdown-fix -->` is natural; otherwise skip.

## VERIFICATION (do this yourself before finishing)
- `node --check web/sw.js`, `node --check web/app.js` must pass.
- `grep -n "network-first"` is not required; but re-read your edited sw.js fetch handler and confirm:
  GET .js/.css/.json → fetch first, cache fallback on error. Navigation → network-first. /api/ → network-first.
- Re-read the app.js edit and confirm `setupMobileDropdownTaps` is defined AND called, and that
  `closeAllDropdowns` is referenced, not redefined.
- Verify the files you create/modify actually exist before finishing, and print a summary of every change.
