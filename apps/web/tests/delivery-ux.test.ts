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

test("requesting deliverable changes reopens the chosen task and keeps the developer's notes intact", () => {
  const project = active();
  const deliverable = allDeliverables(project.plan).find((d) => d.tasks.length > 1)!;
  for (const t of deliverable.tasks) Object.assign(t, { status: "done", notes: `Built ${t.key}` });
  const [first, ...rest] = deliverable.tasks;
  const { project: next, message } = applyAction(project, { action: "review", version: 1, deliverableId: deliverable.id, decision: "changes", checks: [], evidenceUrl: "", revision: "", notes: "Fix the mobile spacing", reopenTaskId: first.id }, members, []);
  const reopened = allTasks(next.plan).find((t) => t.id === first.id)!;
  assert.equal(reopened.status, "in_progress");
  assert.equal(reopened.notes, `Built ${first.key}`, "developer notes are untouched");
  assert.equal(reopened.reviewNotes, "Deliverable change request: Fix the mobile spacing");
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

test("task review decisions need the Lead's own feedback, kept apart from developer notes", async () => {
  const { assertProjectAction } = await import("../src/lib/accounts");
  const project = active(); const task = allTasks(project.plan).find((t) => !t.dependsOn.length)!;
  Object.assign(task, { status: "in_review", notes: "Implemented and tested locally", ownerId: "dev" });
  const base = { action: "task" as const, version: 1, taskId: task.id, evidenceUrl: "", notes: task.notes, blocker: "" };
  assert.throws(() => applyAction(project, { ...base, status: "done" }, members, []), /review feedback/, "pre-filled developer notes no longer count as a review");
  assert.throws(() => applyAction(project, { ...base, status: "in_progress" }, members, []), /what needs to change/);
  const accepted = applyAction(project, { ...base, status: "done", reviewNotes: "Verified on staging" }, members, []).project;
  const done = allTasks(accepted.plan).find((t) => t.id === task.id)!;
  assert.equal(done.notes, "Implemented and tested locally"); assert.equal(done.reviewNotes, "Verified on staging");
  assert.throws(() => applyAction(accepted, { ...base, status: "in_progress", notes: done.notes }, members, []), /reopened/);

  const developer = { id: "a", githubId: 1, login: "dev", memberId: "dev", role: "developer" as const, projectIds: [project.id], disabled: false };
  Object.assign(task, { status: "in_progress" });
  assert.throws(() => assertProjectAction(developer, project, { ...base, status: "in_progress", reviewNotes: "Self-approved" }), /Only a Lead/);
  assert.doesNotThrow(() => assertProjectAction(developer, project, { ...base, status: "in_review" }));
});

test("members without history can be removed; history, manual assignments and accounts block removal", async () => {
  const { AccountStore } = await import("../src/lib/accounts");
  const { validateWorkspaceBackup } = await import("../src/lib/workspace-backup");
  const store = new WorkspaceStore(":memory:");
  const lead = store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 30 });
  const temp = store.saveMember({ name: "Contractor", role: "Full-stack", hoursPerWeek: 30 });
  const draft = store.createProject({ ...input, startDate: "2030-01-07" }, generateLocalPlan(input));
  assert.ok(allTasks(draft.plan).some((t) => t.ownerId === temp.id), "fixture: the scheduler gave the contractor automatic draft work");

  store.removeMember(temp.id);
  assert.deepEqual(store.members().map((m) => m.id), [lead.id]);
  const refreshed = store.project(draft.id);
  assert.ok(allTasks(refreshed.plan).every((t) => t.ownerId !== temp.id && t.allocations.every((a) => a.memberId !== temp.id)), "automatic draft work is reassigned");
  assert.doesNotThrow(() => validateWorkspaceBackup(JSON.parse(JSON.stringify(store.exportData()))), "the workspace stays restorable");

  const locked = store.saveMember({ name: "Designer", role: "Designer", hoursPerWeek: 10 });
  const current = store.project(draft.id); // adding a member recalculated the draft
  const task = allTasks(current.plan)[0];
  store.act(draft.id, { action: "editTask", version: current.version, taskId: task.id, title: task.title, lowHours: task.lowHours, highHours: task.highHours, ownerId: locked.id });
  assert.throws(() => store.removeMember(locked.id), /assigned in Company website/);

  const linked = store.saveMember({ name: "Linked", role: "Backend", hoursPerWeek: 0 });
  new AccountStore(store).provision({ githubId: 55, login: "linked", memberId: linked.id, role: "developer", projectIds: [] });
  assert.throws(() => store.removeMember(linked.id), /linked GitHub account/);
  assert.throws(() => store.removeMember("00000000-0000-4000-8000-000000000000"), /not found/);
  store.close();
});
