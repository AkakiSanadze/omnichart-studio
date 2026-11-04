# BUILD SPEC: OmniChart Studio — Phase E: Web Push alerts

Project dir: current working directory (git repo, branch main). Vanilla JS app in `web/`, Python
serverless functions in `api/`. VAPID keys are ALREADY configured as Vercel env vars:
`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_CONTACT` (read via `os.environ` — never hardcode).
READ `api/sync.py`, `api/calendar.py`, `vercel.json`, `web/app.js` (alert triggering code — search for
the alerts engine that writes to `#alerts-history-container` and shows toasts; the sync dialog code
`setupCloudSync`), `web/sw.js` FIRST.

## Hard rules
- Do NOT touch: `setupMobileTapReliability`, features A-D (MTF, Portfolio, optimizer, CSV, calendar,
  sync push/pull). DO bump sw.js `CACHE_NAME` 'omnichart-pwa-v22' -> 'omnichart-pwa-v23'.
- The GitHub token is the AUTH for push-send (only the user's devices have it) — same invariant as
  Phase D: never embed in shipped files.
- All NEW user-facing strings EXACTLY as given (Georgian).

## FEATURE 1 — Python dependencies
Create `requirements.txt` at the PROJECT ROOT containing exactly:
```
pywebpush==2.0.1
```
(Vercel installs it for the Python functions.)

## FEATURE 2 — `/api/push-vapid.py`
GET only; stdlib only. Respond `{"publicKey": os.environ["VAPID_PUBLIC_KEY"]}` with
`Content-Type: application/json`, `Access-Control-Allow-Origin: *`, `Cache-Control: no-store`.
If the env var is missing respond 500 `{"error":"VAPID not configured"}`.
vercel.json route before the catch-all: `{"src": "/api/push-vapid(.*)", "dest": "/api/push-vapid.py$1"}`.

## FEATURE 3 — `/api/push-send.py`
POST only, JSON body: `{"token":"<gh PAT>","subscriptions":[<PushSubscriptionJSON>...],"title":"...","body":"...","url":"/"}`.
- Validate the token server-side: `GET https://api.github.com/user` with `Authorization: token <token>`,
  `User-Agent: OmniChart-Studio`; if it fails respond 401 `{"ok":false,"error":"არასწორი ტოკენი"}`.
- For each subscription call `pywebpush.webpush(subscription_info=sub, data=json.dumps({"title":title,"body":body,"url":url}), vapid_private_key=os.environ["VAPID_PRIVATE_KEY"], vapid_claims={"sub": os.environ.get("VAPID_CONTACT","mailto:admin@example.com")})`.
- Collect per-endpoint results; HTTP 410/404 => mark expired. Respond
  `{"ok":true,"sent":N,"expired":["<endpoint>",...]}`. Individual failures never abort the loop.
- CORS headers like the other api files. 60s max (Vercel default). Catch import errors gracefully:
  if pywebpush is unavailable respond 500 `{"ok":false,"error":"pywebpush missing"}`.
vercel.json route: `{"src": "/api/push-send(.*)", "dest": "/api/push-send.py$1"}`.

## FEATURE 4 — `web/sw.js` push handlers (add, keep all existing cache logic)
```js
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data.json(); } catch (e) { data = { title: 'OmniChart Studio', body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'OmniChart Studio', {
    body: data.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'omnichart-alert', renotify: true, data: { url: data.url || '/' }
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ('focus' in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
```

## FEATURE 5 — Client integration (app.js + index.html)
1. In `dialog-sync` add a section after the auto-sync checkbox:
   - Header EXACTLY `შეტყობინებები (Push)`
   - Button `btn-push-enable` EXACTLY `შეტყობინებების ჩართვა`
   - Status line `push-status`
   - Muted note EXACTLY `iOS: 16.4+ და დაინსტალირებული PWA აუცილებელია`
2. Click handler (`enablePushNotifications()`):
   - `Notification.requestPermission()`; if not granted -> status EXACTLY `უარყოფილია` and stop.
   - Fetch `/api/push-vapid`, convert publicKey with a `urlB64ToUint8Array` helper,
     `registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey})`.
   - Store JSON in `ocs.push_subs` (array, dedupe by `endpoint`).
   - Merge into the gist: pull via the EXISTING `/api/sync` flow (token from `ocs.sync_token`),
     union of gist key `ocs.push_subs_all` and local `ocs.push_subs`, push back. If no token ->
     toast EXACTLY `ჯერ შეავსე სინქრონის ტოკენი` (subscription is still saved locally and will be
     merged by the next auto-sync).
   - Status EXACTLY `ჩართულია ✅`; toast EXACTLY `შეტყობინებები ჩაირთო`.
   - On dialog open, if a local subscription exists show the status as `ჩართულია ✅`.
3. New function `firePushAlerts(title, body)` (fire-and-forget, never throws into the alert engine):
   - Build recipient list: local `ocs.push_subs` + gist `ocs.push_subs_all` (fetch via /api/sync pull
     with token, cache in-memory 60s), dedupe by endpoint, EXCLUDE the device's own endpoint
     (match by comparing endpoint strings with `ocs.push_subs`).
   - POST `/api/push-send` with `{token, subscriptions, title, body, url:'/'}`.
   - On response, prune `expired` endpoints from BOTH `ocs.push_subs` and (on next sync) the gist.
4. Hook it into the EXISTING alert trigger site: right where the app currently shows the alert toast /
   writes the trigger history, call `firePushAlerts(`🔔 ${alert.name || 'ალერტი'}`, '<symbol> — <detail>')`
   with the alert's real fields (use the same text the toast shows). Do not change the existing
   behavior, only add the push fan-out.

## VERIFICATION (do before finishing)
- `node --check web/app.js web/sw.js`; `python3 -m py_compile api/push-vapid.py api/push-send.py`.
- grep: `pywebpush` only in api/push-send.py + requirements.txt; routes present; sw.js has both
  handlers and v23; phases A-D intact (grep MTF_EMA, panel-portfolio, ღრუბლოვანი სინქრონი).
- Verify the files exist; print a change summary.
