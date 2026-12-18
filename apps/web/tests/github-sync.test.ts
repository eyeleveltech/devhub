import test from "node:test";
import assert from "node:assert/strict";
import example from "../src/lib/plan-example.json";
import { allTasks, today, type Project } from "../src/lib/model";
import { WorkspaceStore } from "../src/lib/store";
import { AccountStore } from "../src/lib/accounts";
import { validatePlanDocument } from "../src/lib/plan-import";
import { keysIn, planMoves, type PullSummary } from "../src/lib/github-sync";
import { syncGithubWork } from "../src/lib/github-runner";

const REPO = "https://github.com/example/web";

/** An approved example plan connected to one repository, with a developer who signs in as "dev". */
function setup() {
  const store = new WorkspaceStore(":memory:");
  store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 40 });
  const dev = store.saveMember({ name: "Developer", role: "Full-stack", hoursPerWeek: 32 });
  new AccountStore(store).provision({ githubId: 2, login: "dev", memberId: dev.id, role: "developer", projectIds: [] });
  const doc = validatePlanDocument(example); doc.project.startDate = today();
  let project = store.importPlan(doc, "plan.json");
  for (let i = 0; i < project.plan.assumptions.length; i++) project = store.act(project.id, { action: "resolveAssumption", version: project.version, index: i, resolved: true });
  project = store.act(project.id, { action: "approve", version: project.version, acknowledgeRisk: true });
  project = store.act(project.id, { action: "repositories", version: project.version, repositoryUrls: [REPO] });
  return { store, project, devId: dev.id };
}

type Pull = { number: number; title: string; branch?: string; state?: "open" | "closed"; draft?: boolean; merged?: boolean; updated?: string; author?: string };
const later = () => new Date(Date.now() + 60_000).toISOString();
/** A fake GitHub: the pull request list, each pull request, and passing checks. */
function github(list: Pull[]): typeof fetch {
  const body = (p: Pull) => ({ number: p.number, title: p.title, html_url: `${REPO}/pull/${p.number}`, state: p.state ?? "open", draft: p.draft ?? false, merged: p.merged ?? false, merged_at: p.merged ? later() : null, updated_at: p.updated ?? later(), head: { ref: p.branch ?? "main", sha: "a".repeat(40) }, user: { login: p.author ?? "dev" } });
  return (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes("/pulls?state=all")) return Response.json(list.map(body));
    const one = url.match(/\/pulls\/(\d+)$/); if (one) return Response.json(body(list.find((p) => p.number === Number(one[1]))!));
    if (url.endsWith("/check-runs?per_page=100")) return Response.json({ total_count: 1, check_runs: [{ status: "completed", conclusion: "success" }] });
    if (url.endsWith("/status")) return Response.json({ state: "success", total_count: 0 });
    return new Response("", { status: 404 });
  }) as typeof fetch;
}
const task = (store: WorkspaceStore, project: Project, index: number) => allTasks(store.project(project.id).plan)[index];

test("task keys are found in titles and branches, however they are written", () => {
  assert.deepEqual(keysIn({ title: "DEV-012: Login screen", branch: "feature/dev-12-login" }), ["DEV-12"]);
  assert.deepEqual(keysIn({ title: "Fix DEV-3 and dev_7", branch: "main" }), ["DEV-3", "DEV-7"]);
  assert.deepEqual(keysIn({ title: "Bump version 2-1", branch: "release-2026" }), ["RELEASE-2026"]);
});

test("opening a draft starts the task; ready for review submits it with the pull request as evidence", async () => {
  const { store, project, devId } = setup();
  try {
    const first = task(store, project, 0);
    await syncGithubWork(store, { fetcher: github([]) }); // the first check sets the start line
    await syncGithubWork(store, { fetcher: github([{ number: 5, title: `${first.key}: API`, draft: true }]) });
    let t = task(store, project, 0);
    assert.equal(t.status, "in_progress"); assert.equal(t.codeLink?.number, 5); assert.equal(t.codeLink?.draft, true);
    const line = store.activity(project.id)[0];
    assert.equal(line.message, `GitHub: ${first.key} linked PR #5, work started`); assert.equal(line.via, "GitHub");

    const version = store.project(project.id).version;
    await syncGithubWork(store, { fetcher: github([{ number: 5, title: `${first.key}: API`, draft: true }]) });
    assert.equal(store.project(project.id).version, version, "nothing changed, so nothing is saved");

    await syncGithubWork(store, { fetcher: github([{ number: 5, title: `${first.key}: API` }]) });
    t = task(store, project, 0);
    assert.equal(t.status, "in_review");
    assert.equal(t.evidenceUrl, `${REPO}/pull/5`); assert.equal(t.notes, `PR #5: ${first.key}: API`);
    assert.equal(t.submittedById, devId, "the pull request's author submitted it");
    assert.equal(t.codeLink?.checkSummary, "Passing");

    // A Lead's change request is not undone by the next check of the same open pull request.
    let p = store.project(project.id);
    p = store.act(p.id, { action: "task", version: p.version, taskId: t.id, status: "in_progress", evidenceUrl: t.evidenceUrl, notes: t.notes, reviewNotes: "Handle the empty list", blocker: "" });
    await syncGithubWork(store, { fetcher: github([{ number: 5, title: `${first.key}: API` }]) });
    assert.equal(task(store, project, 0).status, "in_progress");

    // Merging is a new signal, so it submits again.
    await syncGithubWork(store, { fetcher: github([{ number: 5, title: `${first.key}: API`, state: "closed", merged: true }]) });
    t = task(store, project, 0);
    assert.equal(t.status, "in_review"); assert.equal(t.codeLink?.state, "merged");
  } finally { store.close(); }
});

test("GitHub follows the same rules as a person and leaves older or unrelated work alone", async () => {
  const { store, project } = setup();
  try {
    const [first, second] = [task(store, project, 0), task(store, project, 1)];
    await syncGithubWork(store, { fetcher: github([]) });
    const before = store.project(project.id).version;
    await syncGithubWork(store, { fetcher: github([
      { number: 1, title: `${first.key}: old work`, updated: "2020-01-01T00:00:00Z" },
      { number: 2, title: "Closed without merging", branch: `${first.key.toLowerCase()}-try`, state: "closed" },
      { number: 3, title: "DEV-999 is not in this plan" },
    ]) });
    assert.equal(store.project(project.id).version, before, "older, closed and unknown pull requests change nothing");
    assert.equal(task(store, project, 0).status, "ready");

    // The second task waits on the first: it is linked, but not started.
    await syncGithubWork(store, { fetcher: github([{ number: 7, title: "Web screens", branch: `${second.key.toLowerCase()}-web` }]) });
    const t = task(store, project, 1);
    assert.equal(t.status, "ready"); assert.equal(t.codeLink?.number, 7);
    assert.match(store.activity(project.id)[0].message, new RegExp(`${second.key} linked PR #7, not moved: Complete this task's dependencies`));
  } finally { store.close(); }
});

test("a repository shared by two projects never moves either project's tasks", async () => {
  const { store, project } = setup();
  try {
    const doc = validatePlanDocument(example); doc.project.startDate = today(); doc.project.title = "Second project";
    let other = store.importPlan(doc, "plan.json");
    for (let i = 0; i < other.plan.assumptions.length; i++) other = store.act(other.id, { action: "resolveAssumption", version: other.version, index: i, resolved: true });
    other = store.act(other.id, { action: "approve", version: other.version, acknowledgeRisk: true });
    store.act(other.id, { action: "repositories", version: other.version, repositoryUrls: [REPO] });
    await syncGithubWork(store, { fetcher: github([]) });
    const result = await syncGithubWork(store, { fetcher: github([{ number: 5, title: `${task(store, project, 0).key}: API` }]) });
    assert.equal(task(store, project, 0).status, "ready");
    assert.match(result.errors.join(" "), /more than one project/);
    assert.match(store.githubSync().lastError ?? "", /more than one project/);
  } finally { store.close(); }
});

test("planMoves only reacts to a change it has not recorded", () => {
  const { store, project } = setup();
  try {
    const p = store.project(project.id); const first = allTasks(p.plan)[0];
    const pull = (state: PullSummary["state"]): PullSummary => ({ repositoryUrl: REPO, number: 5, title: first.key, url: `${REPO}/pull/5`, state, branch: "main", sha: "a".repeat(40), author: "dev", updatedAt: later() });
    const since = new Date().toISOString();
    assert.deepEqual(planMoves(p, [pull("draft")], since).map((m) => [m.start, m.submit]), [[true, false]]);
    assert.deepEqual(planMoves(p, [pull("ready")], since).map((m) => [m.start, m.submit]), [[true, true]]);
    assert.deepEqual(planMoves(p, [pull("merged")], since).map((m) => [m.start, m.submit]), [[true, true]]);
    allTasks(p.plan)[0].codeLink = { url: `${REPO}/pull/5`, repositoryUrl: REPO, kind: "pull", number: 5, state: "open", draft: false };
    assert.deepEqual(planMoves(p, [pull("ready")], since), [], "already recorded as ready");
    allTasks(p.plan)[0].codeLink = { url: `${REPO}/pull/9`, repositoryUrl: REPO, kind: "pull", number: 9 };
    assert.deepEqual(planMoves(p, [pull("ready")], since), [], "the task is linked to other work");
  } finally { store.close(); }
});
