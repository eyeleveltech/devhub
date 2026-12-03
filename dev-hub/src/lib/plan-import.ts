import { createHash } from "node:crypto";
import { planDocumentSchema, type PlanDocument } from "./plan-document";
import { validateGraph, hydratePlan } from "./planning";
import { AppError, repositoryUrl } from "./workflow";
import type { ProjectInput } from "./model";

export function validatePlanDocument(value: unknown): PlanDocument {
  const doc = planDocumentSchema.parse(value); const p = doc.project;
  const fail = (message: string): never => { throw new AppError(message); };
  repositoryUrl(p.repositoryUrl);
  if (new Set(p.platforms).size !== p.platforms.length) fail("Select each project platform only once");
  if (p.startDate && p.targetDate && p.targetDate < p.startDate) fail("Target date must be on or after the start date");
  const clients = p.platforms.filter((x) => x !== "backend-api"); const launches = clients.length ? clients : p.platforms;
  if (new Set(p.launchOrder).size !== launches.length || p.launchOrder.length !== launches.length || p.launchOrder.some((x) => !launches.includes(x))) fail("Launch order must contain every selected client platform exactly once");
  const features = new Map(doc.features.map((f) => [f.id, f]));
  if (features.size !== doc.features.length) fail("Feature IDs must be unique");
  const visited = new Set<string>(); const visiting = new Set<string>();
  function visitFeature(id: string) {
    if (visited.has(id)) return;
    if (visiting.has(id)) fail("Feature dependencies contain a cycle");
    const feature = features.get(id); if (!feature) fail(`Unknown feature dependency: ${id}`);
    visiting.add(id); feature!.dependencies.forEach(visitFeature); visiting.delete(id); visited.add(id);
  }
  doc.features.forEach((f) => {
    visitFeature(f.id);
    if (new Set(f.platformWork.map((w) => w.platform)).size !== f.platformWork.length) fail(`Duplicate platform work in ${f.name}`);
    if (f.scope === "included" && f.platformWork.some((w) => w.intent !== "none" && !p.platforms.includes(w.platform))) fail(`Included work for ${f.name} must use selected delivery platforms`);
    if (f.scope === "included" && f.dependencies.some((id) => features.get(id)?.scope !== "included")) fail(`${f.name} depends on a feature outside this release. Include that prerequisite or record its confirmed baseline inside this feature's evidence instead.`);
  });
  try { validateGraph(doc.plan); } catch (error) { fail(error instanceof Error ? error.message : "Invalid plan dependency graph"); }
  const milestones = new Map(doc.plan.milestones.map((m) => [m.id, m]));
  const taskMilestones = new Map(doc.plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks.map((t) => [t.id, m.id] as const))));
  const ancestors = (id: string) => {
    const result = new Set<string>();
    function collect(key: string) { for (const parent of milestones.get(key)!.dependsOnMilestones) if (!result.has(parent)) { result.add(parent); collect(parent); } }
    collect(id); return result;
  };
  for (const m of doc.plan.milestones) {
    const upstream = ancestors(m.id);
    if (new Set(m.platforms).size !== m.platforms.length || m.platforms.some((x) => !p.platforms.includes(x))) fail(`Invalid platform selection in milestone: ${m.title}`);
    for (const d of m.deliverables) {
      if (new Set(d.platforms).size !== d.platforms.length || d.platforms.some((x) => !m.platforms.includes(x))) fail(`Deliverable platforms must belong to their milestone: ${d.title}`);
      if (new Set(d.featureIds).size !== d.featureIds.length) fail(`Duplicate feature references in ${d.title}`);
      for (const id of d.featureIds) {
        const feature = features.get(id);
        if (!feature) fail(`Unknown feature reference: ${id}`);
        if (feature!.scope !== "included") fail(`Later or excluded feature ${feature!.name} must not have scheduled deliverables`);
        if (!d.platforms.some((x) => feature!.platformWork.some((w) => w.platform === x && w.intent !== "none"))) fail(`Deliverable ${d.title} does not match its feature platforms`);
      }
      for (const task of d.tasks) for (const dependency of task.dependsOn) {
        const parent = taskMilestones.get(dependency)!;
        if (parent !== m.id && !upstream.has(parent)) fail(`Milestone ${m.title} must depend on the milestone containing task ${dependency}`);
      }
    }
  }
  const included = doc.features.filter((f) => f.scope === "included");
  if (!included.some((f) => f.platformWork.some((w) => w.intent !== "none"))) fail("Include at least one feature with work for this release");
  const normal = (s: string) => s.trim().toLowerCase();
  for (const feature of included) for (const work of feature.platformWork.filter((w) => w.intent !== "none")) {
    const coverage = doc.plan.milestones.flatMap((m) => m.deliverables).filter((d) => d.featureIds.includes(feature.id) && d.platforms.includes(work.platform));
    if (!coverage.length) fail(`Missing deliverable coverage for ${feature.name} on ${work.platform}`);
    const checks = new Set(coverage.flatMap((d) => d.checks).map(normal));
    if (feature.acceptanceCriteria.some((check) => !checks.has(normal(check)))) fail(`Copy every acceptance criterion for ${feature.name} into its ${work.platform} deliverable checks`);
  }
  for (const target of p.platforms) {
    if (!included.some((f) => f.platformWork.some((w) => w.platform === target && w.intent !== "none"))) fail(`No included feature work for ${target}; remove it from this delivery's platforms or include its scope`);
    if (!doc.plan.milestones.some((m) => m.phase === "quality" && m.platforms.includes(target) && (p.launchStrategy === "together" || m.platforms.length === 1))) fail(`Include ${p.launchStrategy === "staggered" ? "a separate platform" : "quality"} verification milestone for ${target}`);
    if (!doc.plan.milestones.some((m) => m.phase === "release" && m.platforms.includes(target))) fail(`Include release work for ${target}`);
    if (p.launchStrategy === "staggered" && doc.plan.milestones.filter((m) => m.phase === "release" && m.platforms.includes(target)).length !== 1) fail(`Staged launches need exactly one release milestone for ${target}`);
  }
  for (const m of doc.plan.milestones.filter((x) => x.phase === "release")) {
    const upstream = ancestors(m.id);
    const required = doc.plan.milestones.filter((q) => q.phase === "quality" && (p.launchStrategy === "together" || q.platforms.some((x) => m.platforms.includes(x)) && q.platforms.length === 1));
    if (required.some((q) => !upstream.has(q.id))) fail(`Release ${m.title} must depend on its quality milestones`);
    if (p.launchStrategy === "staggered" && m.platforms.filter((x) => x !== "backend-api").length > 1) fail("Staged launches need separate client release milestones");
  }
  const releaseFor = (target: string) => doc.plan.milestones.find((m) => m.phase === "release" && m.platforms.some((x) => x === target))!;
  if (p.launchStrategy === "staggered") p.launchOrder.forEach((target, index) => {
    if (target === "backend-api") return;
    const release = releaseFor(target); const upstream = ancestors(release.id);
    if (index > 0 && !upstream.has(releaseFor(p.launchOrder[index - 1]).id)) fail("Release milestones must follow the selected launch order");
    if (p.platforms.includes("backend-api") && !upstream.has(releaseFor("backend-api").id)) fail("Release the shared backend before staged clients");
    for (const later of p.launchOrder.slice(index + 1)) if (doc.plan.milestones.some((q) => q.phase === "quality" && q.platforms.includes(later) && upstream.has(q.id))) fail("An earlier staged release cannot wait for later client QA");
  });
  return doc;
}

export function importedProjectInput(doc: PlanDocument): ProjectInput {
  const p = doc.project;
  return { ...p, kind: p.workType === "improvement" ? "maintenance" : p.platforms.includes("web-app") ? "web-app" : p.platforms.some((x) => x === "android" || x === "ios") ? "mobile-app" : "website", provider: "local", features: [], featureScopes: doc.features.filter((f) => f.scope === "included").map((f) => ({ name: f.name, platforms: f.platformWork.filter((w) => w.intent !== "none").map((w) => w.platform) })).filter((f) => f.platforms.length) };
}

export const IMPORT_REVIEW_TEXT = "Confirm the imported scope, effort estimates and unresolved questions before reserving team capacity.";
export function hydrateImportedPlan(doc: PlanDocument) {
  const plan = hydratePlan(doc.plan, "import");
  const review = IMPORT_REVIEW_TEXT;
  if (!plan.assumptions.some((a) => a.text === review)) plan.assumptions.push({ text: review, blocking: true, resolved: false });
  return plan;
}
export const importFingerprint = (doc: PlanDocument) => createHash("sha256").update(JSON.stringify(doc)).digest("hex");
