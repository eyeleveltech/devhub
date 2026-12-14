import test from "node:test";
import assert from "node:assert/strict";
import example from "../src/lib/plan-example.json";
import { allTasks, today, type Project } from "../src/lib/model";
import { addDays, capacityModel } from "../src/lib/calendar";
import { WorkspaceStore } from "../src/lib/store";
import { AccountStore, assertProjectAction } from "../src/lib/accounts";
import { validatePlanDocument } from "../src/lib/plan-import";
import { overdueTasks, type RebookGroup } from "../src/lib/overdue";
import { callTool, describeError, toolsFor, type AgentCaller } from "../src/lib/agent-tools";

/**
 * Two approved, scheduled projects that started weeks ago with the same two people, so most of their work is now
 * overdue: Alpha (started 40 days ago, the oldest work) and Beta (30 days ago).
 */
function setup() {
  const store = new WorkspaceStore(":memory:");
  const leadMember = store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 40 });
  const dev = store.saveMember({ name: "Developer", role: "Full-stack", hoursPerWeek: 32 });
  const make = (title: string, start: string) => {
    const doc = validatePlanDocument(example); doc.project.title = title; doc.project.startDate = start;
    let p = store.importPlan(doc, `${title}.json`);
    for (let i = 0; i < p.plan.assumptions.length; i++) p = store.act(p.id, { action: "resolveAssumption", version: p.version, index: i, resolved: true });
    return store.act(p.id, { action: "approve", version: p.version, acknowledgeRisk: true });
  };
  const alpha = make("Alpha", addDays(today(), -40)); const beta = make("Beta", addDays(today(), -30));
  const auth = new AccountStore(store);
  const lead = auth.provision({ githubId: 1, login: "lead", memberId: leadMember.id, role: "lead", projectIds: [] });
  const developer = auth.provision({ githubId: 2, login: "dev", memberId: dev.id, role: "developer", projectIds: [alpha.id, beta.id] });
  const caller = (viewer: typeof lead, name: string): AgentCaller => ({ viewer, name, keyLabel: "Claude" });
  return { store, alpha, beta, developer, leadCaller: caller(lead, "Lead"), devCaller: caller(developer, "Developer") };
}
const late = (store: WorkspaceStore) => overdueTasks(store.projects(), store.members());
const groupsFor = (store: WorkspaceStore, ...projects: Project[]): RebookGroup[] => projects.map((p) => {
  const current = store.project(p.id);
  return { projectId: p.id, version: current.version, taskIds: late(store).filter((t) => t.projectId === p.id && !t.locked).map((t) => t.taskId) };
});
const refused = (fn: () => unknown, pattern: RegExp) => assert.throws(fn, (e: unknown) => { assert.match(describeError(e).message, pattern); return true; });
const task = (p: Project, id: string) => allTasks(p.plan).find((t) => t.id === id)!;

test("overdue work is listed oldest first, with work in review shown but not movable", () => {
  const { store, alpha } = setup();
  try {
    const list = late(store);
    assert.ok(list.length >= 4, "most of both plans is past due");
    assert.deepEqual(list.map((t) => t.dueDate), [...list.map((t) => t.dueDate)].sort());
    assert.ok(list.every((t) => t.dueDate < today() && t.daysLate > 0 && !t.locked));
    const first = list[0];
    let p = store.act(alpha.id, { action: "task", version: alpha.version, taskId: first.taskId, status: "in_progress", evidenceUrl: "", notes: "", blocker: "" });
    p = store.act(p.id, { action: "task", version: p.version, taskId: first.taskId, status: "in_review", evidenceUrl: "https://example.com/pr/1", notes: "Done", blocker: "" });
    assert.match(late(store).find((t) => t.taskId === first.taskId)!.locked ?? "", /Waiting for review/);
    p = store.act(p.id, { action: "task", version: p.version, taskId: first.taskId, status: "done", evidenceUrl: "https://example.com/pr/1", notes: "Done", blocker: "", reviewNotes: "Checked" });
    assert.ok(!late(store).some((t) => t.taskId === first.taskId), "accepted work is not overdue");
  } finally { store.close(); }
});

test("a Lead books several overdue tasks again from today, with one history line for the project", () => {
  const { store, alpha } = setup();
  try {
    const [group] = groupsFor(store, alpha);
    const [result] = store.rebook([group], "", "lead");
    for (const id of group.taskIds) {
      const before = task(alpha, id); const after = task(result.project, id);
      assert.ok(after.dueDate! >= today() && after.startDate! >= today(), `${after.key} is booked from today`);
      assert.equal(after.ownerId, before.ownerId, `${after.key} keeps its owner`);
      for (const dep of after.dependsOn) assert.ok(after.startDate! > task(result.project, dep).dueDate! || task(result.project, dep).status === "done", `${after.key} starts after the work it waits on`);
    }
    assert.ok(result.moves.filter((m) => m.chosen).length === group.taskIds.length);
    const history = store.activity(alpha.id);
    assert.match(history[0].message, /^Booked again from today, as soon as possible: DEV-\d+(, DEV-\d+)*, now due \d{4}-\d\d-\d\d( to \d{4}-\d\d-\d\d)?; project forecast \d{4}-\d\d-\d\d · by lead$/);
    assert.ok(!history[1].message.startsWith("Booked again"), "one line, not one per task");
    assert.ok(!late(store).some((t) => t.projectId === alpha.id), "nothing in Alpha is overdue any more");
  } finally { store.close(); }
});

test("across projects, the oldest work is booked first, nobody is booked past their hours, and shared people are not held twice", () => {
  const { store, alpha, beta } = setup();
  try {
    const groups = groupsFor(store, beta, alpha);
    const preview = store.previewRebook(groups, "");
    assert.deepEqual(preview.map((r) => r.project.title), ["Alpha", "Beta"], "Alpha has the oldest work, so it goes first");
    assert.equal(store.project(alpha.id).version, alpha.version, "a preview saves nothing");
    const done = store.rebook(groups, "", "lead");
    assert.deepEqual(done.map((r) => r.project.plan.forecastDate), preview.map((r) => r.forecast.to), "the change matches the preview");
    for (const p of [alpha, beta]) assert.match(store.activity(p.id)[0].message, /^Booked again from today/);
    // No one has more booked on any day than that day's hours.
    const capacity = capacityModel(store.availability());
    const perDay = new Map<string, number>();
    for (const p of store.projects()) for (const t of allTasks(p.plan)) if (t.status !== "done") for (const a of t.allocations) if (a.date >= today()) perDay.set(`${a.memberId}:${a.date}`, (perDay.get(`${a.memberId}:${a.date}`) ?? 0) + a.hours);
    for (const [key, hours] of perDay) {
      const [memberId, date] = [key.slice(0, key.lastIndexOf(":")), key.slice(key.lastIndexOf(":") + 1)];
      const member = store.members().find((m) => m.id === memberId)!;
      assert.ok(hours <= capacity.hours(member, date) + 0.01, `${member.name} has ${hours} h on ${date}`);
    }
    // Booking Alpha alone first holds Beta's overdue work on the same people ahead of it. In one batch it is not.
    const { store: other, alpha: a2, beta: b2 } = setup();
    try {
      const [alone] = other.rebook(groupsFor(other, a2), "");
      other.rebook(groupsFor(other, b2), "");
      assert.ok(done[0].project.plan.forecastDate! < alone.project.plan.forecastDate!, `Alpha finishes ${done[0].project.plan.forecastDate} in the batch, ${alone.project.plan.forecastDate} when booked alone`);
    } finally { other.close(); }
  } finally { store.close(); }
});

test("with a date, everything must fit by then; the last task of each chosen chain takes the date and the work after it waits", () => {
  const { store, alpha, beta } = setup();
  try {
    const groups = groupsFor(store, alpha, beta);
    refused(() => store.rebook(groups, today(), "lead"), /^Alpha: Not everything fits by \d{4}-\d\d-\d\d: (DEV-\d+ can finish \d{4}-\d\d-\d\d at the earliest(, )?)+\. Choose \d{4}-\d\d-\d\d or later, or leave those tasks out\.$/);
    assert.equal(store.project(alpha.id).version, alpha.version); assert.equal(store.project(beta.id).version, beta.version, "a refusal changes no project");
    // Choose two Alpha tasks where the second waits on the first, and give them a date well after their earliest finish.
    const tasks = allTasks(alpha.plan); const second = tasks.find((t) => t.dependsOn.length && late(store).some((o) => o.taskId === t.id))!;
    const firstId = second.dependsOn[0]; const target = addDays(today(), 60);
    const [result] = store.rebook([{ projectId: alpha.id, version: alpha.version, taskIds: [firstId, second.id] }], target, "lead");
    const a = task(result.project, firstId); const b = task(result.project, second.id);
    assert.equal(b.dueDate, target, "the end of the chain is due on the date");
    assert.ok(a.dueDate! < target, "the task it waits on keeps its earliest finish");
    assert.ok(b.startDate! > a.dueDate!);
    for (const t of allTasks(result.project.plan).filter((t) => t.dependsOn.includes(b.id))) assert.ok(t.startDate! > target, `${t.key} starts after ${b.key} is due`);
    assert.match(store.activity(alpha.id)[0].message, new RegExp(`^Booked again to finish by ${target}: ${a.key}, ${b.key}, now due ${a.dueDate} to ${target}`));
  } finally { store.close(); }
});

test("stale lists, work in review, past dates and developers are refused in plain words", () => {
  const { store, alpha, developer } = setup();
  try {
    const [group] = groupsFor(store, alpha);
    refused(() => store.rebook([group], addDays(today(), -1)), /^Alpha: Choose today \(\d{4}-\d\d-\d\d\) or a later date\.$/);
    const first = group.taskIds[0];
    let p = store.act(alpha.id, { action: "task", version: alpha.version, taskId: first, status: "in_progress", evidenceUrl: "", notes: "", blocker: "" });
    refused(() => store.rebook([group], ""), /^Alpha changed since you opened this list\. Refresh and review it again\.$/);
    p = store.act(p.id, { action: "task", version: p.version, taskId: first, status: "in_review", evidenceUrl: "https://example.com/pr/1", notes: "Done", blocker: "" });
    refused(() => store.rebook([{ ...group, version: p.version }], ""), /^Alpha: DEV-\d+ is in review\. Only Ready or In progress tasks get new dates\.$/);
    refused(() => store.rebook([], ""), /Choose at least one task/);
    assert.throws(() => assertProjectAction(developer, p, { action: "rebookTasks", version: p.version, taskIds: [group.taskIds[1]], dueDate: "" }), /only work assigned to you/);
  } finally { store.close(); }
});

test("a Lead's agent previews booking overdue work again, then makes the change when confirmed", () => {
  const { store, alpha, beta, leadCaller, devCaller } = setup();
  try {
    assert.ok(!toolsFor(devCaller.viewer).some((t) => t.name === "rebook_overdue_tasks"), "it is a Lead tool");
    refused(() => callTool(store, devCaller, "rebook_overdue_tasks", {}), /Lead/);
    const preview = callTool(store, leadCaller, "rebook_overdue_tasks", { owner: "Developer" }) as Record<string, any>;
    assert.equal(preview.preview, true); assert.equal(preview.changed, false);
    assert.deepEqual(preview.projects.map((p: { project: string }) => p.project), ["Alpha", "Beta"]);
    assert.ok(preview.projects.flatMap((p: any) => p.moves).filter((m: any) => m.chosen).every((m: any) => m.owner === "Developer"), "only the Developer's overdue tasks are chosen");
    assert.equal(store.project(alpha.id).version, alpha.version, "the preview changed nothing");
    const done = callTool(store, leadCaller, "rebook_overdue_tasks", { owner: "Developer", confirm: true }) as Record<string, any>;
    assert.deepEqual(done.projects.map((p: any) => p.forecast.to), preview.projects.map((p: any) => p.forecast.to), "the change matches the preview");
    assert.match(store.activity(beta.id)[0].message, / · by Lead via Claude$/);
    assert.ok(late(store).every((t) => t.ownerName !== "Developer"), "the Developer has nothing overdue left");
    refused(() => callTool(store, leadCaller, "rebook_overdue_tasks", { tasks: [{ projectId: alpha.id, taskKey: allTasks(alpha.plan)[0].key }] }), /is not overdue\. To move a task that is not late, use set_task_due_date\./);
  } finally { store.close(); }
});
