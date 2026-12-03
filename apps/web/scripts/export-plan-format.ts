import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { completeCodexKit, codexPlanInstructions, planFormatExample } from "../src/lib/plan-format";
import { planFileSchema } from "../src/lib/plan-document";

const templates = new URL("../../../docs/templates/", import.meta.url);
mkdirSync(fileURLToPath(templates), { recursive: true });
for (const [file, content] of Object.entries({ "CODEX-PLAN-FORMAT.md": completeCodexKit(), "CODEX-PLAN-PROMPT.md": codexPlanInstructions, "dev-hub-plan.schema.json": JSON.stringify(planFileSchema(), null, 2), "dev-hub-plan.template.json": JSON.stringify(planFormatExample, null, 2) })) writeFileSync(new URL(file, templates), `${content.trimEnd()}\n`);
console.log("Exported the supported Codex planning kit, instructions, schema and template.");
