# BUILD SPEC: OmniChart Studio — Phase D: cloud sync via GitHub Gist

Project dir: current working directory (git repo, branch main). Vanilla JS app in `web/`, Python
serverless functions in `api/` (stdlib only, follow `api/status.py` / `api/calendar.py` patterns).
READ `api/calendar.py`, `vercel.json`, `web/app.js` (localStorage `ocs.*` keys ~line 651-680, the
workspaces dropdown menu rendering, dialog markup patterns in index.html) FIRST.

## Hard rules
- Do NOT touch: `setupMobileTapReliability`, `portalDropdownMenusToBody`, features from phases A-C.
  DO bump sw.js `CACHE_NAME` 'omnichart-pwa-v21' -> 'omnichart-pwa-v22'.
- SECURITY INVARIANT: the GitHub token travels per-request from the client to `/api/sync` and is
  NEVER embedded in any shipped file, never logged server-side. It lives ONLY in the user's
  localStorage (`ocs.sync_token`).
- All NEW user-facing strings EXACTLY as given (Georgian).

## FEATURE 1 — `/api/sync.py`
POST only, JSON body:
- `{"action":"push","token":"<gh PAT>","gistId":"<optional>","payload":{...}}`
  - If `gistId` empty: `POST https://api.github.com/gists` with body
    `{"description":"OmniChart Studio Sync","public":false,"files":{"omnichart-state.json":{"content":"<json>"}}}`
  - Else: `PATCH https://api.github.com/gists/<gistId>` updating the same file.
  - Header: `Authorization: token <token>`, `User-Agent: OmniChart-Studio`, `Accept: application/vnd.github+json`.
  - Respond `{"ok":true,"gistId":"<id>","updatedAt":"<iso>"}`.
- `{"action":"pull","token":"<gh PAT>","gistId":"<id>"}`
  - `GET https://api.github.com/gists/<gistId>`; respond `{"ok":true,"payload":<decoded omnichart-state.json>,"updatedAt":"<gist updated_at>"}`.
- Errors: respond `{"ok":false,"error":"<message>"}` with the upstream status (401 -> `არასწორი ტოკენი`).
- Add vercel.json route BEFORE the catch-all: `{"src": "/api/sync(.*)", "dest": "/api/sync.py$1"}`.

## FEATURE 2 — Sync UI
Add a new native dialog `dialog-sync` (class `native-modal`, `.modal-box`, ~360px wide, `.btn-close-dialog`
✕ top-right) containing:
- Title EXACTLY `ღრუბლოვანი სინქრონი`
- Subtitle EXACTLY `მონაცემები ინახება შენს პირად GitHub Gist-ში`
- Token field: `<input type="password" id="sync-token-input" placeholder="ghp_... (settings/tokens)">`
  with note EXACTLY `ტოკენი ინახება მხოლოდ ამ მოწყობილობაზე`. It needs the `gist` scope; label EXACTLY
  `GitHub Personal Access Token`.
- Buttons row: `ატვირთვა ღრუბელში` (id `btn-sync-push`), `ჩამოტვირთვა ღრუბლიდან` (id `btn-sync-pull`),
  and a checkbox row EXACTLY `ავტო-სინქრონი ყოველ 5 წუთში` (id `sync-auto`).
- Status line (id `sync-status`): shows `ბოლო სინქრონი: HH:MM` after success, or error text prefixed
  `სინქრონი ვერ მოხდა: `.
- Open trigger: a menu item EXACTLY `ღრუბლოვანი სინქრონი…` appended at the end of the workspaces
  dropdown menu (`#menu-workspaces`) — same styling as the existing items.
Behavior (in app.js, new function `setupCloudSync()` called next to the other setup functions):
- Payload for push: object of EVERY localStorage key starting with `ocs.` PLUS `omnichart_theme`,
  JSON-stringified into the gist file.
- Pull: for each key in the payload set localStorage; then `location.reload()`.
- Push/pull show a small busy state on the buttons (disabled + `…`) until the response arrives;
  toast on success EXACTLY `სინქრონირებულია`.
- Auto-sync: when the checkbox is on (persisted as `ocs.sync_auto`), every 5 minutes push silently
  (only if the token and gistId exist); store `gistId` in `ocs.sync_gist_id`.
- Persist token (`ocs.sync_token`) and gistId (`ocs.sync_gist_id`); on dialog open, prefill token
  input from storage and show last-sync time from `ocs.sync_last`.
- If the gist 404s on push with stored gistId, clear `ocs.sync_gist_id` and create a new gist.

## VERIFICATION (do before finishing)
- `python3 -m py_compile api/sync.py`; `node --check web/app.js`.
- grep: `api.github.com/gists` in api/sync.py ONLY (nowhere in web/); `ocs.sync_token` appears in
  web/app.js; vercel.json has the sync route; sw.js v22; phases A-C intact.
- Verify the files exist; print a change summary.
