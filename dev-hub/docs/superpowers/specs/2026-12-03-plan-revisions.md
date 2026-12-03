# Validated plan revisions

The user approved the recommended validator and revision-import improvements. Keep planning in the other Codex chat; no in-app AI is added.

## Approved behavior and implementation choices

- A downloadable kit includes instructions, schema, example and a standalone Node validator. The validator uses the same contract and graph/coverage rules as the application; it needs no package installation and makes no network requests.
- Retain external IDs for milestones, deliverables and tasks. Recover IDs for earlier imports by matching the saved original structure, whose order was preserved by the original importer. Never match work by its title alone.
- A project gets a Revisions tab: export current authored plan and separate progress context, upload a revised plan, preview additions/changes/removals and conflicts, then apply to a draft or save a proposal for an active project. Applying an active proposal requires explicit scope/assumption review and schedule-risk acknowledgement when applicable.
- Existing UUIDs, task keys, owners, status, notes, blockers and evidence survive unchanged work. Reject removal or scope/estimate/dependency changes to started/completed tasks; ask Codex for a new follow-up task ID instead. Ready work can change. Archive removed ready work and the old plan in revision history.
- Preserve accepted deliverables and milestone sign-offs only when their definitions and prerequisite work remain unchanged. Changed acceptance or feature requirements require fresh review; retain evidence notes and archive prior acceptance in history.
- Keep committed allocations for unchanged work. Recalculate changed/new ready work and its dependent ready tasks against existing reservations. Done work is not scheduled again. Active revisions must retain a feasible forecast and confirm any target overrun.
- Pending proposals and history are stored separately in SQLite. Stale preview versions and stale authored-plan fingerprints fail without modifying work. Proposal creation does not alter an active plan or reserve capacity. Applying records the old source and runtime plan atomically. Identical retries do not create duplicate revisions.
- Plan format v1 remains compatible; optional revisionOf metadata binds exported revisions to a project and current authored-plan fingerprint. A standalone new-project import rejects a revision file and directs the user to the existing project. Progress exports are context, never trusted completion input.

## Implementation sequence

1. Stable external IDs, serialization and revision comparison/merge with regression tests.
2. Remaining-work scheduling and transactional proposal/history storage.
3. Portable validator and downloadable ZIP kit.
4. Export, preview, propose/apply/dismiss API and project interface.
5. Unit, CLI, isolated HTTP and production-build checks; retain browser limitations honestly.

Release-selection editing and the broader in-app discovery proposal remain deferred. Progress export is included because Codex needs current work state to prepare a safe revision.
