# GitHub Actions checks

The `CI` workflow runs on pushes to `main`, pull requests targeting `main`, and manual runs from GitHub Actions.

## Checks

1. Use Node.js 24, matching the Docker image, and pnpm 11.21.0.
2. Install from the frozen lockfile and generate the portable planning kit.
3. Generate Next.js route types, check TypeScript and run the domain/CLI/style tests.
4. Validate the checked-in Docker Compose configuration.
5. Build the real production Dockerfile, using GitHub's Docker layer cache.
6. Start the built container on a loopback test port and run the application's HTTP smoke suite: pages, format downloads, imports, revisions, approval, review, persistence, export, CSRF and stale-write rejection.
7. Verify a configured hosted domain is accepted and an unconfigured domain is rejected.

The container uses `DEV_HUB_TEST_MODE=1` and `/tmp/devhub-ci.sqlite`, with no production bind mount. The helper removes only its uniquely named test container after the run. The HTTP suite refuses to write unless the health endpoint confirms a test workspace.

The workflow has read-only repository access. Its official actions are pinned to commit SHAs, checkout does not retain Git credentials, and it does not require repository secrets. Images are loaded into the CI runner for testing; no registry publishing or server deployment is configured. Production deployment needs separately configured server credentials, a reviewed deployment path and protected access to this single-lead application.

## Local equivalents

Inside `dev-hub/`:

```sh
pnpm install --frozen-lockfile
pnpm prepare:kit
pnpm exec next typegen
pnpm typecheck
pnpm test
```

With Docker installed, from the repository root:

```sh
docker compose config --quiet
docker build -t devhub:ci .
cd dev-hub
node scripts/ci-docker-smoke.mjs
```

The smoke helper defaults to port 3101. `DEV_HUB_CI_PORT` can select another unused loopback port and `DEV_HUB_CI_IMAGE` another locally built image. It does not use the normal application's database or container.
