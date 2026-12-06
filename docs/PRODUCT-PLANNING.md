# Plan products from repositories, documents or an AI conversation

Current workflow (3 December 2026): [create the plan in an AI chat and import its JSON file](PLAN-IMPORT.md). This is implemented and requires no in-app AI. Use the [supported planning format](templates/PLAN-FORMAT.md).

The remainder of this document records the earlier, deferred in-app AI discovery proposal. Its product-brief format is not the supported plan importer.

## Existing product

For a product such as Pickabuuu:

1. Connect its GitHub repository.
2. Preview the files Dev Hub will analyse and add any useful product documents.
3. Generate a product brief with detected platforms, modules, individual features and source references.
4. Discuss gaps or new goals with the planning agent.
5. Review what belongs in this release.
6. Generate a delivery draft, review its effort and capacity, then approve it.

Repository findings show what code or documentation exists. Working behavior is confirmed through evidence and review.

## New product

Start with an idea, a client brief or a document. You do not need a repository.

The planning agent reads the material, extracts the requirements and asks about important missing decisions. It maintains an editable product brief while you discuss the product. You can ask it to add a user flow, explain a dependency, separate web and mobile behavior, or move a feature to a later release.

Planned document support: pasted text, Markdown, TXT, canonical JSON, text-bearing PDF and DOCX. Scanned documents that need OCR are later work. Repository findings and documents can also be combined in one product workspace.

```mermaid
flowchart TD
    A[Existing repository] --> D[Review source material]
    B[New product idea] --> D
    C[Product documents] --> D
    D --> E[AI planning conversation]
    E --> F[Detailed product brief]
    F --> G[Confirm release scope]
    G --> H[Milestones, deliverables and tasks]
    H --> I[Team capacity and forecast]
    I --> J[Approve and track verified delivery]
    F --> K[Keep later features for another release]
```

## What the brief contains

| Part | Detail |
| --- | --- |
| Product | Problem, users, outcome, success criteria and constraints |
| Platforms | Website, web application, Android, iOS and shared API |
| Modules | Functional areas containing individual features |
| Each feature | Purpose, users, behavior, platform differences and priority |
| Flows | Trigger, preconditions, steps and successful outcome |
| Acceptance | Observable success and failure checks |
| Evidence | Source document or repository path/revision, separately by platform |
| Remaining work | Build, complete, fix, verify or no work, separately by platform |
| Decisions | Confirmed answers, assumptions and unresolved questions |
| Release | Included/later/excluded scope, launch order and supplied dates |

For example, **Accounts** is a module. **Email sign-in**, **password recovery** and **account deletion** are separate features. Each receives its own behavior and acceptance checks. Email sign-in can need verification on web, completion on Android and a new implementation on iOS, all under the same feature.

The complete inventory stays in the product workspace, including later features. A delivery project contains the work selected for a particular release. The proposed first version supports 20 modules and 200 features in a product brief. Oversized release plans are kept intact and split by your release selection, rather than silently dropping features.

## Reusable format

- [Readable product brief template](templates/PRODUCT-BRIEF-TEMPLATE.md): fill it yourself or give it to an AI assistant.
- [AI planning instructions](templates/AI-PLANNING-INSTRUCTIONS.md): ask the assistant to extract requirements, discuss gaps and preserve the complete detail.
- [Canonical JSON example](templates/product-brief.example.json): an illustrative brief suitable for validating machine transfer.
- [JSON format definition](templates/product-brief.schema.json): the proposed strict interchange contract.

You can plan in Dev Hub's proposed agent or use an external AI assistant and bring the resulting document back. JSON will preserve the structured fields exactly; ordinary documents will be interpreted into the same brief for review.

Semantic AI analysis and conversation will use the configured model. Without an AI key, manual editing and valid structured JSON import/export will remain available. The planning agent does not write repository code or deploy the product.

The [implementation design](superpowers/specs/2026-12-02-product-discovery-design.md) defines source handling, saved conversations, compatibility, task generation and verification requirements.

## Finishing or abandoning a project

- **Archive** (Lead, project page › Project panel) hides a project from project lists, My Work, Workload, Reviews and agents, and frees its booked hours. Nothing in it can change until a Lead restores it from the **Archived** section of the Projects page. Exports and backups keep archived projects.
- **Delete draft** removes a draft that was never approved, with its history, notes and task suggestions. Approved projects and drafts with recorded bugs cannot be deleted; archive them instead. Earlier backups still hold a copy.
