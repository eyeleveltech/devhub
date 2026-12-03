# Repository structure

Dev Hub is a pnpm workspace. Applications belong under `apps`, shared packages under `packages`, and human documentation under `docs`. One root manifest defines routine commands; one root lockfile records dependencies.

- **`apps/web` (`@devhub/web`)** owns the Next.js interface/API, validation, planning/scheduling, delivery workflow, repository integration, SQLite storage and its tests/build helpers. The existing `@/` alias resolves to this app's `src`.
- **`packages/design-tokens` (`@devhub/design-tokens`)** owns shared JSON tokens and reference CSS. Web resolves its package export during prepare/build instead of reading from an incidental parent directory.
- **`docs`** owns design/product references, architecture, guides, specifications and portable planning documents. The runtime format source remains web-owned; the exporter writes the contract into root `docs/templates` and the kit into web `public/downloads`.
- **`apps/web/data`** is private runtime/operator data. It is excluded from TypeScript, Git and Docker context. Tests use separate temporary databases.
- **Root deployment configuration** builds from the workspace context. Compose retains existing hosted persistence by default; read the migration guide before altering its host volume.

Create `apps/mobile` when a mobile implementation is approved. It can use shared design tokens and the web API; do not import server persistence into a mobile bundle. Extract other shared packages when both applications actually need them. Add the mobile app to root verification/CI when it exists.

No additional task runner is needed for the current workspace. Root scripts delegate through pnpm filters. Install from the root with `--frozen-lockfile`; do not introduce nested lockfiles/workspace manifests.

The refactor changes paths and package/build wiring. It does not change project IDs, planning contracts, task progress, delivery gates or database schema. Local data is moved with the web app after a native snapshot. Old dependencies/build output are temporarily quarantined in ignored `.local` while a clean installation/build is verified.
