import test from "node:test";
import assert from "node:assert/strict";
import { allDeliverables, allTasks, projectInput, taskBadge, waitingOn, type Member, type Project } from "../src/lib/model";
import { generateLocalPlan } from "../src/lib/planning";
import { applyAction } from "../src/lib/workflow";
import { WorkspaceStore } from "../src/lib/store";

const input = projectInput.parse({ title: "Company website", brief: "Build a company website with a contact form, a content editor and responsive service pages.", kind: "website", features: ["Contact form", "Content editor"], startDate: "", targetDate: "", holidays: [], repositoryUrl: "", provider: "local" });
const members: Member[] = [{ id: "lead", name: "Lead", role: "Lead", hoursPerWeek: 40 }];
const active = (): Project => ({ id: "p1", title: input.title, brief: input.brief, kind: input.kind, status: "active", startDate: "", targetDate: "", holidays: [], plan: generateLocalPlan(input), repository: null, version: 1, createdAt: "2030-01-01T00:00:00Z", updatedAt: "2030-01-01T00:00:00Z" });

test("tasks with unfinished prerequisites read as waiting, not ready, and late work is flagged", () => {
  const project = active(); const tasks = allTasks(project.plan);
  const dependent = tasks.find((t) => t.dependsOn.length)!;
  assert.match(taskBadge(project.plan, dependent).label, /^Waiting on /);
  assert.equal(waitingOn(project.plan, dependent).length, dependent.dependsOn.length);
  for (const id of dependent.dependsOn) tasks.find((t) => t.id === id)!.status = "done";
  assert.deepEqual(taskBadge(project.plan, dependent), { label: "Ready", tone: "neutral" });
  dependent.dueDate = "2000-01-01";
  assert.equal(taskBadge(project.plan, dependent).label, "Late");
  dependent.blocker = "Waiting for API keys";
  assert.equal(taskBadge(project.plan, dependent).label, "Blocked", "a blocker outranks lateness");
});

test("requesting deliverable changes reopens the chosen task and keeps the developer's notes", () => {
  const project = active();
  const deliverable = allDeliverables(project.plan).find((d) => d.tasks.length > 1)!;
  for (const t of deliverable.tasks) Object.assign(t, { status: "done", notes: `Built ${t.key}` });
  const [first, ...rest] = deliverable.tasks;
  const { project: next, message } = applyAction(project, { action: "review", version: 1, deliverableId: deliverable.id, decision: "changes", checks: [], evidenceUrl: "", revision: "", notes: "Fix the mobile spacing", reopenTaskId: first.id }, members, []);
  const reopened = allTasks(next.plan).find((t) => t.id === first.id)!;
  assert.equal(reopened.status, "in_progress");
  assert.match(reopened.notes, /^Changes requested: Fix the mobile spacing/);
  assert.match(reopened.notes, new RegExp(`Built ${first.key}`));
  for (const t of rest) assert.equal(allTasks(next.plan).find((x) => x.id === t.id)!.status, "done", "other tasks stay accepted");
  assert.match(message, /Changes requested/);
  assert.throws(() => applyAction(project, { action: "review", version: 1, deliverableId: deliverable.id, decision: "changes", checks: [], evidenceUrl: "", revision: "", notes: "x", reopenTaskId: "not-in-this-deliverable" }, members, []), /Choose a task/);
});

test("task activity describes what changed, and stored activity names the actor", () => {
  const project = active(); const task = allTasks(project.plan).find((t) => !t.dependsOn.length)!;
  const blocked = applyAction(project, { action: "task", version: 1, taskId: task.id, status: "ready", evidenceUrl: "", notes: "", blocker: "Need staging access" }, members, []);
  assert.equal(blocked.message, `${task.key}: blocked: Need staging access`);
  const started = applyAction(project, { action: "task", version: 1, taskId: task.id, status: "in_progress", evidenceUrl: "", notes: "", blocker: "" }, members, []);
  assert.equal(started.message, `${task.key}: work started`);

  const store = new WorkspaceStore(":memory:");
  const draft = store.createProject(input, generateLocalPlan(input));
  store.act(draft.id, { action: "resolveAssumption", version: draft.version, index: 0, resolved: true }, "octo-lead");
  assert.match(store.activity(draft.id)[0].message, / · by octo-lead$/);
  store.close();
});
