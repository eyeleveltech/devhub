import { allTasks, deliveryConfiguration, today, type Member, type Project } from "./model";
import { hydrateImportedPlan, importedProjectInput, importFingerprint, IMPORT_REVIEW_TEXT, validatePlanDocument } from "./plan-import";
import type { PlanDocument } from "./plan-document";
import { schedulePlan } from "./scheduler";
import { LEGACY_AVAILABILITY, type Availability } from "./calendar";
import { AppError, repositoryUrl, flexiblePlan } from "./workflow";
import { withPlanDocument } from "./plan-from-project";

export type RevisionProposal = { id: string; projectId: string; document: PlanDocument; fileName: string; baseFingerprint: string; createdAt: string };
export type RevisionChange = { kind: "project" | "feature" | "milestone" | "deliverable" | "task" | "notes"; id: string; name: string; change: "added" | "changed" | "removed"; before?: unknown; after?: unknown };
export type RevisionReport = { changes: RevisionChange[]; conflicts: string[]; preservedTasks: number; completedTasks: number; forecastDate: string | null; scheduleWarnings: string[]; missesTarget: boolean; baseFingerprint: string };
type Entry = { kind: RevisionChange["kind"]; id: string; name: string; definition: unknown };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (items: string[]) => [...items].sort();

/**
 * Earlier imports preserved source order. Recover their identifiers once; never guess by title.
 * Projects made by the planner before plans were stored in the portable format get it written now.
 */
export function identifiedProject(source: Project): Project {
  if (!source.importedPlan) return withPlanDocument(source);
  const project = structuredClone(source); const original = source.importedPlan.document.plan;
  project.plan.milestones.forEach((m, mi) => {
    m.externalId ??= original.milestones[mi]?.id;
    m.deliverables.forEach((d, di) => {
      d.externalId ??= original.milestones[mi]?.deliverables[di]?.id;
      d.tasks.forEach((t, ti) => { t.externalId ??= original.milestones[mi]?.deliverables[di]?.tasks[ti]?.id; });
    });
  });
  const all = project.plan.milestones.flatMap((m) => [m, ...m.deliverables, ...m.deliverables.flatMap((d) => d.tasks)]);
  if (all.some((item) => !item.externalId) || new Set(all.map((item) => item.externalId)).size !== all.length) throw new AppError("The original source IDs cannot be recovered safely. Export this project for review before revising.");
  return project;
}

export function currentPlanDocument(source: Project): PlanDocument {
  const project = identifiedProject(source); const doc = structuredClone(project.importedPlan!.document);
  delete doc.revisionOf;
  const configuration = deliveryConfiguration(project);
  doc.project = { ...doc.project, ...configuration, title: project.title, brief: project.brief, startDate: project.startDate, targetDate: project.targetDate, holidays: project.holidays, repositoryUrl: project.repository?.url ?? "" };
  // featureScopes is runtime planning metadata, not part of the portable project object.
  delete (doc.project as typeof doc.project & { featureScopes?: unknown }).featureScopes;
  const ids = new Map(project.plan.milestones.flatMap((m) => [m, ...m.deliverables, ...m.deliverables.flatMap((d) => d.tasks)]).map((item) => [item.id, item.externalId!]));
  doc.plan = {
    summary: project.plan.summary,
    assumptions: project.plan.assumptions.filter((a) => a.text !== IMPORT_REVIEW_TEXT).map(({ text, blocking }) => ({ text, blocking })),
    milestones: project.plan.milestones.map((m) => ({ id: m.externalId!, title: m.title, description: m.description, phase: m.phase!, platforms: m.platforms!, dependsOnMilestones: (m.dependsOnMilestones ?? []).map((id) => ids.get(id)!), deliverables: m.deliverables.map((d) => ({ id: d.externalId!, title: d.title, platforms: d.platforms!, featureIds: d.featureIds ?? [], checks: d.checks.map((c) => c.text), tasks: d.tasks.map((t) => ({ id: t.externalId!, title: t.title, description: t.description, skill: t.skill, lowHours: t.lowHours, highHours: t.highHours, dependsOn: t.dependsOn.map((id) => ids.get(id)!) })) })) })),
  };
  return doc;
}

export function exportRevisionPlan(project: Project): PlanDocument {
  const document = currentPlanDocument(project);
  return { ...document, revisionOf: { projectId: project.id, projectVersion: project.version, planFingerprint: importFingerprint(document) } };
}

export function exportProgress(project: Project, members: Member[]) {
  const identified = identifiedProject(project);
  return { format: "dev-hub.progress", schemaVersion: 1, exportedAt: new Date().toISOString(), projectId: project.id, projectVersion: project.version, plan: exportRevisionPlan(project), progress: { status: project.status, forecastDate: project.plan.forecastDate, tasks: allTasks(identified.plan).map((t) => ({ id: t.externalId, key: t.key, status: t.status, owner: members.find((m) => m.id === t.ownerId)?.name ?? null, startDate: t.startDate, dueDate: t.dueDate, evidenceUrl: t.evidenceUrl, notes: t.notes, ...(t.reviewNotes ? { reviewNotes: t.reviewNotes } : {}), blocker: t.blocker })), deliverables: identified.plan.milestones.flatMap((m) => m.deliverables.map((d) => ({ id: d.externalId, acceptedAt: d.acceptedAt, evidenceUrl: d.evidenceUrl, revision: d.evidenceRevision, notes: d.reviewNotes, checks: d.checks.map(({ text, passed }) => ({ text, passed })) }))), milestones: identified.plan.milestones.map((m) => ({ id: m.externalId, signedOffAt: m.signedOffAt })) }, instructions: "Use progress as context. Return a dev-hub.plan document, keeping revisionOf and every existing ID. Do not change or remove started/completed tasks. Add follow-up tasks with new IDs. Do not copy runtime progress fields into the plan." };
}

function entries(doc: PlanDocument): Entry[] {
  const result: Entry[] = [
    ...Object.entries(doc.project).map(([id, definition]) => ({ kind: "project" as const, id, name: id, definition })),
    ...doc.features.map((f) => ({ kind: "feature" as const, id: f.id, name: f.name, definition: f })),
    { kind: "notes", id: "risks", name: "Risks", definition: doc.risks }, { kind: "notes", id: "questions", name: "Questions", definition: doc.questions },
    { kind: "notes", id: "summary", name: "Plan summary", definition: doc.plan.summary }, { kind: "notes", id: "assumptions", name: "Planning assumptions", definition: doc.plan.assumptions },
  ];
  for (const m of doc.plan.milestones) {
    result.push({ kind: "milestone", id: m.id, name: m.title, definition: { ...m, platforms: sorted(m.platforms), dependsOnMilestones: sorted(m.dependsOnMilestones), deliverables: m.deliverables.map((d) => d.id) } });
    for (const d of m.deliverables) {
      result.push({ kind: "deliverable", id: d.id, name: d.title, definition: { parent: m.id, title: d.title, platforms: sorted(d.platforms), featureIds: sorted(d.featureIds), checks: d.checks, taskIds: d.tasks.map((t) => t.id) } });
      for (const t of d.tasks) result.push({ kind: "task", id: t.id, name: t.title, definition: { ...t, dependsOn: sorted(t.dependsOn), parent: d.id, milestone: m.id, phase: m.phase, platforms: sorted(d.platforms), featureIds: sorted(d.featureIds) } });
    }
  }
  return result;
}

function analyse(source: Project, incoming: unknown) {
  const project = identifiedProject(source); const before = currentPlanDocument(project); const document = validatePlanDocument(incoming);
  const baseFingerprint = importFingerprint(before);
  const conflicts: string[] = [];
  if (document.revisionOf && (document.revisionOf.projectId !== project.id || document.revisionOf.planFingerprint !== baseFingerprint)) conflicts.push("This revision targets a different or older authored plan. Export the current plan and ask your AI chat to revise that version.");
  const oldEntries = entries(before); const newEntries = entries(document);
  const key = (e: Entry) => `${e.kind}:${e.id}`;
  const oldMap = new Map(oldEntries.map((e) => [key(e), e])); const newMap = new Map(newEntries.map((e) => [key(e), e]));
  const changes: RevisionChange[] = [];
  for (const next of newEntries) {
    const old = oldMap.get(key(next));
    if (!old || !same(old.definition, next.definition)) changes.push({ kind: next.kind, id: next.id, name: next.name, change: old ? "changed" : "added", ...(old ? { before: old.definition } : {}), after: next.definition });
  }
  for (const old of oldEntries) if (!newMap.has(key(old))) changes.push({ kind: old.kind, id: old.id, name: old.name, change: "removed", before: old.definition });
  const oldKinds = new Map(oldEntries.filter((e) => ["task", "deliverable", "milestone"].includes(e.kind)).map((e) => [e.id, e.kind]));
  for (const e of newEntries.filter((e) => ["task", "deliverable", "milestone"].includes(e.kind))) if (oldKinds.has(e.id) && oldKinds.get(e.id) !== e.kind) conflicts.push(`ID ${e.id} was reused for a different item type. Use a new ID.`);
  const oldTasks = new Map(allTasks(project.plan).map((t) => [t.externalId!, t]));
  for (const change of changes.filter((c) => c.kind === "task" && c.change !== "added")) {
    const task = oldTasks.get(change.id)!;
    if (task.status !== "ready") conflicts.push(`${task.key} (${task.title}) has started or completed. Keep its scope, estimates, dependencies and location unchanged; use a new follow-up task ID.`);
  }
  return { project, before, document, baseFingerprint, conflicts, changes };
}

export function prepareRevision(source: Project, incoming: unknown, members: Member[], others: Project[], availability: Availability = LEGACY_AVAILABILITY): { project: Project; report: RevisionReport } {
  const analysis = analyse(source, incoming);
  const { project: old, before, document, changes, conflicts, baseFingerprint } = analysis;
  const oldTasks = new Map(allTasks(old.plan).map((t) => [t.externalId!, t]));
  const basicReport = { changes, conflicts, preservedTasks: allTasks(old.plan).filter((t) => !changes.some((c) => c.kind === "task" && c.id === t.externalId)).length, completedTasks: allTasks(old.plan).filter((t) => t.status === "done").length, forecastDate: null as string | null, scheduleWarnings: [] as string[], missesTarget: false, baseFingerprint };
  if (conflicts.length) return { project: old, report: basicReport };
  const next = structuredClone(old); const fresh = hydrateImportedPlan(document);
  const oldMilestones = new Map(old.plan.milestones.map((m) => [m.externalId!, m]));
  const oldDeliverables = new Map(old.plan.milestones.flatMap((m) => m.deliverables.map((d) => [d.externalId!, d] as const)));
  const ids = new Map<string, string>();
  for (const m of fresh.milestones) {
    ids.set(m.id, oldMilestones.get(m.externalId!)?.id ?? m.id);
    for (const d of m.deliverables) {
      ids.set(d.id, oldDeliverables.get(d.externalId!)?.id ?? d.id);
      for (const t of d.tasks) ids.set(t.id, oldTasks.get(t.externalId!)?.id ?? t.id);
    }
  }
  const dirtyTasks = new Set(changes.filter((c) => c.kind === "task").map((c) => c.id));
  const dirtyFeatures = new Set(changes.filter((c) => c.kind === "feature").map((c) => c.id));
  const dirtyDeliverables = new Set(changes.filter((c) => c.kind === "deliverable").map((c) => c.id));
  const dirtyMilestones = new Set(changes.filter((c) => c.kind === "milestone").map((c) => c.id));
  const dateChange = ["startDate", "holidays"].some((id) => changes.some((c) => c.kind === "project" && c.id === id));
  let taskNumber = Math.max(0, ...allTasks(old.plan).map((t) => Number(t.key.replace(/^DEV-/, "")) || 0));
  for (const m of fresh.milestones) {
    const oldM = oldMilestones.get(m.externalId!); m.id = ids.get(m.id)!; m.dependsOnMilestones = m.dependsOnMilestones!.map((id) => ids.get(id)!);
    for (const d of m.deliverables) {
      const oldD = oldDeliverables.get(d.externalId!); d.id = ids.get(d.id)!;
      for (let i = 0; i < d.tasks.length; i++) {
        const t = d.tasks[i]; const oldT = oldTasks.get(t.externalId!);
        const authored = { id: ids.get(t.id)!, externalId: t.externalId, title: t.title, description: t.description, skill: t.skill, lowHours: t.lowHours, highHours: t.highHours, dependsOn: t.dependsOn.map((id) => ids.get(id)!), platforms: t.platforms };
        d.tasks[i] = oldT ? { ...structuredClone(oldT), ...authored } : { ...t, ...authored, key: `DEV-${String(++taskNumber).padStart(3, "0")}` };
        if (dirtyTasks.has(t.externalId!)) dirtyDeliverables.add(d.externalId!);
      }
      if (d.featureIds?.some((id) => dirtyFeatures.has(id))) dirtyDeliverables.add(d.externalId!);
      const dirty = dirtyDeliverables.has(d.externalId!);
      if (oldD) {
        d.evidenceUrl = oldD.evidenceUrl; d.evidenceRevision = oldD.evidenceRevision; d.reviewNotes = oldD.reviewNotes;
        d.acceptedAt = dirty ? null : oldD.acceptedAt;
        d.checks = d.checks.map((c) => { const previous = oldD.checks.find((oldC) => oldC.text === c.text); return previous ? { ...previous, passed: dirty ? false : previous.passed } : c; });
      }
      if (dirty) dirtyMilestones.add(m.externalId!);
    }
    m.signedOffAt = oldM && !dirtyMilestones.has(m.externalId!) ? oldM.signedOffAt : null;
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const m of fresh.milestones) if (!dirtyMilestones.has(m.externalId!) && m.dependsOnMilestones!.some((id) => dirtyMilestones.has(fresh.milestones.find((parent) => parent.id === id)!.externalId!))) { dirtyMilestones.add(m.externalId!); m.signedOffAt = null; changed = true; }
  }
  const allNewTasks = allTasks(fresh); const reschedule = new Set(allNewTasks.filter((t) => t.status === "ready" && (dateChange || dirtyTasks.has(t.externalId!))).map((t) => t.id));
  changed = true;
  while (changed) {
    changed = false;
    for (const t of allNewTasks) if (t.status === "ready" && !reschedule.has(t.id) && t.dependsOn.some((id) => reschedule.has(id))) { reschedule.add(t.id); changed = true; }
  }
  // A revision changes the plan, not where it came from: a planner-made project stays labelled as one.
  fresh.generatedBy = old.plan.generatedBy;
  fresh.assumptions = fresh.assumptions.map((a) => ({ ...a, resolved: old.plan.assumptions.some((oldA) => oldA.text === a.text && oldA.blocking === a.blocking && oldA.resolved) }));
  const config = importedProjectInput(document); const repo = repositoryUrl(config.repositoryUrl);
  Object.assign(next, { title: config.title, brief: config.brief, kind: config.kind, platforms: config.platforms, workType: config.workType, featureScopes: config.featureScopes, launchStrategy: config.launchStrategy, launchOrder: config.launchOrder, mobileCodebase: config.mobileCodebase, startDate: config.startDate, targetDate: config.targetDate, holidays: config.holidays, plan: fresh, repository: repo === old.repository?.url ? old.repository : repo ? { url: repo, syncedAt: null, error: null, defaultBranch: null, prs: [] } : null });
  const fixed = next.status === "active" ? allNewTasks.filter((t) => oldTasks.has(t.externalId!) && !reschedule.has(t.id)).map((t) => t.id) : [];
  const reservations = others.filter((p) => p.id !== next.id && p.status === "active" && p.trackingMode !== "flexible").flatMap((p) => allTasks(p.plan).filter((t) => t.status !== "done").flatMap((t) => t.allocations));
  const start = next.status === "active" && next.startDate ? [next.startDate, today()].sort().at(-1)! : next.startDate;
  next.plan = next.trackingMode === "flexible" ? flexiblePlan(next) : schedulePlan(next.plan, members, start, next.holidays, reservations, fixed, availability);
  next.importedPlan = { ...old.importedPlan!, document: { ...document }, fingerprint: importFingerprint(document), importedAt: new Date().toISOString() };
  delete next.importedPlan.document.revisionOf;
  next.importedPlan.fingerprint = importFingerprint(next.importedPlan.document);
  const report: RevisionReport = { ...basicReport, forecastDate: next.plan.forecastDate, scheduleWarnings: next.plan.scheduleWarnings, missesTarget: Boolean(next.targetDate && next.plan.forecastDate && next.plan.forecastDate > next.targetDate) };
  return { project: next, report };
}

export function assertRevisionApplicable(report: RevisionReport) {
  if (report.conflicts.length) throw new AppError(report.conflicts.join(" "), 409);
  if (!report.changes.length) throw new AppError("This file contains no plan changes");
}
