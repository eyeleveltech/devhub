# Feature ideas waiting to be suggested (11 Dec 2026)

Dev Hub allows 10 waiting suggestions per person. SUG-9 to SUG-12 (notifications, overdue triage, draft work on My Work, suggestions joining the waiting revision) were recorded on 11 Dec 2026. These nine are waiting to be added as suggestions once earlier ones are decided. All are after the current release.

| # | Title | Deliverable | Skill | Estimate (h) |
|---|---|---|---|---|
| 5 | Task comments for people and agents | (new) | backend | 8–16 |
| 6 | Deploy log and environments: what is on staging and production | Repositories and GitHub evidence | backend | 12–24 |
| 7 | Automatic GitHub evidence: link PRs to tasks and prompt on merge | Repositories and GitHub evidence | backend | 10–20 |
| 8 | QA cases and a pre-launch checklist per project | (new) | qa | 16–32 |
| 9 | Client feedback (UAT) link that creates bugs | Bug tracker | backend | 12–20 |
| 10 | Weekly plan view and a roadmap across projects | Office calendar, leave and Workload | frontend | 12–24 |
| 11 | Sign in with Flowzen and sync clients and projects | Sign-in, roles and team | backend | 16–40 |
| 12 | Daily digest per project from recorded history | (new) | backend | 6–12 |
| 13 | Agent works a task from next_task to a pull request | AI agent connections | backend | 8–16 |

## Details

**5. Task comments.** Questions about a task go into review notes, blocker text or chat outside Dev Hub, so the reasoning is lost. A comment thread on each task: plain text with links, @mentions that notify, shown in the task panel and history. Agents read and add comments with their owner's permissions, marked "via agent". Edits show "edited".

**6. Deploy log and environments.** On 11 Dec we could not say which commit production runs without opening GitHub Actions. Per project with a linked repository: environments with the commit each runs, when and by whom it was deployed (from GitHub deployments or Actions runs). Each deploy lists the tasks whose PRs or commits it contains, so a task shows "on staging since 11 Dec, not on production yet".

**7. Automatic GitHub evidence.** A PR or branch containing a task key (DEV-123) links to that task with its state (open, checks, merged). On merge the owner sees "Submit for review?" with the PR filled in; nothing is submitted without them. Needs a webhook or polling per repository. A merged PR stays separate from acceptance.

**8. QA cases and pre-launch checklist.** QA cases per deliverable (steps, expected result, platform) with a run record per release candidate (passed, failed with a bug link, not run). A pre-launch checklist per project from a template (domains and SSL, analytics, backups, error monitoring, legal pages, performance, accessibility) that must be complete before the release milestone is signed off. A failed case raises a bug in one step.

**9. Client feedback (UAT).** A private, revocable, expiring feedback link per project where a client reports a problem with page, steps and screenshot links (no uploads). Reports become bugs marked "from client", in triage until accepted. Clients see only their own reports. Needs rate limiting and spam protection.

**10. Weekly plan and roadmap.** A week view (this and next week: each person's booked tasks by day, with leave and holidays) and a roadmap (every active and draft project as a bar from start to forecast, milestones as markers, target dates, late ones marked). Both read from the existing schedule.

**11. Sign in with Flowzen.** Flowzen sign-in alongside or instead of GitHub (GitHub stays linked for PR evidence), and clients and projects read from Flowzen /api/v1 so a Dev Hub project links to its Flowzen client. Decide first which sign-in is primary and what Flowzen exposes.

**12. Daily digest.** Each office morning, a digest per active project from history: finished, submitted, sent back, newly blocked or overdue, forecast changes, bugs, and what waits for a decision. On Overview and as a notification; optionally posted as the status update. No AI in v1, so it never invents progress.

**13. Agent task-to-PR loop.** One instruction: the agent takes next_task, reads the task, checks, project notes and repository instructions, starts it, works on a branch named after the task key, opens a PR linked to the task, and submits for review with notes and the PR. Dev Hub adds get_task_brief (everything in one call) and a recommended prompt on the Agents page. Nothing merges or is accepted automatically.

## Not suggested

**Credentials vault.** It would make Dev Hub a high-value target. Only with encryption at rest, an audit log of every view, and a security review.
