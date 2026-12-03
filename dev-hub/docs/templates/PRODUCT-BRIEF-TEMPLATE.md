# Product brief

Use this with Dev Hub's proposed product discovery workflow or an external AI planning assistant. It is a human-readable planning template, not an implemented import feature. Copy the Feature section for every individual feature; do not reduce a whole module to a single vague feature.

Write `TBD` for unknown facts. Separate desired requirements from evidence about an existing implementation. File names alone do not prove a working feature.

## Product

- Name:
- New product or existing product improvement:
- Problem to solve:
- Who uses it:
- Desired outcome:
- How success will be measured:
- Platforms: Website / Web application / Android / iOS / Backend/API
- Mobile codebase: Shared / Separate / TBD
- Repository URL, if any:
- Technical, business and budget constraints:
- Out of scope:

## Sources

For each source, record its ID, title, type, date/revision and location. For repository findings, record commit SHA, file path and lines where available. For documents, record page/section. Label statements from the team as decisions, not tested code behavior.

## Modules

List the product's functional areas, with stable IDs and descriptions. Keep all discovered features in the inventory even if they belong to a later release.

## Feature — copy this section for every feature

- Feature ID:
- Module:
- Name:
- Description and purpose:
- Users/roles:
- Target platforms:
- Priority: Must / Should / Later / TBD
For each target platform, separately record:

- Platform:
- Release scope: Included / Later / Excluded / TBD
- Delivery intent: Build / Complete / Fix / Verify / No work / TBD
- Platform-specific requirements and acceptance checks:
- Known gaps:
- Evidence level and references:

### User flow

- Trigger:
- Preconditions:
- Step 1:
- Step 2:
- Step 3:
- Successful outcome:

### Requirements

- Required behavior:
- Platform-specific behavior:
- Data/API requirements:
- Access and privacy rules:
- Dependencies on other feature IDs:
- External services or accounts:

### States and failure handling

- Loading:
- Empty:
- Invalid input or error:
- Access denied:
- Offline or connection lost:

### Acceptance checks

- Given [context], when [action], then [observable result].
- Given [failure case], when [action], then [expected recovery or feedback].

### Existing implementation evidence

Record separately for each platform:

- Platform:
- Evidence level: Proposed / Documented / Code found / Test found / User verified
- Source ID and exact location:
- What the evidence establishes:
- What remains unknown:
- Verification link/version, if actually reviewed:

### Questions and assumptions

- Open question:
- Does it block release planning:
- Proposed assumption, clearly labelled:
- Decision and who supplied it:

## User flows and system relationships

Give every cross-feature journey an ID, name, users, trigger, ordered steps (feature ID and platform where known) and outcome. Give system components IDs, names, type, platform and evidence; record relationships using their component IDs. Mark architecture proposals clearly. These become journeys, components and relationships in JSON, not unstructured notes that are lost on export.

## Release scope

- Release goal:
- Included feature IDs:
- Later feature IDs:
- Excluded feature IDs:
- Launch strategy: Together / Staged / TBD
- Client launch order:
- Start date: TBD unless supplied
- Target date: TBD unless supplied
- Team and actual available hours:
- Non-working dates:
- External review/dependency lead times:

## Delivery expectations

For included work, propose milestones, observable deliverables, task dependencies, effort ranges and verification evidence. Separate implementation from testing and review. Schedule only after scope and capacity are reviewed. Retain unknowns rather than inventing dates or completion percentages.

## Decisions, risks and open questions

- Confirmed decisions:
- Unconfirmed assumptions:
- Blocking questions:
- For each risk: ID, description, impact, mitigation, blocking status and related feature/source IDs:
- Definition of a verified release:

## Output

Keep this readable brief and all detailed features. For lossless machine transfer, produce JSON matching `product-brief.schema.json`; see `product-brief.example.json`. The proposed first version supports 20 modules and 200 individual features per brief. If that limit is exceeded, report it instead of silently dropping requirements.
