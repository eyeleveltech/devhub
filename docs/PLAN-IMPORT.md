# Make the plan in an AI chat, then import it

This workflow is implemented. It does not need an AI API key or an AI conversation inside Dev Hub.

1. Open **Plan project > Upload plan**.
2. Download **planning kit**. The ZIP contains instructions, the exact JSON schema, a valid fictional example and a standalone Node validator.
3. Attach the kit in your AI chat (ChatGPT, Claude or similar). Give that chat your repository or new-product documents, and ask it to discuss the scope, produce `dev-hub-plan.json`, and run the validator before returning the file.
4. Upload the completed JSON file in Dev Hub. The importer validates the file and fills project details, platform choices, dates, repository, features, requirements, flows, milestones, deliverables, acceptance checks, tasks and estimates.
5. Review the preview. You can edit the project name, brief, dates and repository before saving. For different platforms or release scope, change the source plan in your AI chat and upload it again.
6. Choose **Import as draft**. The tasks come from your file; Dev Hub does not regenerate them. Review task estimates/owners and deliverable checks in the draft workspace, add team availability as needed, confirm assumptions, then approve the plan.

Give the other chat this request:

> Use the attached Dev Hub format to plan my product with me. For an existing product, inspect its repository and identify working code, gaps and verification work. For a new product, use my idea and documents. Preserve every feature's requirements, flow, acceptance checks and platform-specific work. Create the actual milestones, deliverables, tasks, estimates and dependencies. Ask about important missing decisions. Return a completed `dev-hub-plan.json` that validates against the supplied schema. Keep dates blank unless I supply them.

For Pickabuuu, include `https://github.com/eyeleveltech/Pickabuuu` in that request. The other chat needs its own access to the private repository. Dev Hub's import itself does not fetch or analyse repository source.

## Files to give the other chat

- [Complete readable planning format](templates/PLAN-FORMAT.md).
- [Instructions only](templates/PLAN-PROMPT.md).
- [JSON template](templates/dev-hub-plan.template.json) — fictional example; replace its content.
- [Exact JSON Schema](templates/dev-hub-plan.schema.json).

The file format is `dev-hub.plan`, schemaVersion 1. The older proposed `dev-hub.product-brief` format is not the implemented importer.

## What is retained

Detailed features are stored with the imported project, including requirements, ordered user flows, acceptance criteria, evidence/source notes, dependencies, priorities and per-platform work intent. Later/excluded features remain visible in the **Features** tab but are not scheduled. Milestone deliverables link back to feature IDs.

Imported tasks start ready and unaccepted. Completion claims are not accepted in the file format. Code/document findings remain notes; task acceptance and milestone sign-off use Dev Hub's existing review process.

Dates are forecast from the imported estimates and configured team capacity. Supplied start/target dates and holidays are retained. Owners are suggested from existing team records rather than invented from file text. A draft can remain undated until a start date and team availability are supplied.

Uploading an identical normalized new-plan file again opens its existing project, even if the filename changed, and the project page says so. An agent's `add_plan` returns the existing project the same way. Use the existing project's **Revisions** tab for modified plans. The new-project importer rejects files with revision metadata, preventing an accidental duplicate project. Invalid files and previews create no project.

## Validate in your AI chat

Extract the ZIP and run with Node 20 or newer:

```sh
node validate-dev-hub-plan.mjs dev-hub-plan.json
node validate-dev-hub-plan.mjs dev-hub-plan.json --json
```

No package installation or AI key is needed. The validator uses the same schema, graph, coverage and release checks as Dev Hub. Exit code 0 means valid, 1 means invalid, and 2 means a missing filename. Ask your AI chat to fix errors and return the validation report with the completed plan.

The validator and the upload list every problem at once, each with where it is, for example `Milestone 2 "Access behavior verified" › deliverable 1 "…" › task 1 "…": lowHours is missing (it must be a number)`. Problems with the file's shape are reported first; plan checks such as feature coverage run once the shape is right. On the upload screen, **Copy for your AI chat** copies the problems with a request to fix them. These checks establish a consistent plan file, not that product code has been tested.

## Revise the existing project

1. Open the project and select **Revisions**. This works for uploaded plans and for projects made in Dev Hub's planner: planner plans are stored in the same format, with each build deliverable written as a feature whose acceptance criteria are its checks. Planner projects saved before this change are converted the first time they are exported or revised.
2. Export the **current plan** and **progress context**. Give both to your AI chat with the planning kit. The current plan reflects local task/criteria edits; if locally edited acceptance checks differ from the original feature requirements, ask your AI chat to reconcile them and pass the validator.
3. Keep every existing feature, milestone, deliverable and task ID for the same work. Preserve `revisionOf`. Add follow-up tasks with new IDs for started/completed work that needs more effort.
4. Upload the revised plan to the same project's Revisions tab. Inspect added, changed and removed items, current/proposed definitions, conflicts and the revised forecast.
5. For a draft, confirm your review and choose **Apply revision to draft**. For active work, choose **Save proposed revision**, then review and **Approve and apply revision**. A target overrun requires separate acknowledgement.

Unchanged tasks keep UUIDs, task keys, owners, progress, notes, blockers, evidence and committed dates. Done work is not scheduled again. Changed/new ready work and dependent ready tasks are scheduled around retained commitments and other active projects. Changes to started/completed task scope, estimates, dependencies or location are blocked; use a new follow-up ID. Removed ready tasks and the previous source/runtime plan remain in revision history and workspace export.

Changed requirements/acceptance checks clear affected acceptance and downstream milestone sign-offs for fresh review while retaining evidence notes and the old accepted state in history. Proposal creation reserves no capacity and does not alter active work. Optimistic versions and authored-plan fingerprints reject stale changes. Changes to progress alone do not discard a pending proposal; apply always checks the latest project version and preserves that progress.

The progress JSON is context for your AI chat. It cannot be imported as a plan and cannot set task completion. Older imported projects recover their original source IDs when safe; no title-based guessing is used. Revision history is audit data, not a one-click restore tool. Release-selection editing remains a later feature.

## Limits and validation

- UTF-8 JSON only, up to 500 KB. Markdown, PDF, DOCX and screenshots are not parsed by this importer; ask your AI chat to create the required JSON file.
- Up to 200 features, 20 milestones and 320 tasks. Large inventories can preserve later features while scheduling a smaller release.
- All included work needs feature-linked deliverables and matching acceptance checks. References, dependency graphs, estimates, platform scope and launch gates are validated before save.
- Unknown values use the schema's empty strings/arrays and explicit questions. Do not use `TBD` where a date, number, platform enum or ID is required.
- There is one project repository URL; it can be blank for a new product.

`pnpm prepare:kit` builds the standalone validator, refreshes format files and packages the ZIP from the runtime contract. Dev/build run it automatically. `pnpm validate:plan -- path/to/plan.json` validates inside this workspace. The same generated artifacts are available through the planner's download links.
