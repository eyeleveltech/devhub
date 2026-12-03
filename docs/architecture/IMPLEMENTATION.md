# Dev Hub local alpha implementation

Implementation authorized by the user on 2 December 2026. Local workspace first. The product and visual designs live in root `docs/product` and `docs/design`.

## Stack decision

Next.js 16 App Router, React 19, strict TypeScript, Tailwind 4 with the existing semantic CSS tokens, Zod validation, Lucide icons, and SQLite through Node's built-in driver. The Node runtime must be 24 or newer. Use a single application/API codebase. PostgreSQL and staff authentication are prerequisites for a future shared deployment; this local alpha is a trusted single-lead workspace bound to loopback.

SQLite keeps the first working version runnable without database credentials. Its storage module isolates persistence from planning and workflow logic. Moving to PostgreSQL is a deliberate future migration with schema conversion and restore tests, not a connection-string-only change. No Express server, Redis or separate worker is needed for this slice.

## Build sequence

1. Define validated planning records, deterministic dependency/capacity scheduling, and workflow gates.
2. Add durable local storage, version checks and activity history.
3. Build the graphite application shell, project planner, editable milestones/tasks and team availability.
4. Add explicit plan approval, developer work actions, deliverable review and milestone sign-off.
5. Connect optional OpenAI structured planning and explicit GitHub metadata refresh. Keep unavailable integrations labelled honestly.
6. Test scheduling, state transitions, persistence and API behavior; typecheck and build. Use supported browser verification if available.

## First-slice boundaries

No simulated projects are inserted on first run. The local rules planner creates real editable draft data from the brief and features; it is labelled as rules-based. AI mode requires a configured key/model and an explicit generation request. Dates require actual team availability and a start date. Approval recalculates against other active approved work.

Team records represent capacity and assignment, not staff login accounts. Flowzen SSO/reuse, GitHub App webhooks, source analysis, cross-user permissions, automated deployment ingestion, releases, and controlled active-plan regeneration remain later slices. Do not present this alpha as ready for a shared network or public hosting.

## Sources

- https://nextjs.org/docs/app/getting-started/installation
- https://tailwindcss.com/docs/installation/framework-guides/nextjs
- https://nodejs.org/api/sqlite.html
- https://zod.dev/
- https://developers.openai.com/api/docs/guides/structured-outputs
