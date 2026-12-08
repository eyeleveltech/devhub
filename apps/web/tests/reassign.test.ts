import test from "node:test";
import assert from "node:assert/strict";
import example from "../src/lib/plan-example.json";
import { allTasks, type Project, type Task } from "../src/lib/model";
import { WorkspaceStore } from "../src/lib/store";
import { validatePlanDocument } from "../src/lib/plan-import";

/** An approved, scheduled project starting 7 Jan 2030; the Developer owns T-api. */
function setup() {
  const store = new WorkspaceStore(":memory:");
  store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 40 });
  const dev = store.saveMember({ name: "Developer", role: "Full-stack", hoursPerWeek: 32 });
  const asha = store.saveMember({ name: "Asha", role: "Full-stack", hoursPerWeek: 20 });
  const idle = store.saveMember({ name: "Idle", role: "Full-stack", hoursPerWeek: 0 });
  const doc = validatePlanDocument(example); doc.project.startDate = "2030-01-07";
  let project = store.importPlan(doc, "plan.json");
  const api = allTasks(project.plan)[0];
  project = store.act(project.id, { action: "editTask", version: project.version, taskId: api.id, title: api.title, lowHours: api.lowHours, highHours: api.highHours, ownerId: dev.id });
  for (let index = 0; index < project.plan.assumptions.length; index++) project = store.act(project.id, { action: "resolveAssumption", version: project.version, index, resolved: true });
  project = store.act(project.id, { action: "approve", version: project.version, acknowledgeRisk: false });
  return { store, project, ids: { dev: dev.id, asha: asha.id, idle: idle.id } };
}
const byExternal = (project: Project, id: string) => allTasks(project.plan).find((t) => t.externalId === id)!;
const assign = (store: WorkspaceStore, project: Project, task: Task, ownerId: string, helperIds: string[] = []) =>
  store.act(project.id, { action: "assignTask", version: project.version, taskId: task.id, ownerId, helperIds }, "harish");
const move = (store: WorkspaceStore, project: Project, task: Task, status: "in_progress" | "in_review") =>
  store.act(project.id, { action: "task", version: project.version, taskId: task.id, status, evidenceUrl: status === "in_review" ? "https://example.com/pr/1" : "", notes: status === "in_review" ? "Built and tested the change" : "", blocker: "" });

test("a Lead reassigns a ready task on an approved scheduled project, and only that work is booked again", () => {
  const { store, project, ids } = setup();
  try {
    assert.equal(project.status, "active");
    const before = { api: byExternal(project, "T-api"), web: byExternal(project, "T-web"), downstream: allTasks(project.plan).slice(2) };
    const newOwner = before.web.ownerId === ids.asha ? ids.dev : ids.asha;
    const next = assign(store, project, before.web, newOwner);
    const web = byExternal(next, "T-web");
    assert.equal(web.ownerId, newOwner);
    assert.equal(web.ownerLocked, true);
    assert.ok(web.allocations.length > 0 && web.allocations.every((a) => a.memberId === newOwner), "the new owner's hours are booked");
    assert.ok(web.startDate! > byExternal(next, "T-api").dueDate!, "it still starts after the work it waits on");
    assert.deepEqual(byExternal(next, "T-api"), before.api, "earlier work keeps its owner, dates and hours");
    for (const old of before.downstream) {
      const now = allTasks(next.plan).find((t) => t.id === old.id)!;
      assert.equal(now.ownerId, old.ownerId, `${old.key} keeps its owner`);
      assert.equal(Boolean(now.ownerLocked), Boolean(old.ownerLocked), `${old.key} is not pinned to its owner by the reassignment`);
      assert.ok(now.dueDate && now.startDate, `${old.key} is still scheduled`);
    }
    assert.equal(next.plan.forecastDate, allTasks(next.plan).map((t) => t.dueDate!).sort().at(-1));
    assert.deepEqual(next.plan.scheduleWarnings, []);
    assert.match(store.activity(project.id)[0].message, new RegExp(`${web.key}: reassigned from \\w+ to \\w+; due \\d{4}-\\d{2}-\\d{2}, project forecast \\d{4}-\\d{2}-\\d{2} · by harish`));
  } finally { store.close(); }
});

test("an in-progress task can be reassigned; submitted and accepted work cannot", () => {
  const { store, project: start, ids } = setup();
  try {
    let project = move(store, start, byExternal(start, "T-api"), "in_progress");
    project = assign(store, project, byExternal(project, "T-api"), ids.asha);
    const api = byExternal(project, "T-api");
    assert.equal(api.status, "in_progress", "reassigning does not change the task's status");
    assert.equal(api.ownerId, ids.asha);
    assert.ok(api.allocations.every((a) => a.memberId === ids.asha));
    project = move(store, project, api, "in_review");
    assert.throws(() => assign(store, project, byExternal(project, "T-api"), ids.dev), /is in review\. Only Ready or In progress tasks can be reassigned/);
    assert.equal(byExternal(store.project(project.id), "T-api").ownerId, ids.asha, "the refused change left the task alone");
  } finally { store.close(); }
});

test("reassigning refuses someone with no weekly hours, and a helpers-only change keeps every date", () => {
  const { store, project, ids } = setup();
  try {
    const web = byExternal(project, "T-web");
    assert.throws(() => assign(store, project, web, ids.idle), /Idle has no weekly hours/);
    const next = assign(store, project, web, web.ownerId!, [web.ownerId === ids.asha ? ids.dev : ids.asha]);
    assert.equal(byExternal(next, "T-web").helperIds?.length, 1);
    assert.deepEqual(allTasks(next.plan).map((t) => [t.key, t.ownerId, t.startDate, t.dueDate]), allTasks(project.plan).map((t) => [t.key, t.ownerId, t.startDate, t.dueDate]));
    assert.match(store.activity(project.id)[0].message, /owner and helpers updated/);
  } finally { store.close(); }
});
