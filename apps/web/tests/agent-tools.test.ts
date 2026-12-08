import test from "node:test";
import assert from "node:assert/strict";
import { WorkspaceStore } from "../src/lib/store";
import { AccountStore, type Account } from "../src/lib/accounts";
import { agentInstructions, callTool, describeError, projectContext, toolsFor, type AgentCaller } from "../src/lib/agent-tools";
import { allTasks, type Project } from "../src/lib/model";
import { exportRevisionPlan } from "../src/lib/plan-revisions";
import example from "../src/lib/plan-example.json";
import { previewWorkspaceRestore, restoreBusinessRecords, validateWorkspaceBackup } from "../src/lib/workspace-backup";

/** An approved flexible project: Ravi owns the first task, Asha the second. */
function setup() {
  const store = new WorkspaceStore(":memory:");
  const leadMember = store.saveMember({ name: "Akmal", role: "Lead", hoursPerWeek: 0 });
  const ravi = store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 0 });
  const asha = store.saveMember({ name: "Asha", role: "Frontend", hoursPerWeek: 0 });
  let p = store.importPlan(example, "plan.json");
  p = store.act(p.id, { action: "setTracking", version: p.version, trackingMode: "flexible", primaryOwnerId: leadMember.id, helperIds: [] });
  for (let index = 0; index < p.plan.assumptions.length; index++) p = store.act(p.id, { action: "resolveAssumption", version: p.version, index, resolved: true });
  const [first, second] = allTasks(p.plan);
  p = store.act(p.id, { action: "assignTask", version: p.version, taskId: first.id, ownerId: ravi.id, helperIds: [] });
  p = store.act(p.id, { action: "assignTask", version: p.version, taskId: second.id, ownerId: asha.id, helperIds: [] });
  p = store.act(p.id, { action: "approve", version: p.version, acknowledgeRisk: false });
  const auth = new AccountStore(store);
  const lead = auth.provision({ githubId: 1, login: "akmal", memberId: leadMember.id, role: "lead", projectIds: [] });
  const dev = auth.provision({ githubId: 2, login: "ravi", memberId: ravi.id, role: "developer", projectIds: [p.id] });
  const logged: string[] = [];
  const caller = (viewer: Account, name: string, keyLabel = "Codex"): AgentCaller => ({ viewer, name, keyLabel, origin: "https://hub.test", log: (tool, summary) => logged.push(`${tool}: ${summary}`) });
  return { store, project: p, first, second, leadCaller: caller(lead, "Akmal", "Claude"), devCaller: caller(dev, "Ravi"), logged, ids: { ravi: ravi.id, asha: asha.id } };
}
const call = (store: WorkspaceStore, caller: AgentCaller, name: string, args: unknown = {}) => callTool(store, caller, name, args) as Record<string, any>;
const refused = (fn: () => unknown, pattern: RegExp, status?: number) => assert.throws(fn, (e: unknown) => { const d = describeError(e); assert.match(d.message, pattern); if (status) assert.equal(d.status, status); return true; });

test("a developer's agent sees only its tools and projects, and works its own task to review", () => {
  const { store, project, first, second, devCaller, logged } = setup();
  try {
    const names = toolsFor(devCaller.viewer).map((t) => t.name);
    assert.ok(names.includes("start_task") && names.includes("get_project"));
    assert.ok(!names.some((n) => ["add_plan", "propose_plan_change", "assign_task", "set_project_notes", "get_plan_format"].includes(n)), "Lead tools are hidden");
    refused(() => call(store, devCaller, "add_plan", { document: example }), /for Leads/, 403);
    refused(() => call(store, devCaller, "set_project_notes", { projectId: project.id, text: "x", version: 0 }), /for Leads/, 403);

    const work = call(store, devCaller, "my_work");
    assert.deepEqual(work.tasks.map((t: { key: string }) => t.key), [first.key]);
    assert.equal(call(store, devCaller, "list_projects").length, 1);

    call(store, devCaller, "start_task", { projectId: project.id, taskKey: first.key.toLowerCase() });
    refused(() => call(store, devCaller, "start_task", { projectId: project.id, taskKey: second.key }), /only a Ready task|assigned to you|already/i);
    refused(() => call(store, devCaller, "submit_task", { projectId: project.id, taskKey: first.key, notes: "short" }), /at least a sentence/, 400);
    const submitted = call(store, devCaller, "submit_task", { projectId: project.id, taskKey: first.key, notes: "Built the contact form and its validation.", evidenceUrl: "https://github.com/acme/site/pull/4" });
    assert.equal(submitted.task.status, "in_review");
    const history = store.activity(project.id);
    assert.match(history[0].message, /submitted for review.*by Ravi via Codex/i);
    assert.equal(history[0].via, "Codex");
    assert.deepEqual(logged, [`start_task: Started ${first.key}`, `submit_task: Submitted ${first.key} for review`]);

    refused(() => call(store, devCaller, "update_task", { projectId: project.id, taskKey: second.key, blocker: "Waiting" }), /assigned to you/, 403);
    const other = store.importPlan({ ...example, project: { ...example.project, title: "Another client site" } }, "other.json");
    refused(() => call(store, devCaller, "get_project", { projectId: other.id }), /not found/, 404);
  } finally { store.close(); }
});

test("only a Lead's agent accepts work or sends it back, always with feedback", () => {
  const { store, project, first, leadCaller, devCaller, logged } = setup();
  try {
    const devTools = toolsFor(devCaller.viewer).map((t) => t.name);
    assert.ok(!devTools.includes("accept_task") && !devTools.includes("request_changes"), "a developer's agent does not see review tools");
    const leadTools = toolsFor(leadCaller.viewer).map((t) => t.name);
    assert.ok(leadTools.includes("accept_task") && leadTools.includes("request_changes"));
    assert.ok(!leadTools.some((n) => /approve|verify|sign_?off/.test(n)), "plan approval, bug verification and sign-off stay in the browser");

    call(store, devCaller, "start_task", { projectId: project.id, taskKey: first.key });
    refused(() => call(store, leadCaller, "accept_task", { projectId: project.id, taskKey: first.key, feedback: "Checked the form and its PR." }), /Only work submitted for review/, 409);
    call(store, devCaller, "submit_task", { projectId: project.id, taskKey: first.key, notes: "Ready for a check, see the PR." });
    refused(() => call(store, devCaller, "accept_task", { projectId: project.id, taskKey: first.key, feedback: "Accepting my own work." }), /for Leads/, 403);
    refused(() => call(store, leadCaller, "accept_task", { projectId: project.id, taskKey: first.key, feedback: "ok" }), /at least a sentence/, 400);

    const sentBack = call(store, leadCaller, "request_changes", { projectId: project.id, taskKey: first.key, feedback: "The form has no error message for a bad email." });
    assert.equal(sentBack.task.status, "in_progress");
    assert.match(store.activity(project.id)[0].message, /changes requested.*by Akmal via Claude/i);
    // The developer's agent sees the Lead's feedback on its task.
    assert.match(call(store, devCaller, "get_task", { projectId: project.id, taskKey: first.key }).leadFeedback, /no error message/);

    call(store, devCaller, "submit_task", { projectId: project.id, taskKey: first.key, notes: "Added the error message and a test for it." });
    const accepted = call(store, leadCaller, "accept_task", { projectId: project.id, taskKey: first.key, feedback: "Checked the error message and the new test; meets the acceptance checks." });
    assert.equal(accepted.task.status, "done");
    assert.match(store.activity(project.id)[0].message, /accepted.*by Akmal via Claude/i);
    assert.ok(logged.includes(`request_changes: Asked for changes on ${first.key}`) && logged.includes(`accept_task: Accepted ${first.key}`));

    refused(() => call(store, leadCaller, "accept_task", { projectId: project.id, taskKey: first.key, feedback: "Accepting it a second time." }), /already accepted/, 409);
    refused(() => call(store, leadCaller, "request_changes", { projectId: project.id, taskKey: first.key, feedback: "Reopening accepted work here." }), /Only work submitted/, 409);
    // Accepted work cannot be edited by an agent either; reopening stays in the browser.
    refused(() => call(store, leadCaller, "update_task", { projectId: project.id, taskKey: first.key, notes: "Rewrite" }), /accepted/, 403);
  } finally { store.close(); }
});

test("a Lead's agent cannot accept its own person's work: submitted by them, owned by them, or helped on", () => {
  const { store, project, first, second, leadCaller, devCaller, ids } = setup();
  const leadId = leadCaller.viewer.memberId!;
  const task = (key: string) => allTasks(store.project(project.id).plan).find((t) => t.key === key)!;
  try {
    call(store, devCaller, "start_task", { projectId: project.id, taskKey: first.key });
    call(store, devCaller, "submit_task", { projectId: project.id, taskKey: first.key, notes: "Ready for a check, see the PR." });
    assert.equal(task(first.key).submittedById, ids.ravi, "Dev Hub records who submitted the work");
    call(store, leadCaller, "accept_task", { projectId: project.id, taskKey: first.key, feedback: "Checked Ravi's form and its PR against the checks." });

    // A Lead may work on Asha's task, but then their agent cannot also accept it.
    call(store, leadCaller, "start_task", { projectId: project.id, taskKey: second.key });
    call(store, leadCaller, "submit_task", { projectId: project.id, taskKey: second.key, notes: "Built the page and tested it on a phone." });
    assert.equal(task(second.key).submittedById, leadId);
    refused(() => call(store, leadCaller, "accept_task", { projectId: project.id, taskKey: second.key, feedback: "Checked my own page and it works." }), /is Akmal's own work \(they submitted it\), so Akmal's agent cannot accept it/, 403);
    assert.equal(task(second.key).status, "in_review", "the refused acceptance changed nothing");
    assert.match(agentInstructions(leadCaller), /cannot accept Akmal's own work/);
    // The person can still check it and accept it in the browser.
    let p = store.project(project.id);
    p = store.act(p.id, { action: "task", version: p.version, taskId: second.id, status: "done", evidenceUrl: "", notes: task(second.key).notes, reviewNotes: "Checked on a phone; meets the checks.", blocker: "" }, "akmal", leadId);
    assert.equal(task(second.key).status, "done");

    // Akmal owns the next task and Ravi helps; Ravi submits it, and it is still Akmal's own work.
    const third = allTasks(p.plan)[2];
    p = store.act(p.id, { action: "assignTask", version: p.version, taskId: third.id, ownerId: leadId, helperIds: [ids.ravi] });
    call(store, devCaller, "start_task", { projectId: project.id, taskKey: third.key });
    call(store, devCaller, "submit_task", { projectId: project.id, taskKey: third.key, notes: "Ran the test plan; results are in the notes." });
    refused(() => call(store, leadCaller, "accept_task", { projectId: project.id, taskKey: third.key, feedback: "Checked the test results in the notes." }), /\(they own it\)/, 403);
    // Sending work back is still allowed: it does not approve anything.
    assert.equal(call(store, leadCaller, "request_changes", { projectId: project.id, taskKey: third.key, feedback: "Add the results for the booking form too." }).task.status, "in_progress");

    const saved = JSON.parse(JSON.stringify(store.exportData()));
    assert.equal(validateWorkspaceBackup(saved).projects[0].plan.milestones[0].deliverables[0].tasks[0].submittedById, ids.ravi, "backups keep who submitted");
  } finally { store.close(); }
});

test("a Lead's agent cannot accept blocked work", () => {
  const { store, project, first, leadCaller, devCaller } = setup();
  try {
    call(store, devCaller, "start_task", { projectId: project.id, taskKey: first.key });
    call(store, devCaller, "submit_task", { projectId: project.id, taskKey: first.key, notes: "Ready for a check, see the PR." });
    call(store, devCaller, "update_task", { projectId: project.id, taskKey: first.key, blocker: "Waiting for the client's SMTP details" });
    refused(() => call(store, leadCaller, "accept_task", { projectId: project.id, taskKey: first.key, feedback: "Checked the form and its PR." }), /Resolve the blocker/);
    assert.equal(store.project(project.id).plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks)).find((t) => t.id === first.id)!.status, "in_review");
  } finally { store.close(); }
});

test("the Lead's agent adds plans as drafts, proposes changes to live plans, and keeps notes", () => {
  const { store, project, leadCaller, logged } = setup();
  try {
    assert.match(call(store, leadCaller, "get_plan_format").format, /importable Dev Hub plan/);
    const doc = structuredClone(example); doc.project.title = "Agent-added plan";
    const added = call(store, leadCaller, "add_plan", { document: doc, name: "Clinic plan" });
    assert.equal(added.status, "draft"); assert.match(added.link, /^https:\/\/hub\.test\/projects\//);
    assert.equal(store.activity(added.projectId)[0].via, "Claude");

    const revision = exportRevisionPlan(store.project(project.id)); revision.project.brief += " Add an operating note for the team.";
    const proposed = call(store, leadCaller, "propose_plan_change", { projectId: project.id, document: revision });
    assert.match(proposed.outcome, /Proposed/);
    assert.ok(store.pendingRevision(project.id), "a live plan gets a proposal, not a change");
    assert.equal(store.project(project.id).status, "active");

    const draftRevision = exportRevisionPlan(store.project(added.projectId)); draftRevision.project.brief += " Clarified the scope for launch.";
    assert.match(call(store, leadCaller, "propose_plan_change", { projectId: added.projectId, document: draftRevision }).outcome, /draft was revised/);
    assert.equal(store.project(added.projectId).status, "draft");

    const context = call(store, leadCaller, "get_project", { projectId: project.id });
    assert.equal(context.projectNotes.version, 0);
    call(store, leadCaller, "set_project_notes", { projectId: project.id, text: "Use pnpm. Never push to main.", version: 0 });
    refused(() => call(store, leadCaller, "set_project_notes", { projectId: project.id, text: "Stale", version: 0 }), /changed since/, 409);
    call(store, leadCaller, "set_team_rules", { text: "Commit messages in English.", version: 0 });
    assert.ok(logged.some((l) => l.startsWith("add_plan:")) && logged.some((l) => l.startsWith("set_team_rules:")));
  } finally { store.close(); }
});

test("a developer's agent reads the same project context, including notes and the team rules", () => {
  const { store, project, first, devCaller } = setup();
  try {
    store.saveProjectNotes(project.id, "Stack: Next.js 16. Test with pnpm test.", 0, "Akmal");
    store.saveTeamRules("Never push to main.", 0, "Akmal");
    const ctx = projectContext(store, devCaller, project.id);
    assert.equal(ctx.projectNotes.text, "Stack: Next.js 16. Test with pnpm test.");
    assert.equal(ctx.teamRules, "Never push to main.");
    const task = ctx.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks)).find((t) => t.key === first.key)!;
    assert.equal(task.owner, "Ravi");
    assert.ok(ctx.recentHistory.length > 0 && ctx.recentHistory.length <= 30);
    assert.match(agentInstructions(devCaller), /Work only on tasks assigned to Ravi/);
    assert.match(agentInstructions(devCaller), /cannot mark work done/);
    assert.doesNotMatch(agentInstructions(devCaller), /accept_task/);
  } finally { store.close(); }
});

test("assigning follows the browser's rules, and people are found by name", () => {
  const { store, project, first, leadCaller } = setup();
  try {
    // Approved flexible projects allow reassignment; approved scheduled ones book the new owner's hours, so they refuse someone without any.
    assert.equal(call(store, leadCaller, "assign_task", { projectId: project.id, taskKey: first.key, owner: "asha" }).task.owner, "Asha");
    refused(() => call(store, leadCaller, "assign_task", { projectId: project.id, taskKey: first.key, owner: "Nobody" }), /No team member/, 404);
    const scheduled: Project = store.importPlan({ ...example, project: { ...example.project, title: "Scheduled site" } }, "s.json");
    const t = allTasks(scheduled.plan)[0];
    const p = store.project(scheduled.id);
    store.db.prepare("UPDATE projects SET document=json_set(document,'$.status','active') WHERE id=?").run(p.id);
    refused(() => call(store, leadCaller, "assign_task", { projectId: p.id, taskKey: t.key, owner: "Asha" }), /Asha has no weekly hours/);
  } finally { store.close(); }
});

test("bugs: agents report and work bugs, but verifying, closing and reopening stay with the Lead in the browser", () => {
  const { store, project, first, leadCaller, devCaller } = setup();
  try {
    const reported = call(store, devCaller, "report_bug", { projectId: project.id, title: "Form does not send", severity: "high", environment: "staging", steps: "Open /contact and press Send.", relatedTaskKey: first.key, assignTo: "Ravi" });
    assert.equal(reported.key, "BUG-1");
    const bug = store.bugs()[0];
    assert.equal(bug.reportedBy, "Ravi via Codex"); assert.equal(bug.taskId, first.id);
    refused(() => call(store, devCaller, "report_bug", { projectId: project.id, title: "Other", severity: "low", environment: "staging", steps: "Steps here", assignTo: "Asha" }), /A Lead assigns/, 403);
    call(store, devCaller, "edit_bug", { bugKey: "bug-1", changes: { title: "Contact form does not send" } });
    const edited = store.bugs()[0];
    assert.equal(edited.title, "Contact form does not send");
    assert.equal(edited.taskId, first.id, "a partial edit keeps the fields it leaves out");
    assert.equal(edited.steps, bug.steps);
    call(store, devCaller, "update_bug", { bugKey: "BUG-1", status: "in_progress" });
    call(store, devCaller, "update_bug", { bugKey: "BUG-1", status: "fixed", note: "Fixed the submit handler, PR #5" });
    refused(() => call(store, devCaller, "update_bug", { bugKey: "BUG-1", status: "verified" }), /Invalid option|expected one of/i, 400);
    refused(() => call(store, leadCaller, "update_bug", { bugKey: "BUG-1", status: "open" }), /in the browser/, 403);
    call(store, devCaller, "update_bug", { bugKey: "BUG-1", status: "in_progress" });
    assert.equal(store.bugs()[0].status, "in_progress", "the assignee may say it is not fixed yet");
    assert.equal(call(store, leadCaller, "assign_bug", { bugKey: "BUG-1", assignTo: "Asha" }).bug.assignee, "Asha");
    assert.equal(call(store, devCaller, "list_bugs").length, 1);
    refused(() => call(store, devCaller, "get_bug", { bugKey: "BUG-99" }), /not a bug you can open/, 404);
  } finally { store.close(); }
});

test("every tool's input becomes a JSON schema an agent can read", () => {
  const { store, leadCaller } = setup();
  try {
    for (const t of toolsFor(leadCaller.viewer)) {
      assert.equal(t.inputSchema.type, "object", t.name);
      assert.ok(t.description.length > 20, t.name);
    }
    refused(() => call(store, leadCaller, "no_such_tool"), /no tool called/, 404);
  } finally { store.close(); }
});

test("get_project is a small summary by default, and list_tasks finds tasks one line each", () => {
  const { store, project, first, second, leadCaller, devCaller } = setup();
  try {
    const summary = call(store, devCaller, "get_project", { projectId: project.id });
    const full = call(store, devCaller, "get_project", { projectId: project.id, detail: "full" });
    assert.ok(JSON.stringify(summary).length < JSON.stringify(full).length, "the summary is smaller than the full view");
    assert.ok(summary.milestones.every((m: any) => m.deliverables.every((d: any) => !("tasks" in d) || !Array.isArray(d.tasks))), "the summary counts tasks instead of listing them");
    assert.ok(full.milestones[0].deliverables[0].tasks.length > 0);
    assert.match(summary.more, /list_tasks/);

    const ravis = call(store, devCaller, "list_tasks", { projectId: project.id, owner: "Ravi" });
    assert.deepEqual(ravis.tasks.map((t: { key: string }) => t.key), [first.key]);
    assert.deepEqual(call(store, devCaller, "list_tasks", { projectId: project.id, owner: "me" }).tasks.map((t: { key: string }) => t.key), [first.key]);
    assert.ok(!call(store, leadCaller, "list_tasks", { projectId: project.id, owner: "none" }).tasks.some((t: { key: string }) => t.key === first.key || t.key === second.key));
    assert.deepEqual(call(store, leadCaller, "list_tasks", { projectId: project.id, search: second.title }).tasks.map((t: { key: string }) => t.key), [second.key]);
    const limited = call(store, leadCaller, "list_tasks", { projectId: project.id, status: ["ready"], limit: 1 });
    assert.equal(limited.shown, 1); assert.ok(limited.total >= 2);
    refused(() => call(store, leadCaller, "list_tasks", { projectId: project.id, owner: "Nobody" }), /No team member/, 404);
  } finally { store.close(); }
});

test("next_task picks work in progress first, then ready work, and says why", () => {
  const { store, project, first, leadCaller, devCaller } = setup();
  try {
    const before = call(store, devCaller, "next_task");
    assert.equal(before.next.key, first.key); assert.match(before.reason, /is ready/); assert.ok(before.next.acceptanceChecks.length > 0);
    assert.ok(!("waitingForReview" in before), "only a Lead sees the review queue");
    call(store, devCaller, "start_task", { projectId: project.id, taskKey: first.key });
    assert.match(call(store, devCaller, "next_task", { projectId: project.id }).reason, /already in progress/);
    call(store, devCaller, "update_task", { projectId: project.id, taskKey: first.key, blocker: "Waiting for the client's copy" });
    const blocked = call(store, devCaller, "next_task");
    assert.equal(blocked.next, null); assert.deepEqual(blocked.blocked.map((t: { key: string }) => t.key), [first.key]); assert.match(blocked.reason, /blocked/);
    call(store, devCaller, "update_task", { projectId: project.id, taskKey: first.key, blocker: "" });
    call(store, devCaller, "submit_task", { projectId: project.id, taskKey: first.key, notes: "Built the contact form and its validation." });
    assert.deepEqual(call(store, leadCaller, "next_task").waitingForReview.map((t: { key: string }) => t.key), [first.key]);
    assert.equal(call(store, devCaller, "next_task").next, null);
  } finally { store.close(); }
});

test("post_update adds a dated status line without touching the notes, and survives a backup restore", () => {
  const { store, project, devCaller, logged } = setup();
  try {
    refused(() => call(store, devCaller, "post_update", { projectId: project.id, text: "short" }), /at least a sentence/, 400);
    const posted = call(store, devCaller, "post_update", { projectId: project.id, text: "Contact form is built; waiting on the client's copy." });
    assert.equal(posted.update.by, "Ravi"); assert.equal(posted.update.viaAgent, "Codex");
    const summary = call(store, devCaller, "get_project", { projectId: project.id });
    assert.equal(summary.latestUpdates[0].text, "Contact form is built; waiting on the client's copy.");
    assert.equal(summary.projectNotes.version, 0, "notes are untouched");
    assert.match(store.activity(project.id)[0].message, /^Status update · by Ravi: Contact form/);
    assert.ok(logged.some((l) => l.startsWith("post_update:")));
    const saved = store.exportData();
    assert.equal(saved.projectUpdates.length, 1);
    assert.equal(validateWorkspaceBackup(JSON.parse(JSON.stringify(saved))).projectUpdates?.length, 1);
    store.postUpdate(project.id, "A second update after the backup was made.", { name: "Akmal", memberId: null });
    restoreBusinessRecords(store, JSON.parse(JSON.stringify(saved)), previewWorkspaceRestore(store, saved).fingerprint);
    assert.deepEqual(store.projectUpdates(project.id).map((u) => u.text), ["Contact form is built; waiting on the client's copy."]);
  } finally { store.close(); }
});
