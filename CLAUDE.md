# Goals

Personal goals tracker (PWA) that sits on top of Todoist; tasks stay in the external service, goals/phases/metrics live here. Self-hosted (TrueNAS SCALE, Docker), single user today, built multi-user so it can become a product.

## Stack

SvelteKit 3 (Svelte 5 runes, adapter-node) · TypeScript strict · MariaDB 11.4 (MySQL 8.4 compatible) via Drizzle ORM + mysql2 · Zod · Tailwind v4 · uPlot · Paraglide i18n (`sr-latn` base, `en`) · Vitest · pnpm.

## Commands

- `docker compose -f docker-compose.dev.yml up -d` start dev (3306) and test (3307) MariaDB
- `pnpm db:migrate` apply migrations to `DATABASE_URL`; `pnpm db:generate` after editing `schema.ts`
- `pnpm dev` / `pnpm build`
- `pnpm check` (compiles i18n, then svelte-check) · `pnpm lint` · `pnpm format`
- `pnpm test` unit tests (no DB) · `pnpm test:db` integration tests on MariaDB · `pnpm test:db:mysql` same on MySQL 8.4 (`--profile mysql`)
- `python3 scripts/gen-messages.py` regenerates `messages/*.json` (single source of UI strings; never edit the JSON by hand)

## Architecture (the rules that matter)

- `src/lib/core/`: pure domain (progress, trend, status, metric catalog). No DB, no Svelte, no provider knowledge. All calculation logic lives here and is unit-tested.
- `src/lib/server/repos/`: the ONLY code allowed to query the DB. Every function takes a `UserContext` and builds filters with `owned(ctx, table)` / `withOwner(ctx, values)` (`scope.ts`). Foreign ids from forms must be verified as owned before use (see `linkMetricToGoal`). ESLint blocks DB imports from routes/components. Isolation test: `repos/isolation.db.test.ts`.
- `src/lib/server/services/`: combine repos + core into view models (`goal-summary.ts`).
- `src/lib/server/integrations/`: plugin system. `sdk.ts` (interfaces by capability), `registry.ts` (single registration point), one folder per integration. The core must never contain a provider id (`architecture.test.ts` greps for it). See `docs/ADDING_AN_INTEGRATION.md`.
- Manual entries use the built-in `local` integration so manual and synced data share one flow.
- Metrics belong to the user, goals link to them via `goal_metrics` (start/target/direction/deadline). Blood pressure = 2-3 metrics in one `metric_groups` row.

## Database conventions (must work on MariaDB and MySQL)

- InnoDB, utf8mb4 / utf8mb4_unicode_ci (set on the DB server; a test checks every table).
- IDs: ULID `CHAR(26)` generated in the app. Instants: `DATETIME(3)` in UTC. Dates: `DATE` as `YYYY-MM-DD` strings. Values: `DECIMAL(14,4)` kept as strings.
- No JSON column type (use `jsonText`), no `RETURNING`, no sequences. Upsert via `ON DUPLICATE KEY UPDATE`. `$returningId()` is fine.
- Every table except `users` has `user_id` (FK cascade); a test enforces it.
- Health metrics are sensitive: never log their values; tokens are encrypted at rest (AES-256-GCM, key from env).

## Conventions

- English for code, comments, docs, commits (Conventional Commits). UI strings only via Paraglide messages (`m.some_key()`), both languages.
- Imports: SvelteKit 3 has no `$lib`/`$env`. Use relative imports for app code; `#lib/paraglide/...` for generated i18n. Config comes from `process.env` through `src/lib/server/config.ts` (zod); `vite.config.ts` loads `.env` for dev/test.
- Don't add features that were not requested; keep it simple.
- Paraglide's inlang plugins load from jsDelivr at compile time, so a build needs internet.

## Sync engine (`src/lib/server/sync/`)

Scheduler (60 s tick, started from `hooks.server.ts` `init`, `SYNC_ENABLED`) -> `findDue` -> `syncIntegration` (also used by the "Sync now" button). Per-integration atomic DB lease (`lease_until`) makes it safe with several replicas. Failures: auth -> `nextSyncAt=null` until a new token; rate limit -> Retry-After; other -> exponential backoff 1 min..6 h with jitter. Tasks are upserted via `external_refs` (idempotent); `services/links.ts` rebuilds `goal_task_links` from link rules (a phase rule wins over a goal rule). Tokens: AES-256-GCM (`crypto.ts`, `ENCRYPTION_KEY`). `TODOIST_BASE_URL` overrides the API base for local fake-server tests.

## Writing back (`services/task-actions.ts`)

`createTaskFromRule` shapes a draft with the rule's `applyToNewTask`, calls `provider.tasks.createTask`, mirrors the result locally (`upsertTasks`) and relinks; a phase rule puts the task in that phase. `completeTask` calls `completeTask` at the provider, then marks the local row (idempotent). `rescheduleTask` (day or null) calls `provider.tasks.rescheduleTask` and mirrors `due_date`; Todoist reads the task first, refuses recurring ones (`ProviderRecurringError` -> `recurring`, so the recurrence is never dropped) and keeps a time of day (`dueBody`). All need `manifest.taskFeatures` (`create`/`complete`/`reschedule`) and return only safe error codes (`auth | rate_limited | recurring | failed | unsupported | not_found`, texts in `lib/task-errors.ts`); provider error text is never shown. Forms post `id` + `dueDate` (`server/task-form.ts`).

## Timeline and alerts

`core/timeline.ts` lays phases on a date axis (start = own start, else previous phase deadline, else goal start, else 14 days before). `core/alerts.ts` builds the dashboard "needs attention" list (late / at-risk / soon phases, behind metric goals, overdue tasks, inactivity). Both are pure and tested.

## Weekly review, account, PWA, deploy

- Review (`/review`, `services/review.ts`): per active goal a digest of the reviewed week (default: last full week), inputs for missing measurements (dated inside that week) and a focus text; one `weekly_review_items` row per (review, goal), snapshots keep history stable. `core/calendar.ts` has the week helpers.
- Quarterly review (`/review/quarter`, `services/quarter-review.ts`, tabs shared with the weekly one via `components/ReviewTabs.svelte`): same wizard on calendar quarters (`core/quarter.ts`, a quarter is keyed by its first day; default: last finished quarter). Per goal a trend over the quarter: metric value at its start (last entry before it, else the first inside) and end with change, direction toward the target and a sparkline (`Sparkline.svelte`, points thinned to 120); tasks done per local month; phases finished and phases due in the quarter that missed their deadline; habit weeks that met the quota (`habitWeeksBetween`); notes. An "intention for next quarter" per goal (previous one shown); `quarterly_reviews` / `quarterly_review_items` keep snapshots like the weekly tables.
- Account: login/register rate limits (`rate-limit.ts`, in memory, per IP and per email), password change signs out other sessions, `repos/account.ts` export (never includes the password hash or integration credentials; a test forces every user table into it) and cascade delete.
- PWA: `static/manifest.webmanifest`, icons from `static/icon.svg` via `scripts/gen-icons.mjs`, `src/service-worker.ts` (own `tsconfig.service-worker.json`, checked by `pnpm check`): precached shell, network-first dashboard snapshot, cleared on logout.
- Deploy: `Dockerfile` (multi-stage), `server.js` is the production entry. adapter-node 6 ignores the ORIGIN env var and assumes https, so `server.js` injects the origin from ORIGIN; keep it. `docker-compose.yml` (generic), `deploy/truenas/` + `docs/DEPLOY_TRUENAS.md`, `scripts/backup.sh|restore.sh|deploy-truenas.sh`.

## UI

Shared look lives in `src/routes/layout.css` (`.card`, `.card-link`, `.btn*`, `.seg`/`.seg-item`/`.seg-on` segmented control, `.progress`, `.check`, `.badge-*`, `.page-title`, `.section-title`, `.link-quiet`, `.error-text`); accent is blue, status colours are emerald/amber/red. Icons are inline paths in `components/Icon.svelte` (no icon package). Destructive forms confirm with `m.confirm_delete()`.

## Goals UI

Goals and phases are editable after creation (`/goals/[id]/edit`, shared `components/GoalFields.svelte` + `server/goal-form.ts`; the type is fixed). `goals.area` is a free-text life area: the dashboard groups by it (ungrouped last) and "Reorder" swaps a goal with its neighbour in the same area (`moveGoal`, renumbers `sort_order`). A metric's "current" value is its latest entry even when older than the 180-day chart window.

## Task estimates and capacity

`tasks.duration_min` is the provider's effort estimate (Todoist `duration` in minutes; day durations span days and are skipped). `estimateTask` writes it back (`setTaskDuration`, `taskFeatures.estimate`; Todoist POSTs `duration` + `duration_unit`, null clears) and mirrors it; `components/EstimateMenu.svelte` (15 min .. 4 h, custom minutes, none) sits on board cards, the goal list and Today, forms post `id` + `minutes` (`parseEstimate`). Capacity is per user in Settings as hours per weekday and per Saturday/Sunday (`users.capacity_weekday_min` / `capacity_weekend_min`, null = no limit). `core/capacity.ts` sums open tasks per day (unestimated ones are counted, shown as "+?"); the board shows load / capacity per day from today on and for the rest of the week, Today for today; over capacity is red. Overdue work is summed in its own column and not added to today.

## Habits

Goal type `habit` ("3x a week"): `goals.weekly_target` (1-7) and one `habit_checkins` row per done day (date in the user's zone, unique per goal+day; `repos/habits.ts`, `setCheckin` only accepts the owner's habit goals). Check-ins are manual (goal page `HabitLog`: last and this week clickable, plus an 8-week chart; Today: a "done today" toggle); days in the future or older than 14 days are refused (`parseHabitCheck`). `core/habits.ts`: per-week counts, streak = consecutive weeks meeting the quota (the current week counts once met, never breaks it), behind = the quota can no longer be reached this week (-> `habit_behind` alert). Progress = this week's done/target. The weekly review shows the reviewed week's count.

## Today and reminders

`/today` (`services/today.ts`): goal-linked tasks overdue and due today (priority first, complete button), this week's focus (from last week's review via `previousFocus`), goal alerts (without `tasks_overdue`, the tasks are listed) and in-app reminders from `core/reminders.ts` (review due, linked metric without an entry for 7+ days, integration with a rejected token or 3+ failed scheduled syncs). Reminders are in-app only by the user's choice: no push, no email. The mobile bottom bar is Dashboard, Today, Tasks, Quick entry, More (review moved under More).

## Widgets (Today and dashboard)

Day counters ("no alcohol"): `day_counters` (title, `start_date`, `best_days`), `repos/counters.ts`, pure `core/counters.ts` (days since start, ring toward the next milestone 7/14/30/60/90/180/365 then yearly). "Start over" restarts from today and keeps the longest run as the record; a start date may be in the future. `components/DayCounters.svelte` is on Today (always) and the dashboard (when counters exist); a page that shows it spreads `counterActions` (`server/counter-form.ts`) into its actions.

Weather on Today: the user picks a city in Settings (`users.weather_place` / `weather_lat` / `weather_lon`, coordinates rounded to 0.01 degrees). `server/weather.ts` calls Open-Meteo (no key; `WEATHER_API_URL` / `GEOCODING_API_URL` override for tests), caches a forecast 30 min per place in memory, reuses it up to 6 h when a refresh fails and never throws (no forecast = no card). Only the rounded coordinates and the time zone are sent. `core/weather.ts` maps WMO codes to the conditions drawn by `WeatherIcon.svelte` / `WeatherCard.svelte`.

## Task board

`/tasks` (all active goals, optional `?goal=`) and the "Board" switch on a goal page share `components/TaskBoard.svelte`: kanban by weekday (+ Overdue and No date columns) and week/month calendar. Moving a task: `components/RescheduleMenu.svelte` (today / tomorrow / next week / no date / picked date) on the board, the goal list and Today, plus HTML5 drag & drop of cards onto kanban and week-calendar days or "No date" (desktop; touch uses the menu). All date logic is date-only strings in `core/calendar.ts` (UTC arithmetic, tested); "today" and completion days are resolved in the user's zone on the server (`services/board.ts`). Cards have a complete button when the source supports it.

## Garmin data

Two sources. The `garmin` integration uses the Garmin Connect Personal API (opened to individuals Oct 2026; read-only, pull only, key from Garmin Connect web -> Personal API, exchanged per sync for a bearer JWT at `/personalapitoken-service/...`; `GARMIN_BASE_URL` overrides for tests). It pulls, in 28-day windows: weight/body composition (`weight-service/weight/range`, grams or kg detected), the daily summary (`usersummary-service/v2/dailysummaries`: resting HR, steps, active kcal, intensity minutes with vigorous counted twice, stress, Body Battery min/max, respiration, SpO2), overnight HRV (`hrv-service/hrv/daily`), sleep hours and overall score (`sleep-service/sleep/dailySleepSummariesByDate`) and daily VO2 max (`metrics-service/metrics/maxmet/daily`, the generic value); daily values are stored at local noon like the CSV. Field names come from Garmin's Swagger (developer.garmin.com/gc-developer-program/personal/swagger-docs). The API has no blood pressure or Endurance Score, so those stay CSV. The sync runner pulls `metrics.fetchEntries` for any provider that has it: a year on the first sync, then from `lastSyncAt` minus 3 days, via the idempotent `importEntries`; a metrics-only source stores `metrics:<manifest.version>` as its cursor and re-reads the year once when the version changes, so bump the version when a module starts covering more metrics. `manifest.syncIntervalMin` sets the schedule (Garmin: 120). Entries are per integration, so the same weigh-in imported from CSV and from the API shows twice.

CSV exports go through the `garmin-csv` integration (`integrations/garmin-csv/parse.ts`; format is detected from the header). Supported: weight/body composition, blood pressure (weekly min-max ranges, midpoint imported, range kept in the entry note), resting HR (weekly), VO2 max and Endurance Score (monthly). Imports are idempotent (unique metric+instant+integration). Real exports are git-ignored (`*-garmin.csv`); tests use synthetic files in the same layout. New report types need a new parser branch.

## Google Calendar

`integrations/google-calendar` (OAuth, scope `calendar.app.created`, client from `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`; hidden when unset). On connect it creates its own calendar; every sync (30 min / "Sync now") pushes phase deadlines of active goals as all-day, non-blocking events (`services/deadlines.ts` + pure `core/deadline-sync.ts`: create / update when title, date, done or link changed / delete; ids and versions in `external_refs`, `entity_type = 'deadline'`). Done phases get a ✓, archived goals' deadlines are removed, an event or calendar deleted in Google is re-created. Generic OAuth routes `/integrations/oauth/[provider]/start|callback` (state in a 10-minute httpOnly cookie, `lib/server/oauth.ts`); refreshed access tokens are stored via `ProviderContext.saveCredentials`. `GOOGLE_TOKEN_URL` / `GOOGLE_API_BASE` override for fake-server tests. Setup steps: `docs/DEPLOY_TRUENAS.md` section 8.

## Status

Phases 1-4 done (incl. weekly review, PWA, auth hardening, export/delete, Docker + TrueNAS deploy). Phase 5 is proposals only. See `/Users/drmilosz/.claude/plans/` plan for phases 2-5 (sync engine + Todoist + CSV/Garmin import, task create/complete + timeline, weekly review + PWA + TrueNAS deploy).
