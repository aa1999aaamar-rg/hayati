# «حياتي» — Phase 1 source (v1.0.3)

Live: https://hayati.sites.tab.bot  (site name `hayati`, Cloudflare Worker + D1 via Tab publish)

## Layout
- `site/_worker.js`: the whole server (no build step). D1 schema migrations (idempotent, `SCHEMA_V`), auth (PBKDF2-SHA256 100k, HttpOnly session cookie, CSRF header `x-h: 1`), rate limits (login 5/user and 10/IP per 15 min; PIN 5 per 10 min), server-enforced PIN lock (423 when locked or idle past `settings.lockMinutes`), generic table API `/api/t/<table>[/<id>]`, search (LIKE across all tables), export/import/wipe, Web Push (VAPID keys generated once in D1, RFC 8291 aes128gcm), and the reminder scheduler `tick()`.
- `site/core.js`: client core (API with offline outbox, forms, sheets, auth/lock screens, router, sections registry including the 9 basic sections).
- `site/v1.js` (today, tasks + Pomodoro, calendar, goals), `v2.js` (habits, money, health), `v3.js` (quran, halaqa, journal, library, knowledge, bucket), `v4.js` (reports, assistant, search, custom + basic sections), `v5.js` (settings).
- `site/sw.js`: caches the shell, handles push and notification clicks. Bump `V` and the `?v=` query strings in `index.html`/`sw.js` (and `VERSION` in core.js) on every release.
- `site/tab-site.json`: worker kind + D1 binding `DB`.
- `test/`: `site.test.mjs` (node --test), `api_test.py` (98 live API checks), `ui-flow.cjs` / `ui-flow2.cjs` (Playwright UI flows), `local-server.mjs` (Worker on in-memory sql.js D1).

## Data model
All owner tables carry `owner_id`. `items` powers most sections (type + section + JSON `data` + tags + dates + status + priority + fav + parent_id + remind_at/repeat); `sections` holds user-made custom sections (field schema in `fields`). Dedicated tables: `transactions`, `habit_logs`, `metrics` (water, mood, energy, sleep, weight, wird, focus, reading, hifz_review…), `hifz_progress`, `journal`, `halaqa_logs`, `links`, `settings`, `push_subs`, `push_log`.

## Reminders / push
Any item with `remind_at` (epoch ms) is pushed when due; `repeat` (daily/weekly/monthly/yearly) advances it. The scheduler is `GET /api/ops/tick` with header `X-Tick-Token`: cron-job.org job "hayati reminders tick" runs it every minute (same free account as «زاد»; token in Tab's vault as `item:hayati tick token`). Any open app also nudges a tick (`/api/push/kick`) if none ran in 2 min. Workers cron triggers are not used (the publish path does not configure them).

## Registration (single owner)
The first visit with an empty database shows «إنشاء حسابك»; creating the account closes registration.
To re-open it (e.g. a new phone owner or a second user later):
`curl -X POST https://hayati.sites.tab.bot/api/ops/reopen-registration -H "X-Admin-Token: <item:hayati admin token>"`
(close again with `/api/ops/close-registration`). Deleting the account from Settings → البيانات → احذف كل بياناتي (with «احذف الحساب أيضاً») also re-opens it when no user remains.
Admin stats: `GET /api/ops/stats` with the same header. Only SHA-256 hashes of both tokens are in the code.

## Offline
The service worker caches the shell. GET responses are cached by the app in localStorage; writes made offline go to an outbox and are replayed on reconnect (client-generated ids make replays idempotent). A banner shows the offline/queued state.
