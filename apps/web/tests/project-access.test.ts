import test from "node:test";
import assert from "node:assert/strict";
import example from "../src/lib/plan-example.json";
import { allTasks } from "../src/lib/model";
import { WorkspaceStore } from "../src/lib/store";
import { AccountStore, canReadProject } from "../src/lib/accounts";
import { validatePlanDocument } from "../src/lib/plan-import";
import { callTool, type AgentCaller } from "../src/lib/agent-tools";

test("a developer opens projects they have work in without a tick, and only those", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 40 });
    const vignesh = store.saveMember({ name: "Vignesh", role: "Full-stack", hoursPerWeek: 32 });
    const naif = store.saveMember({ name: "Naif", role: "Full-stack", hoursPerWeek: 32 });
    const doc = validatePlanDocument(example); doc.project.startDate = "2030-01-07";
    let project = store.importPlan(doc, "plan.json");
    const other = store.importPlan({ ...doc, project: { ...doc.project, title: "Someone else's project" } }, "other.json");
    for (let index = 0; index < project.plan.assumptions.length; index++) project = store.act(project.id, { action: "resolveAssumption", version: project.version, index, resolved: true });
    project = store.act(project.id, { action: "approve", version: project.version, acknowledgeRisk: true });
    const task = allTasks(project.plan)[0];
    project = store.act(project.id, { action: "assignTask", version: project.version, taskId: task.id, ownerId: vignesh.id, helperIds: [naif.id] });
    // Neither account has any project ticked.
    const auth = new AccountStore(store);
    const owner = auth.provision({ githubId: 2, login: "vignesh", memberId: vignesh.id, role: "developer", projectIds: [] });
    const helper = auth.provision({ githubId: 3, login: "naif", memberId: naif.id, role: "developer", projectIds: [] });
    assert.ok(canReadProject(owner, project), "the owner opens the project");
    assert.ok(canReadProject(helper, project), "a helper opens it too");
    for (const viewer of [owner, helper]) {
      const others = allTasks(other.plan).filter((t) => t.ownerId === viewer.memberId || t.helperIds?.includes(viewer.memberId));
      assert.equal(canReadProject(viewer, other), others.length > 0, "a project without their work stays closed unless ticked");
    }
    const agent: AgentCaller = { viewer: owner, name: "Vignesh", keyLabel: "Claude" };
    const work = callTool(store, agent, "my_work", {}) as { tasks: { key: string }[] };
    assert.ok(work.tasks.some((t) => t.key === task.key), "their agent sees the task");
    // Taking the work away closes the project again.
    project = store.act(project.id, { action: "assignTask", version: project.version, taskId: task.id, ownerId: store.members()[0].id, helperIds: [] });
    const stillWorks = allTasks(project.plan).some((t) => t.ownerId === naif.id || t.helperIds?.includes(naif.id));
    assert.equal(canReadProject(helper, project), stillWorks);
  } finally { store.close(); }
});
