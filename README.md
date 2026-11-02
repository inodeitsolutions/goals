# Goals

Personal goals tracker (PWA): metric goals, project goals with phases, and ongoing areas. It sits on top of Todoist rather than replacing it. Self-hosted, multi-user data model.

Status: goals, metrics, charts, dashboard, quick entry, Garmin CSV import, Todoist sync (read-only) with goal/phase link rules. You can create and complete Todoist tasks from a goal; phases have a timeline and the dashboard flags what is late. Weekly review, PWA and deployment come in later phases.

## Local development

Requirements: Node 24, pnpm, Docker (OrbStack on macOS).

```sh
cp .env.example .env              # set ENCRYPTION_KEY: openssl rand -base64 32
docker compose -f docker-compose.dev.yml up -d db db-test
pnpm install
pnpm db:migrate
pnpm dev                          # http://localhost:5173, create an account on /register
```

Tests: `pnpm test` (no DB), `pnpm test:db` (needs `db-test`), `pnpm test:db:mysql` (`docker compose -f docker-compose.dev.yml --profile mysql up -d db-test-mysql`).

## Todoist

Settings → Integrations → Developer → copy the API token. In the app: Integrations → add account → Todoist → paste the token. It is verified, stored encrypted (needs `ENCRYPTION_KEY`) and synced every 15 minutes; "Sync now" forces a sync. Then open a goal and add a link rule (project, section, label or a single task). Todoist stays the source of truth for tasks.

## Garmin

Garmin Connect has no personal API. Export CSV reports (weight, blood pressure, resting HR, VO2 max, Endurance Score) and upload them under Integrations → Garmin Connect (CSV). Re-importing is safe.

## Configuration

See `.env.example`. Everything is environment based; no personal data lives in the code. Set `REGISTRATION_ENABLED=false` after creating your account.

## Run with Docker

```sh
cp .env.example .env     # set DB_PASSWORD, ENCRYPTION_KEY, ORIGIN (the URL you open), REGISTRATION_ENABLED
docker compose up -d --build
```

Migrations run at startup. For TrueNAS SCALE with Tailscale, backups and rollback see `docs/DEPLOY_TRUENAS.md`.
Behind a proxy, `ORIGIN` must be the exact public URL (it drives the CSRF check and secure cookies).
Backups: `scripts/backup.sh` (rotation) and `scripts/restore.sh`.

## More

- `CLAUDE.md`: architecture and conventions
- `docs/ADDING_AN_INTEGRATION.md`: integration guide
