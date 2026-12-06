import { readFileSync, statSync } from "node:fs";
import { z } from "zod";
import { PlanProblems, validatePlanDocument } from "../lib/plan-import";
import { PLAN_FILE_LIMIT } from "../lib/plan-document";

const args = process.argv.slice(2); const asJson = args.includes("--json");
const file = args.find((arg) => !arg.startsWith("--"));
if (!file || args.includes("--help")) {
  console.log("Usage: node validate-dev-hub-plan.mjs dev-hub-plan.json [--json]\nValidates format, references, dependencies, feature coverage, dates, estimates and release gates. No network requests or package installation.");
  process.exitCode = args.includes("--help") ? 0 : 2;
} else {
  try {
    if (statSync(file).size > PLAN_FILE_LIMIT) throw new Error("File exceeds the 500 KB upload limit");
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file)).replace(/^\uFEFF/, ""));
    const document = validatePlanDocument(value);
    const warnings = [!document.project.startDate ? "Start date is blank; the draft remains undated until a date and team capacity are supplied." : "", document.questions.length ? `${document.questions.length} open question(s) need review.` : "", document.plan.assumptions.some((a) => a.blocking) ? "Blocking assumptions must be reviewed in Dev Hub." : ""].filter(Boolean);
    const report = { valid: true, format: document.format, schemaVersion: document.schemaVersion, summary: { features: document.features.length, milestones: document.plan.milestones.length, deliverables: document.plan.milestones.reduce((sum, m) => sum + m.deliverables.length, 0), tasks: document.plan.milestones.reduce((sum, m) => sum + m.deliverables.reduce((n, d) => n + d.tasks.length, 0), 0) }, warnings };
    console.log(asJson ? JSON.stringify(report, null, 2) : `VALID: ${report.summary.features} features, ${report.summary.milestones} milestones, ${report.summary.tasks} tasks.\n${warnings.map((w) => `Note: ${w}`).join("\n")}`);
  } catch (error) {
    const errors = error instanceof PlanProblems ? error.problems : error instanceof z.ZodError ? error.issues.slice(0, 50).map((issue) => `${issue.path.join(".") || "File"}: ${issue.message}`) : [error instanceof Error ? error.message : "Validation failed"];
    console.error(asJson ? JSON.stringify({ valid: false, errors }, null, 2) : `INVALID:\n${errors.map((e) => `- ${e}`).join("\n")}`);
    process.exitCode = 1;
  }
}
