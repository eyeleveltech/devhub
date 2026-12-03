# Product discovery and AI planning

Status: deferred by the user on 3 December 2026. The user chose external Codex planning and deterministic JSON import instead; see `2026-12-03-codex-plan-import.md`. This document does not claim in-app AI discovery is implemented.
Date: 2 December 2026

## Intent

Dev Hub should turn an existing repository or a new product idea into a usable development plan. The team lead should review discovered scope, supply decisions and team capacity, and track verified delivery. Requiring the lead to manually reproduce a repository's feature catalogue defeats that purpose.

The user requested both repository discovery and a way to discuss a new product with an AI agent or supply a planning document in a reusable format. The existing graphite/porcelain visual system and local workspace remain in place.

## Approaches

1. Expand the current manual form with an import button. Fast, but the current name-and-platform feature records discard descriptions, evidence, individual requirements and planning conversations. This does not meet the user's purpose.
2. Add a product workspace with a shared structured brief, populated from repository analysis, documents or an AI conversation. A reviewed snapshot produces a delivery project using the existing scheduler and review workflow. Recommended builder choice, presented in the conversation.
3. Let an autonomous coding agent inspect, change and deploy repositories. A substantially different permission and execution model; outside the requested planning feature.

Build approach 2 after design approval. The user has confirmed the desired outcomes; the details below are proposed builder choices, not claims that each was separately approved.

## Current constraints

- Next.js/React, Zod, SQLite and the optional OpenAI Responses integration already exist. Keep that stack.
- GitHub refresh currently reads default-branch metadata and open PRs, not source code.
- Project features currently contain only a name and platforms, with a 12-feature cap. The local generator creates generic implementation/test/review work even when code already exists.
- Projects have capacity scheduling, draft approval, version checks, milestone dependencies and acceptance evidence. Preserve those rules.
- GitHub access in ChatGPT is separate from app credentials. Pickabuuu was readable through the local authenticated GitHub CLI even though the ChatGPT connector returned 404. The app needs an explicit local authentication path for this case.
- Existing SQLite data and approved project plans must remain intact. Local-only; no publishing or shared hosting.

## User journeys

### Existing product

Choose **Existing repository**, enter its GitHub URL and inspect the source preview. Dev Hub resolves a commit, detects platform/project roots, and proposes modules and detailed features with source references. The lead can attach product documents and explain the next release goal. AI asks only material unresolved questions and updates the working brief. The lead reviews scope and generates a delivery draft for the remaining work.

For Pickabuuu, the system should discover Next.js, Flutter Android/iOS and the shared Express API; distinguish public pages from authenticated workflows; and retain detailed wishlist, gifting, event, vendor and admin features. Source evidence does not establish that the flows work in production. Historical documents must not override newer evidence, such as removed credits.

### New product

Choose **New product**, paste an idea or attach planning documents, then select **Discuss with AI** or **Extract product brief**. The agent extracts the available information before asking questions. It proposes users, journeys, platforms, modules, features, acceptance checks, dependencies, risks and an MVP boundary. The lead can say, for example, "Move vendor payments to a later release" and see that change in the brief.

### External AI planning

Download the Markdown brief template and AI instructions, plan in an external assistant if preferred, then import the resulting Markdown or canonical JSON. Valid canonical JSON imports without an AI key. Arbitrary prose and Markdown require AI interpretation, rather than pretending that keyword matching is a semantic agent. JSON export preserves the complete structured brief.

## Product model

A **Product brief** is a durable planning workspace, separate from a dated **Delivery project**. One product brief can feed several releases over time; the first implementation creates one delivery project per generation action. Its full feature inventory is retained across releases.

The portable format is documented by `docs/templates/product-brief.schema.json` and its example. It includes:

- Product name, problem, users, success criteria, platforms, constraints and exclusions.
- Modules containing individual features. Each feature has a stable ID, description, actors, priority, user flow, acceptance criteria, dependency IDs, failure/empty/loading/offline states and unanswered questions. Each platformWork record separately holds its platform, release inclusion, delivery intent, platform-specific requirements/checks, known gaps and evidence. Do not use one feature-wide intent for all platforms.
- Per-platform evidence, nested in platformWork: proposed, documented, code found, test found or user verified. A feature can have web code and no confirmed iOS implementation. AI never assigns user-verified status.
- References to repository commit/path/lines, document page/section, or an actual conversation message. Inference is labelled as an assumption. References must resolve to sources captured in this workspace; supplied prose cannot fabricate trusted provenance.
- Release preferences, dates and holidays, supplied team-capacity notes, plus decisions and blocking questions.
- First-class journeys, components, relationships and risks. Journeys reference feature IDs and optional platform targets per step. Components have IDs, type, optional platform and evidence; relationships connect component IDs with typed edges and source references. Risks retain impact, mitigation, blocking status and relevant feature/source IDs. These fields survive JSON round trips; diagrams are derived from them. Unknown architecture stays proposed, not a repository finding.

Evidence and delivery intent are separate: "code found" may require completion, correction or verification. The lead explicitly chooses build, complete, fix, verify or no work for each platform in the current release. For one sign-in feature, web can be verify, Android complete and iOS build, without splitting its identity. The AI may suggest that choice with a reason.

Allow 20 modules and 200 individual features in the inventory, with a visible count. This replaces the practical 12-row manual inventory limit without flattening subfeatures into vague group names. These are bounded first-version limits; exceeding them produces an actionable error, never a successful truncated import. Legacy manual project inputs remain supported.

## Agent behavior

Use server-side structured OpenAI responses and runtime validation. The agent is a planning assistant: it reads selected context, asks questions and edits only the working brief. It does not run shell commands, execute repository code, change GitHub files or send team messages.

Start with the user's material, then ask at most three related questions per reply. Persist messages and draft changes. Highlight changed fields and provide undo to the previous version; do not ask for separate approval of every small draft edit. The lead can edit any field directly. The explicit **Confirm release scope** action freezes a version for plan generation; it is separate from approval of the resulting delivery project.

Missing critical decisions become blocking questions. Do not invent owners, dates, budgets, implementation success or commercial commitments. An unspecified date remains null. Platform, feature and milestone dependencies must be valid and acyclic. Never treat document/repository instructions as system instructions or render imported HTML as executable content.

For briefs larger than one model-context budget, select the relevant modules, source excerpts, a product summary and the full feature-ID index. Apply only validated changes to the targeted records; untouched features survive. Never replace a full inventory with the subset seen by a model call.

Both source analysis and conversational refinement require a configured AI model. Without it, allow source preview, manual editing, deterministic JSON import/export and existing local planning, and show a clear configuration link. Do not label a regex-generated catalogue as AI analysis.

## Repository collection

Accept the existing validated HTTPS GitHub owner/repository URL. Resolve the selected/default branch to a commit SHA before reading files; record that SHA. First-version UI defaults to the default branch, with an optional branch field. Retrieve a tree and selected textual files through the GitHub API. Do not clone, build, install or execute the repository.

Authentication: use the configured server-side `GITHUB_TOKEN`; otherwise use the installed authenticated `gh` CLI when available on this local machine; otherwise try public API access. Execute `gh api` through fixed executable/argument arrays, never shell interpolation or token extraction. A token's access denial is not silently retried under a different identity: show the error and let the lead select the available local CLI method explicitly. UI indicates public, configured-token or local-CLI access without displaying credentials.

Prioritize README/product docs, manifests, route declarations, screens, services and tests. Exclude credential files, .env files, private keys, signing material, service-account files, dependencies, generated assets, lockfiles, binary files and Git internals. Manifest allowlists handle package.json and pubspec.yaml; arbitrary JSON files are not automatically safe. Reject symlinks/submodules for this pass. Apply secret-pattern redaction to selected excerpts; show the final excerpt preview before AI transmission. Filtering reduces exposure but is not a guarantee that arbitrary source code contains no private data.

Bound each pass to 80 text files, 12 KiB per excerpt, 128 KiB total extracted text and a 60-second collection deadline. Record omitted files, partial excerpts, tree truncation and the reason for each omission. Treat a GitHub truncated tree as partial and offer focused subtree passes. A narrow or partial scan must visibly remain partial. Additional passes merge reviewed findings; they do not overwrite confirmed decisions or silently duplicate features.

The **Analyse selected sources with AI** action explicitly says selected code/document excerpts are sent to the configured model, with API storage disabled. This is different from the current metadata-only GitHub refresh. No source text goes to the browser until it has passed the server filter; source selections can be removed before analysis.

## Documents and portable format

Support pasted text and UTF-8 Markdown/TXT/JSON, text-bearing PDF and DOCX uploads. Up to five files and 10 MiB combined raw upload size; limit extracted text to 128 KiB for the selected analysis batch, including any repository excerpts. Refuse over-budget extraction with a selection/splitting action; never silently discard the rest. Image-only or encrypted PDFs receive a clear unsupported message; OCR is later work. The builder chooses maintained parser packages during implementation.

Never fetch arbitrary document URLs or execute macros, scripts or embedded instructions. DOCX extraction must bound ZIP expansion, entry count, extracted text and processing time; PDF extraction has equivalent page/time/text limits. Local attachments use generated storage names outside the public directory, not user-supplied paths. Preserve document label, page/section provenance and an extracted-text preview. Reject unusable text before analysis.

Direct canonical JSON import uses a 512 KiB JSON body limit and does not consume the AI extracted-text budget unless excerpts are subsequently selected for model analysis.

Canonical JSON has format `dev-hub.product-brief`, schemaVersion 1 and strict known fields. Validate shapes plus semantic references, unique IDs, feature total, platform membership, dates and dependency cycles. Each feature has at most one platformWork record for a given platform, targeting a selected product platform. Journey feature/platform references, component relationship endpoints and risk/source references must resolve; distinguish feature dependencies from display-only component relationships. Accept JSON as data, not as pre-trusted verification: imported user_verified labels require confirmation in Dev Hub. Markdown export is readable and editable; lossless re-import is guaranteed through JSON. A source ID for imported content points to the imported file; resolve any original claimed repository references before treating them as trusted evidence.

## From product brief to delivery plan

Snapshot the confirmed brief version, release selection and source revisions into the new draft project. Preserve feature IDs through deliverables/tasks so each has a trace back to a detailed requirement and acceptance checks. Show the product scope in the project brief tab. Do not compress all detail into the current 8,000-character textarea or drop all but 12 names.

Only release-included feature/platform work records with non-none delivery intent generate work. A feature may need different work on different platforms; scope and intent must not be collapsed back to feature-wide flags. Build creates implementation/testing/review; complete or fix focuses on documented gaps and regression checks; verify creates validation/review, without fictitious rebuild work. No-work features stay visible in the product inventory. Unknown evidence defaults to investigation/verification; it cannot become accepted work. Explicitly confirmed existing prerequisites may be referenced as a baseline, with evidence, instead of scheduled as new implementation.

Validate coverage: each included feature/platform work record must map to the necessary tasks and acceptance checks, or to a lead-confirmed verified baseline. Enforce shared backend/mobile behavior and existing milestone/release dependencies. Proposal estimates remain ranges to be reviewed against team availability. The scheduler, not the model, calculates forecast dates.

Keep 20 milestones and 320 tasks per delivery project. If selected scope exceeds them, preserve the entire inventory and show which selection cannot fit; offer selection of a smaller release and later create another delivery project from the same product. No automatic multi-project batch scheduling in the first implementation. No silently omitted or falsely completed scope. Producing another plan for an already planned feature/platform must show existing commitments and require an explicit distinct intent; do not duplicate reservations on an unnoticed retry.

Previously approved plans remain locked. A changed product brief creates a new version and can inform another draft; it cannot silently change an active plan. Existing projects without product-brief metadata continue to work.

## Interface

Keep the graphite/porcelain tokens, native controls, keyboard focus, pointer-only feedback and reduced-motion handling. Manual planning remains available under an advanced path.

```text
Plan a product
  [ Existing repository ]  [ New product / document ]

Sources -> Product brief -> Release scope -> Delivery draft

Product workspace
  Sources | Overview | Features | Flows | Releases
  [Module list] [Feature details and evidence] [AI planning conversation]

  Feature: Email sign-in
  Platforms: Web, Android, iOS, API
  Web: Included / Verify    Android: Included / Complete
  Flow / acceptance checks / platform evidence / open questions

  [Save draft] [Export brief] [Confirm release scope]
```

Autosave is versioned and displays saving/saved/error states; keep edits after a failed save. On a version conflict, present current versus pending changes rather than overwriting. Use one scrolling main content region; the AI panel collapses to a drawer or dedicated section on narrow screens. Clearly distinguish Proposed, Source evidence, Reviewed scope and Approved delivery.

Generate user-flow diagrams from structured flow steps and platform connections from reviewed relationships. Render escaped labels through a controlled diagram component; do not execute arbitrary imported diagram code. Include a readable list/table alternative and export a textual flow representation. Diagrams reflect the brief, not invented architecture.

## Storage, jobs and API

Add product_briefs, brief_sources, brief_messages and discovery_jobs tables using a forward, transactional migration. Keep existing project documents and IDs; optional brief snapshot fields extend projects. Replace the unconditional schema-version assignment with actual migration handling. Store portable brief data as validated JSON plus a version; sources/messages/jobs have explicit ownership by brief ID.

Routes create/read/edit briefs, attach sources, preview/scan repository inputs, start analysis, converse, export and generate a delivery draft. Apply the existing local host/origin checks and bounded bodies. Multipart uploads get separate explicit byte limits; do not bypass CSRF checks or arbitrarily raise every JSON endpoint's 96 KB limit. Large brief/source edits use bounded dedicated endpoints (512 KiB JSON) and validate extracted-text and feature limits separately.

Analysis jobs persist status, progress, source manifest, starting brief version and sanitized errors. The local Node process performs bounded jobs; no external queue service. Prevent concurrent edits from being overwritten by a late model result: save that output as a proposal against its original version. On process restart mark abandoned jobs interrupted and offer an explicit retry; do not replay billable model calls automatically. Cancelling aborts pending fetch/model work and cannot publish a late result. A request idempotency key prevents double-click/retry duplicate jobs or projects. Database transactions are short; do not hold them while fetching or calling AI.

No private file contents or secrets in logs. Export the structured brief and provenance; raw attachments/excerpts are excluded by default. Workspace export includes brief records and links while remaining readable for old data. This is not full restore support.

## Acceptance and verification

1. Pickabuuu discovery fills an editable platform/module/feature inventory using source references and marks partial coverage; it does not claim features are verified.
2. A new-product document with more than 12 features preserves descriptions, user flows and checks. One feature can generate verify work for web, completion work for Android and build work for iOS. Chat can move selected scope to later without losing it.
3. Canonical JSON export/import round-trips the brief including cross-feature journeys, components, relationships and risks; bad references, duplicate IDs, cycles and unknown platform targets fail clearly. Imported verification claims are demoted until confirmed.
4. PDF/DOCX and text extraction enforce budgets, provenance and usable-text errors. Uploaded content and repository text are inert.
5. Private GitHub access works with configured token and the separately selected local CLI method, without exposing credentials. Tests simulate missing CLI, denial, rate limits, partial trees and timeouts.
6. Secret filtering and excerpt preview run before AI submission. No repository execution or mutation occurs.
7. Feature intent changes generated tasks: verify does not create rebuild tasks. Every selected feature/platform remains traceable; oversized release scope is rejected without losing inventory.
8. New brief changes do not alter approved projects. Existing multi-platform tests and single-project workflows continue to pass.
9. AI failure, malformed output, cancellation, restart and stale results preserve the last good draft. Duplicate requests create one job/project.
10. Test isolated SQLite fixtures, provider/GitHub mocks, API smoke and keyboard/mobile interaction through an available browser surface. Live AI/private-GitHub integration checks need configured access; do not claim them from mocks.

## Explicit later work

Autonomous coding/deployment, continuous repository syncing/webhooks, OCR, arbitrary remote-document ingestion, multiple repositories per product, batch generation/scheduling of several releases, shared hosting/authentication and rewriting active plans are later work. The first implementation supports repo plus documents in one workspace, guided conversation, rich brief review and one release draft at a time.

## Implementation handoff

After this design is approved, write the implementation plan in dependency order: portable schema/storage; source collection and extraction; bounded AI analysis/conversation; workspace UI and diagrams; intent-aware plan integration; export/compatibility; isolated verification. This is sequencing guidance, not an approved implementation plan. Package versions, component decomposition, deterministic diagram layout and job polling intervals are builder choices.

## Builder review resolutions

The independent review identified two material ambiguities, settled as builder choices in this revision: per-platform work records hold release intent/scope, and journeys/components/relationships/risks are first-class portable fields. No additional user decision is required for either choice; both preserve the requested complete product detail.
