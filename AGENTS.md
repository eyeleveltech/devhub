# Dev Hub workspace

- Run pnpm commands at the repository root; this is a pnpm workspace with one lockfile.
- `apps/web` owns the Next.js application, API, planning/workflow logic, SQLite storage, tests and build helpers. Read `apps/web/AGENTS.md` and the installed Next.js docs before changing framework code.
- `packages/design-tokens` is the shared visual token source. Do not edit the generated `apps/web/src/app/tokens.css` directly.
- `docs` contains design/product references, architecture notes, planning templates and guides. Runtime planning format definitions remain in `apps/web/src/lib` and are exported by `pnpm prepare:kit`.
- Private SQLite data, pilot artifacts and backups live in ignored `apps/web/data`; never commit them or place them in `public`.
- Docker Compose intentionally retains the legacy host data mount by default. Read `docs/guides/MONOREPO-MIGRATION.md` before changing persistent volume paths.
- Use isolated databases for smoke tests. Do not reset real data to fix a build or test.
