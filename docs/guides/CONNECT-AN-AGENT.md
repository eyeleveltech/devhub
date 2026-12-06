# Connect your AI agent to Dev Hub

Claude Code, Codex, Google Antigravity, and any other agent that supports MCP can work in Dev Hub for you. The agent
reads the team rules and the project notes, sees the plan and your tasks, and keeps your progress up to date here while
you work. Every change it makes shows in the project history as "<your name> via <key name>", with an **Agent** tag.

## 1. Create a key

Open **Agents** in the sidebar and choose **New key**. Name it after the agent or computer, for example
"Claude on my laptop". Copy the key straight away: Dev Hub keeps only a fingerprint of it and cannot show it again.

- You can have up to 5 active keys. Make one per agent or computer, so you can revoke one without the others.
- A key acts as you, with exactly your permissions. Treat it like a password: never paste it into chats, tickets or code.
- **Revoke** stops a key at once. A Lead can revoke anyone's key, and sees keys unused for 90 days.

## 2. Add Dev Hub to your agent

The Agents page shows the exact setup with your key and this server's address filled in. In outline:

**Claude Code**

```sh
claude mcp add --transport http --scope user devhub https://<dev-hub-address>/api/mcp --header "Authorization: Bearer <key>"
```

**Codex**: keep the key in an environment variable (`setx DEVHUB_KEY "<key>"` on Windows, or
`export DEVHUB_KEY="<key>"` in your shell profile), then add to `~/.codex/config.toml`:

```toml
[mcp_servers.devhub]
url = "https://<dev-hub-address>/api/mcp"
bearer_token_env_var = "DEVHUB_KEY"
```

**Antigravity**: open its MCP server settings and add this to `mcp_config.json`:

```json
{ "mcpServers": { "devhub": { "serverUrl": "https://<dev-hub-address>/api/mcp", "headers": { "Authorization": "Bearer <key>" } } } }
```

Restart the agent session after adding it. On a computer where Dev Hub runs without sign-in (local development), no key
is needed and the agent acts as the local Lead.

## 3. Point the repository at Dev Hub

Open the project's **Notes** tab and copy the block under **Keep agents in step from the repository** into
`AGENTS.md` or `CLAUDE.md` at the root of the project's repository, then commit it. Coding agents read that file at the
start of every session, so they check Dev Hub, start their task, and submit it for review without anyone asking. The
block names the project only, never a person or a key, so the whole team can share it. An agent can also fetch it
with `get_repo_instructions` and add it for you.

## 4. Work with it

Ask in plain words, for example:

- "Check my work in Dev Hub and start the next task."
- "Submit DEV-012 for review with the PR link."
- "Report a bug in the clinic project: the contact form does not send on iPhone."
- "Suggest a task: the contact form needs rate limiting."
- Lead only: "Add this plan to Dev Hub." / "Propose this change to the clinic plan."

## What an agent may do

| | Developer's agent | Lead's agent |
|---|---|---|
| Read projects you can open: plan, tasks, notes, team rules, open bugs, recent history | yes | yes |
| Start your tasks, submit them for review (notes required), flag blockers, link PRs | own tasks | any task |
| Report bugs; start, fix or give back bugs per the bug rules | yes | yes, plus assign and edit any bug |
| Suggest a task the plan does not cover (a Lead decides) | yes | yes |
| Add a plan (arrives as a **draft**), propose a plan change (a **proposal** on approved plans) | no | yes |
| Assign tasks (draft and flexible projects), write project notes and team rules | no | yes |

These always stay with a Lead in the browser: approving a plan or applying a plan change, accepting work as Done or
asking for changes, signing off milestones, deciding on task suggestions, verifying, closing or reopening bugs,
archiving, restoring or deleting projects, and everything in Settings.

Archived projects are hidden from agents. Adding a plan that is already in Dev Hub returns the existing project
instead of making a copy; to change it, use `export_plan` and `propose_plan_change`. Both work for projects made in
Dev Hub's planner as well as uploaded ones.

## Task suggestions

Only a Lead changes a plan. When an agent or a teammate finds work the plan misses, they **suggest a task** instead
(the `suggest_task` tool, or **Suggest a task** on the project's **Suggestions** tab). Nothing in the plan changes yet.
Waiting suggestions show on the Suggestions tab and on **Reviews**. The Lead either:

- **Adds it to the plan**, choosing the deliverable, title, skill and estimate. On a draft the task is added at once.
  On an approved plan it becomes a plan change on the **Revisions** tab, so the Lead sees the schedule impact before
  applying it.
- **Dismisses it**, with an optional reason the person and their agent can see.

Each person can have up to 10 suggestions waiting per project. Suggestions are kept in workspace backups.

## Project notes and team rules

- **Team rules** (Agents page) apply to every project, for example "never push to main".
- **Project notes** (the project's **Notes** tab) hold what matters for one project: repository and branch, stack,
  how to test, decisions already made, things not to do.

Agents read both before they work. Only a Lead edits them; everyone can read them.

## For the server administrator

- The agent endpoint is `POST /api/mcp` (stateless MCP over streamable HTTP). It accepts only
  `Authorization: Bearer dhk_…` keys, never the sign-in cookie, and refuses requests from web pages on other sites.
- Each key is limited to 120 calls a minute, and 10 plan additions or changes per 10 minutes.
- Keys are stored as SHA-256 fingerprints in `agent-keys.sqlite`, next to `dev-hub.sqlite` in the data directory. Backups
  copy only `dev-hub.sqlite`, so restoring a backup never brings back a revoked key. If `agent-keys.sqlite` is lost,
  people simply create new keys.
