# Dev Hub design manual

Version 1.0 · 7 December 2026 · Premium dark-first redesign at the Linear bar (see section 14); it supersedes the graphite and porcelain colours, type and shell described in sections 2–5 and 13 wherever they conflict. Version 0.3 · 7 December 2026 · Working-density refinement of the graphite and porcelain direction (see section 13). Version 0.2 · 2 December 2026 · Graphite and porcelain visual revision. The user has confirmed the application name **Dev Hub** and requested a more premium alternative to the original color system.

Dev Hub helps a small development team turn a project brief into a build plan, milestone plan and working release. Its interface must make the next action obvious and keep every delivery claim connected to evidence. This manual governs the planned application; it does not indicate that the application has been implemented.

The companion [interactive design preview](design-preview.html) uses preset sample data and local interactions. [design-tokens.json](../../packages/design-tokens/design-tokens.json) is the token source; [design-tokens.css](../../packages/design-tokens/design-tokens.css) is its generated CSS representation. The [product design](../product/dev-hub-product-design.html) governs workflow and scope. If a visual specimen conflicts with that document, resolve the product rule explicitly rather than copying the specimen's simplification.

## 1. Name and product language

Use **Dev Hub**, with a space and this capitalization. Use the descriptor “Developer planning and delivery” where orientation is needed. The navigation wordmark is text, not an image. A compact “DH” tile is an abbreviation for constrained navigation, not a finalized logo.

Names considered: EyeLevel Build ties the workspace to the company; Flowzen Build places it in the Flowzen family; Dev Hub keeps the existing project identity. The user chose Dev Hub. Bob Eberle's SCAMPER method was used to vary the existing name and product family; the chosen name remains familiar to the team.

Use these terms consistently:

| Term | Meaning |
| --- | --- |
| Product | The continuing website or application being maintained. |
| Project | A scoped delivery effort or release within a product. |
| Milestone | A checkpoint containing required deliverables. |
| Deliverable | Observable working behavior that can be reviewed. |
| Task | Owned work that contributes to a deliverable. |
| Target | A requested or promised date. |
| Forecast | A calculated expectation based on reviewed work and capacity. |
| Accepted | A named reviewer approved the recorded evidence revision. |

Prefer “Generate plan”, “Review draft”, “Approve plan”, “Start work”, “Submit for review”, “Request changes”, and “Accept deliverable”. Avoid vague actions such as “Process”, “Execute”, “Proceed” or a generic “Done” when a specific approval is required.

## 2. Direction and rationale

**Direction: a precise studio workbench, in graphite and porcelain.** The team lead needs to spot a slipping milestone and assign the next action. Developers need to start work, report a blocker and submit evidence without maintaining a second tracker. The visual character comes from quiet layers, legible typography and disciplined use of contrast.

The domain is release checkpoints, dependency paths, owners, pull requests, preview builds, test evidence and acceptance. Its material references are graphite annotations, porcelain work surfaces, brushed steel, charcoal type, cool paper and a restrained blue checkpoint mark. Status colors appear only where they explain work or risk.

The signature element is the **delivery trace**: a milestone row that brings its promise, accepted deliverables, blocker, owner and evidence together. Reuse that relationship on the overview, project page, review drawer and release summary.

The earlier forest/lime direction has been replaced at the user's request. The new system uses monochrome primary actions, close neutral surface steps, fine separators and more comfortable controls. A high-contrast black-everywhere treatment would erase useful layers; a saturated brand-led treatment would compete with evidence and status. Graphite and porcelain keep the delivery trace as the focal element in both themes.

Use the muted steel-blue highlight only for the current evidence/checkpoint. Buttons and navigation remain monochrome. Status badges have neutral surfaces and readable text, with a small semantic dot. Warning notes use a restrained marker and emphasized message rather than a large colored fill. Use no decorative gradients, glass panels, animated backgrounds, rainbow columns, circular completion scores or large vanity metric cards.

Premium quality is expressed through hierarchy, consistent optical spacing, proportion, complete states and clear language. Extra decoration does not substitute for those decisions.

## 3. Color system

Colors must come from semantic tokens, never arbitrary component literals. The JSON defines both themes. The specimen opens in graphite to demonstrate the revised surface hierarchy; its theme button also exposes porcelain. The eventual application follows the system when no choice has been made and preserves an explicit user preference.

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| Canvas | `#F6F6F8` | `#121316` | Page and navigation background |
| Surface | `#FFFFFF` | `#191A1E` | Working surfaces |
| Primary text | `#1A1C23` | `#F0F1F3` | Essential content |
| Secondary text | `#505461` | `#C0C2CB` | Context and supporting labels |
| Muted text | `#626875` | `#A0A4B0` | Metadata, never the only source of meaning |
| Primary action | `#232630` | `#EAEBEF` | Monochrome main actions and active links |
| Action foreground | `#FFFFFF` | `#17181C` | Text on primary controls |
| Checkpoint highlight | `#E8EDF8` | `#2A3448` | Subtle current evidence/checkpoint |
| Checkpoint text | `#364D79` | `#C1D0EF` | Text on the checkpoint highlight |
| Focus | `#3D5BB1` | `#A6BDF7` | Keyboard focus, not decorative chrome |

Semantic pairs remain available for success, warning, danger, info, stale and draft messages. Ordinary badges use neutral surfaces and text with a small semantic dot; critical failure messages can use the corresponding semantic pair. Meaning is always written in text. Color never carries the decision by itself.

**Separate status families:**

| Family | Labels | Display rule |
| --- | --- | --- |
| Work | Backlog, Ready, In progress, In review, Done | Neutral badge and text; a small blue marker can identify active work. |
| Delivery health | On track, At risk, Late, Needs assessment | Small green, amber, rust or neutral markers; always include the written reason. |
| Evidence | Passed, Failed, Pending, Stale, Unavailable | Show a text label, source and last sync; missing data never appears green. |
| Plan | Draft, Needs clarification, Ready for review, Approved | Draft is visually distinct from committed work. |

Do not color the entire project row red. Keep the warning at the failed promise or next action. A repository signal, task state and delivery health can differ; never compress them into one ambiguous badge.

## 4. Typography and layout

Use Segoe UI Variable Display for headings and Segoe UI Variable Text for working UI, with Segoe UI/system fallbacks. Use Cascadia Mono or Consolas for task keys, branches and commit hashes. The optical display/text roles create a more coherent hierarchy than mixing an industrial display face with body UI. These choices work with the team's local Windows environment without external font requests. Other platforms may use the system fallbacks; a future self-hosted cross-platform family must be reviewed before replacing these tokens.

| Role | Size / weight | Use |
| --- | --- | --- |
| Page heading | 28px / 600 | One clear page purpose |
| Section heading | 20px / 600 | Major working groups |
| Lead text | 16px / 400 | Brief explanation and input guidance |
| Body/UI | 14px / 400 | Rows, controls and working content |
| Label | 13px / 600 | Fields, short group labels |
| Caption | 12px / 400 | Secondary metadata only |

Use 1.5 body line height and 1.2 for headings. Essential instructions remain at least 14px. Use weight and text color before increasing font size. Use tabular numerals for dates, counts and effort ranges. Keep descriptions near 68 characters per line. A task title may wrap; do not shrink it to fit.

Use a 4px spacing unit: 4, 8, 12, 16, 20, 24, 32, 40 and 48px. Internal control gaps use 8px; working sections use 24px; major page areas use 32px. Standard rows are at least 52px. Controls are 40px on pointer devices with 16px inline padding; compact secondary controls can be 32px. Coarse-pointer controls have at least a 44px target. Dense metadata badges are an optical exception: 3px vertical padding, a 6px internal gap and a 5px marker.

Use close neutral surface steps and restrained borders as the depth strategy. Do not add decorative card shadows. Elevation is conveyed by placement, surfaces and a quiet boundary. Graphite layers are canvas `#121316`, working surface `#191A1E`, supporting surface `#202127`, and raised detail `#25262D`. Radius: 4px on small tags, 6px on controls, 8px on bounded panels, 12px on dialogs. Pills are for short statuses, never entire rows.

## 5. Application shell and navigation

Desktop: 224px navigation, a flexible working area capped at 1440px, 24–32px page padding, and an optional 420px task/review drawer. The sidebar shares the canvas color. A clear active item and a quiet separator are sufficient.

Main navigation: Overview, Projects, My Work, Reviews, Repositories. Put team/settings at the bottom. “Plan project” is the primary creation action. Project Planner is a page in the project creation flow, not a competing chat application.

Tablet, 640–1023px: collapse navigation to a visible menu control; retain the page title and primary action. A drawer becomes wider or full screen rather than squeezing the task content. Phone, below 640px: use a stacked reading order, 16px page padding, a visible menu or wrapped navigation, full-screen detail, and 44px touch targets. No required action is hidden behind hover, drag or a horizontal swipe.

Plan details use normal wrapping, expandable groups and readable summaries. Use an explicitly labelled horizontal viewport only when the actual time axis needs it; ordinary tables become labelled rows on phones. At 200% zoom, the page must retain content and actions without overlap. Confirm 320, 390, 768, 1024 and 1440px widths during application implementation.

## 6. Screens and information hierarchy

| Screen | Focal element | Secondary content | Main action |
| --- | --- | --- | --- |
| Project Planner | Brief and proposed milestone plan | Assumptions, team availability, optional repo findings | Generate draft, then Review draft |
| Delivery overview | Projects requiring attention | Next milestone, owner, target/forecast and accepted deliverables | Open the next action |
| Project workspace | Milestone delivery trace | Scope, dates, task groups, evidence and history | Review next milestone |
| My Work | Next ready or active task | Due work, blockers and requested changes | Start work / Submit for review |
| Task detail | Deliverable behavior and checks | Owner, dates, dependencies, linked PRs and comments | The next valid workflow action |
| Review & QA | Working evidence against agreed checks | Version, failed checks and review history | Accept or request changes |
| Repository & releases | Current code/deployment evidence | PRs, environments, last sync and release history | Inspect the linked evidence |

Never lead the overview with “total tasks completed” when a release is blocked. Show “Enquiry flow • At risk • email delivery failing • Developer A • needs review” as one connected record.

## 7. Project Planner interaction

The page begins with a labelled project brief. Optional context is progressively revealed: current repository, team skills/availability, requested start and promised deadline. Start without a required final date. Missing capacity produces an undated draft and a specific prompt to add availability.

The generated view includes a short project understanding, milestone groups, deliverables, tasks, effort ranges, dependencies, checks and assumptions. Keep the brief accessible beside or above its result. Preserve input and manual edits if generation fails.

Use a small progress message naming the real stage when available. An indeterminate indicator is preferable to an invented percentage. Provide Cancel if the underlying operation supports cancellation. On failure, preserve the brief and offer retry; do not silently regenerate or charge for an unrequested repeated call.

Mark every generated plan **Draft**. Show unresolved assumptions next to the affected milestone. Highlight missing input with a text explanation, not a mysterious disabled action. The lead can edit scope, split work, inspect dependencies and review proposed assignments before approval.

Approval is explicit: summarize milestone count, scope, scheduling assumptions and unresolved blocking requirements, then “Approve plan”. If generation produces multiple choices, recommend one and expose the trade-offs. Avoid a gallery of decorative plan cards.

Replanning opens a version comparison: Added / Changed / Removed, affected owners, target/forecast changes and impact on completed or accepted work. Do not silently rewrite an active plan. Missing estimates, unknown integration work and unavailable people must remain visible.

## 8. Component contracts

**Buttons:** one primary action in each working group. Use verb + object. Secondary actions are neutral outlined or quiet text buttons. Destructive actions require a labelled consequence and a suitable recovery/confirmation path. Disabled controls have a visible reason nearby; a tooltip alone is insufficient.

**Forms:** persistent label above every field, optional/required designation in text, meaningful helper text, and an error adjacent to the field. Preserve values after failure. Use native semantics and established accessible primitives for complex controls when implementing. Never use a placeholder as the only label.

**Milestone row:** title, short promised result, accepted deliverables count, date/forecast, owner, health reason and next action. Expand to show deliverables. A completion indicator uses a count with a text label, such as “3 of 4 required deliverables accepted”; it is not an effort percentage.

**Task row:** task key, title, work state, owner, due date and blocker/review cue. Put secondary context on a second line when necessary. Clicking the title opens detail; row actions remain keyboard reachable. Keep references and status accessible as separate concepts.

**Evidence item:** source, environment, PR or commit/revision, recorded result, reviewer where relevant and last sync. Provide the actual destination as a link in the application. A merged PR is labelled Merged; acceptance is shown separately.

**Drawer/dialog:** a clearly labelled title and close control, keyboard focus containment/return, Escape where appropriate and protection for unsaved edits. In the design preview, native dialog behavior is used; production must verify the supported browser behavior and accessible name.

**Notifications:** use in-page feedback for workflow results and a quiet toast for a completed reversible action. Critical errors stay near their source. Never announce success until the application confirms persistence.

## 9. States and writing examples

| State | Example | Required action or behavior |
| --- | --- | --- |
| Empty workspace | “Plan your first project. Describe what you want to build.” | Plan project |
| Missing capacity | “Add availability to calculate calendar dates.” | Open team availability |
| Generating | “Drafting milestones and task dependencies…” | Real progress state; preserve the brief |
| Generation failed | “The draft could not be generated. Your brief is preserved.” | Retry or continue editing |
| Draft ready | “5 milestones proposed. Review 3 assumptions before approval.” | Review draft |
| Stale GitHub data | “Connection unavailable. Last synced 20 minutes ago.” | Reconnect/refresh when supported |
| Review failed | “Enquiry emails are not arriving in staging.” | Request changes with evidence |
| Permission denied | “You do not have access to this project.” | Return to accessible projects |
| Concurrent change | “This plan changed while you were editing.” | Compare with the latest saved version |
| Accepted | “Accepted by the reviewer for revision 4f2a9c1.” | Inspect the evidence and history |

Dates must distinguish target and forecast, show the relevant timezone for timed events, and use absolute dates in detail. “Today” and “Yesterday” may supplement a date, not obscure an old activity record. Do not invent an AI confidence score or infer productivity from commit volume.

## 10. Accessibility and motion

Use semantic headings, landmarks, tables, links, labels and native buttons. A keyboard user must be able to plan a project, open a task, inspect evidence and submit a review. Preserve a visible 2px focus outline with a 3px offset. Do not put status information in color alone. Give dynamic result summaries a polite live region; alert only errors needing immediate attention.

Target at least 4.5:1 for normal text and 3:1 for large text, following [W3C contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Meaningful control boundaries and focus must remain distinguishable; quiet decorative separators are not interactive boundaries. The 44px touch target is this product's ergonomic rule, not a claim that every WCAG AA target must be 44px.

Feedback changes may take 120ms; occasional surfaces may take 180ms with the tokenized ease-out. Repeated commands should be immediate. Animate only purposeful transform/opacity changes. Honor reduced motion; do not animate timelines on load, loop attention effects or use motion to hide a slow request.

## 11. Reuse and implementation rules

Use semantic tokens from the JSON source; generate CSS from the same values. Reuse existing Flowzen primitives only after auditing their behavior and styles. Build shared components for the second real reuse: Button, Field, StatusBadge, MilestoneRow, TaskRow, EvidenceItem, ReviewPanel and EmptyState. Do not select a frontend library until the architecture review confirms the application's stack.

Workflow rules are enforced on the server. Visual controls only expose valid actions; hiding a button does not enforce permission. Icons should come from one established icon family chosen with the implementation stack, not mixed emoji and bespoke icon sets. Every icon-only control needs an accessible name.

Keep application code out of planning artifacts. The preview is a design specimen with no API calls, authentication, repository connection, generated intelligence or saved project data. Its actions demonstrate states locally.

## 12. Reference research and review

References were read from public product pages and official documentation; the browser host was unavailable for screenshot inspection. The guidance is interpreted for Dev Hub rather than a claim to reproduce the appearance of these applications.

- [Linear project milestones](https://linear.app/docs/project-milestones): milestone grouping and contextual progress in project views. Dev Hub adds explicit deliverable acceptance and evidence.
- [Plane](https://plane.so/): the relationship between structured project work, documents and planning context. Keep Dev Hub's initial navigation narrower than an all-purpose workspace.
- [GitHub Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects/learning-about-projects/about-projects): adaptable table/board/roadmap views linked to issues and PRs. Dev Hub adds a brief-to-plan workflow and distinguishes code evidence from acceptance.

Before app implementation, review this visual direction and the product design together. During implementation, verify real font rendering, overflow at each breakpoint, keyboard/focus behavior, light/dark contrast, error states and real data persistence. Current artifact checks cover token consistency, 52 color-contrast pairs, document structure and JavaScript syntax. Browser rendering and interaction remain unverified: the browser host was unavailable, and native Chrome inspection was stopped because Computer Use could not confidently determine its current URL.

## 13. Refinement v0.3 (7 December 2026)

The user kept the graphite and porcelain world and asked for every screen to be refined for daily pilot use, with the sidebar and the page scrolling separately. These rules now apply in the application:

- **Separate scrolling.** From 761px up, the sidebar and the main area each scroll on their own; the top bar stays with the page and a new route starts at the top. Phones keep normal document scrolling and the menu drawer.
- **No eyebrow labels.** Pages open with the heading itself. Facts that used to sit above a title (a project's platforms, a bug's key) appear as a meta line under or beside it.
- **Page headings name the page** (Overview, My Work, Workload) at 28px, -0.03em tracking.
- **A row is one link.** Task, project, bug and checkpoint rows are clickable through their title link, which covers the row; a chevron marks them. Rows do not repeat "Open task" or "Open project" buttons. Decision buttons that name an action (Verify result, Review task, Decide) stay.
- **Overview layout:** one "Needs action" panel (Blocked, Overdue, Waiting for review, Ready to start; five rows each, then a link to the full list) beside Next checkpoints and Who is working on what. A task is listed once; blocked, in-review and startable work carries its lateness in its own group.
- **Counts are plain numbers** in a small neutral capsule, not status badges. Status badges stay for status and never wrap.
- **Summary strips** are one bordered band of three cells with 22px values, not a row of hero numbers.
- **Errors** use a tinted full border, not a coloured side stripe.
- **Interaction:** row hover changes background only (no movement); pressing a row shows the accent-soft surface at once.
- Text selection, the caret and scrollbars use palette colours.

## 14. Premium v1.0 (7 December 2026)

The user rejected the v0.3 look and four alternative directions as "not modern and premium". They chose **Linear** as the closest reference, **dark first** (light follows, and the computer's setting picks), and asked for depth and motion instead of flat boxes or "printed paper" worlds. Calm and dense still apply.

**Palette.** Dark: a near-black canvas (`--bg #08090A`) with the main area as a raised panel (`--surface #0F1012`), inner panels a step lighter (`--surface-subtle`). Light: a cool grey canvas with white panels. The brand accent is violet (`#6A5EF0` dark, `#5B4FE0` light) and is used for the primary action, focus, the active tab, the in-review state, capacity bars and selection, never as decoration. White on the accent passes 4.5:1 in both themes. Each theme also defines `--hover`, `--press`, `--glow`, `--scrim`, `--shadow-panel`, `--shadow-pop` and `--brand-soft`/`--brand-ink`.

**Type.** Inter Variable, self-hosted (`@fontsource-variable/inter`), with `cv11`, `ss01` and `ss03`. Body text 13px, page titles 24px/600 at −0.022em, panel titles 14px. Task keys use the UI face with tabular numerals, not monospace.

**Depth.** The sidebar sits on the bare canvas; the main area is an inset panel (8px margin, 12px radius, hairline border) with a faint violet light at its top. Panels carry a top highlight and a soft offset shadow. The top bar is translucent with a backdrop blur, because content scrolls under it.

**Status icons.** Task state is a shape as well as a colour: an empty ring (ready), a half (in progress, amber), three quarters (in review, violet), filled with a tick (done), a dashed ring (blocked) and a red ring with a clock hand (late). They appear in the Overview, My Work, Reviews, milestone task rows and the Board.

**New layouts.** A **command menu** (Ctrl K or ⌘K, or the sidebar search) jumps to any page, project or task and runs common actions. It opens with no animation because it is used many times a day. The **task and deliverable review dialogs are slide-in panels** from the right (a bottom sheet on phones) that ease in over 240ms on a drawer curve. Projects gain a **Board** tab with Ready, In progress, In review and Done columns.

**Motion.** Hover changes the background only (120ms). Buttons and cards scale to 0.97–0.98 while pressed. The only authored entrance is the slide-in panel. Reduced-motion settings remove all transitions.

