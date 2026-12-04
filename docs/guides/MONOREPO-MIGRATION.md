# Moving an existing checkout to the monorepo

The web application moved from `dev-hub` to `apps/web`. Design references/technical notes moved to root `docs`; tokens moved to `packages/design-tokens`. Install and run commands now start from the repository root.

## Local checkout

Stop the old server first. Git does not move ignored data, environment files or dependencies when pulling a path refactor. Save a consistent SQLite backup before moving private files; copying only the database file during WAL writes is not a backup.

With the old server stopped, move the existing `dev-hub/data` directory to `apps/web/data` if the destination does not exist. Move optional `dev-hub/.env.local` to `apps/web/.env.local` under the same no-overwrite rule. If either destination contains data/settings, inspect both and select the intended workspace before starting; never overwrite one automatically.

Run from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Check existing projects and team before editing. On the checkout reorganized by the agent, private data moved with the directory after a native snapshot; repeating a move is unnecessary.

## Existing Docker host

**The Compose host volume still defaults to `./dev-hub/data`.** The container destination is now `/app/apps/web/data`. Existing servers therefore mount their original SQLite directory after rebuilding, even though source code moved.

Compose reads legacy `dev-hub/.env.local`, then `apps/web/.env.local`, when present. New settings take precedence. This keeps existing deployment settings available without publishing secrets.

Rebuild the existing Compose service normally. Do not move the host database merely because source moved. Verify project/team counts after the container is healthy.

The image now runs as the unprivileged `node` user. Its first start hands the mounted data directory to UID 1000 (ownership only; no files move). Take the usual consistent backup before rebuilding, and run in-container commands with `docker compose exec -u node`.

For a new Docker installation using the new local data location, set this root Compose variable before starting:

```dotenv
DEV_HUB_DATA_DIR=./apps/web/data
```

On an existing server, change it only after stopping the service, making a consistent backup and deliberately moving/verifying the data. Never point the volume at a fresh directory as an incidental refactor step.
