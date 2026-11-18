# Adding an integration

An integration is a folder in `src/lib/server/integrations/<id>/` plus one line in `registry.ts`. The core (goals, phases, metrics, dashboard, sync engine) never imports it directly and never checks its id.

## 1. Copy the template

`src/lib/server/integrations/example/` is a working minimal integration (tasks + metrics, in-memory data). Copy it to `<id>/` and rename.

## 2. Describe it with a manifest

```ts
export const myProvider: IntegrationModule = {
  manifest: {
    id: 'my-provider',            // stable, stored in the DB
    name: 'My Provider',
    version: '1.0.0',
    capabilities: ['tasks'],      // 'tasks' | 'metrics' | 'calendar'
    auth: { type: 'api_token' },  // 'none' | 'api_token' | 'oauth2'
    configSchema: z.object({ ... }), // non-secret settings; validated when the account is added
    taskFeatures: { create: true, complete: true }, // UI only shows what you declare
    ruleTypes: [ ... ]            // how a goal/phase can be bound to your objects
  },
  createProvider: (ctx) => ({ tasks: { ... } })
};
```

`ctx.credentials` holds decrypted secrets. Never log them or return them to the UI.

## 3. Implement capabilities

- **TaskProvider**: `syncTasks(cursor)` returns `{ upserts, deletedExternalIds, containers, deletedContainers, fullSnapshot, nextCursor }`. `containers` (projects/labels/sections) feed the rule pickers. Be incremental when the API allows: the runner stores `nextCursor` and passes it back. Set `fullSnapshot: true` only when `upserts` is the complete set of OPEN tasks; the runner then soft-deletes open tasks that are missing (completed ones are kept). Optional `createTask(draft)` (return the created task; the app mirrors it immediately) and `completeTask(externalId)`; declare them in `manifest.taskFeatures` so the UI only offers what works. `createTask` receives a draft already shaped by a rule's `applyToNewTask`.
- **ProviderInstance.verify()**: cheap authenticated call used when adding an account; throw `ProviderAuthError` for a bad token.
- **Errors**: throw `ProviderAuthError` (stops retries until new credentials) or `ProviderRateLimitError(retryAfterSec)` (retry after that); anything else gets exponential backoff. Never put response bodies in error messages (they may contain user data).
- **MetricProvider**: `fetchEntries(range)` for pull sources, and/or `parseUpload(file, opts)` for file imports. Entries carry a catalog key (see `core/metric-catalog.ts`) and a stable `externalId` so re-imports are idempotent.
- **CalendarProvider**: `listEvents(range)`, optional `createEvent`.
- **DeadlineProvider** (push): `upsertDeadline(existingId | null, event)` returns the event id (re-create when the old one is gone) and `deleteDeadline(id)` (already gone is fine). The core (`services/deadlines.ts`) decides what to create, update or delete from phase deadlines and remembers ids and versions in `external_refs` (`entity_type = 'deadline'`), so the provider only talks HTTP.

### OAuth 2

Set `auth: { type: 'oauth2' }` and `manifest.oauth`: `configured()` (false hides the provider, e.g. no client id in the environment), `authorizeUrl({ redirectUri, state })` and `exchangeCode({ code, redirectUri, timezone })` returning the credentials to store. The generic routes `/integrations/oauth/<id>/start` and `/callback` handle the state cookie, store the credentials encrypted and start the first sync; `?id=` on start reconnects an existing account. Refreshed tokens are saved through `ctx.saveCredentials`. See `google-calendar/`.

Map external objects to the generic `Task` / `MetricEntryInput` shapes. Do not leak provider fields into the core.

## 4. Define rule types

A `RuleTypeDef` says how a goal or phase links to your data (Todoist: project, label, section, manual task; Jira would be JQL/epic):
`input` (tells the generic picker UI what to offer: a synced container of a given `containerKind`, or a task), `paramsSchema` (zod), `describe(params)`, `match(task, params)`, and optionally `applyToNewTask(params, draft)` so a task created from a goal lands where its rules look. Store provider ids in `Task.containerIds` / `tags` with a kind prefix (`project:123`) so different kinds can never collide.

## 5. Register

Add the module in `registry.ts` (`allModules()`). That is the only core file you touch. Token providers (`auth: api_token`) are stored encrypted and synced by the in-process scheduler every `manifest.syncIntervalMin` minutes (default 15). A sync runs `tasks.syncTasks` and/or `metrics.fetchEntries` (a year back on the first sync, then from the last successful sync minus 3 days); file providers declare `supportsUpload`.

## 6. Test

Follow `example/example.test.ts` (contract test) and `todoist/todoist.test.ts`. For HTTP APIs, mock with msw (`server.listen({ onUnhandledFrame: 'error' })` in msw v3) and cover: first sync, incremental sync, deletions, repeated sync without duplicates, 429/backoff, create and complete.

## Idempotency

The sync engine stores `integration_id + entity_type + external_id` in `external_refs` (unique). Always return the provider's own stable ids; never generate new ones per sync.
