# Team delivery implementation

The user authorized these six slices in order: flexible tracking, a real Pickabuuu pilot, backup/restore, team accounts/permissions, delivery overview, and deeper GitHub integration. Existing monorepo boundaries and graphite/porcelain UI remain.

## Approach and constraints

Extend the existing Next.js application and SQLite domain model with additive, backward-compatible fields. Keep scheduled plans as the existing default. A flexible plan records responsibility and observable results without invented weekly hours or forecasts. Do not make every listed team member a continuously available developer.

A separate service/worker and an early database rewrite add deployment work without helping this local small-team slice. Use current transactional storage and explicit GitHub refreshes. Source code remains private on the server. No autonomous repository writes, merges, real charges or production customer test records are authorized by implementation alone.

## 1. Flexible work

Drafts choose scheduled or flexible tracking. Flexible drafts choose a primary owner and optional helpers; task owners may override the primary and have task helpers. All IDs must reference actual team members; duplicates and owner-as-helper are invalid. Approval still requires reviewed blocking assumptions and valid responsibility. A flexible plan may be approved without hours/dates, has no calendar allocations/forecast, and does not reserve capacity in another project. Old plans retain scheduled semantics. Switching modes is a draft-only scope decision. Keep dependency/state transitions, review evidence and acceptance/sign-off invalidation unchanged. Active flexible revisions preserve owners/helpers and do not require a computed forecast.

## 2. Pickabuuu verification

Use the existing private pilot and its pinned evidence; never substitute Dev Hub simulations for product tests. Ask for staging/test access or permission to prepare an isolated local product. A local MySQL service exists, but product database credentials, test accounts and device access are not yet established. Recheck current source before using historical audit claims. Record passed/failed/unverified checks with actual evidence. Do not approve or sign off the real pilot on the user's behalf from synthetic data. Keep environment/device gaps visible while independent implementation continues.

## 3. Backup and restore

Offer a validated JSON preview before a whole-business-workspace restore. Validate every member/project/task graph, UUID/reference, duplicate, version and revision/activity relationship; reject secrets/unknown account data rather than importing authentication state. The preview returns counts and a fingerprint of current state. Applying requires explicit replacement confirmation and the unchanged fingerprint. Create a native SQLite safety snapshot first, recheck the fingerprint inside the replacement transaction, and replace business records atomically. Invalid/stale restores change no business data. Retain current authentication and require restored member IDs to preserve enabled account links. Sensitive exports/restores are Lead-only when accounts are enabled. Rehearse recovery in isolation. Existing version-1 exports remain supported.

## 4. Accounts and permissions

User selected GitHub OAuth sign-in. Provision against immutable GitHub account IDs resolved from the user-supplied handles: Harish143-dev (Lead), jayaramanoffx-Roman, NaifBasha29, Vignesh2002Vk and vishveshvar (Developers). Link each to the existing member record and explicit project grants. Require configured OAuth client ID/secret and a fixed app origin; use one-use expiring state, PKCE S256 and provider-verified identity. Never assign privileges from callback query parameters or an unverified email. Retain no provider access token after identity verification; store hashed random expiring server sessions. HTTP-only SameSite cookies, secure on hosted HTTPS; same-origin mutation checks and bounded input. No anonymous hosted workspace access. Local trusted-lead mode can continue until OAuth is configured or authentication is explicitly required. Developers read only granted projects and update assigned/assisting work, submit evidence and receive feedback. Lead-only operations: plan approval/scope, assignments, acceptance/sign-off, team/accounts, restore/export and repository configuration. Check authorization in server pages and APIs, never only in UI. Logout/revocation ends sessions. Restore never revives credentials or privileges. Live sign-in requires the user's separately configured GitHub OAuth app.

## 5. Delivery overview

Show blocked work, overdue dated tasks, tasks waiting for review, milestones ready for sign-off, next dependency-ready tasks, and actual ownership/assistance. Flexible work is visibly undated, never falsely 'on track' from a missing forecast. All lists respect project access and link directly to the relevant task/review. Keep the existing reusable components and keyboard/reduced-motion behavior.

## 6. GitHub evidence

Allow several validated GitHub repositories per project while retaining the existing primary repository field for old data/portable plans. Link task evidence to an issue/PR in a configured repository. Explicitly refresh the linked PR state, head SHA, check runs/combined status with bounded timeouts and read-only API access. Preserve old successful data on errors and show the last successful refresh. Never infer accepted work from merge/check status. Preserve source IDs and runtime evidence/links through revisions, snapshots and restore. Mock access failures and status changes; live private refresh needs app-owned read credentials, independent of ChatGPT/local CLI access.

## Implementation sequence and validation

1. Add flexible domain fields/actions, UI and regression tests; run existing scheduled/revision tests too.
2. Establish a safe product test target; execute available real pilot checks and record remaining access/device limits.
3. Add restore contract, preview/apply API and UI; validate round-trip, malformed/stale/rollback behavior.
4. Add account/session/invite storage, setup and access controls; test unauthenticated and cross-project/assignment boundaries.
5. Add operator overview derived from actual records with relevant tests.
6. Add multi-repository/PR evidence UI/API and integration tests.
7. Check TypeScript, all tests, production build, isolated HTTP flows, real data preservation and CI/Docker before publishing completion. Browser/device tests remain explicitly unverified if no supported surface is available.

Product credentials, a real testing target, the primary developer and actual end-user passwords are not implementation defaults. They may block dependent live verification but do not block independent feature implementation.
