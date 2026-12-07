import test from "node:test";
import assert from "node:assert/strict";
import { WorkspaceStore } from "../src/lib/store";
import { AccountStore } from "../src/lib/accounts";
import { agentInstructions, callTool, describeError, toolsFor, type AgentCaller } from "../src/lib/agent-tools";
import { allDeliverables, allTasks } from "../src/lib/model";
import { repoInstructions } from "../src/lib/repo-instructions";
import { restoreBusinessRecords, validateWorkspaceBackup, workspaceFingerprint } from "../src/lib/workspace-backup";
import example from "../src/lib/plan-example.json";

function setup() {
  const store = new WorkspaceStore(":memory:");
  const leadMember = store.saveMember({ name: "Akmal", role: "Lead", hoursPerWeek: 0 });
  const ravi = store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 0 });
  let p = store.importPlan(example, "plan.json");
  p = store.act(p.id, { action: "setTracking", version: p.version, trackingMode: "flexible", primaryOwnerId: leadMember.id, helperIds: [] });
  for (let index = 0; index < p.plan.assumptions.length; index++) p = store.act(p.id, { action: "resolveAssumption", version: p.version, index, resolved: true });
  const first = allTasks(p.plan)[0];
  p = store.act(p.id, { action: "assignTask", version: p.version, taskId: first.id, ownerId: ravi.id, helperIds: [] });
  p = store.act(p.id, { action: "approve", version: p.version, acknowledgeRisk: false });
  const auth = new AccountStore(store);
  const dev = auth.provision({ githubId: 2, login: "ravi", memberId: ravi.id, role: "developer", projectIds: [p.id] });
  const lead = auth.provision({ githubId: 1, login: "akmal", memberId: leadMember.id, role: "lead", projectIds: [] });
  const devCaller: AgentCaller = { viewer: dev, name: "Ravi", keyLabel: "Codex", origin: "https://hub.test" };
  const leadCaller: AgentCaller = { viewer: lead, name: "Akmal", keyLabel: "Claude", origin: "https://hub.test" };
  return { store, project: p, first, devCaller, leadCaller, raviId: ravi.id };
}
const call = (store: WorkspaceStore, caller: AgentCaller, name: string, args: unknown = {}) => callTool(store, caller, name, args) as Record<string, any>;
const refused = (fn: () => unknown, pattern: RegExp, status?: number) => assert.throws(fn, (e: unknown) => { const d = describeError(e); assert.match(d.message, pattern); if (status) assert.equal(d.status, status); return true; });

test("a developer's agent suggests a task; nothing in the plan changes until a Lead decides", () => {
  const { store, project, first, devCaller } = setup();
  try {
    assert.ok(toolsFor(devCaller.viewer).some((t) => t.name === "suggest_task"));
    const deliverable = allDeliverables(project.plan)[0];
    const before = allTasks(store.project(project.id).plan).length;
    const result = call(store, devCaller, "suggest_task", { projectId: project.id, title: "Add rate limiting to the contact form", why: "Spam bots can submit the form without limit.", deliverable: deliverable.title.toUpperCase(), relatedTaskKey: first.key, skill: "backend", estimateHours: [2, 4] });
    assert.equal(result.key, "SUG-1");
    assert.match(result.link, /tab=suggestions$/);
    assert.equal(allTasks(store.project(project.id).plan).length, before, "the plan is unchanged");
    const [saved] = store.suggestions(project.id);
    assert.equal(saved.deliverableId, deliverable.id); assert.equal(saved.relatedTaskId, first.id); assert.equal(saved.via, "Codex"); assert.equal(saved.suggestedBy, "Ravi");
    assert.match(store.activity(project.id)[0].message, /SUG-1 task suggested by Ravi/);
    assert.equal(store.activity(project.id)[0].via, "Codex");

    refused(() => call(store, devCaller, "suggest_task", { projectId: project.id, title: "Add rate limiting to the contact form", why: "The same suggestion again, twice." }), /already waiting/, 409);
    refused(() => call(store, devCaller, "suggest_task", { projectId: project.id, title: "Something", why: "Belongs to nothing that exists.", deliverable: "No such deliverable" }), /no deliverable/, 404);
    // The decision itself is not an agent tool for anyone.
    assert.ok(!toolsFor(devCaller.viewer).concat(toolsFor({ ...devCaller.viewer, role: "lead" })).some((t) => t.name !== "accept_task" && /accept|decide|dismiss/.test(t.name)), "no agent tool decides a suggestion");
    const context = call(store, devCaller, "get_project", { projectId: project.id });
    assert.deepEqual(context.taskSuggestions.map((s: { key: string; status: string }) => [s.key, s.status]), [["SUG-1", "pending"]]);
  } finally { store.close(); }
});

test("accepting on an approved plan proposes a revision that adds the task when applied", () => {
  const { store, project, devCaller } = setup();
  try {
    const deliverable = allDeliverables(project.plan)[0];
    call(store, devCaller, "suggest_task", { projectId: project.id, title: "Add rate limiting", why: "Spam bots can submit the form without limit." });
    const [suggestion] = store.suggestions(project.id);
    const current = store.project(project.id);
    assert.throws(() => store.decideSuggestion(project.id, suggestion.id, { decision: "accept", version: current.version - 1, deliverableId: deliverable.id, title: "Add rate limiting", description: "Limit contact form submissions.", skill: "backend", lowHours: 2, highHours: 4 }, "Akmal"), /changed/);
    const { suggestion: accepted } = store.decideSuggestion(project.id, suggestion.id, { decision: "accept", version: current.version, deliverableId: deliverable.id, title: "Add rate limiting", description: "Limit contact form submissions.", skill: "backend", lowHours: 2, highHours: 4 }, "Akmal");
    assert.equal(accepted.status, "accepted"); assert.match(accepted.decisionNote, /Revisions tab/);
    const proposal = store.pendingRevision(project.id);
    assert.ok(proposal, "a proposal waits for the Lead");
    assert.equal(allTasks(store.project(project.id).plan).length, allTasks(current.plan).length, "approved work is unchanged until the proposal is applied");
    assert.throws(() => store.decideSuggestion(project.id, suggestion.id, { decision: "dismiss", note: "" }, "Akmal"), /already accepted/);

    const latest = store.project(project.id);
    const applied = store.applyRevision(project.id, latest.version, { proposalId: proposal!.id, confirmScope: true, acknowledgeRisk: false });
    const added = allTasks(applied.plan).find((t) => t.title === "Add rate limiting");
    assert.ok(added, "the task is in the plan"); assert.equal(added!.status, "ready");
    assert.ok(allDeliverables(applied.plan).find((d) => d.id === deliverable.id)!.tasks.some((t) => t.id === added!.id));
  } finally { store.close(); }
});

test("accepting on a draft adds the task at once; dismissing keeps the reason", () => {
  const { store, devCaller, leadCaller } = setup();
  try {
    const draft = store.importPlan({ ...example, project: { ...example.project, title: "A second client site" } }, "second.json");
    const actor = { name: "Akmal", memberId: null };
    const a = store.suggestTask(draft.id, { title: "Write the privacy page", why: "The form collects personal data." }, actor);
    const b = store.suggestTask(draft.id, { title: "Translate into Tamil", why: "Not in scope for this release." }, actor);
    const deliverable = allDeliverables(draft.plan)[0];
    const { suggestion, project } = store.decideSuggestion(draft.id, a.id, { decision: "accept", version: draft.version, deliverableId: deliverable.id, title: "Write the privacy page", description: "Explain what the form collects.", skill: "any", lowHours: 1, highHours: 2 }, "Akmal");
    const task = allTasks(project.plan).find((t) => t.title === "Write the privacy page");
    assert.ok(task); assert.equal(suggestion.taskKey, task!.key); assert.match(suggestion.decisionNote, new RegExp(`as ${task!.key}`));
    const dismissed = store.decideSuggestion(draft.id, b.id, { decision: "dismiss", note: "Next release" }, "Akmal").suggestion;
    assert.equal(dismissed.status, "dismissed"); assert.equal(dismissed.decisionNote, "Next release");
    // A developer's agent cannot reach a draft it was not given.
    refused(() => call(store, devCaller, "suggest_task", { projectId: draft.id, title: "Anything", why: "Should not be possible here." }), /not found/, 404);
    assert.ok(call(store, leadCaller, "get_project", { projectId: draft.id }).taskSuggestions.length === 2);
  } finally { store.close(); }
});

test("suggestions are limited per person and survive a backup and restore", () => {
  const { store, project } = setup();
  try {
    const actor = { name: "Ravi", memberId: null };
    for (let i = 0; i < 10; i++) store.suggestTask(project.id, { title: `Idea number ${i}`, why: "Found while working on it." }, actor);
    assert.throws(() => store.suggestTask(project.id, { title: "One more idea", why: "Found while working on it." }, actor), /10 suggestions waiting/);
    const data = JSON.parse(JSON.stringify(store.exportData()));
    assert.equal(data.taskSuggestions.length, 10);
    validateWorkspaceBackup(data);
    store.suggestTask(project.id, { title: "After the backup", why: "Made after the backup was taken." }, { name: "Asha", memberId: null });
    restoreBusinessRecords(store, data, workspaceFingerprint(store.exportData()));
    assert.equal(store.suggestions(project.id).length, 10);
    // Older backups without suggestions keep the current ones.
    store.suggestTask(project.id, { title: "Kept across an old restore", why: "Made after the restore." }, { name: "Asha", memberId: null });
    const old = JSON.parse(JSON.stringify(store.exportData())); delete old.taskSuggestions;
    restoreBusinessRecords(store, old, workspaceFingerprint(store.exportData()));
    assert.equal(store.suggestions(project.id).length, 11);
  } finally { store.close(); }
});

test("whoami carries the working rules, and the repository block names the project only", () => {
  const { store, project, devCaller } = setup();
  try {
    const me = call(store, devCaller, "whoami");
    assert.equal(me.workingRules, agentInstructions(devCaller));
    assert.match(me.workingRules, /suggest_task/);
    assert.match(toolsFor(devCaller.viewer).find((t) => t.name === "whoami")!.description, /first/);
    const block = call(store, devCaller, "get_repo_instructions", { projectId: project.id }).text as string;
    assert.equal(block, repoInstructions(project, `https://hub.test/projects/${project.id}`));
    assert.match(block, new RegExp(project.id)); assert.match(block, /submit_task/);
    assert.doesNotMatch(block, /Ravi|Codex|dhk_/);
  } finally { store.close(); }
});
