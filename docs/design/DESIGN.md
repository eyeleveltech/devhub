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

Colors come from semantic tokens in [design-tokens.json](../../packages/design-tokens/design-tokens.json), never from component literals. Both themes are defined there; the application follows the computer's setting until the person picks a theme, then keeps their choice. The values below are the current tokens (premium v1.0, §14).

| Role | Token | Light | Dark | Use |
| --- | --- | --- | --- | --- |
| Canvas | `--bg` | `#F1F1F4` | `#08090A` | Page and sidebar background |
| Surface | `--surface` | `#FFFFFF` | `#0F1012` | The main panel and working surfaces |
| Inner surface | `--surface-subtle` | `#F7F7F9` | `#141518` | Panels inside panels, table heads |
| Raised | `--surface-raised` | `#FFFFFF` | `#1A1B1F` | Buttons, menus, dialogs |
| Primary text | `--fg` | `#16171C` | `#EDEDEF` | Essential content |
| Secondary text | `--fg-secondary` | `#50525C` | `#A6A7AE` | Context and supporting labels |
| Muted text | `--fg-muted` | `#696C76` | `#82848D` | Metadata, never the only source of meaning |
| Accent | `--accent` | `#5B4FE0` | `#6A5EF0` | Primary action, active tab, selection, capacity bars |
| On accent | `--on-accent` | `#FFFFFF` | `#FFFFFF` | Text and ticks on accent or semantic fills |
| In review | `--review` | `#5B4FE0` | `#8F86FF` | The in-review status icon (brighter in dark so the shape reads) |
| Focus | `--focus` | `#5B4FE0` | `#8F86FF` | Keyboard focus, not decoration |

Semantic pairs (`--success`, `--warning`, `--danger`, `--info`, `--stale`, `--draft`, each with a `-bg`) carry status. Ordinary badges use neutral surfaces with a small semantic dot; critical messages can use the pair. Meaning is always written in text; colour never carries the decision by itself.

Effects are tokens too: `--hover`, `--press`, `--glow`, `--scrim`, `--shadow-panel`, `--shadow-pop`, `--shadow-control` and `--sheen` (the primary button's top light). The brand mark's gradient and the avatar tones are the only literal colours left in the stylesheet: they are artwork, not interface colour.

**Separate status families:**

| Family | Labels | Display rule |
| --- | --- | --- |
| Work | Backlog, Ready, In progress, In review, Done | Status icon shape plus a neutral badge (§14). |
| Delivery health | On track, At risk, Late, Needs assessment | Small green, amber, red or neutral markers; always include the written reason. |
| Evidence | Passed, Failed, Pending, Stale, Unavailable | Show a text label, source and last sync; missing data never appears green. |
| Plan | Draft, Needs clarification, Ready for review, Approved | Draft is visually distinct from committed work. |

Do not color the entire project row red. Keep the warning at the failed promise or next action. A repository signal, task state and delivery health can differ; never compress them into one ambiguous badge.

## 4. Typography and layout

Inter Variable, self-hosted, for all interface text and headings (`--font-ui`, `--font-heading`); Cascadia Mono, SF Mono or Consolas for code, branches and hashes (`--font-code`). Task keys use the UI face with tabular numerals.

| Token | Size | Use |
| --- | --- | --- |
| `--text-display` | 28px | Page headings on wide screens |
| `--text-page` | 24px | Page headings |
| `--text-metric` | 20px | Summary values |
| `--text-section` | 18px | Section headings |
| `--text-heading` | 16px | Dialog and group headings |
| `--text-lead` | 15px | Brief explanations |
| `--text-title` | 14px | Panel titles, row titles |
| `--text-body` | 13px | Body text, rows and controls |
| `--text-small` / `--text-caption` | 12px | Badges, captions, secondary metadata |
| `--text-micro` | 11px | Keyboard hints, counts in capsules |

Weights are 400 for text, 500 for labels and badges, 600 for headings. Avatar initials (9–10px) are the only sizes outside the scale. Line height is `--leading-body` 1.5 and `--leading-heading` 1.2. Use weight and colour before size. Keep descriptions near `--measure` (68ch). A task title may wrap; do not shrink it to fit.

**Spacing** is a 4px scale with half steps for dense rows: `--space-0-5` 2px, `--space-1` 4, `--space-1-5` 6, `--space-2` 8, `--space-2-5` 10, `--space-3` 12, `--space-3-5` 14, `--space-4` 16, `--space-5` 20, `--space-6` 24, `--space-7` 28, `--space-8` 32, `--space-10` 40, `--space-12` 48. Every padding, margin and gap uses a token. The exceptions are hairline 1px offsets, layout sizes above 48px, and text-field padding (7px vertical), which centres 13px text in the 32px control height.

**Controls:** `--control-height` 32px, small buttons `--control-compact` 28px, rows `--row-height` 44px. On touch screens every control is at least `--control-touch` 44px.

**Radius:** `--radius-track` 2px (progress and load bars), `--radius-small` 5px (tags, keys), `--radius-control` 6px (buttons, fields), `--radius-card` 8px (messages, inner cards, code blocks), `--radius-panel` 12px (panels, the main area), `--radius-dialog` 14px, `--radius-pill` 999px (badges and count capsules only, never whole rows).

Depth comes from surface steps, a hairline border and the panel shadow tokens (§14), not from extra decoration.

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

The shared components live in `apps/web/src/components/ui.tsx`. Use them rather than rebuilding their markup.

**Button** (`variant`: primary, secondary, quiet, danger; `size`: md or sm; `busy`). One primary action in each working group. Use verb + object. `size="sm"` is for actions inside rows, headings and dense lists; the size is set on the button, never inherited from the row it sits in. A link that looks like a button uses the same classes (`button`, the variant, and `button-small` for the small size). Destructive actions name the consequence and confirm or offer recovery. A disabled control has a visible reason nearby; a tooltip alone is insufficient.

**Field** (`label`, `hint`, optional `className`). The label wraps the control, so clicking it focuses the control, and the hint sits underneath. Every input, select and textarea has a visible label; a placeholder is never the only label. Say "(optional)" in the label text. Errors show next to the field or in a Message at the top of the form, and values survive a failed submit.

**Badge** (`tone`: neutral, success, warning, danger, info, stale, draft). A 20px pill with a small dot and 12px/500 text. It never wraps. Use it for status; counts use the plain number capsule.

**Message** (info, or `error`). In-page feedback for a workflow result. Errors scroll themselves into view and are announced. **Notice** (`.notice`, an icon plus a strong first line) is for warnings that need a decision, such as leave that clashes with booked work.

**EmptyState** (`icon`, `title`, `action`, children as the explanation). What a page or list shows before it has content: a 24px icon at 1.5 stroke, a heading that says what to do, one line of why, and the action that does it.

**Status icon.** Task state as a shape and a colour (§14). Always paired with the written state somewhere in the row.

**Milestone row:** title, short promised result, accepted deliverables count, date/forecast, owner, health reason and next action. A completion indicator is a count with a text label, such as “3 of 4 required deliverables accepted”, not an effort percentage.

**Task row:** task key, title, work state, owner, due date and blocker/review cue. The title link covers the row (§13); row actions stay keyboard reachable.

**Evidence item:** source, environment, PR or commit, recorded result, reviewer where relevant and last sync, linked to the real destination. A merged PR is labelled Merged; acceptance is shown separately.

**Dialog** (`variant`: modal or sheet). A labelled title and close control, focus kept inside and returned on close, Escape to close. If a field was changed and not saved, closing it (close button, Escape, or a click outside a sheet) first asks “Discard your changes?” with Keep editing focused; Escape keeps editing. A field counts as changed only if its value differs from when it was first touched, and submitting a form counts as saving it. Pass `guard={false}` for a dialog whose fields hold nothing worth keeping.

**Utilities.** One-off spacing or type adjustments use the token utilities at the end of `globals.css` (`mt-6`, `mb-0`, `px-6`, `gap-3`, `text-title`, `inline`, `grow` …), not inline styles. Inline styles are only for values computed from data, such as an avatar's colour or a table's width from its week count.

**Notifications:** in-page feedback for workflow results. Critical errors stay near their source. Never announce success until the application confirms it was saved.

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

Feedback changes take `--motion-feedback` 120ms; a press takes `--motion-press` 160ms; slide-in panels take `--motion-surface` 240ms on `--motion-drawer`. Everything else uses the `--motion-ease` ease-out. Repeated commands should be immediate. Animate only purposeful transform/opacity changes. Honor reduced motion; do not animate timelines on load, loop attention effects or use motion to hide a slow request.

## 11. Reuse and implementation rules

Tokens: edit [design-tokens.json](../../packages/design-tokens/design-tokens.json), then run the web app's prepare step (`scripts/sync-tokens.mjs`) to regenerate `apps/web/src/app/tokens.css`; never edit that file by hand. Keep [design-tokens.css](../../packages/design-tokens/design-tokens.css) in step with the JSON. A value the scale does not have is a reason to add a token or to snap to the nearest step, not to hard-code it.

Stylesheet: `apps/web/src/app/globals.css` keeps each component's rules in one place: its own block, plus any shared group it belongs to (such as one `font-size` rule for several row captions). When changing a component, edit that block rather than adding an override further down. Class names describe what a thing is (`badge`, `button-small`, `text-secondary`), not where it happens to sit.

Components: Button, Field, Badge, Message, EmptyState, StatusIcon and Dialog are shared (§8). Build a new shared component at the second real reuse. Icons come from Lucide only; every icon-only control needs an accessible name.

Workflow rules are enforced on the server. Visual controls only expose valid actions; hiding a button does not enforce permission.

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

