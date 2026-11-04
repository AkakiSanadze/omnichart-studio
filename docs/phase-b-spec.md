# BUILD SPEC: OmniChart Studio — Phase B: strategy sweep, snapshot share, CSV export, mobile layouts

Project dir: current working directory (git repo, branch main). Vanilla JS/CSS app in `web/`.
READ `web/app.js`, `web/chart_engine.js`, `web/indicators_engine.js`, `web/index.html`, `web/styles.css`
FIRST and integrate with the EXISTING architecture. Do not rewrite unrelated code.

## Hard rules
- Do NOT touch: `setupMobileTapReliability`, `portalDropdownMenusToBody`, sw.js logic (DO bump
  `CACHE_NAME` 'omnichart-pwa-v19' -> 'omnichart-pwa-v20'), drawing drawer CSS, `.order-row` CSS,
  the existing MTF indicators, or the Portfolio panel added in the previous phase.
- All NEW user-facing strings EXACTLY as given (Georgian).

## FEATURE 1 — Strategy Tester parameter sweep (optimization)
In the Strategy Tester panel (`#panel-strategy-tester`) add a `ოპტიმიზაცია` section:
- Inputs: parameter selector (the strategy's main numeric params as exposed by its settings; support at
  least the EMA fast/slow periods and RSI period), range start, end, step (numbers).
- Button EXACTLY `ოპტიმიზაციის გაშვება`.
- Run: sweep every combination in the range (cap total runs at 500; if exceeded show toast
  `მეტისმეტად ბევრი კომბინაციაა — შეამცირე დიაპაზონი`), run the SAME backtest function the tester
  already uses for a single run (reuse it — do not duplicate trading logic), collect net profit %,
  win-rate, max drawdown, trade count.
- Output: sorted results table (best first) with columns EXACTLY `პარამეტრები`, `მომგებლიანობა %`,
  `Win-rate %`, `მაქს. დრაუდაუნი %`, `ტრეიდები`; top row highlighted; click a row -> applies those
  params to the strategy settings and runs the normal single backtest so the user sees it on chart.
- Run asynchronously in chunks (e.g. 20 combos per tick via setTimeout/setInterval) so the UI never
  freezes; show a progress line EXACTLY `ოპტიმიზაცია: X / Y`.
- Cancel button EXACTLY `გაუქმება` while running.

## FEATURE 2 — Chart snapshot share
Extend the existing 📷 screenshot button (`btn-screenshot`):
- Keep producing the canvas PNG.
- If `navigator.canShare && navigator.canShare({files})` -> open the native share sheet with the PNG
  file (filename `omnichart-<SYMBOL>-<INTERVAL>.png`), text EXACTLY `OmniChart Studio — <SYMBOL> <INTERVAL>`.
- Else fall back to the current download behavior.
- On mobile this gives "share to Telegram" in one tap.

## FEATURE 3 — CSV export of indicator values
In the indicators modal footer (next to the Done button) add a button EXACTLY `ექსპორტი (CSV)`:
- Exports the active pane's candle data plus every visible indicator's computed series as CSV:
  header `time,open,high,low,close,volume,<indicator label 1>,...` (labels in the same format as the
  legend, e.g. `MTF EMA(50, 1W)`); one row per bar; ISO timestamps.
- Filename `omnichart-<SYMBOL>-<INTERVAL>-indicators.csv`. Use a Blob + download link. Show toast
  EXACTLY `CSV ჩამოიტვირთა`.

## FEATURE 4 — Multi-chart layouts on mobile
Currently the layout selector (⬚ ▥ ▤ ▦) is hidden on mobile. Enable it:
- In the mobile media query, unhide `.layout-group` / the layout selector buttons (whatever wrapper
  index.html/styles.css uses) and make it horizontally scrollable inside `.header-controls` (it is
  already a scroller).
- On mobile, when a multi-pane layout is active, keep the bottom dock and bottom nav usable: panes
  must stack their heights to fit (2 rows of 2 panes -> each ~half chart height; the existing
  `.studio-body` grid must adapt — verify the grid template the desktop layout uses and add mobile
  rules so 1x2 and 2x2 do not overflow the viewport width).
- Active pane selection on mobile = tap the pane header (existing behavior); verify it still works.

## VERIFICATION (do before finishing)
- `node --check` on every modified .js passes.
- grep confirms: `ოპტიმიზაციის გაშვება`, `ექსპორტი (CSV)`, `navigator.canShare` present.
- Confirm sw.js CACHE_NAME is v20 and no other sw.js logic changed.
- Confirm the MTF and Portfolio code from the previous phase is intact (grep MTF_EMA, panel-portfolio).
- Verify the files exist; print a change summary.
