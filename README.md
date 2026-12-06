# Dev Hub

[![CI](https://github.com/eyeleveltech/devhub/actions/workflows/ci.yml/badge.svg)](https://github.com/eyeleveltech/devhub/actions/workflows/ci.yml)

A developer delivery workspace for project plans, milestones, tasks, review evidence and GitHub repository context. Download the planning kit, prepare a plan in an AI chat, then validate and import it. Revisions preserve existing work and require review before changing an active plan. Each person can also connect their own AI agent (Claude Code, Codex, Antigravity or any MCP client) to read projects and update their work here; see [docs/guides/CONNECT-AN-AGENT.md](docs/guides/CONNECT-AN-AGENT.md).

## Run locally

Requires Node.js 24+ and pnpm 11.21.0. Run these commands at the repository root:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open http://127.0.0.1:3100. On Windows, `START-DEV-HUB.cmd` builds and starts the stable server after dependencies are installed. Use `pnpm dev` for development with Fast Refresh.

## Structure

```text
apps/
  web/                    Next.js application and API
    src/app/              Routes, pages and API handlers
    src/components/       Application components
    src/lib/              Planning, delivery, integrations and persistence
    src/cli/              Plan validator entry point
    public/               Public assets and generated planning downloads
    scripts/              Web build and verification helpers
    tests/                Domain, storage, CLI and HTTP checks
    data/                 Private SQLite, backups and pilots (ignored)
packages/
  design-tokens/          Shared visual tokens
docs/
  architecture/           Technical decisions and repository boundaries
  design/                 Design manual and visual reference
  product/                Original product and build-plan references
  guides/                 Local use and migration instructions
  templates/              Generated planning contract and examples
  superpowers/specs/      Feature specifications
.github/workflows/        Continuous integration
package.json              Root commands
pnpm-workspace.yaml       Workspace membership
pnpm-lock.yaml            One dependency lockfile
Dockerfile
docker-compose.yml
```

The workspace has one app, `@devhub/web`, and one shared package, `@devhub/design-tokens`. A future mobile client belongs in `apps/mobile`; no placeholder app or duplicated API is included. See [repository boundaries](docs/architecture/REPOSITORY-STRUCTURE.md).

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Start web development |
| `pnpm build` | Prepare downloads/tokens and build production |
| `pnpm start` | Start the production build |
| `pnpm typecheck` | Check web TypeScript |
| `pnpm test` | Run domain, storage and CLI tests |
| `pnpm prepare:kit` | Regenerate the portable planning kit |
| `pnpm test:docker` | Smoke-test an existing `devhub:ci` image |
| `pnpm account:lead --login <user>` | Create or recover a Lead account (server shell) |

GitHub Actions checks TypeScript/tests, Compose configuration, the production Docker build and isolated application workflows on main pushes and pull requests. See [CI details](docs/CONTINUOUS-INTEGRATION.md).

## Guides and local data

- [Application and development guide](docs/guides/LOCAL-DEVELOPMENT.md)
- [Plan imports and revisions](docs/PLAN-IMPORT.md)
- [Design manual](docs/design/DESIGN.md)
- [Existing checkout and Docker migration](docs/guides/MONOREPO-MIGRATION.md)

Local data is in `apps/web/data/dev-hub.sqlite`; optional credentials belong in `apps/web/.env.local`. Both are excluded from Git and Docker context. Without sign-in configured the app runs in trusted local mode (loopback only). For team use and hosting, configure GitHub sign-in and create the first Lead with `pnpm account:lead`; see [Team sign-in and hosting](docs/guides/LOCAL-DEVELOPMENT.md#team-sign-in-and-hosting).
