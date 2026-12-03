# Dev Hub

[![CI](https://github.com/eyeleveltech/devhub/actions/workflows/ci.yml/badge.svg)](https://github.com/eyeleveltech/devhub/actions/workflows/ci.yml)

A local workspace for developer delivery: plan projects, organise milestones and deliverables, track tasks and review evidence, and connect work to its GitHub repository.

Create a full plan in another Codex chat using the downloadable planning kit, validate its JSON, then import it into Dev Hub. Revisions preserve existing work and require review before changing an active plan. No AI key is required for plan imports.

## Run locally

Requires Node.js 24+ and pnpm 11.

```sh
git clone https://github.com/eyeleveltech/devhub.git
cd devhub/dev-hub
pnpm install
pnpm build
pnpm start
```

Open http://127.0.0.1:3100. On Windows, after installing dependencies, double-click `START-DEV-HUB.cmd` at the repository root. It builds and starts the stable local server. For code development, run `pnpm dev` inside `dev-hub`.

## Included

- Website, web application, Android, iOS and shared API project scope.
- Detailed features, acceptance checks, milestone dependencies and capacity forecasts.
- Codex JSON plan import, standalone validator and downloadable ZIP planning kit.
- Current-plan/progress export, revision previews, active proposals and revision history.
- Task progress, deliverable review, evidence and milestone sign-off.
- Durable local SQLite storage and optional GitHub metadata refresh.
- Graphite/porcelain light and dark interface design.

## Repository layout

- `dev-hub/`: application source, tests, planning format and implementation documentation.
- `design-tokens.json`: shared design-token source, used by the app's build.
- `DESIGN.md`: design manual.
- `design-preview.html`: visual design reference.
- `START-DEV-HUB.cmd`: Windows launcher.

See the [application guide](dev-hub/README.md) and [Codex plan workflow](dev-hub/docs/CODEX-PLAN-IMPORT.md) for details.

## Verification

From `dev-hub/`:

```sh
pnpm test
pnpm build
```

GitHub Actions checks TypeScript and tests, builds the production Docker image, and runs application smoke tests against an isolated container on every push and pull request to `main`. See the [CI guide](dev-hub/docs/CONTINUOUS-INTEGRATION.md) for details and local Docker commands.

## Local data

The database is stored at `dev-hub/data/dev-hub.sqlite`; it and environment credentials are excluded from Git. Optional integrations use `dev-hub/.env.local`; the empty example is included. This version is a local single-lead application; shared hosting requires authentication and project permissions.
