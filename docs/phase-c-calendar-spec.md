# BUILD SPEC: OmniChart Studio — Phase C: economic calendar

Project dir: current working directory (git repo, branch main). Vanilla JS app in `web/`, Python
serverless functions in `api/` (stdlib only — follow the pattern in `api/status.py`).
READ `api/status.py`, `api/yahoo.py`, `vercel.json`, `web/index.html`, `web/app.js`, `web/styles.css`
FIRST. Do not rewrite unrelated code.

## Hard rules
- Do NOT touch: `setupMobileTapReliability`, `portalDropdownMenusToBody`, MTF/Portfolio/optimizer/CSV
  code from previous phases, drawing drawer CSS. DO bump sw.js `CACHE_NAME` 'omnichart-pwa-v20' ->
  'omnichart-pwa-v21'.
- All NEW user-facing strings EXACTLY as given (Georgian).

## Data source (verified working)
`https://nfs.faireconomy.media/ff_calendar_thisweek.json` returns a JSON array:
`[{"title":"...","country":"USD","date":"2026-11-01T19:00:00-05:00","impact":"High|Medium|Low|Holiday",
"forecast":"0.4%","previous":"0.2%"}, ...]`. Fetch server-side (browser CORS may block it — the proxy
exists precisely for that).

## FEATURE 1 — `/api/calendar.py`
- New serverless function, stdlib only (urllib.request), GET only.
- Fetches the URL above server-side; returns it as-is (`application/json; charset=utf-8`,
  `Access-Control-Allow-Origin: *`) with header `Cache-Control: public, max-age=600`.
- On upstream failure: return HTTP 502 with JSON `{"error":"calendar upstream failed"}`.
- Add route to `vercel.json` routes list BEFORE the catch-all: `{"src": "/api/calendar(.*)", "dest": "/api/calendar.py$1"}`.
- Confirm `/api/yahoo` route stays first in relative order and untouched.

## FEATURE 2 — Calendar dock tab
Insert a new dock tab `📅 კალენდარი` between 📊 Screener and 📓 Journal, opening
`.dock-panel` `id="panel-calendar"`:
- Header: title EXACTLY `ეკონომიკური კალენდარი` + a refresh button EXACTLY `განახლება`.
- List: events grouped by day, day header EXACTLY format `დღე, DD თვე` (Georgian weekday + month names:
  use array `['კვი','ორშ','სამ','ოთხ','ხუთ','პარ','შაბ']` and months
  `['იან','თებ','მარ','აპრ','მაი','ივნ','ივლ','აგვ','სექ','ოქტ','ნოე','დეკ']`), TODAY's group labeled
  EXACTLY `დღეს` first.
- Event row: time (HH:MM, device-local), currency code as a small badge, title, impact badge:
  High → red dot `მაღალი`, Medium → orange dot `საშუალო`, Low → gray dot `დაბალი`, Holiday → gray `უქმე`.
  Forecast/previous values as small muted text `პროგნოზი: X | წინა: Y` when present.
- Events starting within the next 60 minutes: amber left border + EXACTLY suffix `მალე`.
- Past events: opacity 0.5.
- Sorting: ascending by time within each day; days ascending; only show the current week's events.
- Refresh: button + auto-refresh every 10 minutes (only while the panel is active).
- Empty/error state EXACTLY `კალენდარი დროებით მიუწვდომელია`.
- Mobile: rows min-height 44px, title text truncates with ellipsis.
- Fetch path: `/api/calendar` (reuse the app's existing `apiFetch` helper).

## VERIFICATION (do before finishing)
- `python3 -m py_compile api/calendar.py` passes.
- `node --check web/app.js` passes.
- vercel.json route added; sw.js v21; prior features intact (grep MTF_EMA, panel-portfolio,
  ოპტიმიზაციის გაშვება).
- Verify the files exist; print a change summary.
