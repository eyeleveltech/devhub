# Agent connections: AI agents work through Dev Hub

Date: 6 December 2026
Status: design, waiting for owner approval

## Why

The owner plans and builds with Claude Code. Teammates use other agents (Codex, Google Antigravity, others).
Today, work reaches Dev Hub only through a plan file a Lead uploads, and progress is updated by hand in the browser.
The owner wants each person's agent to connect to Dev Hub directly, so that:

- the plan made with an agent is added to Dev Hub by that agent,
- the agent knows the project (its plan, rules and history) before it starts work, and
- progress is tracked in Dev Hub as the agent works.

Dev Hub stays the one place where work is created, checked and tracked. Agents are a way in, not a second system.

## Goals

1. One connection that Claude Code, Codex and Antigravity all use the same way.
2. Each agent acts as its person, with exactly that person's permissions.
3. The owner's (Lead's) agent can add a plan, propose plan changes, assign tasks and keep project notes.
4. A teammate's agent can read its projects and update only its own tasks and bugs, following the same steps as the browser.
5. Every project has **project notes** (its "memory"): the rules, stack and decisions an agent must know. An agent reads them, together with the plan, before working.
6. Every change made by an agent is visible as such in the project history.

## Non-goals

- Agents running inside Dev Hub, or Dev Hub calling any AI service. The agents run on each person's machine.
- Chat or messaging between agents.
- Agent-specific workflow. Agents follow the existing task and bug rules; there is no separate "agent status".
- Time tracking (the owner has ruled out timesheets).
- File uploads (the owner has ruled them out; evidence stays as links).

## Anti-goals (would be a failure even if it works)

- A teammate's agent can create, reshape or approve a plan, or mark work Done.
  (Changed 7 Dec 2026 at the owner's request: an agent connected with a **Lead's** key may accept work in review or send it back, always with written feedback. Developers' agents still only submit for review.)
- A key that is leaked or forgotten keeps working with no way to see or stop it.
- Agents bypass the checks the browser enforces (dependencies, evidence before review, version conflicts).
- Agent changes look identical to human clicks, so the owner cannot tell who or what changed something.

## Who may do what

The rule is: **an agent can do what its person can do, minus the "commit" steps, which stay as clicks in the browser.**

| Action | Teammate's agent | Lead's agent | Browser only |
|---|---|---|---|
| Read own projects: plan, tasks, project notes, open bugs, recent history | yes | yes (all projects) | |
| List "my work" (tasks and bugs assigned to me) | yes | yes | |
| Start a task (Ready → In progress) | own tasks* | any task | |
| Submit a task for review (In progress → In review, needs notes or an evidence link) | own tasks* | any task | |
| Set or clear a blocker, update notes and evidence link | own tasks* | any task | |
| Link a GitHub pull request or issue to a task | own tasks* | any task | |
| Report a bug | yes | yes | |
| Work a bug (start, mark fixed, move back to open, take an unassigned one, give back) | per existing bug rules | yes | |
| Edit a bug's details, assign a bug to someone | own/reported bugs per existing rules | yes | |
| Reopen a Fixed or closed bug | | | **Lead** |
| Add a new plan (creates a **draft** project) | no | yes | |
| Propose a change to a plan (creates a pending revision, or revises a draft) | no | yes | |
| Assign a task to someone | no | yes | |
| Edit project notes | no | yes | |
| Approve a plan (draft → active), apply a revision to an active plan | | | **Lead** |
| Accept a task (In review → Done) or request changes, sign off a milestone, accept a deliverable | | | **Lead** |
| Verify or close a bug | | | **Lead** |
| Team, accounts, agent keys, calendar, leave, backups, restore, export | | | yes |

*Own task = the person is the task owner or a helper, exactly as `assertProjectAction` checks today.

Bugs for the Lead's agent (my call, same principle as tasks): it may do everything a Lead can except verify, close
without a fix, and reopen (sending a fixed bug back). Those three are the Lead's checking steps and stay in the browser.
This is an extra agent-only check placed before `applyBugAction`; the bug rules themselves do not change.

`assign_task` follows the existing rule: it works on draft and flexible projects. On an approved scheduled project the
browser cannot reassign either ("Approved scheduled assignments require a reviewed plan revision"), and the agent returns
that same message. Changing that rule is a separate product decision, outside this design.

Why the commit steps stay in the browser (owner's decision, plus my call on the exact list): the owner said only they
manage projects and only they move work to Done after checking it. Approving a plan reserves team capacity, so it is in
the same group.

## Project notes (the project's memory)

New, per project. A single Markdown text, up to 20,000 characters, written by the Lead in the browser (a "Project notes"
panel on the project page) or by the Lead's agent. It holds what any agent must know before touching the project, for
example: the repository and branch rules, the stack, coding conventions, how to test, decisions already made, and things
not to do.

Plus one **team rules** note for the whole workspace (Settings page, Lead edits, same size limit), for rules that apply
to every project: for example, "never push to main", "write commit messages in English", "submit with the PR link".

What an agent gets when it opens a project (one call, `get_project`):

1. team rules,
2. project notes,
3. title, brief, status, start and target dates, plan summary, open assumptions,
4. milestones → deliverables (with their checks) → tasks (key, title, description, status, owner and helpers by name,
   dependencies, due date, notes, evidence link, the Lead's last review feedback, blocker),
5. open bugs on the project (key, title, severity, status, assignee),
6. the last 30 history lines.

For a teammate, the response is the same as what the browser shows them for that project; nothing hidden from them in the
browser is shown to their agent.

Teammates' agents cannot edit project notes. What they learn goes into their task notes, which the Lead and other agents
can read. (My call; keeps the memory in the owner's hands, as the owner asked.)

## How agents connect (approach)

Three ways were considered:

1. **Dev Hub is an MCP server (chosen).** A single endpoint, `/api/mcp`, speaking the Model Context Protocol over
   streamable HTTP. Claude Code, Codex and Antigravity all support remote MCP servers with a bearer token. Agents see named
   tools with typed inputs and use them reliably; each person sets it up once.
2. **A plain web API plus written instructions.** Works with any tool, but the agent must compose raw HTTP calls; more
   mistakes and harder setup for the team.
3. **A command-line program each person installs.** Works everywhere, but needs installing and updating on every machine.

The owner chose 1.

### Personal agent keys

- Any signed-in person can create keys for themselves on a new **Agents** section of the Settings page. They give each
  key a label (for example "Claude on my laptop", "Codex").
- The key is shown once, at creation, together with ready-to-paste setup for Claude Code, Codex and Antigravity. Only a
  SHA-256 hash is stored, like session tokens today.
- Keys look like `dhk_` + 32 random bytes (base64url), so they are recognisable if leaked.
- A person sees their keys with label, created date and last used time, and can revoke them. A Lead sees and can revoke
  everyone's keys.
- A key stops working at once if its account is disabled or removed, or its member is removed (same checks as sessions).
- Keys do not expire on a timer (agents run unattended); last-used time and revoke cover the risk. Keys unused for 90 days
  are shown as "unused" to the Lead. (My call.)
- At most 5 active keys per person. (My call.)
- **Keys live in their own SQLite file**, `agent-keys.sqlite`, next to the main database in the data directory (my call).
  Daily, manual, pre-deploy and before-restore backups copy only the main database, so restoring any backup never brings
  back a revoked key. Losing the keys file only means people create new keys. A key row stores the account id; the key
  works only if that account still exists, is enabled and has a member in the main database.
- All three agents can send a bearer header to a remote MCP server: Claude Code (`claude mcp add --transport http ...
  --header "Authorization: Bearer ..."`), Codex (`[mcp_servers.devhub] url = ...` with a bearer token from an environment
  variable), and Antigravity (`mcp_config.json` entry with `serverUrl` and `headers`). No key ever goes in a URL. Confirm
  the exact formats at build time.

### The endpoint

- `POST /api/mcp` accepts only `Authorization: Bearer dhk_...`. It never accepts the session cookie, so browser CSRF does
  not apply; any request carrying an `Origin` header that is not the app origin is refused (MCP's DNS-rebinding guidance).
- Stateless: each request is authenticated and handled on its own; no server-side MCP sessions. `GET` returns 405.
- Rate limit per key: 120 calls per minute. `add_plan` and `propose_plan_change` get their own limit of 10 per 10 minutes
  (plan import has no limit today; my call).
- Errors from Dev Hub's rules (permission, version conflict, dependency not done) come back as tool errors with the same
  plain message the browser shows, so the agent can explain or retry.
- When sign-in is not configured (local development, the "local viewer" mode), the endpoint accepts requests without a key
  and acts as the local Lead, the same as the browser does in that mode.
- The server's MCP `instructions` field carries the working rules for agents (see below), so every agent gets them on
  connect without the person writing anything.

### Instructions every agent receives on connect

Short, fixed text, roughly:

> You are connected to Dev Hub, where this team plans and tracks work. You act as {name} ({role}).
> Before working on a project, call get_project and follow its team rules and project notes.
> Work only on tasks assigned to {name}. Start a task before working on it. When done, submit it for review with notes on
> what changed and a link to the pull request or commit. A Lead checks and accepts the work; you cannot mark it Done.
> If you are blocked, set a blocker with the reason. If you find a defect outside your task, report a bug.
> {Lead only:} To add a plan, call get_plan_format first and follow it exactly; the plan arrives as a draft that you approve
> in the browser.

### Tools

All tools return JSON. Names are what the agent sees.

Everyone:

- `whoami` – name, role, and projects this key can open.
- `list_projects` – projects the person can open: id, title, status, their open task count.
- `get_project(projectId)` – the context bundle above.
- `my_work` – tasks (by project) and bugs assigned to the person that are not Done/closed, most urgent first.
- `get_task(projectId, taskKey)` – one task in full, with its deliverable's checks and its dependencies' status.
- `start_task(projectId, taskKey)`
- `submit_task(projectId, taskKey, notes, evidenceUrl?)` – notes required (min 10 characters, my call), link optional.
- `update_task(projectId, taskKey, notes?, evidenceUrl?, blocker?)` – change notes, link, or set/clear the blocker
  without moving status.
- `link_code(projectId, taskKey, url)` – link a GitHub issue or pull request (the existing `linkCode` action).
- `list_bugs(projectId?, status?)`, `get_bug(bugKey)`, `report_bug(...)` (same fields as the form),
  `update_bug(bugKey, action, ...)` (start, mark fixed with a note, move back to open, take, give back).

Lead only (hidden from teammates' tool list, and refused if called anyway):

- `get_plan_format` – the planning format and instructions (the same text as the planning kit), so the agent writes a
  valid plan.
- `add_plan(document)` – validates and imports a plan; creates a draft project. Returns the project link for the Lead to
  review and approve in the browser.
- `propose_plan_change(projectId, document)` – revises a draft directly, or creates a pending revision on an active
  project for the Lead to apply in the browser. Returns the change report (what tasks were added, changed or removed).
- `export_plan(projectId)` – the current plan in the planning format, as a starting point for a change.
- `assign_task(projectId, taskKey, ownerId, helperIds?)`
- `get_project_notes` / `set_project_notes(projectId, text, version)` and `set_team_rules(text, version)`.

Tasks are referenced by their key (for example `DEV-012`) because that is what people and agents see; projects by id.
Every write tool reads the current project version itself and fails with the normal conflict message if the project
changed between read and write, so agents never need to pass versions except for notes.

## History and visibility

- Every change through an agent is recorded with the actor as "{name} via {key label}", for example
  "Akmal via Claude on my laptop: submitted DEV-012 for review". This uses the existing actor string in project activity and
  bug history, so it shows everywhere history already shows.
- The project page shows a small "agent" marker on history lines that came through a key. (My call.) This needs a new
  nullable column on `activity` (for example `via_key`) rather than parsing the message text.
- Teammates also see project notes and team rules on the project page in the browser, so the browser and the agent show
  the same project.
- Settings → Agents shows, per key, last used time and the last 20 actions. (My call.)

## Constraints

- Next.js 16 App Router route handler, Node runtime; read the installed Next.js docs before adding the route.
- node:sqlite storage. `agent_keys` (id, account_id, label, token_hash, created_at, last_used_at, revoked_at) lives in the
  separate `agent-keys.sqlite` file described above; project notes stored with the project document or in a `project_notes` table; team rules in `workspace_settings`.
  Workspace backup/restore and export must include notes and team rules, and must not include key hashes (restoring a
  backup should not bring back revoked or old keys).
- All writes go through the same store methods and permission checks the browser uses (`assertProjectAction`,
  `applyBugAction`, plan import and revision code). No duplicated rules.
- Keep the private data rules: nothing from `apps/web/data` in the repo or `public`.
- Tests on isolated databases only.

## Left to the builder

- Whether to use the official MCP TypeScript SDK (recommended; check its web-standard streamable HTTP transport works in a
  Next.js route handler) or a small hand-written JSON-RPC handler for `initialize`, `tools/list`, `tools/call`, `ping`.
- Exact JSON shapes of tool results, keeping them small (no full plan dumps beyond `get_project` and `export_plan`).
- The Settings → Agents layout and the setup snippets for each agent (verify the current config format for Claude Code,
  Codex and Antigravity at build time).
- A short guide in `docs/guides/` on connecting an agent.
- Tests: key creation/hash/revoke; permission table above (teammate refused on Lead tools, on others' tasks, on Done);
  conflict handling; Origin refusal; rate limit; actor label in history; backup excludes keys.
