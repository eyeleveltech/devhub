# Dev Hub

A working local alpha for project planning, milestone generation and developer delivery tracking. The application uses the graphite/porcelain system in the shared design manual. It starts with an empty workspace and stores real data in SQLite.

## Run locally

Requires Node 24+ and pnpm 11. The current development machine uses Node 26.

```powershell
cd "D:\01_INTERNAL\WEBSITE_AND_DEVELOPMENT\developers application"
pnpm install
pnpm build
pnpm start
```

Open the Local URL printed by Next.js, normally http://127.0.0.1:3100. The server binds to loopback. Without sign-in configured it runs in **trusted local mode**: whoever can reach it acts as the Lead. Never expose a trusted-local install on a network; configure GitHub sign-in first (see [Team sign-in and hosting](#team-sign-in-and-hosting)).

For normal use, double-click `START-DEV-HUB.cmd` at the repository root; it builds and runs the stable local server. Use `pnpm dev` when editing code and needing Fast Refresh. Tailwind source scanning is limited to `src` so generated files, documents and runtime output stay outside the style watcher.

1. Open **Team & capacity** and add yourself as Lead, then the people available for project work. Enter actual hours/week allocated to projects.
2. Open **Plan project > Upload plan**. Download the planning format, give it to your AI chat (ChatGPT, Claude or similar) and upload the completed `dev-hub-plan.json`. Review the populated details and import as a draft. Alternatively, choose **Enter details manually** to use the existing local planner.
3. Generate a draft. Without team capacity or a start date the plan remains undated.
4. Inspect milestones and tasks; adjust estimates, titles and suggested owners. Review assumptions and the forecast. Approve the plan explicitly.
5. Use **My Work** to start tasks, add evidence and submit for review, or let GitHub do it (see below). Accept tasks: accepting the last task of a deliverable accepts the deliverable and counts its checks as met, and a milestone completes when all its deliverables are accepted and the milestones it waits on are complete. Reopening a task undoes both.

## Selected stack

- Next.js 16 App Router and React 19: one TypeScript codebase for interface and API.
- Tailwind 4 and semantic CSS tokens: shared graphite/porcelain visual system.
- Zod: request and generated-plan validation.
- SQLite through Node's built-in driver: durable local storage, transactions, optimistic version checks and activity history.
- Lucide: a single icon family.
- Node's test runner + tsx: domain and storage tests.
- Optional OpenAI structured planning; optional GitHub REST metadata refresh.

The exact resolved versions are recorded in `pnpm-lock.yaml`. UI pages fetch from the storage module on the server; secrets stay out of browser code. PostgreSQL, staff login and per-project authorization are required before a shared deployment. SQLite-to-PostgreSQL is a deliberate data/schema migration, not just changing a URL.

## Planning behavior

### Import a plan from an AI chat

The downloadable planning kit contains instructions, a schema, a valid fictional example and a standalone Node validator. A [readable format](../templates/PLAN-FORMAT.md) is also available. The [import guide](../PLAN-IMPORT.md) explains the workflow. Import accepts up to 500 KB of UTF-8 JSON, retains up to 200 detailed features (including future scope), and directly imports up to 20 milestones and 320 authored tasks. Requirements, user flows, evidence notes and per-platform work remain accessible in the project's Features tab. The importer does not call AI, analyse a repository or regenerate tasks. Existing capacity scheduling and draft approval still apply. Identical new-plan imports open the existing project; invalid files and previews leave storage unchanged. Use an imported project's Revisions tab to export plan/progress context, review changes and apply a revision to that same project. Active plans use explicit proposals and scope/risk acknowledgement. Existing task IDs, progress, owners and evidence are preserved; started/completed tasks cannot be rewritten or removed. Ready work may change, with removed work archived. Changes to acceptance invalidate affected sign-offs for fresh review. Run `pnpm prepare:kit` after changing the contract; dev/build run it automatically.

### Manual planning

The default **local planning engine** identifies common features or uses the explicit feature list, then creates real draft records for scope, design, development, integrated QA and release/handover. Each feature includes implementation, tests, review and acceptance checks. This is a rules-based starting method, not AI or repository analysis. Review its initial scope and effort ranges.

Platforms are Website, Web application, Android, iOS and Backend / API. Shared backend features are implemented once. Android and iOS can share implementation or have separate native builds; both receive their own device QA. Each client feature linked to backend work includes an integration task. The brief tab records the feature mapping and launch plan.

A joint release waits for all platform quality gates. A staged release deploys the shared API first, then clients in the selected order; the first client release does not depend on later client QA. Milestone sign-off follows explicit dependencies, rather than display order. External app store review time is not included in the task forecast. Existing saved plans remain readable and retain sequential sign-off when they lack dependency metadata. New metadata is stored in the existing JSON records without resetting the database. This version still supports one repository per project.

The scheduler uses high estimates plus 15% contingency, role eligibility, actual available hours, weekdays, project holidays and other approved work. Dependencies start on a later working day than their predecessor finishes; this conservative day-level rule is not an optimal time-of-day solver. Explicit owner edits stay locked. Drafts do not reserve capacity; approval recalculates against active commitments. Existing overdue work blocks new approval until reviewed.

Draft scope and scheduling can be edited. Imported plans support reviewed revisions with stable external IDs and archived history. Direct active-scope edits remain locked; use the Revisions tab. Automatic regeneration of active plans and revisions for manually generated projects remain later work. Capacity edits refresh drafts but preserve existing approved commitments. Accepted deliverables require every task done/unblocked, every check confirmed and a versioned evidence URL. Reopening accepted work clears affected acceptance/sign-off.

## Optional integrations

Copy `apps/web/.env.example` to `apps/web/.env.local` if you need integrations. Never commit keys or paste them into task descriptions. Restart after changing environment values.

### AI planning

Set `OPENAI_API_KEY` and an account-supported `OPENAI_MODEL`. Then explicitly select **AI planner** in the form. It sends only the entered title, brief, selected platforms, feature mapping, work type, mobile code-sharing choice and launch preferences to the OpenAI Responses API, with storage disabled. It does not send repository files or team personal data. Structured output is validated again for graph integrity, effort ranges, feature/platform coverage and release dependencies before saving a draft. Failures do not silently fall back to a different provider or overwrite a plan.

No API key is required for the local planning engine. AI generation has not been live-tested without configured credentials. Current setup guidance: https://developers.openai.com/api/docs/quickstart and https://developers.openai.com/api/docs/guides/structured-outputs.

### GitHub

Add an HTTPS GitHub repository URL in a project. **Refresh GitHub** reads the repository's default branch and up to 30 open PRs. Public access is subject to GitHub rate limits. Private repos require a server-side `GITHUB_TOKEN` with the needed read access. Failures preserve previous data and show the error and last successful sync.

**GitHub moves the work.** With `GITHUB_TOKEN` set, Dev Hub checks each active project's repositories every 5 minutes; **Refresh GitHub** on a project checks at once. A pull request whose title or branch names a task key (`DEV-012: Login`, `dev-12-login`) is linked to that task. Opening it starts the task, and marking it ready for review or merging it submits the task for review, with the pull request as evidence and its author as the submitter. Dev Hub reacts only to a change it has not recorded, so a Lead's change request is not undone by the next check. Pull requests last updated before the first check, closed pull requests, and repositories connected to more than one project are left alone. A move the usual rules refuse, such as starting a task whose dependencies are unfinished, is skipped and named in the project history. Set `DEV_HUB_GITHUB_SYNC=0` to turn the checks off. The token needs read access to Metadata, Pull requests, Issues, Checks and Commit statuses.

No webhooks, source analysis, deploy ingestion, automated PR checks, automatic task linking or repository writes are enabled in this slice. GitHub activity never automatically accepts tasks or deliverables. Flowzen sign-in and business-record integration are not yet connected; no unverified Flowzen code was copied.

## Storage and export

Default database: `apps/web/data/dev-hub.sqlite` (ignored by Git). `DEV_HUB_DATABASE_PATH` can select another local file. Do not delete the database to resolve an application error. Settings provides a JSON workspace export and a validated restore (preview, typed confirmation, then an atomic replace). Every restore first writes a full SQLite safety snapshot to `data/backups/`; the newest 20 are kept. Sign-in accounts are never imported from a backup.

Do not put project credentials in notes.

## Team sign-in and hosting

Team members sign in with GitHub. A Lead links each GitHub account to a team member record and grants projects in **Settings**. Developers see only granted projects and can update only tasks they own or assist on; plan approval, acceptance, sign-off, accounts, export and restore are Lead-only and enforced on the server.

Sign-in turns on when any of these is true: the GitHub OAuth variables are set, `DEV_HUB_ALLOWED_HOSTS` contains a non-local host, or `DEV_HUB_AUTH_REQUIRED=1`.

1. Create a GitHub OAuth App (GitHub → Settings → Developer settings → OAuth Apps). Callback URL: `<DEV_HUB_APP_ORIGIN>/api/auth/callback`.
2. Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `DEV_HUB_APP_ORIGIN` (the exact HTTPS origin people open) in `apps/web/.env.local`, then restart. See `apps/web/.env.example`.
3. Create the first Lead from a shell on the server. Only a Lead can add accounts in the UI, so this is the bootstrap step, and also the recovery step if every Lead is lost:

   ```sh
   pnpm account:lead --login <github-username> --name "Your Name"
   # Docker: docker compose exec -u node devhub node --import tsx scripts/provision-lead.ts --login <github-username>
   ```

   It links to an existing member with that name or creates one. Running it again is safe.
4. Sign in, then add the rest of the team in **Settings → GitHub accounts and access**.

Protections in place: PKCE and one-use state bound to the browser, hashed 7-day server sessions in HTTP-only cookies, same-origin checks on every change, a nonce-based Content Security Policy and frame blocking, per-account rate limits on AI planning, GitHub refreshes, account changes and restores, and a cap on pending sign-ins.

Docker: the container runs as the unprivileged `node` user (UID 1000). On its first start after upgrading, the entrypoint hands the existing data volume (host `./dev-hub/data` by default) to that user, so those host files become owned by UID 1000. Nothing is moved or rewritten. Run maintenance commands in the container with `-u node`, as above; a command run as root can leave SQLite files the application cannot write until the next restart repairs them.

Hosting notes: put Dev Hub behind a TLS-terminating reverse proxy that forwards the original `Host` header (and `X-Forwarded-Proto: https`). Do not rewrite `Host` to `localhost`: a local host with no sign-in configured would put the instance in trusted local mode.

## Checks

```powershell
pnpm typecheck
pnpm test
pnpm build
```

`tests/http-smoke.mjs` exercises an explicitly marked, isolated test workspace. It refuses to run writes unless `/api/health` confirms `DEV_HUB_TEST_MODE=1`. Run it against a separate server with `DEV_HUB_DATABASE_PATH` pointing to a temporary test file; never enable test mode on your real workspace.

The UI uses native dialogs, keyboard focus, pointer-only press feedback, gated hover effects and reduced-motion handling from `emil-design-eng`. Tokens are copied from the shared token package by `scripts/sync-tokens.mjs` on dev/build. Browser rendering/interactions must still be checked through a supported browser surface when available.

### Verification on 2 December 2026

- Production build and TypeScript validation passed.
- 23 domain tests passed, covering the original delivery workflow plus platform mapping, shared backend/mobile work, device QA, separate native effort, joint and staged release gates, widest supported scope, milestone graphs, dependency-based invalidation, provider validation and existing-record compatibility.
- HTTP smoke passed against a separate temporary database: eight pages, multi-platform generation/persistence, input rejection, server-rendered React payloads, approval, task review, deliverable acceptance, milestone sign-off, JSON export, CSRF rejection and conflict rejection.
- The browser access host was unavailable, so visual rendering and real browser interaction remain unverified.
- AI generation and authenticated GitHub access have not been live-tested with user credentials. They remain optional configured integrations.

You can also double-click `START-DEV-HUB.cmd` in the repository root to start the development server. Verification servers are stopped after checks; run the launcher when you want to use the app.

### Plan import verification on 3 December 2026

- Production build and TypeScript checks passed.
- 33 domain tests passed, including format/schema consistency, exact task preservation, future scope, per-platform work, more than 12 features, SQLite reopen/export, idempotent imports, invalid fields/references/dates, release dependencies and dedicated request limits.
- Isolated HTTP smoke passed: eight pages, format downloads, read-only preview, imported-draft creation, repeat protection, source retention, server-rendered React payloads, export and same-origin enforcement, alongside the existing delivery workflow.
- The browser access host was unavailable. Real browser upload, focus, mobile layout and visual interaction remain unverified. Verification used an isolated temporary database and the test server was stopped afterward.

### Validator and revision verification on 3 December 2026

- 42 domain/CLI tests passed, including same-project draft revisions, active proposal/approval, completed-work and evidence preservation, explicit owner/key/date retention, capacity/dependency checks, acceptance invalidation, archived removed work, stale versions/fingerprints, schedule-risk acknowledgement, legacy ID recovery, migration, and proposal/history persistence across reopen.
- The standalone validator ran from a temporary folder without installed packages. The ZIP passed archive integrity and content checks.
- Production build and TypeScript checks passed. Isolated HTTP smoke covered kit/validator downloads, current-plan/progress export, read-only revision previews, draft application, active proposals and approval, history/export, preserved project identity, stale-write rejection and CSRF checks, alongside the existing delivery workflow.
- Browser preview was attempted again; the browser host remains unavailable, so visual interactions are unverified. Only isolated test data was used; the verification server was stopped.
