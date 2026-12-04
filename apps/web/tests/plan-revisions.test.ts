import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import example from "../src/lib/plan-example.json";
import { allTasks, type Project } from "../src/lib/model";
import { WorkspaceStore } from "../src/lib/store";
import { currentPlanDocument, exportProgress, exportRevisionPlan, prepareRevision } from "../src/lib/plan-revisions";
import { validatePlanDocument } from "../src/lib/plan-import";
import type { PlanDocument } from "../src/lib/plan-document";

function setup() {
  const store = new WorkspaceStore(":memory:");
  store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 40 });
  const dev = store.saveMember({ name: "Developer", role: "Full-stack", hoursPerWeek: 32 });
  const doc = validatePlanDocument(example); doc.project.startDate = "2030-01-07";
  let project = store.importPlan(doc, "initial.json"); const t = allTasks(project.plan)[0];
  project = store.act(project.id, { action: "editTask", version: project.version, taskId: t.id, title: t.title, lowHours: t.lowHours, highHours: t.highHours, ownerId: dev.id });
  return { store, project };
}
function activate(store: WorkspaceStore, source: Project) {
  let project = source;
  for (let index = 0; index < project.plan.assumptions.length; index++) project = store.act(project.id, { action: "resolveAssumption", version: project.version, index, resolved: true });
  return store.act(project.id, { action: "approve", version: project.version, acknowledgeRisk: false });
}
function completeBuild(store: WorkspaceStore, source: Project) {
  let project = source; const d = project.plan.milestones[0].deliverables[0];
  for (const task of d.tasks) for (const status of ["in_progress", "in_review", "done"] as const) project = store.act(project.id, { action: "task", version: project.version, taskId: task.id, status, evidenceUrl: "https://example.com/preview", notes: "Reviewed recorded behavior and test evidence", ...(status === "done" ? { reviewNotes: "Checked the recorded behavior" } : {}), blocker: "" });
  project = store.act(project.id, { action: "review", version: project.version, deliverableId: d.id, decision: "accept", checks: d.checks.map((c) => c.id), evidenceUrl: "https://example.com/preview", revision: "r1", notes: "Accepted against all checks" });
  return store.act(project.id, { action: "signOff", version: project.version, milestoneId: project.plan.milestones[0].id });
}
function addFollowUp(doc: PlanDocument) {
  const qa = doc.plan.milestones[1].deliverables[0];
  qa.tasks.push({ id: "T-follow-up", title: "Verify additional release checks", description: "Run the newly agreed release checks and record their evidence.", skill: "qa", lowHours: 1, highHours: 2, dependsOn: ["T-review"] });
  doc.plan.milestones[2].deliverables[0].tasks[0].dependsOn = ["T-follow-up"];
  return doc;
}

test("export retains stable IDs and current draft edits, with separate read-only progress context", () => {
  const { store, project } = setup();
  try {
    const t = allTasks(project.plan)[0];
    const edited = store.act(project.id, { action: "editTask", version: project.version, taskId: t.id, title: "Updated API task title", lowHours: t.lowHours, highHours: t.highHours, ownerId: t.ownerId });
    const doc = exportRevisionPlan(edited);
    assert.equal(doc.plan.milestones[0].deliverables[0].tasks[0].id, "T-api");
    assert.equal(doc.plan.milestones[0].deliverables[0].tasks[0].title, "Updated API task title");
    assert.equal(doc.revisionOf!.projectId, project.id); assert.equal(doc.revisionOf!.projectVersion, edited.version);
    assert.doesNotThrow(() => validatePlanDocument(doc));
    assert.equal(exportProgress(edited, store.members()).progress.tasks[0].owner, "Developer");
    assert.throws(() => validatePlanDocument(exportProgress(edited, store.members())));
    assert.throws(() => store.importPlan(doc, "revision.json"), /Revisions tab/);
  } finally { store.close(); }
});

test("draft revision updates the same project and archives removed ready work", () => {
  const { store, project } = setup();
  try {
    const doc = exportRevisionPlan(project); doc.project.title = "Revised draft";
    const d = doc.plan.milestones[2].deliverables[0]; d.tasks.pop();
    const report = store.previewRevision(project.id, project.version, doc);
    assert.ok(report.changes.some((c) => c.kind === "task" && c.change === "removed"));
    assert.equal(store.projects().length, 1); assert.equal(store.project(project.id).title, project.title);
    const revised = store.applyRevision(project.id, project.version, { document: doc, fileName: "revision.json", confirmScope: true, acknowledgeRisk: false });
    assert.equal(revised.id, project.id); assert.equal(revised.title, "Revised draft"); assert.equal(revised.status, "draft");
    assert.equal(allTasks(revised.plan)[0].id, allTasks(project.plan)[0].id);
    assert.equal(allTasks(revised.plan)[0].ownerId, allTasks(project.plan)[0].ownerId);
    assert.equal(store.revisionHistory(project.id).length, 1);
    const archived = store.exportData().revisions[0];
    assert.match(String(archived.previous_plan), /T-handover/);
    assert.equal(store.projects().length, 1);
    assert.throws(() => store.applyRevision(project.id, project.version, { document: doc, fileName: "retry.json", confirmScope: true, acknowledgeRisk: false }), /changed/);
  } finally { store.close(); }
});

test("active revisions are proposals and preserve completed work, evidence, owners, keys and committed dates", () => {
  const { store, project: draft } = setup();
  try {
    const active = completeBuild(store, activate(store, draft)); const before = structuredClone(active);
    const doc = addFollowUp(exportRevisionPlan(active));
    const proposal = store.proposeRevision(active.id, active.version, doc, "more-checks.json");
    assert.deepEqual(store.project(active.id), before, "Proposing must not alter work or capacity");
    assert.equal(store.proposeRevision(active.id, active.version, doc, "renamed.json").id, proposal.id);
    assert.throws(() => store.applyRevision(active.id, active.version, { proposalId: proposal.id, confirmScope: false, acknowledgeRisk: false }), /Confirm/);
    const revised = store.applyRevision(active.id, active.version, { proposalId: proposal.id, confirmScope: true, acknowledgeRisk: false });
    assert.equal(revised.status, "active"); assert.equal(revised.id, active.id);
    assert.deepEqual(allTasks(revised.plan).find((t) => t.externalId === "T-api"), allTasks(before.plan).find((t) => t.externalId === "T-api"));
    assert.equal(revised.plan.milestones[0].deliverables[0].acceptedAt, before.plan.milestones[0].deliverables[0].acceptedAt);
    assert.equal(revised.plan.milestones[0].signedOffAt, before.plan.milestones[0].signedOffAt);
    assert.ok(allTasks(revised.plan).some((t) => t.externalId === "T-follow-up" && t.status === "ready"));
    assert.equal(new Set(allTasks(revised.plan).map((t) => t.key)).size, allTasks(revised.plan).length);
    const members = store.members(); const ledger = new Map<string, number>();
    for (const a of allTasks(revised.plan).filter((t) => t.status !== "done").flatMap((t) => t.allocations)) {
      const key = `${a.memberId}:${a.date}`; ledger.set(key, (ledger.get(key) ?? 0) + a.hours);
      assert.ok(ledger.get(key)! <= members.find((m) => m.id === a.memberId)!.hoursPerWeek / 5 + 0.01);
    }
    const byId = new Map(allTasks(revised.plan).map((t) => [t.id, t]));
    for (const task of allTasks(revised.plan).filter((t) => t.status === "ready")) for (const id of task.dependsOn) assert.ok(task.startDate! > byId.get(id)!.dueDate!);
    assert.equal(store.pendingRevision(active.id), null);
    assert.match(String(store.exportData().revisions[0].previous_plan), /Accepted against all checks/);
  } finally { store.close(); }
});

test("rewriting or removing started work is blocked without mutating the active plan", () => {
  const { store, project: draft } = setup();
  try {
    const active = completeBuild(store, activate(store, draft));
    const changed = exportRevisionPlan(active); changed.plan.milestones[0].deliverables[0].tasks[0].description = "A new incompatible behavior requires implementation.";
    const report = store.previewRevision(active.id, active.version, changed);
    assert.ok(report.conflicts.some((c) => /started or completed/.test(c)));
    assert.throws(() => store.proposeRevision(active.id, active.version, changed, "bad.json"), /follow-up task ID/);
    const removed = exportRevisionPlan(active); const first = removed.plan.milestones[0].deliverables[0].tasks.shift()!;
    removed.plan.milestones[0].deliverables[0].tasks[0].dependsOn = [];
    assert.ok(store.previewRevision(active.id, active.version, removed).conflicts.some((c) => c.includes(first.title)));
    assert.deepEqual(store.project(active.id), active); assert.equal(store.revisionHistory(active.id).length, 0);
  } finally { store.close(); }
});

test("changed acceptance clears current sign-off while retaining evidence and historical acceptance", () => {
  const { store, project: draft } = setup();
  try {
    const active = completeBuild(store, activate(store, draft)); const doc = exportRevisionPlan(active);
    doc.plan.milestones[0].deliverables[0].checks.push("The additional access boundary check is reviewed.");
    const proposal = store.proposeRevision(active.id, active.version, doc, "checks.json");
    const revised = store.applyRevision(active.id, active.version, { proposalId: proposal.id, confirmScope: true, acknowledgeRisk: false });
    const d = revised.plan.milestones[0].deliverables[0];
    assert.equal(d.acceptedAt, null); assert.equal(revised.plan.milestones[0].signedOffAt, null);
    assert.equal(d.evidenceUrl, active.plan.milestones[0].deliverables[0].evidenceUrl);
    assert.ok(d.tasks.every((t) => t.status === "done"));
    assert.match(String(store.exportData().revisions[0].previous_plan), /acceptedAt/);
  } finally { store.close(); }
});

test("stale versions and authored fingerprints fail, while new progress is retained during proposal review", () => {
  const { store, project: draft } = setup();
  try {
    let active = activate(store, draft); const doc = addFollowUp(exportRevisionPlan(active));
    const proposal = store.proposeRevision(active.id, active.version, doc, "pending.json");
    const task = allTasks(active.plan)[0]; const previousVersion = active.version;
    active = store.act(active.id, { action: "task", version: active.version, taskId: task.id, status: "in_progress", evidenceUrl: "", notes: "Work started after proposal", blocker: "" });
    assert.throws(() => store.applyRevision(active.id, previousVersion, { proposalId: proposal.id, confirmScope: true, acknowledgeRisk: false }), /changed/);
    const revised = store.applyRevision(active.id, active.version, { proposalId: proposal.id, confirmScope: true, acknowledgeRisk: false });
    assert.equal(allTasks(revised.plan)[0].status, "in_progress"); assert.equal(allTasks(revised.plan)[0].notes, "Work started after proposal");
    const stale = store.previewRevision(revised.id, revised.version, doc);
    assert.ok(stale.conflicts.some((c) => /older authored plan/.test(c)));
  } finally { store.close(); }
});

test("target overrun needs acknowledgement; dismissing leaves active work unchanged", () => {
  const { store, project: draft } = setup();
  try {
    const active = activate(store, draft); const doc = exportRevisionPlan(active); doc.project.targetDate = doc.project.startDate;
    const proposal = store.proposeRevision(active.id, active.version, doc, "target.json");
    assert.throws(() => store.applyRevision(active.id, active.version, { proposalId: proposal.id, confirmScope: true, acknowledgeRisk: false }), /schedule risk/);
    store.dismissRevision(active.id, active.version, proposal.id);
    assert.equal(store.pendingRevision(active.id), null); assert.deepEqual(store.project(active.id), active);
    assert.equal(store.revisionHistory(active.id)[0].status, "dismissed");
  } finally { store.close(); }
});

test("legacy imports recover external IDs and SQLite proposal/history survive reopen", () => {
  const prefix = path.join(path.resolve(tmpdir()), "dev-hub-revision-"); const dir = mkdtempSync(prefix);
  let store = new WorkspaceStore(path.join(dir, "test.sqlite"));
  try {
    const doc = validatePlanDocument(example); const imported = store.importPlan(doc, "old.json");
    for (const m of imported.plan.milestones) { delete m.externalId; for (const d of m.deliverables) { delete d.externalId; d.tasks.forEach((t) => { delete t.externalId; }); } }
    store.db.prepare("UPDATE projects SET document=? WHERE id=?").run(JSON.stringify(imported), imported.id); store.db.exec("PRAGMA user_version=1");
    store.close(); store = new WorkspaceStore(path.join(dir, "test.sqlite"));
    const current = store.project(imported.id); assert.equal(currentPlanDocument(current).plan.milestones[0].deliverables[0].tasks[0].id, "T-api");
    const revisedDoc = exportRevisionPlan(current); revisedDoc.project.title = "Migrated draft revision";
    const revised = store.applyRevision(current.id, current.version, { document: revisedDoc, fileName: "new.json", confirmScope: true, acknowledgeRisk: false });
    store.close(); store = new WorkspaceStore(path.join(dir, "test.sqlite"));
    assert.equal(store.project(current.id).id, current.id); assert.equal(store.project(current.id).title, revised.title); assert.equal(store.revisionHistory(current.id).length, 1);
    store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 40 });
    let dated = store.project(current.id);
    dated = store.act(dated.id, { action: "setSchedule", version: dated.version, startDate: "2030-01-07", targetDate: "" });
    const active = activate(store, dated); const proposal = store.proposeRevision(active.id, active.version, addFollowUp(exportRevisionPlan(active)), "persistent-proposal.json");
    store.close(); store = new WorkspaceStore(path.join(dir, "test.sqlite"));
    assert.equal(store.pendingRevision(active.id)!.id, proposal.id); assert.equal(store.project(active.id).version, active.version);
    assert.equal(store.applyRevision(active.id, active.version, { proposalId: proposal.id, confirmScope: true, acknowledgeRisk: false }).status, "active");
  } finally { store.close(); assert.ok(path.resolve(dir).startsWith(prefix)); rmSync(dir, { recursive: true }); }
});

test("standalone validator works outside the app without installed dependencies", () => {
  const prefix = path.join(path.resolve(tmpdir()), "dev-hub-validator-"); const dir = mkdtempSync(prefix);
  try {
    const validator = path.join(dir, "validate-dev-hub-plan.mjs"); const file = path.join(dir, "plan.json");
    writeFileSync(validator, readFileSync("public/downloads/validate-dev-hub-plan.mjs")); writeFileSync(file, JSON.stringify(example));
    const result = execFileSync(process.execPath, [validator, file, "--json"], { cwd: dir, encoding: "utf8" }); assert.equal(JSON.parse(result).valid, true);
    const broken = structuredClone(example); broken.plan.milestones[0].deliverables[0].tasks[0].dependsOn = ["unknown"];
    writeFileSync(file, JSON.stringify(broken));
    const invalid = spawnSync(process.execPath, [validator, file, "--json"], { cwd: dir, encoding: "utf8" }); assert.equal(invalid.status, 1); assert.equal(JSON.parse(invalid.stderr).valid, false);
    writeFileSync(file, "a".repeat(500_001)); assert.equal(spawnSync(process.execPath, [validator, file], { cwd: dir }).status, 1);
  } finally { assert.ok(path.resolve(dir).startsWith(prefix)); rmSync(dir, { recursive: true }); }
});
