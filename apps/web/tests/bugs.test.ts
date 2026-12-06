import test from "node:test";
import assert from "node:assert/strict";
import { allTasks, projectInput } from "../src/lib/model";
import { generateLocalPlan } from "../src/lib/planning";
import { compareBugs, type BugActor } from "../src/lib/bugs";
import { WorkspaceStore } from "../src/lib/store";
import { previewWorkspaceRestore, restoreBusinessRecords } from "../src/lib/workspace-backup";

const input = projectInput.parse({ title: "Clinic website", brief: "Build a clinic website with a contact form, a content editor and responsive service pages.", kind: "website", features: ["Contact form"], startDate: "2030-01-07", targetDate: "", holidays: [], repositoryUrl: "", provider: "local" });
function setup() {
  const store = new WorkspaceStore(":memory:");
  const lead = store.saveMember({ name: "Harish", role: "Lead", hoursPerWeek: 31 });
  const ravi = store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 31 });
  const asha = store.saveMember({ name: "Asha", role: "Frontend", hoursPerWeek: 31 });
  const project = store.createProject(input, generateLocalPlan(input));
  const as = (m: { id: string; name: string }, role: BugActor["role"] = "developer"): BugActor => ({ role, memberId: m.id, name: m.name });
  return { store, project, lead: as(lead, "lead"), ravi: as(ravi), asha: as(asha), ids: { lead: lead.id, ravi: ravi.id, asha: asha.id } };
}
const report = (projectId: string, extra: Record<string, unknown> = {}) => ({ projectId, title: "Contact form does not send", severity: "high", environment: "production", steps: "Open /contact, fill in the form, press Send.", expected: "A thank-you message", actual: "Nothing happens", ...extra });

test("bugs are numbered, logged on the project, and validated", () => {
  const { store, project, ravi } = setup();
  try {
    const first = store.reportBug(report(project.id), ravi);
    const second = store.reportBug(report(project.id, { severity: "critical", title: "Site down" }), ravi);
    assert.equal(first.key, "BUG-1"); assert.equal(second.key, "BUG-2");
    assert.equal(first.status, "open"); assert.equal(first.reportedBy, "Ravi");
    assert.match(store.activity(project.id)[0].message, /BUG-2 reported by Ravi: Site down/);
    assert.deepEqual([first, second].sort(compareBugs).map((b) => b.key), ["BUG-2", "BUG-1"], "critical first");
    assert.throws(() => store.reportBug(report(project.id, { steps: "" }), ravi), /steps to reproduce/);
    assert.throws(() => store.reportBug(report(project.id, { screenshotUrl: "javascript:alert(1)" }), ravi), /https/);
    assert.throws(() => store.reportBug(report(project.id, { taskId: "11111111-1111-4111-8111-111111111111" }), ravi), /not in this project/);
    const task = allTasks(project.plan)[0];
    assert.equal(store.reportBug(report(project.id, { taskId: task.id }), ravi).taskId, task.id);
  } finally { store.close(); }
});

test("developers work their own bugs; a Lead verifies, reopens and closes", () => {
  const { store, project, lead, ravi, asha, ids } = setup();
  try {
    let bug = store.reportBug(report(project.id), asha);
    assert.throws(() => store.reportBug(report(project.id, { assigneeId: ids.ravi }), asha), /Lead assigns/);
    // Ravi takes the unassigned bug by starting it.
    bug = store.actOnBug(bug.id, { action: "status", version: bug.version, status: "in_progress" }, ravi);
    assert.equal(bug.assigneeId, ids.ravi); assert.equal(bug.status, "in_progress");
    assert.throws(() => store.actOnBug(bug.id, { action: "status", version: bug.version, status: "fixed" }, asha), /assignee or a Lead/);
    assert.throws(() => store.actOnBug(bug.id, { action: "assign", version: bug.version, assigneeId: ids.asha }, asha), /Lead assigns everything else/);
    bug = store.actOnBug(bug.id, { action: "status", version: bug.version, status: "fixed", note: "Fixed the form handler" }, ravi);
    assert.equal(bug.fixNotes, "Fixed the form handler"); assert.ok(bug.fixedAt);
    assert.throws(() => store.actOnBug(bug.id, { action: "status", version: bug.version, status: "verified" }, ravi), /Lead checks fixes/);
    assert.throws(() => store.actOnBug(bug.id, { action: "status", version: bug.version - 1, status: "verified" }, lead), /changed since you opened it/);
    assert.throws(() => store.actOnBug(bug.id, { action: "status", version: bug.version, status: "open" }, lead), /still wrong/);
    bug = store.actOnBug(bug.id, { action: "status", version: bug.version, status: "open", note: "Still fails on Safari" }, lead);
    assert.equal(bug.reviewNotes, "Still fails on Safari"); assert.equal(bug.fixedAt, null);
    bug = store.actOnBug(bug.id, { action: "status", version: bug.version, status: "fixed" }, ravi);
    bug = store.actOnBug(bug.id, { action: "status", version: bug.version, status: "verified" }, lead);
    assert.ok(bug.closedAt);
    assert.throws(() => store.actOnBug(bug.id, { action: "status", version: bug.version, status: "in_progress" }, ravi), /Lead checks fixes and closes/);
    assert.throws(() => store.actOnBug(bug.id, { action: "edit", version: bug.version, changes: { title: "Changed" } }, ravi), /reopens a closed bug/);
    assert.deepEqual(bug.history.map((h) => h.message.split(":")[0]), ["Reported (high)", "Work started", "Marked fixed", "Reopened", "Marked fixed", "Fix verified"]);

    const other = store.reportBug(report(project.id, { title: "Duplicate report" }), asha);
    assert.throws(() => store.actOnBug(other.id, { action: "status", version: 1, status: "wont_fix" }, lead), /reason/);
    assert.equal(store.actOnBug(other.id, { action: "status", version: 1, status: "wont_fix", note: "Duplicate of BUG-1" }, lead).status, "wont_fix");
    const edited = store.actOnBug(store.reportBug(report(project.id), asha).id, { action: "edit", version: 1, changes: { severity: "low" } }, asha);
    assert.equal(edited.severity, "low"); assert.equal(edited.version, 2);
  } finally { store.close(); }
});

test("removing a member unassigns their bugs; backups carry bugs", () => {
  const { store, project, lead, ids } = setup();
  try {
    const bug = store.reportBug(report(project.id, { assigneeId: ids.asha }), lead);
    store.actOnBug(bug.id, { action: "status", version: 1, status: "in_progress" }, lead);
    store.removeMember(ids.asha);
    const after = store.bug(bug.id);
    assert.equal(after.assigneeId, null); assert.equal(after.status, "open");
    assert.match(after.history.at(-1)!.message, /Asha left the team/);

    const saved = store.exportData(); assert.equal(saved.bugs.length, 1);
    store.actOnBug(bug.id, { action: "status", version: after.version, status: "wont_fix", note: "Not needed" }, lead);
    restoreBusinessRecords(store, saved, previewWorkspaceRestore(store, saved).fingerprint);
    assert.equal(store.bug(bug.id).status, "open", "restored from the backup");

    const { bugs: _b, ...older } = store.exportData();
    restoreBusinessRecords(store, older, previewWorkspaceRestore(store, older).fingerprint);
    assert.equal(store.bugs().length, 1, "an older backup keeps current bugs");
    assert.throws(() => previewWorkspaceRestore(store, { ...saved, bugs: [{ ...saved.bugs[0], projectId: "11111111-1111-4111-8111-111111111111" }] }), /unknown project/);
  } finally { store.close(); }
});
