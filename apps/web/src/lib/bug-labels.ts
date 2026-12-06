/** Bug labels and ordering, safe to import in the browser. */
import type { Bug } from "./bugs";

export const severities = ["critical", "high", "medium", "low"] as const;
export const bugStates = ["open", "in_progress", "fixed", "verified", "wont_fix"] as const;
export const environments = ["production", "staging", "development"] as const;
export type Severity = typeof severities[number];
export type BugState = typeof bugStates[number];
export type Environment = typeof environments[number];
export const severityNames: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };
export const severityHelp: Record<Severity, string> = { critical: "Site or app down, data loss, payments or security", high: "A main feature is broken with no workaround", medium: "Broken, but there is a workaround", low: "Cosmetic or minor" };
export const bugStateNames: Record<BugState, string> = { open: "Open", in_progress: "In progress", fixed: "Fixed, to check", verified: "Verified", wont_fix: "Won't fix" };
export const environmentNames: Record<Environment, string> = { production: "Live (production)", staging: "Staging", development: "Development" };
export const ACTIVE_STATES: BugState[] = ["open", "in_progress", "fixed"];
export const isClosed = (status: BugState) => status === "verified" || status === "wont_fix";

/** Most urgent first: severity, then active before closed, then newest. */
export function compareBugs(a: Bug, b: Bug) {
  const closed = Number(isClosed(a.status)) - Number(isClosed(b.status));
  return closed || severities.indexOf(a.severity) - severities.indexOf(b.severity) || b.number - a.number;
}
