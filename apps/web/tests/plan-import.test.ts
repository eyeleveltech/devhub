import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import example from "../src/lib/plan-example.json";
import { validatePlanDocument } from "../src/lib/plan-import";
import { planFileSchema } from "../src/lib/plan-document";
import { completeCodexKit } from "../src/lib/plan-format";
import { generateLocalPlan } from "../src/lib/planning";
import { allDeliverables, allTasks, projectInput } from "../src/lib/model";
import { WorkspaceStore } from "../src/lib/store";
import { readMutation } from "../src/lib/http";

test("the downloadable format matches the runtime schema and valid example", () => {
  const doc = validatePlanDocument(example);
  assert.equal(doc.features.length, 2); assert.equal(doc.features[1].scope, "later");
  assert.deepEqual(JSON.parse(readFileSync(new URL("../../../docs/templates/dev-hub-plan.schema.json", import.meta.url), "utf8")), planFileSchema());
  assert.deepEqual(JSON.parse(readFileSync(new URL("../../../docs/templates/dev-hub-plan.template.json", import.meta.url), "utf8")), example);
  assert.equal(readFileSync(new URL("../../../docs/templates/CODEX-PLAN-FORMAT.md", import.meta.url), "utf8").trim(), completeCodexKit().trim());
});

test("import preserves authored tasks and detailed future scope without regenerating a plan", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    const project = store.importPlan(example, "my-product.json");
    assert.equal(project.status, "draft"); assert.equal(project.plan.generatedBy, "import");
    assert.deepEqual(allTasks(project.plan).map((t) => t.title), example.plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks.map((t) => t.title))));
    assert.deepEqual(project.importedPlan!.document.features, example.features);
    assert.equal(project.plan.forecastDate, null); assert.equal(project.importedPlan!.document.project.startDate, "");
    assert.ok(allTasks(project.plan).every((t) => t.status === "ready" && !t.evidenceUrl));
    assert.ok(allDeliverables(project.plan).every((d) => !d.acceptedAt));
    assert.ok(project.plan.milestones.every((m) => !m.signedOffAt));
    assert.ok(project.plan.assumptions.some((a) => a.blocking && !a.resolved));
    assert.deepEqual(project.plan.milestones[0].deliverables[0].featureIds, ["F-sign-in"]);
    assert.notEqual(allTasks(project.plan)[0].id, "T-api");
  } finally { store.close(); }
});

test("identical import is idempotent, and changed content creates a separate draft", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    const first = store.importPlan(example, "first.json"); const again = store.importPlan(example, "renamed.json");
    assert.equal(first.id, again.id); assert.equal(store.projects().length, 1); assert.equal(store.activity(first.id).length, 1);
    const changed = structuredClone(example); changed.project.title = "A different release";
    assert.notEqual(store.importPlan(changed, "second.json").id, first.id); assert.equal(store.projects().length, 2);
  } finally { store.close(); }
});

test("imported details and per-platform work survive SQLite reopen and export", () => {
  const prefix = path.join(path.resolve(tmpdir()), "dev-hub-import-"); const dir = mkdtempSync(prefix);
  assert.ok(path.resolve(dir).startsWith(prefix)); let store = new WorkspaceStore(path.join(dir, "test.sqlite"));
  try {
    store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 40 });
    const doc = structuredClone(example); doc.project.startDate = "2030-01-07";
    const p = store.importPlan(doc, "codex-plan.json"); assert.ok(p.plan.forecastDate);
    store.close(); store = new WorkspaceStore(path.join(dir, "test.sqlite"));
    assert.deepEqual(store.project(p.id).importedPlan!.document, validatePlanDocument(doc));
    assert.deepEqual(store.exportData().projects[0].importedPlan!.document.features, doc.features);
  } finally { store.close(); assert.ok(path.resolve(dir).startsWith(prefix)); rmSync(dir, { recursive: true }); }
});

test("unknown fields, runtime completion claims, unsupported versions and invalid dates fail", () => {
  for (const mutation of [
    (d: any) => { d.schemaVersion = 2; },
    (d: any) => { d.project.status = "active"; },
    (d: any) => { d.plan.milestones[0].signedOffAt = "2030-01-01"; },
    (d: any) => { d.plan.milestones[0].deliverables[0].tasks[0].status = "done"; },
    (d: any) => { d.project.startDate = "2030-02-31"; },
    (d: any) => { d.project.startDate = "2030-02-01"; d.project.targetDate = "2030-01-01"; },
    (d: any) => { d.project.repositoryUrl = "http://127.0.0.1/internal"; },
  ]) { const d = structuredClone(example); mutation(d); assert.throws(() => validatePlanDocument(d)); }
});

test("invalid references, cycles, missing feature checks and incorrect platform coverage fail", () => {
  const mutations: ((d: any) => void)[] = [
    (d) => { d.features[1].id = d.features[0].id; },
    (d) => { d.features[0].dependencies = ["unknown"]; },
    (d) => { d.features[0].dependencies = [d.features[0].id]; },
    (d) => { d.features[0].platformWork.push(d.features[0].platformWork[0]); },
    (d) => { d.plan.milestones[0].deliverables[0].tasks[0].dependsOn = ["unknown"]; },
    (d) => { d.plan.milestones[0].deliverables[0].tasks[0].lowHours = 40; },
    (d) => { d.plan.milestones[1].dependsOnMilestones = []; },
    (d) => { d.plan.milestones[0].dependsOnMilestones = ["M-quality"]; },
    (d) => { d.plan.milestones[0].deliverables[0].featureIds = ["unknown"]; },
    (d) => { d.plan.milestones[0].deliverables[0].featureIds = ["F-mobile-alerts"]; },
    (d) => { for (const m of d.plan.milestones) for (const delivery of m.deliverables) delivery.featureIds = []; },
    (d) => { d.features[0].acceptanceCriteria.push("An additional required behavior must be covered."); },
    (d) => { d.features[0].platformWork[0].platform = "ios"; },
    (d) => { d.project.launchOrder = ["web-app", "web-app"]; },
    (d) => { d.plan.milestones[2].dependsOnMilestones = ["M-build"]; },
  ];
  for (const mutation of mutations) { const d = structuredClone(example); mutation(d); assert.throws(() => validatePlanDocument(d)); }
});

test("more than 12 features are retained while task and inventory limits remain explicit", () => {
  const doc = structuredClone(example);
  for (let i = 0; i < 20; i++) doc.features.push({ ...structuredClone(doc.features[1]), id: `F-later-${i}`, name: `Later feature ${i}` });
  const store = new WorkspaceStore(":memory:");
  try { const p = store.importPlan(doc, "large-plan.json"); assert.equal(p.importedPlan!.document.features.length, 22); } finally { store.close(); }
  while (doc.features.length <= 200) doc.features.push({ ...structuredClone(doc.features[1]), id: `F-limit-${doc.features.length}` });
  assert.throws(() => validatePlanDocument(doc));
});

test("a failed import leaves the workspace unchanged and approval still requires reviewed assumptions", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    const valid = store.importPlan(example, "good.json");
    const bad = validatePlanDocument(example); bad.features[0].dependencies = ["missing"];
    assert.throws(() => store.importPlan(bad, "bad.json")); assert.equal(store.projects().length, 1);
    assert.equal(store.project(valid.id).version, 1);
    assert.throws(() => store.act(valid.id, { action: "approve", version: 1, acknowledgeRisk: false }), /assumptions/);
  } finally { store.close(); }
});

test("the import body budget is separate from the default mutation limit and keeps same-origin checks", async () => {
  const make = (origin: string, size: number) => new Request("http://127.0.0.1:3100/api/plan-import", { method: "POST", headers: { host: "127.0.0.1:3100", origin, "content-type": "application/json" }, body: JSON.stringify({ text: "a".repeat(size) }) });
  assert.ok(await readMutation(make("http://127.0.0.1:3100", 100_000), 512_000));
  await assert.rejects(() => readMutation(make("http://127.0.0.1:3100", 100_000)), /96 KB/);
  await assert.rejects(() => readMutation(make("http://127.0.0.1:3100", 520_000), 512_000), /512 KB/);
  await assert.rejects(() => readMutation(make("https://attacker.example", 100), 512_000), /same-origin/);
});

function stagedDocument() {
  const input = projectInput.parse({ title: "Staged product", brief: "Deliver a customer workflow across a website and shared Android and iOS app using one API.", platforms: ["website", "android", "ios", "backend-api"], featureScopes: [{ name: "Customer sign-in", platforms: ["website", "android", "ios", "backend-api"] }], launchStrategy: "staggered", launchOrder: ["website", "android", "ios"], mobileCodebase: "shared", startDate: "", targetDate: "", holidays: [], repositoryUrl: "", provider: "local" });
  const generated = generateLocalPlan(input);
  const checks = generated.milestones.find((m) => m.phase === "build")!.deliverables[0].checks.map((c) => c.text);
  return {
    ...structuredClone(example), project: { ...example.project, title: input.title, brief: input.brief, platforms: input.platforms, launchStrategy: input.launchStrategy, launchOrder: input.launchOrder },
    features: [{ ...structuredClone(example.features[0]), id: "F-customer", name: "Customer sign-in", acceptanceCriteria: checks, platformWork: input.platforms.map((platform) => ({ platform, intent: "build", gaps: [] })) }],
    plan: { summary: generated.summary, assumptions: generated.assumptions.map(({ text, blocking }) => ({ text, blocking })), milestones: generated.milestones.map((m) => ({ id: m.id, title: m.title, description: m.description, phase: m.phase, platforms: m.platforms, dependsOnMilestones: m.dependsOnMilestones, deliverables: m.deliverables.map((d) => ({ id: d.id, title: d.title, platforms: d.platforms, checks: d.checks.map((c) => c.text), featureIds: m.phase === "build" ? ["F-customer"] : [], tasks: d.tasks.map(({ id, title, description, skill, lowHours, highHours, dependsOn }) => ({ id, title, description, skill, lowHours, highHours, dependsOn })) })) })) },
  };
}

test("multi-platform imports retain staged release order and reject later-client QA gates", () => {
  const doc = validatePlanDocument(stagedDocument()); assert.equal(doc.project.platforms.length, 4);
  const reversed = structuredClone(doc); reversed.project.launchOrder = ["ios", "android", "website"];
  assert.throws(() => validatePlanDocument(reversed), /launch order|later client QA/);
  const blocked = structuredClone(doc);
  const firstRelease = blocked.plan.milestones.find((m) => m.phase === "release" && m.platforms.join() === "website")!;
  firstRelease.dependsOnMilestones.push(blocked.plan.milestones.find((m) => m.phase === "quality" && m.platforms.join() === "ios")!.id);
  assert.throws(() => validatePlanDocument(blocked), /later client QA/);
});
