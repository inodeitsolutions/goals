# Goals

Personal goals tracker (PWA): metric goals, project goals with phases, and ongoing areas. It sits on top of Todoist rather than replacing it. Self-hosted, multi-user data model.

Status: Phase 1 (goals, metrics, charts, dashboard, quick entry, integration framework). Sync, Todoist, CSV import, weekly review and deployment come in later phases.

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

## Configuration

See `.env.example`. Everything is environment based; no personal data lives in the code. Set `REGISTRATION_ENABLED=false` after creating your account.

## More

- `CLAUDE.md`: architecture and conventions
- `docs/ADDING_AN_INTEGRATION.md`: integration guide
