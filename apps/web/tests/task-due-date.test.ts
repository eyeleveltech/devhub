import test from "node:test";
import assert from "node:assert/strict";
import example from "../src/lib/plan-example.json";
import { allTasks, today, type Project } from "../src/lib/model";
import { WorkspaceStore } from "../src/lib/store";
import { AccountStore } from "../src/lib/accounts";
import { validatePlanDocument } from "../src/lib/plan-import";
import { assertProjectAction } from "../src/lib/accounts";
import { callTool, describeError, toolsFor, type AgentCaller } from "../src/lib/agent-tools";

/** An approved, scheduled project starting 7 Jan 2030, with a Lead and a developer account. */
function setup() {
  const store = new WorkspaceStore(":memory:");
  const leadMember = store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 40 });
  const dev = store.saveMember({ name: "Developer", role: "Full-stack", hoursPerWeek: 32 });
  const doc = validatePlanDocument(example); doc.project.startDate = "2030-01-07";
  let project = store.importPlan(doc, "plan.json");
  for (let index = 0; index < project.plan.assumptions.length; index++) project = store.act(project.id, { action: "resolveAssumption", version: project.version, index, resolved: true });
  project = store.act(project.id, { action: "approve", version: project.version, acknowledgeRisk: true });
  const auth = new AccountStore(store);
  const lead = auth.provision({ githubId: 1, login: "lead", memberId: leadMember.id, role: "lead", projectIds: [] });
  const developer = auth.provision({ githubId: 2, login: "dev", memberId: dev.id, role: "developer", projectIds: [project.id] });
  const caller = (viewer: typeof lead, name: string): AgentCaller => ({ viewer, name, keyLabel: "Claude" });
  return { store, project, leadCaller: caller(lead, "Lead"), devCaller: caller(developer, "Developer"), developer };
}
const first = (project: Project) => allTasks(project.plan).find((t) => !t.dependsOn.length)!;
const waiting = (project: Project, id: string) => allTasks(project.plan).filter((t) => t.dependsOn.includes(id));
const setDue = (store: WorkspaceStore, project: Project, taskId: string, dueDate: string) => store.act(project.id, { action: "setTaskDue", version: project.version, taskId, dueDate }, "lead");
const refused = (fn: () => unknown, pattern: RegExp) => assert.throws(fn, (e: unknown) => { assert.match(describeError(e).message, pattern); return true; });

test("a Lead gives a task a later due date, and the work waiting on it starts after that date", () => {
  const { store, project } = setup();
  try {
    const task = first(project); const later = "2030-03-04";
    assert.ok(task.dueDate! < later);
    const next = setDue(store, project, task.id, later);
    const moved = allTasks(next.plan).find((t) => t.id === task.id)!;
    assert.equal(moved.dueDate, later);
    assert.equal(moved.ownerId, task.ownerId, "it keeps its owner");
    assert.ok(moved.allocations.every((a) => a.date <= later && a.memberId === task.ownerId));
    for (const t of waiting(next, task.id)) assert.ok(t.startDate! > later, `${t.key} starts after the new due date`);
    assert.ok(next.plan.forecastDate! > project.plan.forecastDate!);
    assert.match(store.activity(project.id)[0].message, new RegExp(`^${task.key}: due date moved from ${task.dueDate} to ${later}; \\d+ waiting tasks? moved; project forecast ${next.plan.forecastDate} · by lead$`));
  } finally { store.close(); }
});

test("a date the owner's hours cannot meet is refused with the earliest possible date, and nothing changes", () => {
  const { store, project } = setup();
  try {
    const task = allTasks(project.plan).find((t) => t.highHours >= 8 && !t.dependsOn.length) ?? first(project);
    refused(() => setDue(store, project, task.id, "2030-01-07"), new RegExp(`${task.key} needs [\\d.]+ h of \\w+'s time, so the earliest it can finish is ${task.dueDate}\\. Choose ${task.dueDate} or later, or reassign it\\.`));
    assert.equal(store.project(project.id).version, project.version);
    // An empty date books it again as soon as possible.
    const next = setDue(store, project, task.id, "");
    assert.equal(allTasks(next.plan).find((t) => t.id === task.id)!.dueDate, task.dueDate);
    assert.match(store.activity(project.id)[0].message, /\(as soon as possible\)/);
  } finally { store.close(); }
});

test("due dates move only on approved, scheduled plans, for Ready or In progress work, and only by a Lead", () => {
  const { store, project, developer } = setup();
  try {
    const task = first(project);
    refused(() => setDue(store, project, task.id, "2020-01-01"), new RegExp(`Choose today \\(${today()}\\) or a later date`));
    assert.throws(() => assertProjectAction(developer, project, { action: "setTaskDue", version: project.version, taskId: task.id, dueDate: "" }), /only work assigned to you/);
    let p = store.act(project.id, { action: "task", version: project.version, taskId: task.id, status: "in_progress", evidenceUrl: "", notes: "", blocker: "" });
    p = setDue(store, p, task.id, "");
    p = store.act(p.id, { action: "task", version: p.version, taskId: task.id, status: "in_review", evidenceUrl: "https://example.com/pr/1", notes: "Done", blocker: "" });
    refused(() => setDue(store, p, task.id, ""), /is in review\. Only Ready or In progress tasks get new dates/);
    const doc = validatePlanDocument(example); doc.project.title = "Draft"; doc.project.startDate = "2030-01-07";
    const draft = store.importPlan(doc, "draft.json");
    refused(() => setDue(store, draft, allTasks(draft.plan)[0].id, ""), /A draft's dates come from its start date/);
  } finally { store.close(); }
});

test("an agent previews a due-date change without changing anything, then makes it when confirmed", () => {
  const { store, project, leadCaller, devCaller } = setup();
  try {
    assert.ok(!toolsFor(devCaller.viewer).some((t) => t.name === "set_task_due_date"), "it is a Lead tool");
    const task = first(project); const args = { projectId: project.id, taskKey: task.key, dueDate: "2030-03-04" };
    const preview = callTool(store, leadCaller, "set_task_due_date", args) as Record<string, any>;
    assert.equal(preview.preview, true); assert.equal(preview.changed, false);
    assert.ok(preview.moves.some((m: { key: string; to: string }) => m.key === task.key && m.to === "2030-03-04"));
    assert.equal(preview.forecast.from, project.plan.forecastDate);
    assert.equal(store.project(project.id).version, project.version, "the preview changed nothing");
    const done = callTool(store, leadCaller, "set_task_due_date", { ...args, confirm: true }) as Record<string, any>;
    assert.equal(done.task.dueDate, "2030-03-04");
    assert.equal(done.forecastDate, preview.forecast.to, "the change matches the preview");
    assert.match(store.activity(project.id)[0].message, / · by Lead via Claude$/);
  } finally { store.close(); }
});
