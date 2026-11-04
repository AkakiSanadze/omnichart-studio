# FIX SPEC: OmniChart Studio — modal/tap usability on mobile (v3)

Project dir: current working directory (git repo, branch main).
Edit ONLY: `web/app.js`, `web/styles.css`. No git commands. No dev server.

## Verified diagnosis (do not re-diagnose)
On real phones taps INSIDE modal dialogs (indicators modal, symbol search, alert dialogs) feel dead:
items cannot be selected, ✕ and "დახურვა (Done)" don't respond, scrolling feels sticky. Verified facts:
- The JS handlers are fast (1-5 ms per action, zero long tasks) — NOT a performance bug.
- The indicators modal body is a tall scroll area (`scrollHeight ≈ 4092px` inside ~400px); the ✕
  button is only 31x29 px. On touch, any 1-2px finger drift starts scrolling and the browser cancels
  the synthesized `click`, so taps on list rows / checkboxes / small buttons get swallowed.
- The existing `setupMobileTapReliability()` in app.js (~line 3140) only covers buttons inside
  `.header-controls, .dock-header, .mobile-bottom-nav` — modal content is NOT covered.

## REQUIRED CHANGES

### 1. `web/app.js` — make the tap fallback document-wide
Edit `setupMobileTapReliability()`:
- Keep the `touchstart` recorder exactly as is.
- In the `touchend` handler replace the container check with a TARGET-BASED check:

```js
      const el = e.target && e.target.closest ? e.target.closest('button, input[type="checkbox"], input[type="radio"], [role="button"]') : null;
      if (!el || el.disabled) return;
      // never hijack native label toggling or text fields
      if (el.closest('label')) return;
      if (el.tagName === 'INPUT' && el.type !== 'checkbox' && el.type !== 'radio') return;
```
  (remove the old `CONTAINERS` constant and the `btn.closest(CONTAINERS)` check; keep the
  `dist < 12 && dt < 600` tap test; keep `e.preventDefault(); el.click();`).
- Notes: `el.click()` on checkbox/radio toggles it once; preventDefault suppresses the browser's
  duplicate click. Do NOT intercept `<a>`, `<select>`, text inputs, textareas, or canvas.
- Keep the existing `.header-controls` scroll-closer unchanged.

### 2. `web/styles.css` — modal ergonomics in the `@media (max-width: 900px)` block (add a new block)
```css
  /* Modal ergonomics on touch screens */
  .btn-close-dialog {
    min-width: 40px;
    min-height: 40px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    touch-action: manipulation;
  }
  .modal-box,
  .chip-filter,
  .sr-item,
  .indicator-item,
  .search-result-item {
    touch-action: manipulation;
  }
  .indicators-modal-body,
  .modal-box {
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
  }
```
- If `.indicator-item` / `.search-result-item` selectors do not exist in the codebase, drop those
  two lines rather than inventing new classes.
- Do NOT change `.drawing-toolbar`, `.mobile-open`, `.dock-header`, or `.order-row` rules.

## VERIFICATION (do before finishing)
- `node --check web/app.js` passes.
- grep: the touchend branch contains `input[type="checkbox"]`, `closest('label')` guard and
  `el.click()`; the old `CONTAINERS` constant is gone.
- Confirm no CSS rule was removed (only additions inside the mobile media query).
- Verify the files exist; print a change summary.
