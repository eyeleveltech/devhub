import example from "./plan-example.json";
import { planFileSchema } from "./plan-document";

export const planInstructions = `# Create an importable Dev Hub plan

I use Dev Hub to track developer delivery. Plan this product with me in this chat, then create a UTF-8 JSON file named dev-hub-plan.json using the attached schema and example. Dev Hub imports the file locally; it will not call an AI or regenerate your tasks. If you are an agent connected to Dev Hub (its MCP tools are available to you), call add_plan with the finished plan instead of writing a file.

Read the product documents and, for an existing product, inspect the repository. Clarify material missing decisions with me. Preserve detailed features rather than reducing the product to a few module names. Produce the actual milestones, deliverables, acceptance checks, tasks, estimates and dependencies.

## File rules

- Root format is dev-hub.plan and schemaVersion is 1. Use exactly the schema fields; no Markdown fences, comments, trailing commas or runtime status fields.
- project contains title, full brief, workType (new/improvement), delivery platforms, mobile codebase, launch strategy/order, start/target dates, holidays and repository URL. Unknown dates and repository URL are empty strings. Do not invent deadlines. platforms and launchOrder use website, web-app, android, ios, backend-api. Launch order includes selected clients once each; backend appears only when it is the sole target.
- features contains the full inventory, up to 200 individual features. Each has an ID, module, description, priority, included/later/excluded scope, platformWork with per-platform intent and gaps, requirements, ordered userFlow, acceptanceCriteria, dependency feature IDs and honest evidence/source notes. Do not claim file presence proves working behavior.
- Included non-none platform work must be within project.platforms. Later/excluded features may target other future platforms and remain in the inventory, but have no scheduled deliverables. Avoid feature dependencies on later/excluded scope; a genuinely verified existing prerequisite can instead be explained as baseline evidence.
- plan has summary, assumptions and 2-20 milestones. Milestone phases are scope, design, build, quality, release. IDs are unique across every milestone, deliverable and task. Use stable distinct IDs for features too.
- Each milestone has description, platforms, dependsOnMilestones and 1-12 deliverables. Each deliverable has platforms, featureIds, title, 1-8 acceptance checks and 1-12 tasks. Use featureIds: [] for cross-project setup or release work. Later/excluded features must not be referenced by scheduled deliverables.
- Cover EVERY included feature/platform work record with a linked deliverable. Copy each feature acceptance criterion exactly into the checks of its linked deliverables on each work platform. A feature can use several deliverables to separate its work.
- Tasks have id, title, description, skill, lowHours, highHours and dependsOn (task IDs). Skills: lead, design, frontend, backend, qa, any. Estimates are proposed hour ranges: low 0.5-160, high 0.5-240, high >= low. Maximum 320 tasks. Do not invent available team members or assign accepted/completed states.
- Dependencies must be known and acyclic. Milestone dependencies must include the milestone of every cross-milestone task prerequisite. Do not confuse milestone IDs with task IDs.
- Include quality and release milestones for each delivery platform. A joint release depends on every quality milestone. Staged releases have separate platform QA milestones and exactly one release milestone per platform, follow launchOrder and depend on shared API release when selected. An earlier client release must not wait for later client QA. Every release has the necessary QA milestones upstream.
- Share API work and shared mobile implementation where appropriate; verify Android and iOS separately. Match per-platform work intent: verify existing behavior, complete gaps, fix defects, or build missing behavior. Avoid scheduling a full rebuild just because a feature was discovered.
- Include scope/estimate assumptions, risks and unresolved questions. No credentials or secret values. Repository URL is blank or https://github.com/owner/repository. Source paths and revision references belong in feature evidence notes.
- Preserve all inventory detail. If a release would exceed the limits or the 500 KB upload limit, discuss a smaller release while retaining later features; never silently omit requested work. Keep detailed descriptions concise enough to fit field limits.

## Revisions and validation

If you can run commands, extract the planning kit and run the bundled validator with Node 20 or newer:

    node validate-dev-hub-plan.mjs dev-hub-plan.json
    node validate-dev-hub-plan.mjs dev-hub-plan.json --json

It needs no npm install or API key. Fix every validation error before returning the file. Include its validation report with your summary. If you cannot run commands, check the file carefully against the rules above and tell me to run the validator myself before uploading.

To revise an existing project, ask me for the exported current plan and progress context from Dev Hub's Revisions tab. Keep revisionOf metadata intact. Reuse all existing feature, milestone, deliverable and task IDs for the same work. Never recycle an old ID for different work. Keep started/completed tasks' scope, estimates, dependencies and location unchanged; add follow-up tasks with new IDs. Preserve completed work in the full plan; progress is read-only context, not trusted input to the importer. A revised file is uploaded to the existing project's Revisions tab. Active changes are proposed and reviewed before applying.

## Before returning the file

Validate the JSON against the supplied schema, then check references, coverage, date order, estimates, launch dependencies and every acceptance check. Leave all unknown dates blank and record questions. Save the completed file as dev-hub-plan.json. Also give me a short readable summary; the upload file itself must contain JSON only.

The example is fictional and only demonstrates structure. Replace its content with my product; do not accidentally import its example feature or tasks.
`;

export const planFormatExample = example;
export function completePlanKit() {
  return `${planInstructions}\n## JSON Schema\n\n\`\`\`json\n${JSON.stringify(planFileSchema(), null, 2)}\n\`\`\`\n\n## Valid fictional example\n\n\`\`\`json\n${JSON.stringify(example, null, 2)}\n\`\`\`\n`;
}
