# BUILD SPEC: OmniChart Studio — Phase A: MTF indicators + Portfolio dashboard

Project dir: current working directory (git repo, branch main). Vanilla JS/CSS app in `web/`.
READ `web/app.js`, `web/indicators_engine.js`, `web/chart_engine.js`, `web/index.html`, `web/styles.css`
FIRST and integrate with the EXISTING architecture. Do not rewrite unrelated code.

## Hard rules
- Do NOT touch: `setupMobileTapReliability` in app.js, `portalDropdownMenusToBody`, `sw.js` logic
  (but DO bump `CACHE_NAME` from 'omnichart-pwa-v18' to 'omnichart-pwa-v19'), the drawing drawer CSS,
  `.order-row` CSS, or any existing Georgian text.
- All NEW user-facing strings EXACTLY as given below (Georgian) — do not invent or translate differently.
- Data lives in `localStorage` keys `ocs.*` (see app.js ~line 651-680). Trades: `ocs.trades`
  (array; fields include symbol, side ('BUY'/'SELL'), entry price, size/qty, status 'OPEN'/'CLOSED',
  timestamps, pnl — read the paper-trading code to learn the exact field names and REUSE them).
- Chart panes: `state.panes[state.activeSlotIndex]`, each pane has `.options.interval`, `.indicators`
  array and `loadPaneData(pane)` fetches candles (see app.js ~line 2847). Reuse the same data-fetch
  path for higher-timeframe candles — do not add a second networking stack.

## FEATURE 1 — Multi-Timeframe (MTF) indicators
Add a new indicator category "Multi-TF" visible in the indicators modal (`#dialog-indicators`) as a
new chip-filter button labeled EXACTLY `მრავალ-TF` (after the existing categories; update the "ყველა"
count so it includes the new ones).
Two new indicators, registered in `indicators_engine.js` and rendered like the other overlay/subpane
indicators:
1. `MTF EMA` — plots the higher-timeframe EMA on the current chart. Params: `period` (default 50),
   `higherTF` (dropdown: 15m, 1h, 4h, 1D, 1W; default = next TF above current).
2. `MTF RSI` — subpane RSI computed on higher-TF candles. Params: `period` (default 14), `higherTF`.
Implementation guidance:
- Fetch higher-TF candles once per (symbol, higherTF) with a small in-memory cache (Map, TTL 60s),
  reusing the same fetch function `loadPaneData` uses internally.
- Align to chart bars by timestamp: for each chart bar, take the value of the LAST COMPLETED
  higher-TF bar whose close time <= chart bar time (no look-ahead).
- Plot as a stepped line (values change only at HTF boundaries) using the engine's existing line
  plotting; give it a distinct color (e.g. #f59e0b for EMA, purple #a78bfa for RSI subpane).
- If higher-TF data fails to load, draw nothing and show the indicator label with `(loading…)`
  suffix in the legend — never break the chart render loop.
- The label in the legend: `MTF EMA(50, 1h)` format.
- Add both to the indicators modal list under the new category with descriptions EXACTLY:
  - MTF EMA: `უმაღლესი ტაიმფრეიმის EMA მიმდინარე ჩარტზე (ტრენდის კონტექსტი)`
  - MTF RSI: `უმაღლესი ტაიმფრეიმის RSI ქვე-პანელში (გადაყიდვა/ყიდვის ზონები)`

## FEATURE 2 — Portfolio Dashboard (new dock tab)
Add a 6th dock tab `💼 პორტფელი` to `.dock-tabs` (after 📓 Journal) opening a new `.dock-panel`
`id="panel-portfolio"`. Content:
- Header row: `მიმდინარე პოზიციები` (open positions table) — columns EXACTLY:
  `სიმბოლო`, `მიმართულება`, `მოცულობა`, `შესვლა`, `მიმდინარე`, `P&L $`, `P&L %`.
  Direction cell shows `🟢 LONG` / `🔴 SHORT`. Current price: reuse whatever price feed the paper
  trading panel uses (poll the same source at the same cadence; if only the active symbol has a live
  price, update that row live and refresh others every 30s from the screener/quote path if available).
- Totals bar: `ჯამური P&L: $X.XX (+Y.YY%)` (green when >= 0, red when < 0).
- Stats row (4 stat cards): `მოგების მაჩვენებელი` (win-rate % of CLOSED trades),
  `დახურული ტრეიდები` (count), `საუკეთესო ტრეიდი` (+$), `ყველაზე ცუდი ტრეიდი` (-$).
- Equity sparkline: small canvas (full width, 80px tall) plotting cumulative realized P&L over CLOSED
  trades in chronological order; green line on dark background, last value labeled.
- Empty states: `ღია პოზიციები არ არის` / `დახურული ტრეიდები არ არის`.
- Mobile (<=900px): table horizontally scrollable inside the panel, min-height rows 40px.
- Row click on an open position: switch the chart to that symbol (reuse the same function the
  watchlist row click uses) and open the Paper Trading tab.
- Update the tab list everywhere it is hardcoded (swipe logic, aria labels) so the new tab behaves
  identically to the existing five.

## VERIFICATION (do before finishing)
- `node --check web/app.js web/indicators_engine.js web/chart_engine.js` all pass.
- Confirm in index.html: new chip-filter + 2 new indicators in the modal markup (or generated in JS
  wherever the existing list is built), 6th dock tab + panel present.
- Confirm `CACHE_NAME` is v19 and sw.js precache list still covers every shipped file.
- Verify the files you modify exist; print a change summary.
