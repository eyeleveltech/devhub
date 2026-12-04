import test from "node:test";
import assert from "node:assert/strict";
import { WorkspaceStore } from "../src/lib/store";
import { allTasks, health } from "../src/lib/model";
import { exportRevisionPlan } from "../src/lib/plan-revisions";
import example from "../src/lib/plan-example.json";

test("flexible work approves without weekly hours or dates and keeps delivery gates", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    const lead = store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 0 });
    const helper = store.saveMember({ name: "Occasional helper", role: "Full-stack", hoursPerWeek: 0 });
    let p = store.importPlan(example, "pilot.json");
    assert.throws(() => store.act(p.id, { action: "setTracking", version: p.version, trackingMode: "flexible", primaryOwnerId: lead.id, helperIds: [lead.id] }), /helper/i);
    p = store.act(p.id, { action: "setTracking", version: p.version, trackingMode: "flexible", primaryOwnerId: lead.id, helperIds: [helper.id] });
    assert.throws(() => store.act(p.id, { action: "approve", version: p.version, acknowledgeRisk: false }), /assumptions/i);
    for (let index = 0; index < p.plan.assumptions.length; index++) p = store.act(p.id, { action: "resolveAssumption", version: p.version, index, resolved: true });
    p = store.act(p.id, { action: "approve", version: p.version, acknowledgeRisk: false });
    assert.equal(p.status, "active"); assert.equal(p.plan.forecastDate, null); assert.equal(health(p).label, "Tracking");
    assert.ok(allTasks(p.plan).every(t => t.ownerId === lead.id && !t.allocations.length && !t.dueDate));
    const first = allTasks(p.plan)[0];
    assert.throws(() => store.act(p.id, { action: "task", version: p.version, taskId: first.id, status: "done", notes: "Skipping review", evidenceUrl: "", blocker: "" }), /order/i);
    p = store.act(p.id, { action: "assignTask", version: p.version, taskId: first.id, ownerId: helper.id, helperIds: [lead.id] });
    assert.equal(allTasks(p.plan)[0].ownerId, helper.id);
    p = store.act(p.id, { action: "task", version: p.version, taskId: first.id, status: "in_progress", notes: "Actual work started", evidenceUrl: "", blocker: "" });
    assert.equal(allTasks(p.plan)[0].status, "in_progress");
    assert.throws(() => store.act(p.id, { action: "setTracking", version: p.version, trackingMode: "scheduled", primaryOwnerId: lead.id, helperIds: [] }), /locked/i);
    const revision = exportRevisionPlan(p); revision.project.brief += " Record an operating note.";
    const proposal = store.proposeRevision(p.id, p.version, revision, "revision.json");
    p = store.applyRevision(p.id, p.version, { proposalId: proposal.id, confirmScope: true, acknowledgeRisk: false });
    assert.equal(p.plan.forecastDate, null);
    assert.equal(allTasks(p.plan)[0].status, "in_progress");
    assert.deepEqual(allTasks(p.plan)[0].helperIds, [lead.id]);
  } finally { store.close(); }
});
