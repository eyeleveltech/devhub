# Build plan: agent connections

Design: [../specs/2026-12-06-agent-connections-design.md](../specs/2026-12-06-agent-connections-design.md)
Date: 6 December 2026

Work on branch `team-delivery-hardening`. All paths below are under `apps/web` unless they start with `docs/`.
Run pnpm commands at the repository root. Each step ends green: `pnpm --filter @devhub/web typecheck` and
`pnpm --filter @devhub/web test`. Use isolated databases (`:memory:` or a scratch path) in every test.

Before step 5, read the installed Next.js route-handler docs in `node_modules/next/dist/docs`.

---

## Step 1. Agent keys store (separate file)

New `src/lib/agent-keys.ts`:

- `AgentKeyStore` opens its own `DatabaseSync` at `path.join(path.dirname(store.databasePath), "agent-keys.sqlite")`
  (`:memory:` when the main store is in memory). WAL mode like the main store.
- Table `agent_keys(id TEXT PK, account_id TEXT NOT NULL, label TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL, last_used_at TEXT, revoked_at TEXT)` and table
  `agent_key_actions(id INTEGER PK AUTOINCREMENT, key_id TEXT NOT NULL, tool TEXT NOT NULL, summary TEXT NOT NULL, at TEXT NOT NULL)`
  (keep the last 20 per key; prune on insert).
- `create(accountId, label)`: label 1–60 chars; refuse a 6th active key (409). Token = `dhk_` + `randomBytes(32)` base64url.
  Store SHA-256 hex only. Return `{ key: metadata, token }`; the token is never readable again.
- `list(accountId?)`, `revoke(id, byAccount)` (a person revokes their own; a Lead revokes anyone's), `resolve(token)`:
  rejects anything not starting with `dhk_` or longer than 100 chars; updates `last_used_at` at most once a minute.
- `getAgentKeys()` singleton next to `getStore()`.
- `resolveAgentViewer(token)` in `src/lib/access.ts`: key → account via `accounts().list()`; refuse if revoked, account
  disabled or missing, or its member is gone (same checks as `session()`). Returns `{ viewer, key }`.

Tests `tests/agent-keys.test.ts`: create/resolve/revoke; hash only on disk (read raw table, token absent); 5-key cap;
disabled account stops the key; developer cannot revoke another person's key; Lead can.

## Step 2. Project notes and team rules

- `src/lib/store.ts`: table `project_notes(project_id TEXT PK REFERENCES projects(id), text TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)`.
  Team rules in `workspace_settings` under key `teamRules` as `{ text, version, updatedAt }`.
- Methods `projectNotes(id)`, `saveProjectNotes(id, text, expectedVersion, actor)`, `teamRules()`,
  `saveTeamRules(text, expectedVersion)`. Max 20,000 chars each; version conflict → 409. Saving project notes records
  "Project notes updated · by {actor}" in project activity.
- `removeProject` (if present) / restore paths delete the project's notes.
- `readExport()` includes `projectNotes` and `teamRules`. `src/lib/workspace-backup.ts`: optional `projectNotes` and
  `teamRules` in the schema; validate project ids; restore replaces them; old backups without them keep current notes for
  projects that remain (same pattern as bugs).
- API: `PUT /api/projects/[id]/notes` (Lead, `readMutation`, rate limit `notes` 30/min) and `PUT /api/team-rules` (Lead).

Tests: add to `tests/plan-import.test.ts` or a new `tests/project-notes.test.ts`: save, conflict, size limit, export and
restore round-trip, old backup keeps notes.

## Step 3. Agent label in history

- `activity` gets a nullable column `via` (migration: `ALTER TABLE activity ADD COLUMN via TEXT` when missing).
- `record(id, message, via?)`, `persist(project, message, via?)`, `act(id, action, actor?, via?)` pass it through.
  Bug history gains an optional `via` on `BugEvent` (no schema migration needed; it lives in the document).
- `activity()` returns `via`. The project activity list and the bug history show a small "agent" badge with the key label
  as its title when `via` is set.
- Actor text for agent calls: `{login} via {key label}`.

Tests: an `act` with `via` stores and returns it; a bug action with `via` keeps it in history.

## Step 4. Agent tool layer (no HTTP yet)

New `src/lib/agent-tools.ts`. Pure functions over `(store, viewer, key)` so they test without a server.

- One registry: `{ name, description, leadOnly, input: zod schema, run }`. `toolsFor(viewer)` hides Lead-only tools from
  developers; `callTool` re-checks `leadOnly` and refuses with 403 regardless.
- Context: `getProjectContext(store, viewer, projectId)` builds the bundle in the design (team rules, notes, project
  facts, milestones → deliverables → tasks with member names, open bugs, last 30 activity lines). Use
  `assertReadProject`. Keep the shape compact (no allocations array; due date only).
- Task tools resolve `taskKey` → task id, read the current `project.version`, build the existing `projectAction`
  payload (`task`, `linkCode`, `assignTask`), run `assertProjectAction`, then `store.act(..., actor, via)`.
  - `start_task`: status `in_progress`, keep notes/evidence/blocker as they are.
  - `submit_task`: status `in_review`; `notes` required, min 10 chars; optional `evidenceUrl`.
  - `update_task`: same status, new notes/evidence/blocker.
  - Agent-only refusal before the workflow: any move to `done`, and any Lead move from `in_review`/`done` back to
    `in_progress` ("Accepting and sending back work is done in the browser").
- Bug tools call `bugAction` / `applyBugAction` through `store.actOnBug`. Agent-only refusal for everyone: status
  `verified`, `wont_fix`, and reopening from `fixed`/closed.
- Lead tools: `get_plan_format` (returns `planInstructions` + example from `plan-format.ts`), `add_plan` (same path as
  `/api/plan-import`: `importRequestSchema`, `validatePlanDocument`, `store.importPlan`), `propose_plan_change` (draft →
  `applyRevision` as `applyDraft`; active → `proposeRevision`; return the `previewRevision` report), `export_plan`
  (`exportRevisionPlan`), `assign_task`, notes get/set, team rules set.
- Every successful write appends to `agent_key_actions` (`tool`, one-line summary).
- Errors: `AppError` → tool error with its message; zod errors → one readable line naming the field; anything else →
  "Dev Hub could not complete this" and a server log line without the token.

Tests `tests/agent-tools.test.ts` (in-memory store, a Lead and a developer viewer):
- developer: tool list has no Lead tools; calling `add_plan` → 403; start/submit own task works and history shows
  "via"; another person's task → 403; submit without notes → 400; move to done → refused; dependency not done → the
  workflow's message.
- Lead: `add_plan` creates a draft; `propose_plan_change` on active creates a pending revision, not an applied one;
  `assign_task` on an active scheduled project returns the existing message; cannot accept a task or verify a bug.
- `get_project` for a developer matches what they can read; another project → 404.
- version conflict between read and write surfaces the 409 message.

## Step 5. MCP endpoint

- Add `@modelcontextprotocol/sdk` to `apps/web` (pin the version). Confirm its web-standard streamable HTTP server
  transport runs in a Node-runtime route handler, stateless (`sessionIdGenerator: undefined`), JSON responses. If it does
  not fit, write a small JSON-RPC handler for `initialize`, `notifications/initialized`, `tools/list`, `tools/call`,
  `ping` instead; keep `agent-tools.ts` unchanged either way.
- `src/app/api/mcp/route.ts`, `runtime = "nodejs"`:
  - `POST` only; `GET`/`DELETE` → 405.
  - Refuse any `Origin` header that is not the app origin (403).
  - Auth: `Authorization: Bearer dhk_...` only; cookies ignored. When `authenticationRequired()` is false, no key is
    needed and the viewer is `LOCAL_VIEWER` with key label "local agent".
  - Body limit 2 MB (plans); rate limits `agent` 120/min per key and `agentPlan` 10 per 10 min per key (add both to
    `LIMITS`).
  - Server `instructions`: the text in the design, filled with the person's name and role.
  - 401 with `WWW-Authenticate: Bearer` when the key is missing or invalid.
- Make sure the proxy/middleware (if any) and `next.config` headers do not block `Authorization` on this path.

Tests: extend `tests/http-smoke.mjs` against an isolated scratch database with auth configured in test mode: no key →
401; bad Origin → 403; valid developer key → `initialize`, `tools/list` (no Lead tools), `tools/call get_project`,
`start_task`; revoked key → 401.

## Step 6. Settings → Agents

- `src/components/agent-keys-panel.tsx` on `src/app/settings/page.tsx`, visible to every signed-in person:
  - Create key (label) → dialog shows the token once with a copy button and three setup snippets (Claude Code command,
    Codex `config.toml` block, Antigravity `mcp_config.json` block) using the real app origin. Verify the three formats
    against current docs while building.
  - List: label, created, last used ("unused" after 90 days), Revoke. Expand a key to see its last 20 actions.
  - Lead sees an "Everyone's keys" list with owner name and Revoke.
- API: `GET/POST /api/agent-keys`, `DELETE /api/agent-keys/[id]` (cookie session + `readMutation`; rate limit
  `accounts`).
- Team rules editor on Settings (Lead) and a "Project notes" panel on the project page (Lead edits; everyone reads).

Check in a browser: create a key, copy, revoke; notes panel as Lead and as developer; mobile width.

## Step 7. Docs and kit

- `docs/guides/CONNECT-AN-AGENT.md`: what it is, create a key, setup for each agent, what agents may and may not do,
  revoking, and "a backup restore never brings back keys".
- `docs/guides/AUTOMATIC-DEPLOYMENT.md`: note that `agent-keys.sqlite` lives in the data directory, is not in backups,
  and must stay on the persistent volume. Read `docs/guides/MONOREPO-MIGRATION.md` first; do not change volume paths.
- README feature list: one line.
- The planning-kit prompt: add one sentence that an agent connected to Dev Hub can call `add_plan` instead of producing a
  file. Regenerate the kit with `pnpm prepare:kit`.

## Step 8. Full verification

1. `pnpm --filter @devhub/web typecheck`, `test`, `build`.
2. HTTP smoke on a scratch database (`DEV_HUB_TEST_MODE=1 DEV_HUB_DATABASE_PATH=<scratch>`), including the new MCP checks.
3. Real agent check: connect Claude Code to the local server with a developer key and a Lead key; Lead agent adds a plan
   (draft appears), developer agent starts and submits its task (history shows "via"), developer agent is refused on
   `add_plan` and on another person's task.
4. Security pass with the security-review checklist: token never logged or returned twice, hash only at rest, Origin
   check, rate limits, Lead-only refusal on the server side, error messages carry no internals.
5. Commit and push only when the owner says so.

## Order and size

Steps 1–4 are the core and can be checked with unit tests alone. Step 5 makes it usable by agents. Step 6 makes it usable
by people. Roughly: steps 1–3 half a day, step 4 one day, step 5 half a day, step 6 one day, steps 7–8 half a day.
