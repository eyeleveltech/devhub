import { z } from "zod";
import type { PlanDocument } from "./plan-document";

export const skills = ["lead", "design", "frontend", "backend", "qa", "any"] as const;
export const roles = ["Lead", "Full-stack", "Frontend", "Backend", "QA", "Designer"] as const;
export const states = ["ready", "in_progress", "in_review", "done"] as const;
export const platformIds = ["website", "web-app", "android", "ios", "backend-api"] as const;
export type Platform = typeof platformIds[number];
export const platformNames: Record<Platform, string> = { website: "Website", "web-app": "Web application", android: "Android", ios: "iOS", "backend-api": "Backend / API" };
export const platformSchema = z.enum(platformIds);
export type FeatureScope = { name: string; platforms: Platform[] };
export type DeliveryConfiguration = {
  platforms: Platform[];
  workType: "new" | "improvement";
  featureScopes: FeatureScope[];
  launchStrategy: "together" | "staggered";
  launchOrder: Platform[];
  mobileCodebase: "shared" | "separate";
};
export function legacyPlatforms(kind: string): Platform[] {
  return kind === "mobile-app" ? ["android", "ios"] : kind === "web-app" ? ["web-app"] : ["website"];
}
export function deliveryConfiguration(project: Pick<Project, "kind"> & Partial<DeliveryConfiguration>): DeliveryConfiguration {
  const platforms = project.platforms ?? legacyPlatforms(project.kind);
  const clients = platforms.filter((p) => p !== "backend-api");
  return { platforms, workType: project.workType ?? (project.kind === "maintenance" ? "improvement" : "new"), featureScopes: project.featureScopes ?? [], launchStrategy: project.launchStrategy ?? "together", launchOrder: project.launchOrder ?? (clients.length ? clients : platforms), mobileCodebase: project.mobileCodebase ?? "shared" };
}
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === s;
}, "Use a valid calendar date");

export const teamInput = z.object({
  name: z.string().trim().min(1).max(80),
  role: z.enum(roles),
  hoursPerWeek: z.number().min(0).max(80),
  /** Follows the office calendar: weekly hours are recalculated whenever the calendar changes. */
  officeHours: z.boolean().optional(),
});
export type Member = z.infer<typeof teamInput> & { id: string };

const taskContent = z.strictObject({
  id: z.string().min(1).max(80),
  title: z.string().min(3).max(160),
  description: z.string().min(5).max(1800),
  skill: z.enum(skills),
  lowHours: z.number().min(0.5).max(160),
  highHours: z.number().min(0.5).max(240),
  dependsOn: z.array(z.string()).max(80),
});
export const contentSchema = z.strictObject({
  summary: z.string().min(10).max(1600),
  assumptions: z.array(z.strictObject({ text: z.string().min(5).max(400), blocking: z.boolean() })).max(16),
  milestones: z.array(z.strictObject({
    id: z.string().min(1).max(80),
    title: z.string().min(3).max(120),
    description: z.string().min(5).max(600),
    phase: z.enum(["scope", "design", "build", "quality", "release"]),
    platforms: z.array(platformSchema).min(1).max(5),
    dependsOnMilestones: z.array(z.string()).max(20),
    deliverables: z.array(z.strictObject({
      id: z.string().min(1).max(80),
      title: z.string().min(2).max(160),
      platforms: z.array(platformSchema).min(1).max(5),
      checks: z.array(z.string().min(5).max(300)).min(1).max(8),
      tasks: z.array(taskContent).min(1).max(12),
    })).min(1).max(12),
  })).min(2).max(20),
});
export type PlanContent = z.infer<typeof contentSchema>;
export type Skill = typeof skills[number];
export type TaskState = typeof states[number];
export type Allocation = { date: string; hours: number; memberId: string };
export const codeEvidenceSchema=z.strictObject({url:z.string().max(400),repositoryUrl:z.string().max(240),kind:z.enum(["issue","pull"]),number:z.number().int().positive(),title:z.string().max(1000).optional(),state:z.string().max(30).optional(),draft:z.boolean().optional(),headSha:z.string().max(64).optional(),checkSummary:z.string().max(100).optional(),syncedAt:z.string().datetime().optional(),error:z.string().max(1000).optional()});
export type CodeEvidence=z.infer<typeof codeEvidenceSchema>;
export type Task = z.infer<typeof taskContent> & {
  codeLink?: CodeEvidence;
  externalId?: string;
  key: string;
  ownerId: string | null;
  helperIds?: string[];
  ownerLocked: boolean;
  status: TaskState;
  startDate: string | null;
  dueDate: string | null;
  allocations: Allocation[];
  evidenceUrl: string;
  notes: string;
  /** The Lead's latest review decision feedback. Kept apart from the developer's own notes. */
  reviewNotes?: string;
  /** The team member who last sent this task for review; their own agent may not accept it. */
  submittedById?: string | null;
  blocker: string;
  platforms?: Platform[];
};
export type Deliverable = {
  externalId?: string;
  id: string;
  title: string;
  checks: { id: string; text: string; passed: boolean }[];
  tasks: Task[];
  acceptedAt: string | null;
  evidenceUrl: string;
  evidenceRevision: string;
  reviewNotes: string;
  platforms?: Platform[];
  featureIds?: string[];
};
export type Milestone = {
  externalId?: string;
  id: string; title: string; description: string; deliverables: Deliverable[]; signedOffAt: string | null;
  platforms?: Platform[];
  phase?: "scope" | "design" | "build" | "quality" | "release";
  dependsOnMilestones?: string[];
};
export type Plan = {
  summary: string;
  assumptions: { text: string; blocking: boolean; resolved: boolean }[];
  milestones: Milestone[];
  generatedBy: "local" | "openai" | "import";
  forecastDate: string | null;
  scheduleWarnings: string[];
};
export type Repository = {
  url: string;
  syncedAt: string | null;
  error: string | null;
  defaultBranch: string | null;
  prs: { number: number; title: string; url: string; state: string; draft: boolean }[];
};
export type Project = {
  id: string; title: string; brief: string; kind: string; status: "draft" | "active";
  startDate: string; targetDate: string; holidays: string[]; plan: Plan;
  repository: Repository | null; version: number; createdAt: string; updatedAt: string;
  repositories?: Repository[];
  importedPlan?: { document: PlanDocument; fingerprint: string; fileName: string; importedAt: string };
  /** Set when a Lead archives the project: hidden from lists, read-only, and its booked hours no longer count. */
  archivedAt?: string | null;
  trackingMode?: "scheduled" | "flexible";
  primaryOwnerId?: string | null;
  helperIds?: string[];
} & Partial<DeliveryConfiguration>;
export function projectRepositories(project: Project): Repository[] {
  const list=[...(project.repository?[project.repository]:[]),...(project.repositories??[])];
  return list.filter((repo,index)=>list.findIndex(other=>other.url.toLowerCase()===repo.url.toLowerCase())===index);
}
export type Activity = { id: number; projectId: string; message: string; createdAt: string; via?: string | null };

export const projectInput = z.object({
  title: z.string().trim().min(3).max(100),
  brief: z.string().trim().min(30).max(8000),
  kind: z.enum(["website", "web-app", "mobile-app", "maintenance"]).default("website"),
  features: z.array(z.string().trim().min(2).max(160)).max(12).default([]),
  platforms: z.array(platformSchema).min(1).max(5).optional(),
  workType: z.enum(["new", "improvement"]).optional(),
  featureScopes: z.array(z.object({ name: z.string().trim().min(2).max(160), platforms: z.array(platformSchema).min(1).max(5) })).max(12).default([]),
  launchStrategy: z.enum(["together", "staggered"]).default("together"),
  launchOrder: z.array(platformSchema).max(5).optional(),
  mobileCodebase: z.enum(["shared", "separate"]).default("shared"),
  startDate: z.union([isoDate, z.literal("")]),
  targetDate: z.union([isoDate, z.literal("")]),
  holidays: z.array(isoDate).max(120),
  repositoryUrl: z.string().trim().max(240),
  provider: z.enum(["local", "openai"]),
}).superRefine((p, context) => {
  const platforms = p.platforms ?? legacyPlatforms(p.kind);
  const add = (message: string, path: (string | number)[]) => context.addIssue({ code: "custom", message, path });
  if (new Set(platforms).size !== platforms.length) add("Select each platform only once", ["platforms"]);
  if (new Set(p.featureScopes.map((f) => f.name.toLowerCase())).size !== p.featureScopes.length) add("Use a distinct name for each feature", ["featureScopes"]);
  p.featureScopes.forEach((feature, index) => {
    if (feature.platforms.some((target) => !platforms.includes(target))) add("Feature targets must be selected project platforms", ["featureScopes", index, "platforms"]);
    if (new Set(feature.platforms).size !== feature.platforms.length) add("Select each feature target only once", ["featureScopes", index, "platforms"]);
  });
  const clients = platforms.filter((target) => target !== "backend-api"); const releases = clients.length ? clients : platforms;
  if (p.launchOrder && (new Set(p.launchOrder).size !== releases.length || p.launchOrder.length !== releases.length || p.launchOrder.some((target) => !releases.includes(target)))) add("Launch order must include every selected client platform exactly once", ["launchOrder"]);
  if (p.featureScopes.length) for (const target of clients) {
    if (!p.featureScopes.some((f) => f.platforms.includes(target))) add(`Map at least one feature to ${platformNames[target]}, or remove that platform`, ["featureScopes"]);
  }
}).refine((p) => !p.startDate || !p.targetDate || p.targetDate >= p.startDate, {
  message: "The target must be on or after the start date", path: ["targetDate"],
}).transform((p) => {
  const platforms = p.platforms ?? legacyPlatforms(p.kind); const clients = platforms.filter((target) => target !== "backend-api");
  return { ...p, platforms, workType: p.workType ?? (p.kind === "maintenance" ? "improvement" as const : "new" as const), launchOrder: p.launchOrder ?? (clients.length ? clients : platforms), features: p.featureScopes.length ? p.featureScopes.map((f) => f.name) : p.features };
});
export type ProjectInput = z.infer<typeof projectInput>;

const version = { version: z.number().int().positive() };
const evidence = z.string().trim().max(1000).refine((url) => {
  if (!url) return true;
  try { return ["https:", "http:"].includes(new URL(url).protocol); } catch { return false; }
}, "Use an http or https evidence URL");
export const projectAction = z.discriminatedUnion("action", [
  z.object({...version,action:z.literal("repositories"),repositoryUrls:z.array(z.string().max(240)).max(10)}),
  z.object({...version,action:z.literal("linkCode"),taskId:z.string(),url:z.string().max(400)}),
  z.object({ ...version, action: z.literal("setTracking"), trackingMode: z.enum(["scheduled", "flexible"]), primaryOwnerId: z.string().nullable(), helperIds: z.array(z.string()).max(50) }),
  z.object({ ...version, action: z.literal("assignTask"), taskId: z.string(), ownerId: z.string(), helperIds: z.array(z.string()).max(50) }),
  z.object({ ...version, action: z.literal("setTaskDue"), taskId: z.string(), dueDate: z.union([isoDate, z.literal("")]) }),
  z.object({ ...version, action: z.literal("rebookTasks"), taskIds: z.array(z.string()).min(1).max(200), dueDate: z.union([isoDate, z.literal("")]) }),
  z.object({ ...version, action: z.literal("editTask"), taskId: z.string(), title: z.string().trim().min(3).max(160), lowHours: z.number().min(0.5).max(160), highHours: z.number().min(0.5).max(240), ownerId: z.string().nullable() }),
  z.object({ ...version, action: z.literal("resolveAssumption"), index: z.number().int().nonnegative(), resolved: z.boolean() }),
  z.object({ ...version, action: z.literal("renameMilestone"), milestoneId: z.string(), title: z.string().trim().min(3).max(120) }),
  z.object({ ...version, action: z.literal("editDeliverable"), deliverableId: z.string(), title: z.string().trim().min(3).max(160), checks: z.array(z.string().trim().min(5).max(300)).min(1).max(8) }),
  z.object({ ...version, action: z.literal("setSchedule"), startDate: z.union([isoDate, z.literal("")]), targetDate: z.union([isoDate, z.literal("")]) }),
  z.object({ ...version, action: z.literal("approve"), acknowledgeRisk: z.boolean() }),
  z.object({ ...version, action: z.literal("task"), taskId: z.string(), status: z.enum(states), evidenceUrl: evidence, notes: z.string().trim().max(2000), reviewNotes: z.string().trim().max(2000).optional(), blocker: z.string().trim().max(500) }),
  z.object({ ...version, action: z.literal("review"), deliverableId: z.string(), decision: z.enum(["accept", "changes"]), checks: z.array(z.string()).max(8), evidenceUrl: evidence, revision: z.string().trim().max(120), notes: z.string().trim().max(2000), reopenTaskId: z.string().optional() }),
  z.object({ ...version, action: z.literal("signOff"), milestoneId: z.string() }),
  z.object({ ...version, action: z.literal("repository"), repositoryUrl: z.string().trim().max(240) }),
]);
export type ProjectAction = z.infer<typeof projectAction>;
export const allTasks = (plan: Plan) => plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks));
export const allDeliverables = (plan: Plan) => plan.milestones.flatMap((m) => m.deliverables);
export function milestoneDependencies(plan: Plan, milestone: Milestone): Milestone[] {
  return milestone.dependsOnMilestones === undefined ? plan.milestones.slice(0, plan.milestones.indexOf(milestone)) : plan.milestones.filter((m) => milestone.dependsOnMilestones!.includes(m.id));
}
export function shortDate(value: string | null) {
  if (!value) return "Not scheduled";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}
export function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
export function health(project: Project): { label: string; tone: string; reason: string } {
  if (project.status === "draft") return { label: "Draft", tone: "neutral", reason: "Review the plan before committing work" };
  if (project.plan.milestones.every((m) => m.signedOffAt)) return { label: "Verified", tone: "success", reason: "All milestones signed off" };
  if (project.targetDate && project.targetDate < today()) return { label: "Late", tone: "danger", reason: "The target date has passed" };
  const blocked = allTasks(project.plan).find((task) => task.blocker && task.status !== "done");
  if (blocked) return { label: "At risk", tone: "warning", reason: blocked.blocker };
  if (project.trackingMode === "flexible") return { label: "Tracking", tone: "neutral", reason: "Flexible work; no calculated delivery date" };
  if (project.plan.forecastDate && project.targetDate && project.plan.forecastDate > project.targetDate) return { label: "At risk", tone: "warning", reason: "Forecast is beyond the target" };
  if (allTasks(project.plan).some((task) => task.status !== "done" && task.dueDate && task.dueDate < today())) return { label: "At risk", tone: "warning", reason: "A committed task is overdue" };
  return { label: "On track", tone: "success", reason: "No recorded blockers or missed commitments" };
}
/** Unfinished prerequisites. A task cannot start until this is empty (the server enforces the same rule). */
export function waitingOn(plan: Plan, task: Task): Task[] {
  if (task.status !== "ready") return [];
  const tasks = allTasks(plan);
  return task.dependsOn.map((id) => tasks.find((t) => t.id === id)).filter((t): t is Task => Boolean(t && t.status !== "done"));
}
export const isOverdue = (task: Task) => task.status !== "done" && Boolean(task.dueDate && task.dueDate < today());
export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
/** One badge vocabulary for task state everywhere: blocked, waiting, late, then the workflow status. */
export function taskBadge(plan: Plan, task: Task): { label: string; tone: string } {
  if (task.blocker && task.status !== "done") return { label: "Blocked", tone: "warning" };
  const waiting = waitingOn(plan, task);
  if (waiting.length) return { label: `Waiting on ${waiting[0].key}${waiting.length > 1 ? ` +${waiting.length - 1}` : ""}`, tone: "stale" };
  if (isOverdue(task)) return { label: task.status === "in_review" ? "In review · late" : "Late", tone: "danger" };
  return { label: taskStateNames[task.status], tone: task.status === "done" ? "success" : task.status === "in_review" ? "info" : task.status === "in_progress" ? "draft" : "neutral" };
}
export const taskStateNames = { ready: "Ready", in_progress: "In progress", in_review: "In review", done: "Done" } as const;

/**
 * One approval. A deliverable whose tasks are all accepted and unblocked is accepted with them, with every
 * check marked as met, and a milestone completes once its deliverables are accepted and the milestones it
 * waits on are complete. Returns a short note for each change, for the history line.
 */
export function settleAcceptance(plan: Plan, trigger?: Task): string[] {
  const now = new Date().toISOString(); const notes: string[] = [];
  for (const m of plan.milestones) for (const d of m.deliverables) {
    if (d.acceptedAt || !d.tasks.length || d.tasks.some((t) => t.status !== "done" || t.blocker)) continue;
    const source = trigger && d.tasks.some((t) => t.id === trigger.id) ? trigger : [...d.tasks].reverse().find((t) => t.evidenceUrl || t.codeLink);
    d.acceptedAt = now; d.checks.forEach((c) => { c.passed = true; });
    if (source) { d.evidenceUrl = source.evidenceUrl || source.codeLink?.url || d.evidenceUrl; d.evidenceRevision = source.codeLink?.headSha?.slice(0, 12) ?? ""; }
    d.reviewNotes = "Accepted with its tasks.";
    notes.push(`deliverable accepted: ${d.title}`);
  }
  for (let changed = true; changed;) {
    changed = false;
    for (const m of plan.milestones) {
      if (m.signedOffAt || !m.deliverables.length || m.deliverables.some((d) => !d.acceptedAt) || milestoneDependencies(plan, m).some((x) => !x.signedOffAt)) continue;
      m.signedOffAt = now; notes.push(`milestone complete: ${m.title}`); changed = true;
    }
  }
  return notes;
}
/** What accepting this task in review would also complete, as the history would word it. Empty when nothing else completes. */
export function acceptingCompletes(plan: Plan, taskId: string): string[] {
  const copy = structuredClone(plan); const task = allTasks(copy).find((t) => t.id === taskId);
  if (!task || task.status !== "in_review" || task.blocker) return [];
  task.status = "done"; return settleAcceptance(copy, task);
}
