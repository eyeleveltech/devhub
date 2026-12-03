import { randomUUID } from "node:crypto";
import { allTasks, contentSchema, platformNames, type FeatureScope, type Platform, type Plan, type PlanContent, type ProjectInput, type Skill } from "./model";

export function validateGraph(plan: Pick<Plan, "milestones"> | PlanContent) {
  const ids = new Set<string>();
  const tasks = plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks));
  if (tasks.length > 320) throw new Error("Split this project into smaller delivery plans (320 tasks maximum)");
  for (const m of plan.milestones) {
    for (const d of m.deliverables) {
      const checks = d.checks.map((c) => (typeof c === "string" ? c : c.text).trim().toLowerCase());
      if (new Set(checks).size !== checks.length) throw new Error("Each acceptance check must describe a distinct behavior");
    }
    for (const item of [m, ...m.deliverables, ...m.deliverables.flatMap((d) => d.tasks)]) {
      if (ids.has(item.id)) throw new Error(`Duplicate plan reference: ${item.id}`);
      ids.add(item.id);
    }
  }
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const visited = new Set<string>(); const visiting = new Set<string>();
  function visit(id: string) {
    if (visited.has(id)) return;
    if (visiting.has(id)) throw new Error("Task dependencies contain a cycle");
    const task = byId.get(id);
    if (!task) throw new Error(`Unknown task dependency: ${id}`);
    if (task.highHours < task.lowHours) throw new Error("The high estimate cannot be smaller than the low estimate");
    visiting.add(id); task.dependsOn.forEach(visit); visiting.delete(id); visited.add(id);
  }
  tasks.forEach((task) => visit(task.id));
  const milestones = new Map(plan.milestones.map((m) => [m.id, m]));
  const checked = new Set<string>(); const checking = new Set<string>();
  function visitMilestone(id: string) {
    if (checked.has(id)) return;
    if (checking.has(id)) throw new Error("Milestone dependencies contain a cycle");
    const milestone = milestones.get(id);
    if (!milestone) throw new Error(`Unknown milestone dependency: ${id}`);
    checking.add(id); milestone.dependsOnMilestones?.forEach(visitMilestone); checking.delete(id); checked.add(id);
  }
  plan.milestones.forEach((m) => visitMilestone(m.id));
}

export function hydratePlan(content: PlanContent, generatedBy: Plan["generatedBy"]): Plan {
  validateGraph(content);
  const replacements = new Map<string, string>();
  content.milestones.forEach((m) => [m, ...m.deliverables, ...m.deliverables.flatMap((d) => d.tasks)].forEach((v) => replacements.set(v.id, randomUUID())));
  let sequence = 0;
  return {
    summary: content.summary,
    assumptions: content.assumptions.map((a) => ({ ...a, resolved: false })),
    generatedBy, forecastDate: null, scheduleWarnings: [],
    milestones: content.milestones.map((m) => ({
      ...m, ...(generatedBy === "import" ? { externalId: m.id } : {}), id: replacements.get(m.id)!, dependsOnMilestones: m.dependsOnMilestones.map((id) => replacements.get(id)!), signedOffAt: null,
      deliverables: m.deliverables.map((d) => ({
        ...d, ...(generatedBy === "import" ? { externalId: d.id } : {}), id: replacements.get(d.id)!, acceptedAt: null, evidenceUrl: "", evidenceRevision: "", reviewNotes: "",
        checks: d.checks.map((text) => ({ id: randomUUID(), text, passed: false })),
        tasks: d.tasks.map((task) => ({
          ...task, ...(generatedBy === "import" ? { externalId: task.id } : {}), platforms: d.platforms, id: replacements.get(task.id)!, dependsOn: task.dependsOn.map((id) => replacements.get(id)!),
          key: `DEV-${String(++sequence).padStart(3, "0")}`, ownerId: null, ownerLocked: false, status: "ready", startDate: null, dueDate: null,
          allocations: [], evidenceUrl: "", notes: "", blocker: "",
        })),
      })),
    })),
  };
}

export function inferFeatures(input: ProjectInput): string[] {
  if (input.features.length) return [...new Set(input.features)];
  const catalog: [RegExp, string][] = [
    [/login|sign.in|account|auth/i, "Staff or customer sign-in"],
    [/contact|enquir|form/i, "Contact and enquiry flow"],
    [/book|appointment|reserv/i, "Booking and availability"],
    [/payment|checkout|subscription/i, "Payment and checkout"],
    [/content|editor|cms/i, "Content management"],
    [/dashboard|report|analytic/i, "Dashboard and reporting"],
    [/search|filter/i, "Search and filtering"],
    [/notification|email|reminder/i, "Notifications and email"],
    [/product|catalog|shop|store/i, "Product catalogue"],
    [/upload|file|document/i, "File and document handling"],
    [/milestone|project|task/i, "Project and task workflow"],
    [/service|about|landing|website/i, "Public pages and navigation"],
  ];
  const matches = catalog.filter(([pattern]) => pattern.test(input.brief)).map(([, feature]) => feature);
  return matches.length ? matches.slice(0, 8) : ["Primary user workflow"];
}

export function resolveFeatureScopes(input: ProjectInput): FeatureScope[] {
  return input.featureScopes.length ? input.featureScopes : inferFeatures(input).map((name) => ({ name, platforms: input.platforms }));
}

/** Reject provider output that silently drops a requested platform or release. */
export function validatePlatformPlan(content: PlanContent, input: ProjectInput) {
  validateGraph(content);
  for (const m of content.milestones) {
    if (m.platforms.some((p) => !input.platforms.includes(p)) || m.deliverables.some((d) => d.platforms.some((p) => !m.platforms.includes(p)))) throw new Error("Plan contains an unselected platform");
  }
  for (const platform of input.platforms) {
    for (const phase of ["build", "quality", "release"] as const) {
      if (!content.milestones.some((m) => m.phase === phase && m.platforms.includes(platform))) throw new Error(`Missing ${phase} work for ${platformNames[platform]}`);
    }
  }
  for (const feature of resolveFeatureScopes(input)) for (const target of feature.platforms) {
    const matches = content.milestones.filter((m) => m.phase === "build").flatMap((m) => m.deliverables).filter((d) => d.title === feature.name && d.platforms.includes(target));
    if (matches.length !== 1) throw new Error(`Build ${feature.name} exactly once for ${platformNames[target]}`);
  }
  const byId = new Map(content.milestones.map((m) => [m.id, m]));
  const ancestors = (id: string): Set<string> => {
    const result = new Set<string>();
    function collect(key: string) { for (const parent of byId.get(key)!.dependsOnMilestones) if (!result.has(parent)) { result.add(parent); collect(parent); } }
    collect(id); return result;
  };
  const taskMilestones = new Map(content.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks.map((t) => [t.id, m.id] as const))));
  for (const m of content.milestones) {
    const upstream = ancestors(m.id);
    for (const t of m.deliverables.flatMap((d) => d.tasks)) for (const dependency of t.dependsOn) {
      const parent = taskMilestones.get(dependency)!;
      if (parent !== m.id && !upstream.has(parent)) throw new Error("Milestone dependencies must include task prerequisites");
    }
    if (m.phase === "quality") for (const p of m.platforms) {
      if (!content.milestones.some((build) => build.phase === "build" && build.platforms.includes(p) && upstream.has(build.id))) throw new Error("Quality must follow platform build work");
    }
    if (m.phase === "release") {
      const quality = content.milestones.filter((q) => q.phase === "quality" && (input.launchStrategy === "together" || q.platforms.some((p) => m.platforms.includes(p)) && q.platforms.length === 1));
      if (quality.some((q) => !upstream.has(q.id))) throw new Error("Release must follow required quality checks");
    }
  }
  if (input.launchStrategy === "staggered" && input.launchOrder.length > 1 && content.milestones.filter((m) => m.phase === "release").some((m) => m.platforms.filter((p) => p !== "backend-api").length > 1)) throw new Error("Staged launches need separate platform release milestones");
  const releaseFor = (p: Platform) => content.milestones.find((m) => m.phase === "release" && m.platforms.includes(p))!;
  if (input.launchStrategy === "staggered" && input.launchOrder.length > 1) input.launchOrder.forEach((p, index) => {
    const release = releaseFor(p); const upstream = ancestors(release.id);
    if (index && !upstream.has(releaseFor(input.launchOrder[index - 1]).id)) throw new Error("Release milestones must follow the selected launch order");
    if (input.platforms.includes("backend-api") && !upstream.has(releaseFor("backend-api").id)) throw new Error("Release the shared backend before clients");
    for (const later of input.launchOrder.slice(index + 1)) {
      if (content.milestones.some((m) => m.phase === "quality" && m.platforms.includes(later) && upstream.has(m.id))) throw new Error("An earlier release cannot wait for later client quality checks");
    }
  });
}

export function generateLocalPlan(input: ProjectInput): Plan {
  const features = resolveFeatureScopes(input); const targets = input.platforms;
  type ContentTask = PlanContent["milestones"][number]["deliverables"][number]["tasks"][number];
  type ContentMilestone = PlanContent["milestones"][number];
  let seq = 0;
  const task = (title: string, description: string, skill: Skill, lowHours: number, highHours: number, dependsOn: string[] = []): ContentTask => ({ id: `t${++seq}`, title: title.slice(0, 160), description: description.slice(0, 1800), skill, lowHours, highHours, dependsOn: [...new Set(dependsOn)] });
  const deliverable = (id: string, title: string, platforms: Platform[], tasks: ContentTask[], checks = ["The agreed workflow succeeds against a recorded revision.", "Invalid input and the main failure path produce clear feedback."]) => ({ id, title: title.slice(0, 160), platforms, tasks, checks });
  const milestone = (id: string, title: string, phase: ContentMilestone["phase"], platforms: Platform[], dependsOnMilestones: string[], deliverables: ContentMilestone["deliverables"]): ContentMilestone => ({ id, title, description: { scope: "Agree the delivery boundary and technical dependencies.", design: "Review user journeys, platform states and integration contracts.", build: "Implement, test and review each agreed feature.", quality: "Verify integrated journeys and resolve release-blocking defects.", release: "Record the delivered version, verify the release and complete handover." }[phase], phase, platforms, dependsOnMilestones: [...new Set(dependsOnMilestones)], deliverables });
  const scope = task("Confirm scope and completion criteria", "Agree required features, platform responsibilities and observable acceptance checks.", "lead", 2, 4);
  const contracts = task(input.workType === "improvement" ? "Audit existing behavior and integration contracts" : "Map technical approach and integration contracts", "Identify reusable code, API contracts, data relationships and external dependencies. Record findings before implementation.", "backend", 2, input.workType === "improvement" ? 6 : 4, [scope.id]);
  const design = task("Design workflows and platform states", `Sketch ${features.map((f) => f.name).join(", ")} across ${targets.map((p) => platformNames[p]).join(", ")}. Include loading, empty, error and access states; define API contracts where relevant.`, "design", 4, 8, [contracts.id]);
  const designReview = task("Review and approve the interaction design", "Walk through screens and API contracts with the lead and confirm acceptance criteria.", "lead", 1, 2, [design.id]);
  const milestones: ContentMilestone[] = [
    milestone("scope", "Scope and technical approach agreed", "scope", targets, [], [deliverable("scope-delivery", "Approved delivery scope", targets, [scope, contracts], ["Required features and exclusions are agreed.", "Dependencies and reusable code are identified."])]),
    milestone("design", "Design ready for development", "design", targets, ["scope"], [deliverable("design-delivery", "Reviewed workflows and integration contracts", targets, [design, designReview])]),
  ];
  const backendEnds = new Map<string, string>(); const buildIds = new Map<Platform, string>(); const buildEnds = new Map<Platform, string[]>();
  const groups: Platform[][] = [];
  if (targets.includes("backend-api")) groups.push(["backend-api"]);
  const sharedMobile = targets.includes("android") && targets.includes("ios") && input.mobileCodebase === "shared";
  for (const p of targets.filter((p) => p !== "backend-api")) {
    if (p === "ios" && sharedMobile) continue;
    groups.push(p === "android" && sharedMobile ? ["android", "ios"] : [p]);
  }
  for (const group of groups) {
    const backend = group[0] === "backend-api"; const id = `build-${group.join("-")}`;
    const label = group.length > 1 ? "Shared mobile" : platformNames[group[0]];
    const scoped = features.filter((f) => f.platforms.some((p) => group.includes(p)));
    if (!scoped.length && backend) scoped.push({ name: "Shared API foundation", platforms: ["backend-api"] });
    const deliverables = scoped.map((feature, index) => {
      const platforms = group.filter((p) => feature.platforms.includes(p));
      const implementation = task(`Implement ${feature.name.toLowerCase()}${targets.length > 1 ? ` - ${label}` : ""}`, `Build ${feature.name} for ${label}. Include validation and clear failure feedback.${backend ? " Implement shared business rules and API behavior once for all clients." : " Implement the agreed client workflow using the reviewed contracts."}`, backend ? "backend" : "frontend", 4, 8, [designReview.id]);
      const backendEnd = backendEnds.get(feature.name);
      const integration = !backend && backendEnd ? task(`Integrate ${feature.name.toLowerCase()} - ${label}`, "Connect the client to the shared API and verify authentication, errors and data handling.", "any", 2, 4, [implementation.id, backendEnd]) : null;
      const tests = task(`Test ${feature.name.toLowerCase()} - ${label}`, "Verify the normal path, invalid input and the most important failure case with meaningful automated checks.", "qa", 2, 4, [integration?.id ?? implementation.id]);
      const review = task(`Review ${feature.name.toLowerCase()} - ${label}`, "Inspect code and the versioned preview, record findings and address feedback.", "lead", 1, 2, [tests.id]);
      if (backend) backendEnds.set(feature.name, review.id);
      return deliverable(`${id}-feature-${index}`, feature.name, platforms, [implementation, ...(integration ? [integration] : []), tests, review]);
    });
    // A shared mobile codebase implements common features once; device QA remains separate.
    const ends = deliverables.map((d) => d.tasks.at(-1)!.id);
    milestones.push(milestone(id, targets.length === 1 && targets[0] === "website" ? "Working website on preview" : `${label} features ready for verification`, "build", group, ["design", ...(!backend && backendEnds.size ? ["build-backend-api"] : [])], deliverables));
    for (const p of group) { buildIds.set(p, id); buildEnds.set(p, ends); }
  }
  const qaIds = new Map<Platform, string>(); const qaEnds = new Map<Platform, string>();
  for (const p of targets) {
    const id = `quality-${p}`; const dependencies = [buildIds.get(p)!, ...(p !== "backend-api" && backendEnds.size ? ["build-backend-api"] : [])];
    const qa = task(`Verify integrated ${platformNames[p]} journeys`, `Test complete ${platformNames[p]} journeys, access boundaries and failure recovery.${p === "android" || p === "ios" ? " Verify device behavior, permissions, installation and platform-specific states." : " Verify supported layouts and environments."}${input.workType === "improvement" ? " Include regression checks for existing behavior." : ""}`, "qa", 4, 8, [...buildEnds.get(p)!, ...(p !== "backend-api" ? [...backendEnds.values()] : [])]);
    milestones.push(milestone(id, `${platformNames[p]} quality verified`, "quality", [p], dependencies, [deliverable(`${id}-delivery`, `Verified ${platformNames[p]} user journeys`, [p], [qa], ["Critical end-to-end journeys pass against a recorded revision.", "No unresolved release-blocking defects remain."])]));
    qaIds.set(p, id); qaEnds.set(p, qa.id);
  }
  const clients = targets.filter((p) => p !== "backend-api");
  let cross: ContentTask | null = null;
  if (clients.length > 1) {
    cross = task("Verify cross-platform consistency", "Check shared accounts, data consistency and the agreed journeys across selected clients against the same API revision.", "qa", 2, 4, [...qaEnds.values()]);
    milestones.push(milestone("quality-cross", "Cross-platform consistency verified", "quality", targets, [...qaIds.values()], [deliverable("quality-cross-delivery", "Verified cross-platform behavior", targets, [cross])]));
  }
  const releaseTask = (p: Platform, dependsOn: string[]) => task(`Release and verify ${platformNames[p]}`, p === "android" || p === "ios" ? "Prepare signing, store assets and submission. Record the distributed build and installation evidence; allow for external store review before confirming availability." : "Review configuration, backups and deployment steps. Record the live URL, deployed version and smoke-check evidence.", "backend", 2, 4, dependsOn);
  if (input.launchStrategy === "together" || clients.length <= 1) {
    const releaseTasks: ContentTask[] = []; let backendRelease: ContentTask | undefined;
    const gate = cross ? [cross.id] : [...qaEnds.values()];
    if (targets.includes("backend-api")) { backendRelease = releaseTask("backend-api", gate); releaseTasks.push(backendRelease); }
    for (const p of clients) releaseTasks.push(releaseTask(p, [...gate, ...(backendRelease ? [backendRelease.id] : [])]));
    const handover = task("Complete setup notes and handover", "Document setup, ownership, maintenance and known limitations. Coordinate availability of every selected platform before confirming completion.", "lead", 1, 2, releaseTasks.map((t) => t.id));
    milestones.push(milestone("launch", "Release and handover verified", "release", targets, cross ? ["quality-cross"] : [...qaIds.values()], [deliverable("launch-delivery", "Verified release and handover", targets, [...releaseTasks, handover], ["Every selected platform has a recorded delivered version and working access link.", "Release smoke checks pass and handover notes are accessible."])]));
  } else {
    let backendRelease: ContentTask | undefined;
    if (targets.includes("backend-api")) {
      backendRelease = releaseTask("backend-api", [qaEnds.get("backend-api")!]);
      milestones.push(milestone("launch-backend-api", "Backend / API release verified", "release", ["backend-api"], [qaIds.get("backend-api")!], [deliverable("launch-backend-delivery", "Shared API available for client releases", ["backend-api"], [backendRelease])]));
    }
    let previousRelease: ContentTask | undefined; let previousMilestone: string | undefined;
    input.launchOrder.forEach((p, index) => {
      const final = index === input.launchOrder.length - 1; const id = `launch-${p}`;
      const release = releaseTask(p, [qaEnds.get(p)!, ...(backendRelease ? [backendRelease.id] : []), ...(previousRelease ? [previousRelease.id] : []), ...(final && cross ? [cross.id] : [])]);
      const handover = task(`Complete ${platformNames[p]} handover`, "Record operating notes, ownership and remaining staged releases. Confirm this platform is available to its intended users.", "lead", 1, 2, [release.id]);
      milestones.push(milestone(id, `${platformNames[p]} release verified`, "release", [p], [qaIds.get(p)!, ...(backendRelease ? ["launch-backend-api"] : []), ...(previousMilestone ? [previousMilestone] : []), ...(final && cross ? ["quality-cross"] : [])], [deliverable(`${id}-delivery`, `Verified ${platformNames[p]} release and handover`, [p], [release, handover], ["The delivered platform version and access link are recorded.", "Platform smoke checks pass and handover notes are accessible."])]));
      previousRelease = handover; previousMilestone = id;
    });
  }
  const content = contentSchema.parse({
    summary: `Deliver ${input.title} across ${targets.map((p) => platformNames[p]).join(", ")} with ${features.length} scoped feature${features.length === 1 ? "" : "s"}, platform verification and ${input.launchStrategy === "staggered" ? "staged releases" : "a coordinated release"}. Review this rules-based starting plan and its effort ranges.`,
    assumptions: [
      { text: "Confirm that the proposed feature mapping and acceptance checks cover the intended first release.", blocking: true },
      { text: "Effort ranges are initial planning assumptions, not repository measurements. Review estimates before approval.", blocking: true },
      { text: "External service access, content and design inputs will be available when dependent work begins.", blocking: false },
      ...(targets.some((p) => p === "android" || p === "ios") ? [{ text: "Confirm mobile code sharing, developer accounts, signing and distribution. App store review time is external and is not included in the task forecast.", blocking: true }] : []),
    ], milestones,
  });
  validatePlatformPlan(content, input);
  return hydratePlan(content, "local");
}

export function effort(plan: Plan) {
  return allTasks(plan).reduce((sum, task) => ({ low: sum.low + task.lowHours, high: sum.high + task.highHours }), { low: 0, high: 0 });
}
