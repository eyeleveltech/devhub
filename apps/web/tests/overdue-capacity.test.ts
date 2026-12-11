import test from "node:test";
import assert from "node:assert/strict";
import example from "../src/lib/plan-example.json";
import { allTasks, today, type Project } from "../src/lib/model";
import { WorkspaceStore } from "../src/lib/store";
import { validatePlanDocument } from "../src/lib/plan-import";
import { committedCapacity } from "../src/lib/scheduler";
import { capacityModel } from "../src/lib/calendar";

/** Imports the example plan under a title, resolves its assumptions and returns the draft. */
function draft(store: WorkspaceStore, title: string, startDate: string) {
  const doc = validatePlanDocument(example); doc.project.title = title; doc.project.startDate = startDate; doc.project.targetDate = "";
  let project = store.importPlan(doc, `${title}.json`);
  for (let index = 0; index < project.plan.assumptions.length; index++) project = store.act(project.id, { action: "resolveAssumption", version: project.version, index, resolved: true });
  return project;
}
const approve = (store: WorkspaceStore, project: Project) => store.act(project.id, { action: "approve", version: project.version, acknowledgeRisk: true });

/** One approved project that started in 2020, so all of its unfinished work is overdue now. */
function setup() {
  const store = new WorkspaceStore(":memory:");
  store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 40 });
  store.saveMember({ name: "Developer", role: "Full-stack", hoursPerWeek: 32 });
  const late = approve(store, draft(store, "Late project", "2020-01-06"));
  assert.ok(allTasks(late.plan).every((t) => t.dueDate! < today()), "every task of the old project is overdue");
  return { store, late };
}

test("a draft is approved while another project has overdue work, and is booked around that work", () => {
  const { store, late } = setup();
  try {
    const before = committedCapacity(store.projects(), null, store.members(), store.availability());
    assert.equal(before.held.length, allTasks(late.plan).length, "each overdue task is held again");
    assert.ok(before.held.every((h) => h.projectId === late.id && h.hours > 0));
    const fresh = draft(store, "New project", today());
    const approved = approve(store, fresh);
    assert.equal(approved.status, "active");
    assert.match(store.activity(approved.id)[0].message, new RegExp(`^Plan approved and capacity reserved; booked after ${before.held.length} overdue tasks elsewhere \\(`));
    // Nobody is booked past their day: the held catch-up hours and the new plan's hours fit together.
    const capacity = capacityModel(store.availability(), approved.holidays);
    const day = new Map<string, number>();
    for (const a of [...before.reservations.filter((r) => r.date >= today()), ...allTasks(approved.plan).flatMap((t) => t.allocations)]) day.set(`${a.memberId}|${a.date}`, (day.get(`${a.memberId}|${a.date}`) ?? 0) + a.hours);
    for (const [key, hours] of day) {
      const [memberId, date] = key.split("|");
      assert.ok(hours <= capacity.hours(store.members().find((m) => m.id === memberId)!, date) + 0.001, `${key} is not overbooked (${hours} h)`);
    }
    // The old project's own dates are not changed: it is still overdue until someone replans it.
    assert.deepEqual(store.project(late.id).plan, late.plan);
  } finally { store.close(); }
});

test("overdue work in review is not held, and held work follows the order it fell due", () => {
  const { store, late } = setup();
  try {
    const first = allTasks(late.plan).find((t) => !t.dependsOn.length)!;
    let project = store.act(late.id, { action: "task", version: late.version, taskId: first.id, status: "in_progress", evidenceUrl: "", notes: "", blocker: "" });
    project = store.act(late.id, { action: "task", version: project.version, taskId: first.id, status: "in_review", evidenceUrl: "https://example.com/pr/1", notes: "Built it", blocker: "" });
    const { held } = committedCapacity(store.projects(), null, store.members(), store.availability(), "2031-03-03");
    assert.ok(!held.some((h) => h.taskKey === first.key), "the submitted task is not held");
    assert.equal(held.length, allTasks(project.plan).length - 1);
    const due = new Map(allTasks(project.plan).map((t) => [t.key, t.dueDate!]));
    assert.deepEqual(held.map((h) => due.get(h.taskKey)), held.map((h) => due.get(h.taskKey)).sort());
    // Excluding a project leaves its own work out.
    assert.equal(committedCapacity(store.projects(), late.id, store.members(), store.availability(), "2031-03-03").held.length, 0);
  } finally { store.close(); }
});
