import test from "node:test";
import assert from "node:assert/strict";
import { allDeliverables, allTasks, projectInput, type Project } from "../src/lib/model";
import { generateLocalPlan } from "../src/lib/planning";
import { WorkspaceStore } from "../src/lib/store";
import { exportRevisionPlan } from "../src/lib/plan-revisions";
import { PlanProblems, validatePlanDocument } from "../src/lib/plan-import";
import { PLANNER_SOURCE } from "../src/lib/plan-from-project";
import { restoreBusinessRecords, validateWorkspaceBackup, workspaceFingerprint } from "../src/lib/workspace-backup";
import example from "../src/lib/plan-example.json";
import { AccountStore } from "../src/lib/accounts";
import { callTool, describeError } from "../src/lib/agent-tools";

const plannerInput = (overrides: Record<string, unknown> = {}) => projectInput.parse({ title: "Clinic booking website", brief: "Patients book appointments online, get reminders, and staff manage the day's schedule.", kind: "website", platforms: ["website", "web-app"], features: [], featureScopes: [{ name: "Online booking", platforms: ["website", "web-app"] }, { name: "Staff dashboard", platforms: ["web-app"] }], startDate: "2030-01-07", targetDate: "", holidays: [], repositoryUrl: "", provider: "local", ...overrides });
function plannerProject(store: WorkspaceStore, overrides: Record<string, unknown> = {}) { const input = plannerInput(overrides); return store.createProject(input, generateLocalPlan(input)); }
function approve(store: WorkspaceStore, p: Project) {
  for (let index = 0; index < p.plan.assumptions.length; index++) p = store.act(p.id, { action: "resolveAssumption", version: p.version, index, resolved: true });
  return store.act(p.id, { action: "approve", version: p.version, acknowledgeRisk: false });
}
const withMembers = () => { const store = new WorkspaceStore(":memory:"); store.saveMember({ name: "Akmal", role: "Lead", hoursPerWeek: 31 }); store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 31 }); return store; };

test("a planner-made project is stored in the plan format and can be revised once approved", () => {
  const store = withMembers();
  try {
    const draft = plannerProject(store);
    assert.ok(draft.importedPlan, "the plan is stored in the portable format");
    assert.equal(draft.importedPlan!.fileName, PLANNER_SOURCE);
    assert.equal(draft.plan.generatedBy, "local", "it is still shown as a planner plan");
    assert.doesNotThrow(() => validatePlanDocument(draft.importedPlan!.document));
    assert.ok(allTasks(draft.plan).every((t) => t.externalId), "every task carries its plan id");
    const names = draft.importedPlan!.document.features.map((f) => f.name);
    assert.ok(names.includes("Online booking") && names.includes("Staff dashboard"), names.join(", "));

    const active = approve(store, draft);
    const document = exportRevisionPlan(active);
    document.plan.milestones.find((m) => m.phase === "build")!.deliverables[0].tasks.push({ id: "extra-1", title: "Add SMS opt-out", description: "Let patients stop SMS reminders.", skill: "backend", lowHours: 2, highHours: 3, dependsOn: [] });
    const proposal = store.proposeRevision(active.id, active.version, document, "change.json");
    const applied = store.applyRevision(active.id, store.project(active.id).version, { proposalId: proposal.id, confirmScope: true, acknowledgeRisk: false });
    assert.ok(allTasks(applied.plan).some((t) => t.title === "Add SMS opt-out"));
    assert.equal(allTasks(applied.plan).filter((t) => t.status === "done").length, 0);
    assert.deepEqual(applied.featureScopes, draft.featureScopes, "a revision keeps the planned features and their platform order");
    assert.equal(applied.plan.generatedBy, "local", "a revision keeps the plan's source");
  } finally { store.close(); }
});

test("a suggestion is added to a planner draft, and older planner projects convert when first revised", () => {
  const store = withMembers();
  try {
    const draft = plannerProject(store);
    const s = store.suggestTask(draft.id, { title: "Write the privacy page", why: "The booking form collects personal data." }, { name: "Ravi", memberId: null });
    const deliverable = allDeliverables(draft.plan)[0];
    const { suggestion, project } = store.decideSuggestion(draft.id, s.id, { decision: "accept", version: draft.version, deliverableId: deliverable.id, title: "Write the privacy page", description: "Explain what the form collects.", skill: "any", lowHours: 1, highHours: 2 }, "Akmal");
    assert.match(suggestion.decisionNote, /Added to the draft plan as DEV-/);
    assert.ok(allTasks(project.plan).some((t) => t.title === "Write the privacy page"));

    // A project saved before this change: no stored plan document and no plan ids.
    const legacy = plannerProject(store, { title: "Older planner project" });
    const stripped = structuredClone(legacy) as Project; delete stripped.importedPlan;
    stripped.plan.milestones.forEach((m) => { delete m.externalId; m.deliverables.forEach((d) => { delete d.externalId; d.tasks.forEach((t) => { delete t.externalId; }); }); });
    store.db.prepare("UPDATE projects SET document=? WHERE id=?").run(JSON.stringify(stripped), legacy.id);
    const old = store.project(legacy.id); assert.equal(old.importedPlan, undefined);
    const document = exportRevisionPlan(old);
    document.plan.summary = "Revised after conversion to the portable plan format.";
    const revised = store.applyRevision(old.id, old.version, { document, fileName: "revision.json", confirmScope: true, acknowledgeRisk: false });
    assert.ok(revised.importedPlan, "the converted plan is kept");
    assert.equal(revised.plan.summary, "Revised after conversion to the portable plan format.");
    assert.equal(allTasks(revised.plan).length, allTasks(old.plan).length);
  } finally { store.close(); }
});

test("archiving hides a project, frees its hours, blocks changes and survives a backup; restore brings it back", () => {
  const store = withMembers();
  try {
    const active = approve(store, plannerProject(store));
    const booked = (projects: Project[]) => projects.flatMap((p) => allTasks(p.plan).flatMap((t) => t.allocations)).length;
    assert.ok(booked(store.projects()) > 0);
    const archived = store.archiveProject(active.id, active.version, "Akmal");
    assert.ok(archived.archivedAt);
    assert.equal(store.projects().length, 0, "hidden from lists");
    assert.equal(booked(store.projects()), 0, "its hours no longer count");
    assert.equal(store.archivedProjects().length, 1);
    const task = allTasks(archived.plan)[0];
    assert.throws(() => store.act(active.id, { action: "task", version: archived.version, taskId: task.id, status: "in_progress", evidenceUrl: "", notes: "", blocker: "" }), /archived/);
    assert.throws(() => store.suggestTask(active.id, { title: "Anything at all", why: "Should be refused here." }, { name: "Ravi", memberId: null }), /archived/);
    assert.throws(() => store.saveProjectNotes(active.id, "Notes while archived", 0, "Akmal"), /archived/);
    const lead = new AccountStore(store).provision({ githubId: 1, login: "akmal", memberId: store.members()[0].id, role: "lead", projectIds: [] });
    const caller = { viewer: lead, name: "Akmal", keyLabel: "Claude", origin: "https://hub.test" };
    assert.deepEqual((callTool(store, caller, "list_projects", {}) as unknown[]).length, 0, "agents do not list archived projects");
    assert.throws(() => callTool(store, caller, "get_project", { projectId: active.id }), (e: unknown) => /archived/.test(describeError(e).message));
    assert.throws(() => store.proposeRevision(active.id, archived.version, exportRevisionPlan(archived), "late.json"), /archived/);

    const data = JSON.parse(JSON.stringify(store.exportData()));
    assert.equal(data.projects.length, 1, "backups include archived projects");
    validateWorkspaceBackup(data);
    restoreBusinessRecords(store, data, workspaceFingerprint(store.exportData()));
    const back = store.project(active.id); assert.ok(back.archivedAt);
    const restored = store.restoreProject(active.id, back.version, "Akmal");
    assert.equal(restored.archivedAt, null); assert.equal(store.projects().length, 1);
    assert.ok(booked(store.projects()) > 0, "its booked hours return");
    assert.match(store.activity(active.id)[0].message, /restored from the archive/);
  } finally { store.close(); }
});

test("only drafts can be deleted, never with bugs, and deleting removes their records", () => {
  const store = withMembers();
  try {
    const active = approve(store, plannerProject(store));
    assert.throws(() => store.deleteDraft(active.id, active.version), /Archive approved projects/);
    const draft = plannerProject(store, { title: "A draft to throw away" });
    store.saveProjectNotes(draft.id, "Some notes", 0, "Akmal");
    store.suggestTask(draft.id, { title: "An idea for later", why: "Found while reading the plan." }, { name: "Ravi", memberId: null });
    const withBug = plannerProject(store, { title: "A draft with a bug" });
    store.reportBug({ projectId: withBug.id, title: "Button does nothing", severity: "low", environment: "staging", platform: null, steps: "Click the button.", expected: "It works", actual: "Nothing", pageUrl: "", screenshotUrl: "", taskId: null, assigneeId: null }, { role: "lead", memberId: null, name: "Akmal" });
    assert.throws(() => store.deleteDraft(withBug.id, store.project(withBug.id).version), /Archive it instead/);
    assert.throws(() => store.deleteDraft(draft.id, draft.version - 1 + 5), /changed/);
    store.deleteDraft(draft.id, store.project(draft.id).version);
    assert.throws(() => store.project(draft.id), /not found/);
    for (const table of ["activity", "project_notes", "task_suggestions", "plan_revisions"]) assert.equal(Number((store.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE project_id=?`).get(draft.id) as { n: number }).n), 0, table);
  } finally { store.close(); }
});

test("a rejected plan lists every problem in plain words, and the same file twice opens the existing project", () => {
  const broken = structuredClone(example) as Record<string, any>;
  delete broken.plan.milestones[1].deliverables[0].tasks[0].lowHours; broken.plan.milestones[0].deliverables[0].tasks[0].title = "x";
  assert.throws(() => validatePlanDocument(broken), (e: unknown) => {
    assert.ok(e instanceof PlanProblems); assert.equal(e.problems.length, 2);
    assert.match(e.message, /^This plan has 2 problems:/);
    assert.ok(e.problems.some((p) => /^Milestone 2 ".+" › deliverable 1 ".+" › task 1 ".+": lowHours is missing \(it must be a number\)$/.test(p)), e.problems.join("\n"));
    return true;
  });
  const semantic = structuredClone(example) as Record<string, any>;
  semantic.project.startDate = "2030-02-01"; semantic.project.targetDate = "2030-01-01"; semantic.plan.milestones[0].deliverables[0].featureIds.push("ghost");
  assert.throws(() => validatePlanDocument(semantic), (e: unknown) => { assert.ok(e instanceof PlanProblems); assert.equal(e.problems.length, 2); return true; });

  const store = new WorkspaceStore(":memory:");
  try {
    const first = store.importPlanResult(example, "plan.json"); assert.equal(first.existing, false);
    const again = store.importPlanResult(example, "plan-again.json"); assert.equal(again.existing, true); assert.equal(again.project.id, first.project.id);
  } finally { store.close(); }
});
