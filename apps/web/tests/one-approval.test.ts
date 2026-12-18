import test from "node:test";
import assert from "node:assert/strict";
import example from "../src/lib/plan-example.json";
import { acceptingCompletes, allTasks, today, type Project } from "../src/lib/model";
import { validatePlanDocument } from "../src/lib/plan-import";
import { WorkspaceStore } from "../src/lib/store";
import { validateWorkspaceBackup } from "../src/lib/workspace-backup";

/** An approved copy of the example plan: its first milestone has one deliverable of two tasks, the second waiting on the first. */
function setup() {
  const store = new WorkspaceStore(":memory:");
  store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 40 });
  const doc = validatePlanDocument(example); doc.project.startDate = today();
  let project = store.importPlan(doc, "plan.json");
  for (let i = 0; i < project.plan.assumptions.length; i++) project = store.act(project.id, { action: "resolveAssumption", version: project.version, index: i, resolved: true });
  project = store.act(project.id, { action: "approve", version: project.version, acknowledgeRisk: true });
  return { store, project };
}
function finish(store: WorkspaceStore, project: Project, taskId: string, evidenceUrl = "") {
  let p = store.act(project.id, { action: "task", version: store.project(project.id).version, taskId, status: "in_progress", evidenceUrl: "", notes: "", blocker: "" });
  p = store.act(p.id, { action: "task", version: p.version, taskId, status: "in_review", evidenceUrl, notes: "Built and checked", blocker: "" });
  return p;
}
const accept = (store: WorkspaceStore, p: Project, taskId: string) => store.act(p.id, { action: "task", version: p.version, taskId, status: "done", evidenceUrl: allTasks(p.plan).find((t) => t.id === taskId)!.evidenceUrl, notes: "Built and checked", reviewNotes: "Checked the result", blocker: "" });

test("accepting a deliverable's last task accepts the deliverable and completes the milestone", () => {
  const { store, project } = setup();
  try {
    const [first, second] = project.plan.milestones[0].deliverables[0].tasks;
    let p = finish(store, project, first.id);
    assert.deepEqual(acceptingCompletes(p.plan, first.id), [], "the second task is still open, so nothing else completes");
    p = accept(store, p, first.id);
    assert.equal(p.plan.milestones[0].deliverables[0].acceptedAt, null);
    p = finish(store, p, second.id, "https://staging.example.com/web");
    assert.deepEqual(acceptingCompletes(p.plan, second.id), [`deliverable accepted: ${p.plan.milestones[0].deliverables[0].title}`, `milestone complete: ${p.plan.milestones[0].title}`]);
    p = accept(store, p, second.id);
    const deliverable = p.plan.milestones[0].deliverables[0];
    assert.ok(deliverable.acceptedAt, "accepted with its last task");
    assert.ok(deliverable.checks.every((c) => c.passed), "its checks count as met");
    assert.equal(deliverable.evidenceUrl, "https://staging.example.com/web", "evidence comes from the task just accepted");
    assert.ok(p.plan.milestones[0].signedOffAt, "the milestone completes without a separate sign-off");
    assert.equal(p.plan.milestones[1].signedOffAt, null, "the next milestone still has open work");
    assert.match(store.activity(p.id)[0].message, /accepted; deliverable accepted: .*; milestone complete: /);

    // Reopening a task undoes both, as before.
    p = store.act(p.id, { action: "task", version: p.version, taskId: second.id, status: "in_progress", evidenceUrl: "", notes: "", reviewNotes: "The page breaks on mobile", blocker: "" });
    assert.equal(p.plan.milestones[0].deliverables[0].acceptedAt, null);
    assert.equal(p.plan.milestones[0].signedOffAt, null);
  } finally { store.close(); }
});

test("work accepted with its tasks, with no evidence link or version, still backs up and restores", () => {
  const { store, project } = setup();
  try {
    let p = project;
    for (const t of p.plan.milestones[0].deliverables[0].tasks) { p = finish(store, p, t.id); p = accept(store, p, t.id); }
    const deliverable = p.plan.milestones[0].deliverables[0];
    assert.ok(deliverable.acceptedAt); assert.equal(deliverable.evidenceRevision, "");
    assert.doesNotThrow(() => validateWorkspaceBackup(store.exportData()));
  } finally { store.close(); }
});
