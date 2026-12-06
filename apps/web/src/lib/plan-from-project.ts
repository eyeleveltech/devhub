import { deliveryConfiguration, milestoneDependencies, platformNames, type Platform, type Project } from "./model";
import type { PlanDocument } from "./plan-document";
import { IMPORT_REVIEW_TEXT, importFingerprint, PlanProblems, validatePlanDocument } from "./plan-import";
import { AppError } from "./workflow";

/** The source name recorded for plans made by Dev Hub's own planner rather than uploaded. */
export const PLANNER_SOURCE = "Dev Hub planner";

/**
 * Writes a planner-made project (local rules or AI) in the portable plan format, so it can be exported, revised,
 * extended by accepted suggestions and changed by agents exactly like an uploaded plan. Each build deliverable
 * becomes a feature whose acceptance criteria are that deliverable's checks; a feature built the same way on
 * several platforms stays one feature.
 */
export function planDocumentFromProject(project: Project): PlanDocument {
  const milestones = project.plan.milestones;
  if (milestones.some((m) => !m.phase || !m.platforms?.length || m.deliverables.some((d) => !d.platforms?.length))) throw new AppError("This project was planned by an older Dev Hub version, so its plan cannot be changed here. Plan it again, or import it as a plan file.", 409);
  const c = deliveryConfiguration(project);
  const ids = new Map<string, string>();
  milestones.forEach((m, mi) => {
    ids.set(m.id, m.externalId ?? `m${mi + 1}`);
    m.deliverables.forEach((d, di) => {
      ids.set(d.id, d.externalId ?? `m${mi + 1}-d${di + 1}`);
      d.tasks.forEach((t, ti) => ids.set(t.id, t.externalId ?? `m${mi + 1}-d${di + 1}-t${ti + 1}`));
    });
  });

  // Group build deliverables that describe the same feature with the same checks on different platforms.
  type Feature = PlanDocument["features"][number];
  const features: Feature[] = []; const featureOf = new Map<string, string>();
  const key = (title: string, checks: string[]) => `${title.trim().toLowerCase()}\u0000${checks.map((c) => c.trim().toLowerCase()).sort().join("\u0000")}`;
  const groups = new Map<string, { title: string; checks: string[]; platforms: Set<Platform>; deliverableIds: string[] }>();
  for (const d of milestones.filter((m) => m.phase === "build").flatMap((m) => m.deliverables)) {
    const checks = d.checks.map((x) => x.text); const k = key(d.title, checks);
    const group = groups.get(k) ?? { title: d.title, checks, platforms: new Set<Platform>(), deliverableIds: [] };
    d.platforms!.forEach((p) => group.platforms.add(p)); group.deliverableIds.push(d.id); groups.set(k, group);
  }
  const titles = new Map<string, number>();
  for (const g of groups.values()) titles.set(g.title.toLowerCase(), (titles.get(g.title.toLowerCase()) ?? 0) + 1);
  [...groups.values()].forEach((g, index) => {
    // Keep the platform order the project was planned with, so a revision does not reorder its features.
    const scope = c.featureScopes.find((f) => f.name.trim().toLowerCase() === g.title.trim().toLowerCase());
    const order = [...(scope?.platforms ?? []), ...c.platforms];
    const id = `feature-${index + 1}`; const platforms = [...g.platforms].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const name = (titles.get(g.title.toLowerCase())! > 1 ? `${g.title} (${platforms.map((p) => platformNames[p]).join(", ")})` : g.title).slice(0, 160);
    features.push({ id, name, module: "Product", description: `${g.title}, as planned in Dev Hub.`.slice(0, 2400), priority: "must", scope: "included", platformWork: platforms.map((platform) => ({ platform, intent: c.workType === "improvement" ? "complete" : "build", gaps: [] })), requirements: [], userFlow: [], acceptanceCriteria: g.checks.slice(0, 8), dependencies: [], evidence: [] });
    g.deliverableIds.forEach((d) => featureOf.set(d, id));
  });

  const document: PlanDocument = {
    format: "dev-hub.plan", schemaVersion: 1,
    project: { title: project.title, brief: project.brief, workType: c.workType, platforms: c.platforms, mobileCodebase: c.mobileCodebase, launchStrategy: c.launchStrategy, launchOrder: c.launchOrder, startDate: project.startDate, targetDate: project.targetDate, holidays: project.holidays, repositoryUrl: project.repository?.url ?? "" },
    features, risks: [], questions: [],
    plan: {
      summary: project.plan.summary,
      assumptions: project.plan.assumptions.filter((a) => a.text !== IMPORT_REVIEW_TEXT).map(({ text, blocking }) => ({ text, blocking })),
      milestones: milestones.map((m) => ({
        id: ids.get(m.id)!, title: m.title, description: m.description, phase: m.phase!, platforms: m.platforms!,
        dependsOnMilestones: milestoneDependencies(project.plan, m).map((x) => ids.get(x.id)!),
        deliverables: m.deliverables.map((d) => ({
          id: ids.get(d.id)!, title: d.title, platforms: d.platforms!, featureIds: featureOf.has(d.id) ? [featureOf.get(d.id)!] : [], checks: d.checks.map((x) => x.text),
          tasks: d.tasks.map((t) => ({ id: ids.get(t.id)!, title: t.title, description: t.description, skill: t.skill, lowHours: t.lowHours, highHours: t.highHours, dependsOn: t.dependsOn.map((dep) => ids.get(dep)!).filter(Boolean) })),
        })),
      })),
    },
  };
  try { return validatePlanDocument(document); }
  catch (error) { throw new AppError(`This project's plan cannot be changed here: ${error instanceof PlanProblems ? error.problems[0] : error instanceof Error ? error.message : "it does not fit the plan format"}`, 409); }
}

/** The project with its plan recorded in the portable format and every item carrying its plan id. */
export function withPlanDocument(project: Project): Project {
  const document = planDocumentFromProject(project); const next = structuredClone(project);
  // Record the links the document now relies on, so later revisions read them back instead of assuming them.
  const dependencies = new Map(project.plan.milestones.map((m) => [m.id, milestoneDependencies(project.plan, m).map((x) => x.id)]));
  next.plan.milestones.forEach((m, mi) => {
    const sm = document.plan.milestones[mi]; m.externalId = sm.id; m.dependsOnMilestones = dependencies.get(m.id)!;
    m.deliverables.forEach((d, di) => { const sd = sm.deliverables[di]; d.externalId = sd.id; d.featureIds = [...sd.featureIds]; d.tasks.forEach((t, ti) => { t.externalId = sd.tasks[ti].id; }); });
  });
  next.importedPlan = { document, fingerprint: importFingerprint(document), fileName: PLANNER_SOURCE, importedAt: new Date().toISOString() };
  return next;
}
