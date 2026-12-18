import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { allDeliverables, allTasks, deliveryConfiguration, milestoneDependencies, projectInput, platformIds, type Member, type Project, type Task } from "../src/lib/model";
import { generateLocalPlan, hydratePlan, validateGraph, validatePlatformPlan } from "../src/lib/planning";
import { schedulePlan } from "../src/lib/scheduler";
import { applyAction, repositoryUrl } from "../src/lib/workflow";
import { WorkspaceStore } from "../src/lib/store";
import { readMutation } from "../src/lib/http";

const input = projectInput.parse({ title: "Company website", brief: "Build a company website with a contact form, a content editor and responsive service pages.", kind: "website", features: ["Contact form", "Content editor"], startDate: "2030-01-07", targetDate: "", holidays: [], repositoryUrl: "", provider: "local" });
const members: Member[] = [{ id: "lead", name: "Lead", role: "Lead", hoursPerWeek: 40 }, { id: "dev", name: "Developer", role: "Full-stack", hoursPerWeek: 24 }];
function projectFixture(): Project {
  return { id: "project-1", title: input.title, brief: input.brief, kind: input.kind, status: "draft", startDate: input.startDate, targetDate: "", holidays: [], plan: generateLocalPlan(input), repository: null, version: 1, createdAt: "2030-01-01T00:00:00Z", updatedAt: "2030-01-01T00:00:00Z" };
}

test("the planner includes the requested features, testing, review and valid dependencies", () => {
  const plan = generateLocalPlan(input);
  assert.equal(plan.milestones.length, 5);
  const featureNames = plan.milestones[2].deliverables.map((d) => d.title);
  assert.deepEqual(featureNames, input.features);
  assert.ok(allTasks(plan).some((t) => t.skill === "qa"));
  assert.ok(allDeliverables(plan).every((d) => d.checks.length > 0 && d.tasks.length > 0));
  assert.equal(plan.generatedBy, "local"); assert.equal(plan.forecastDate, null);
  assert.doesNotThrow(() => validateGraph(plan));
});

test("cycles, unknown references and inverted estimates are rejected", () => {
  const plan = generateLocalPlan(input); const tasks = allTasks(plan);
  tasks[0].dependsOn = [tasks[1].id];
  assert.throws(() => validateGraph(plan), /cycle/);
  tasks[0].dependsOn = ["missing"];
  assert.throws(() => validateGraph(plan), /Unknown task/);
  tasks[0].dependsOn = []; tasks[0].lowHours = 40; tasks[0].highHours = 4;
  assert.throws(() => validateGraph(plan), /high estimate/);
});

test("short feature names still produce a valid reviewable plan", () => {
  const plan = generateLocalPlan({ ...input, features: ["UI"] });
  assert.equal(plan.milestones[2].deliverables[0].title, "UI");
  assert.doesNotThrow(() => validateGraph(plan));
});

test("missing capacity leaves a draft undated, and scheduling does not mutate its input", () => {
  const source = generateLocalPlan(input); const result = schedulePlan(source, [], input.startDate);
  assert.equal(result.forecastDate, null); assert.match(result.scheduleWarnings[0], /availability/);
  const scheduled = schedulePlan(source, members, input.startDate);
  assert.ok(scheduled.forecastDate); assert.equal(source.forecastDate, null);
  assert.ok(allTasks(source).every((task) => task.allocations.length === 0));
});

test("scheduling respects holidays, dependencies and each person's shared daily capacity", () => {
  const plan = generateLocalPlan(input); const holiday = "2030-01-08";
  const reservations = [{ memberId: "lead", date: "2030-01-07", hours: 8 }];
  const result = schedulePlan(plan, members, input.startDate, [holiday], reservations);
  assert.ok(result.forecastDate);
  const tasks = allTasks(result); const byId = new Map(tasks.map((t) => [t.id, t]));
  const totals = new Map<string, number>([["lead:2030-01-07", 8]]);
  for (const task of tasks) {
    for (const dependency of task.dependsOn) assert.ok(task.startDate! > byId.get(dependency)!.dueDate!);
    const hours = task.allocations.reduce((sum, a) => sum + a.hours, 0);
    assert.ok(hours >= task.highHours * 1.15 - 0.01);
    for (const a of task.allocations) {
      assert.notEqual(a.date, holiday);
      const day = new Date(a.date).getUTCDay(); assert.ok(day > 0 && day < 6);
      const key = `${a.memberId}:${a.date}`; totals.set(key, (totals.get(key) || 0) + a.hours);
      assert.ok(totals.get(key)! <= members.find((m) => m.id === a.memberId)!.hoursPerWeek / 5 + 0.01);
    }
  }
  assert.notEqual(tasks[0].startDate, "2030-01-07");
});

test("a second plan shares reserved capacity instead of double-booking approved work", () => {
  const first = schedulePlan(generateLocalPlan(input), members, input.startDate);
  const reserved = allTasks(first).flatMap((t) => t.allocations);
  const second = schedulePlan(generateLocalPlan(input), members, input.startDate, [], reserved);
  const ledger = new Map<string, number>();
  for (const a of [...reserved, ...allTasks(second).flatMap((t) => t.allocations)]) {
    const key = `${a.memberId}:${a.date}`; ledger.set(key, (ledger.get(key) ?? 0) + a.hours);
    assert.ok(ledger.get(key)! <= members.find((m) => m.id === a.memberId)!.hoursPerWeek / 5 + 0.01);
  }
  assert.ok(second.forecastDate! >= first.forecastDate!);
});

test("approval requires reviewed assumptions and feasible assignments; target risk stays explicit", () => {
  const p = projectFixture();
  assert.throws(() => applyAction(p, { action: "approve", version: 1, acknowledgeRisk: false }, members, []), /assumptions/);
  p.plan.assumptions.forEach((a) => { a.resolved = true; }); p.targetDate = "2030-01-08";
  assert.throws(() => applyAction(p, { action: "approve", version: 1, acknowledgeRisk: false }, members, []), /misses the target/);
  const approved = applyAction(p, { action: "approve", version: 1, acknowledgeRisk: true }, members, []).project;
  assert.equal(approved.status, "active"); assert.ok(approved.plan.forecastDate);
  assert.equal(p.status, "draft");
});

test("work transitions require approval and completed dependencies", () => {
  const p = projectFixture(); const tasks = allTasks(p.plan);
  const action = { action: "task" as const, version: 1, taskId: tasks[1].id, status: "in_progress" as const, evidenceUrl: "", notes: "", blocker: "" };
  assert.throws(() => applyAction(p, action, members, []), /Approve/);
  p.status = "active";
  assert.throws(() => applyAction(p, action, members, []), /dependencies/);
  assert.throws(() => applyAction(p, { ...action, taskId: tasks[0].id, status: "done" }, members, []), /in order/);
});

test("deliverable acceptance requires every task, every check and versioned evidence", () => {
  const p = projectFixture(); p.status = "active"; const d = p.plan.milestones[0].deliverables[0];
  const action = { action: "review" as const, version: 1, deliverableId: d.id, decision: "accept" as const, checks: d.checks.map((c) => c.id), evidenceUrl: "https://example.com/spec", revision: "r1", notes: "Reviewed the agreed criteria" };
  assert.throws(() => applyAction(p, action, members, []), /tasks must be accepted/);
  d.tasks.forEach((t) => { t.status = "done"; });
  assert.throws(() => applyAction(p, { ...action, checks: [] }, members, []), /every check/);
  assert.throws(() => applyAction(p, { ...action, revision: "" }, members, []), /version/);
  const accepted = applyAction(p, action, members, []).project;
  assert.ok(accepted.plan.milestones[0].deliverables[0].acceptedAt);
  const signed = applyAction(accepted, { action: "signOff", version: 1, milestoneId: p.plan.milestones[0].id }, members, []).project;
  assert.ok(signed.plan.milestones[0].signedOffAt);
  const firstTask = allTasks(signed.plan)[0];
  const reopened = applyAction(signed, { action: "task", version: 1, taskId: firstTask.id, status: "in_progress", evidenceUrl: "", notes: "", reviewNotes: "Scope changed after review", blocker: "" }, members, []).project;
  assert.equal(reopened.plan.milestones[0].signedOffAt, null);
  assert.equal(reopened.plan.milestones[0].deliverables[0].acceptedAt, null);
});

test("SQLite survives reopen and stale updates leave saved data unchanged", () => {
  const prefix = path.join(path.resolve(tmpdir()), "dev-hub-test-"); const dir = mkdtempSync(prefix);
  assert.ok(path.resolve(dir).startsWith(prefix)); const database = path.join(dir, "workspace.sqlite"); let store = new WorkspaceStore(database);
  try {
    assert.equal(store.projects().length, 0); members.forEach(({ id: _, ...member }) => store.saveMember(member));
    const project = store.createProject(input, generateLocalPlan(input));
    store.close(); store = new WorkspaceStore(database); assert.equal(store.project(project.id).title, input.title);
    const changed = store.act(project.id, { action: "resolveAssumption", version: project.version, index: 0, resolved: true });
    assert.equal(changed.version, 2);
    assert.throws(() => store.act(project.id, { action: "resolveAssumption", version: 1, index: 1, resolved: true }), /changed/);
    const saved = store.project(project.id); assert.equal(saved.version, 2); assert.equal(saved.plan.assumptions[1].resolved, false);
    assert.equal(store.activity(project.id).length, 2); assert.equal(store.exportData().projects.length, 1);
    assert.equal(Object.getPrototypeOf(store.members()[0]), Object.prototype);
    assert.equal(Object.getPrototypeOf(store.activity(project.id)[0]), Object.prototype, "Activity records must be plain objects for React Server Component serialization");
  } finally { store.close(); assert.ok(path.resolve(dir).startsWith(prefix)); rmSync(dir, { recursive: true }); }
});

test("repository URLs cannot target arbitrary hosts or endpoints", () => {
  assert.equal(repositoryUrl("https://github.com/example/repo.git"), "https://github.com/example/repo");
  for (const url of ["http://127.0.0.1/internal", "https://github.com.evil.test/o/r", "https://github.com/o/r/pulls", "https://user:pass@github.com/o/r"]) assert.throws(() => repositoryUrl(url));
});

test("re-reviewing a new evidence version completes the milestone again on its own", () => {
  const p = projectFixture(); p.status = "active"; const milestone = p.plan.milestones[0]; const d = milestone.deliverables[0];
  d.tasks.forEach((t) => { t.status = "done"; }); d.checks.forEach((c) => { c.passed = true; });
  d.acceptedAt = "2030-01-01T00:00:00Z"; d.evidenceUrl = "https://example.com/spec"; d.evidenceRevision = "r1"; milestone.signedOffAt = d.acceptedAt;
  const result = applyAction(p, { action: "review", version: 1, deliverableId: d.id, decision: "accept", checks: d.checks.map((c) => c.id), evidenceUrl: d.evidenceUrl, revision: "r2", notes: "Rechecked the changed version" }, members, []).project;
  assert.ok(result.plan.milestones[0].deliverables[0].acceptedAt);
  assert.ok(result.plan.milestones[0].signedOffAt); assert.notEqual(result.plan.milestones[0].signedOffAt, "2030-01-01T00:00:00Z");
});

test("draft criteria are editable and duplicate checks cannot be committed", () => {
  const p = projectFixture(); const d = p.plan.milestones[0].deliverables[0];
  const result = applyAction(p, { action: "editDeliverable", version: 1, deliverableId: d.id, title: "Agreed first release", checks: ["The lead agrees the required scope."] }, members, []).project;
  assert.equal(result.plan.milestones[0].deliverables[0].checks.length, 1);
  assert.throws(() => applyAction(p, { action: "editDeliverable", version: 1, deliverableId: d.id, title: d.title, checks: ["The same behavior passes.", "The same behavior passes."] }, members, []), /distinct/);
});

test("mutations reject cross-origin requests and oversized bodies", async () => {
  const request = (origin: string, body: string) => new Request("http://127.0.0.1:3100/api/projects", { method: "POST", headers: { host: "127.0.0.1:3100", origin, "content-type": "application/json" }, body });
  await assert.rejects(() => readMutation(request("https://attacker.example", "{}")), /same-origin/);
  await assert.rejects(() => readMutation(request("http://127.0.0.1:3100", JSON.stringify({ text: "a".repeat(100_000) }))), /96 KB/);
  assert.deepEqual(await readMutation(request("http://127.0.0.1:3100", '{"ok":true}')), { ok: true });
});

const multiInput = projectInput.parse({ ...input, platforms: ["website", "android", "ios", "backend-api"], featureScopes: [{ name: "Customer sign-in", platforms: ["website", "android", "ios", "backend-api"] }, { name: "Public pages", platforms: ["website"] }], launchStrategy: "staggered", launchOrder: ["website", "android", "ios"], mobileCodebase: "shared" });
function ancestors(plan: Project["plan"], id: string) {
  const result = new Set<string>();
  function visit(key: string) { const m = plan.milestones.find((m) => m.id === key)!; for (const parent of milestoneDependencies(plan, m)) if (!result.has(parent.id)) { result.add(parent.id); visit(parent.id); } }
  visit(id); return result;
}

test("multi-platform scope builds shared API and mobile features once with separate device QA", () => {
  const plan = generateLocalPlan(multiInput);
  const builds = plan.milestones.filter((m) => m.phase === "build");
  assert.equal(builds.filter((m) => m.platforms?.includes("backend-api")).length, 1);
  const mobile = builds.find((m) => m.platforms?.includes("android"))!;
  assert.deepEqual(mobile.platforms, ["android", "ios"]);
  assert.deepEqual(mobile.deliverables.map((d) => d.title), ["Customer sign-in"]);
  assert.ok(plan.milestones.some((m) => m.phase === "quality" && m.platforms?.join() === "android"));
  assert.ok(plan.milestones.some((m) => m.phase === "quality" && m.platforms?.join() === "ios"));
  const backendTaskIds = builds.find((m) => m.platforms?.includes("backend-api"))!.deliverables.flatMap((d) => d.tasks).map((t) => t.id);
  assert.ok(mobile.deliverables.flatMap((d) => d.tasks).some((t) => t.dependsOn.some((id) => backendTaskIds.includes(id))));
  assert.doesNotThrow(() => validateGraph(plan));
});

test("staged website release waits for API and website QA without waiting for mobile QA", () => {
  const plan = generateLocalPlan(multiInput);
  const releases = plan.milestones.filter((m) => m.phase === "release");
  const web = releases.find((m) => m.platforms?.join() === "website")!; const upstream = ancestors(plan, web.id);
  assert.ok(upstream.has(releases.find((m) => m.platforms?.join() === "backend-api")!.id));
  assert.ok(plan.milestones.filter((m) => m.phase === "quality" && m.platforms?.join() === "website").every((m) => upstream.has(m.id)));
  assert.ok(plan.milestones.filter((m) => m.phase === "quality" && m.platforms?.some((p) => p === "android" || p === "ios")).every((m) => !upstream.has(m.id)));
  const android = releases.find((m) => m.platforms?.join() === "android")!;
  assert.ok(ancestors(plan, android.id).has(web.id));
  const ios = releases.find((m) => m.platforms?.join() === "ios")!;
  assert.ok(ancestors(plan, ios.id).has(android.id));
});

test("joint release follows every platform QA; separate native builds add distinct implementation work", () => {
  const shared = generateLocalPlan({ ...multiInput, launchStrategy: "together" });
  const release = shared.milestones.find((m) => m.phase === "release")!;
  assert.equal(shared.milestones.filter((m) => m.phase === "release").length, 1);
  assert.ok(shared.milestones.filter((m) => m.phase === "quality").every((m) => ancestors(shared, release.id).has(m.id)));
  const separate = generateLocalPlan({ ...multiInput, mobileCodebase: "separate" });
  assert.ok(separate.milestones.some((m) => m.phase === "build" && m.platforms?.join() === "ios"));
  assert.ok(allTasks(separate).length > allTasks(generateLocalPlan(multiInput)).length);
});

test("invalid feature mapping and release order are rejected at the input boundary", () => {
  for (const change of [
    { platforms: [] }, { platforms: ["website", "website"] },
    { featureScopes: [{ name: "Sign-in", platforms: [] }] },
    { featureScopes: [{ name: "Sign-in", platforms: ["web-app"] }] },
    { featureScopes: [{ name: "Only website", platforms: ["website"] }] },
    { launchOrder: ["website", "website", "ios"] },
    { launchOrder: ["android"] },
    { featureScopes: [...multiInput.featureScopes, multiInput.featureScopes[0]] },
  ]) assert.equal(projectInput.safeParse({ ...multiInput, ...change }).success, false, JSON.stringify(change));
});

test("widest supported scope and backend-only improvement produce valid schedulable plans", () => {
  const wide = projectInput.parse({ ...input, platforms: platformIds, features: Array.from({ length: 12 }, (_, i) => `Feature ${i + 1} ${"x".repeat(140)}`), featureScopes: [], mobileCodebase: "separate", launchStrategy: "staggered", launchOrder: ["website", "web-app", "android", "ios"] });
  const plan = generateLocalPlan(wide); assert.ok(allTasks(plan).length > 160); assert.ok(allTasks(plan).length <= 320);
  const scheduled = schedulePlan(plan, members, input.startDate); assert.ok(scheduled.forecastDate);
  const backend = generateLocalPlan(projectInput.parse({ ...input, platforms: ["backend-api"], workType: "improvement", launchOrder: ["backend-api"] }));
  assert.equal(backend.milestones.length, 5); assert.match(allTasks(backend)[1].title, /Audit existing/);
});

test("milestone graph rejects cycles and missing references independently of task graph", () => {
  const plan = generateLocalPlan(multiInput); plan.milestones[0].dependsOnMilestones = [plan.milestones[1].id];
  assert.throws(() => validateGraph(plan), /Milestone.*cycle/);
  plan.milestones[0].dependsOnMilestones = ["missing-milestone"];
  assert.throws(() => validateGraph(plan), /Unknown milestone/);
});

test("sign-off and invalidation follow platform dependencies instead of display order", () => {
  const p = { ...projectFixture(), ...multiInput, id: "multi", status: "active" as const, plan: generateLocalPlan(multiInput) };
  for (const m of p.plan.milestones) { m.signedOffAt = "2030-01-01T00:00:00Z"; for (const d of m.deliverables) { d.acceptedAt = m.signedOffAt; d.evidenceUrl = "https://example.com/evidence"; d.evidenceRevision = "r1"; d.tasks.forEach((t) => { t.status = "done"; }); } }
  const mobileQa = p.plan.milestones.find((m) => m.phase === "quality" && m.platforms?.join() === "ios")!;
  mobileQa.signedOffAt = null;
  const webRelease = p.plan.milestones.find((m) => m.phase === "release" && m.platforms?.join() === "website")!;
  webRelease.signedOffAt = null;
  const signed = applyAction(p, { action: "signOff", version: 1, milestoneId: webRelease.id }, members, []).project;
  assert.ok(signed.plan.milestones.find((m) => m.id === webRelease.id)!.signedOffAt);
  const d = mobileQa.deliverables[0];
  const changed = applyAction(signed, { action: "review", version: 1, deliverableId: d.id, decision: "changes", checks: [], evidenceUrl: "", revision: "", notes: "The device build crashes on launch" }, members, []).project;
  assert.ok(changed.plan.milestones.find((m) => m.id === webRelease.id)!.signedOffAt);
  assert.equal(changed.plan.milestones.find((m) => m.id === mobileQa.id)!.signedOffAt, null);
  assert.equal(changed.plan.milestones.find((m) => m.phase === "release" && m.platforms?.join() === "ios")!.signedOffAt, null);
  const blocked = structuredClone(p); blocked.plan.milestones.find((m) => m.phase === "release" && m.platforms?.join() === "backend-api")!.signedOffAt = null;
  assert.throws(() => applyAction(blocked, { action: "signOff", version: 1, milestoneId: webRelease.id }, members, []), /dependency milestones/);
});

test("old records remain readable with sequential gates and new configuration survives persistence", () => {
  const old = projectFixture(); old.status = "active";
  old.plan.milestones.forEach((m) => { delete m.dependsOnMilestones; delete m.phase; delete m.platforms; });
  assert.deepEqual(deliveryConfiguration(old).platforms, ["website"]);
  const second = old.plan.milestones[1]; second.deliverables.forEach((d) => { d.acceptedAt = "2030-01-01T00:00:00Z"; });
  assert.throws(() => applyAction(old, { action: "signOff", version: 1, milestoneId: second.id }, members, []), /dependency milestones/);
  const store = new WorkspaceStore(":memory:");
  try { const saved = store.createProject(multiInput, generateLocalPlan(multiInput)); assert.deepEqual(store.project(saved.id).featureScopes, multiInput.featureScopes); assert.equal(store.project(saved.id).launchStrategy, "staggered"); assert.deepEqual(store.project(saved.id).platforms, multiInput.platforms); } finally { store.close(); }
});

test("structured provider validation rejects dropped features and unsafe release gates", () => {
  const plan = generateLocalPlan(multiInput);
  const content = { summary: plan.summary, assumptions: plan.assumptions.map(({ text, blocking }) => ({ text, blocking })), milestones: plan.milestones.map((m) => ({ ...m, phase: m.phase!, platforms: m.platforms!, dependsOnMilestones: m.dependsOnMilestones!, deliverables: m.deliverables.map((d) => ({ ...d, platforms: d.platforms!, checks: d.checks.map((c) => c.text) })) })) };
  assert.doesNotThrow(() => validatePlatformPlan(content, multiInput));
  const missing = structuredClone(content); missing.milestones.find((m) => m.phase === "build" && m.platforms.includes("website"))!.deliverables[0].title = "Unrequested feature";
  assert.throws(() => validatePlatformPlan(missing, multiInput), /exactly once/);
  const unsafe = structuredClone(content); unsafe.milestones.find((m) => m.phase === "release" && m.platforms.join() === "website")!.dependsOnMilestones = [];
  assert.throws(() => validatePlatformPlan(unsafe, multiInput), /prerequisites|quality/);
  const hydrated = hydratePlan(content, "openai"); assert.doesNotThrow(() => validateGraph(hydrated));
});
