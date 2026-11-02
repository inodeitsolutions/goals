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

- **TaskProvider**: `listContainers()` (projects/labels/sections for the rule pickers), `syncTasks(cursor)` returning `{ upserts, deletedExternalIds, nextCursor }` (incremental when the API allows), optional `createTask(draft)` / `completeTask(externalId)`.
- **MetricProvider**: `fetchEntries(range)` for pull sources, and/or `parseUpload(file, opts)` for file imports. Entries carry a catalog key (see `core/metric-catalog.ts`) and a stable `externalId` so re-imports are idempotent.
- **CalendarProvider**: `listEvents(range)`, optional `createEvent`.

Map external objects to the generic `Task` / `MetricEntryInput` shapes. Do not leak provider fields into the core.

## 4. Define rule types

A `RuleTypeDef` says how a goal or phase links to your data (Todoist: project, label, section, manual task; Jira would be JQL/epic):
`paramsSchema` (zod), `describe(params)`, `match(task, params)`, and optionally `applyToNewTask(params, draft)` so a task created from a goal lands where its rules look.

## 5. Register

Add the module in `registry.ts` (`allModules()`). That is the only core file you touch.

## 6. Test

Follow `example/example.test.ts` (contract test). For HTTP APIs, mock with msw and cover: first sync, incremental sync, deletions, repeated sync without duplicates, 429/backoff, create and complete.

## Idempotency

The sync engine stores `integration_id + entity_type + external_id` in `external_refs` (unique). Always return the provider's own stable ids; never generate new ones per sync.
