import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const fetch=(url,init={})=>{const headers=new Headers(init.headers);if(process.env.DEV_HUB_TEST_COOKIE)headers.set("Cookie",process.env.DEV_HUB_TEST_COOKIE);return globalThis.fetch(url,{...init,headers});};

const base = process.env.DEV_HUB_TEST_URL || "http://127.0.0.1:3101";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const health = await fetch(`${base}/api/health`).then((r) => r.json());
assert.equal(health.testWorkspace, true, "Refusing to write test records into a non-test workspace");
function assertRendered(html, route) {
  assert.doesNotMatch(html, /id="__next_error__"/, `Failed document render: ${route}`);
  const payload = [...html.matchAll(/self\.__next_f\.push\((\[[^<]*?\])\)<\/script>/g)].map((match) => {
    try { const item = JSON.parse(match[1]); return item[0] === 1 ? item[1] : ""; } catch { return ""; }
  }).join("");
  assert.ok(payload.length > 0, `No React payload found for ${route}`);
  assert.doesNotMatch(payload, /(?:^|\n)[0-9a-f]+:E\{/, `Streamed Server Component error in ${route}`);
}
async function call(route, body, method = "POST", expected = 200) {
  const response = await fetch(`${base}${route}`, { method, headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify(body) });
  const json = await response.json(); assert.equal(response.status, expected, JSON.stringify(json)); return json;
}
for (const route of ["/", "/planner", "/projects", "/team", "/my-work", "/workload", "/reviews", "/repositories", "/settings"]) {
  const response = await fetch(base + route); assert.equal(response.status, 200, route); const html = await response.text(); assert.match(html, /Dev Hub/); assertRendered(html, route);
  // Every page gets a fresh script nonce, and every inline script carries it.
  const csp = response.headers.get("content-security-policy") ?? ""; const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  assert.ok(nonce && /frame-ancestors 'none'/.test(csp), `CSP missing on ${route}`);
  for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) assert.ok(tag.includes(`nonce="${nonce}"`), `Script without nonce on ${route}: ${tag.slice(0, 80)}`);
  assert.equal(response.headers.get("x-frame-options"), "DENY"); assert.equal(response.headers.get("x-content-type-options"), "nosniff");
}
{
  const api = await fetch(`${base}/api/health`); assert.equal(api.headers.get("x-content-type-options"), "nosniff", "API responses carry baseline headers");
  // Signed-in visitors are sent home from /login, so ask as a signed-out visitor.
  const login = await globalThis.fetch(`${base}/login?error=not-granted`); assert.match(await login.text(), /not connected to this workspace/, "Sign-in failures explain themselves");
}
await call("/api/team", { name: "Test lead", role: "Lead", hoursPerWeek: 40 }, "POST", 201);
const { member: developer } = await call("/api/team", { name: "Test developer", role: "Full-stack", hoursPerWeek: 32 }, "POST", 201);
let { project } = await call("/api/projects", { title: "Smoke-test website", brief: "Build a service website with a tested contact form and clear responsive pages for visitors.", kind: "website", features: ["Service pages", "Contact form"], startDate: "2030-01-07", targetDate: "", holidays: [], repositoryUrl: "", provider: "local" }, "POST", 201);
assert.equal(project.status, "draft"); assert.equal(project.plan.milestones.length, 5); assert.ok(project.plan.forecastDate);
const route = `/api/projects/${project.id}`;
await call(route, { action: "approve", version: project.version, acknowledgeRisk: false }, "PATCH", 400);
for (let index = 0; index < project.plan.assumptions.length; index++) ({ project } = await call(route, { action: "resolveAssumption", version: project.version, index, resolved: true }, "PATCH"));
({ project } = await call(route, { action: "approve", version: project.version, acknowledgeRisk: false }, "PATCH"));
assert.equal(project.status, "active");
const first = project.plan.milestones[0].deliverables[0];
for (const task of first.tasks) {
  for (const status of ["in_progress", "in_review", "done"]) ({ project } = await call(route, { action: "task", version: project.version, taskId: task.id, status, evidenceUrl: "https://example.com/spec", notes: "Verified smoke-test evidence", ...(status === "done" ? { reviewNotes: "Smoke-test review" } : {}), blocker: "" }, "PATCH"));
}
({ project } = await call(route, { action: "review", version: project.version, deliverableId: first.id, decision: "accept", checks: first.checks.map((c) => c.id), evidenceUrl: "https://example.com/spec", revision: "smoke-r1", notes: "Checked agreed scope" }, "PATCH"));
({ project } = await call(route, { action: "signOff", version: project.version, milestoneId: project.plan.milestones[0].id }, "PATCH"));
assert.ok(project.plan.milestones[0].signedOffAt);
const detail = await fetch(base + `/projects/${project.id}`).then((r) => r.text()); assert.match(detail, /Smoke-test website/); assertRendered(detail, "project workspace with activity");
await call(route, { action: "signOff", version: 1, milestoneId: project.plan.milestones[0].id }, "PATCH", 409);
{
  // Office calendar and leave: saved through the API, shown on the Team page, and refused when invalid or cross-origin.
  const office = { officeStart: "10:00", officeEnd: "18:30", breakMinutes: 90, focusPercent: 80, workingDays: [1, 2, 3, 4, 5, 6], saturdaysOff: [2, 4], holidays: [{ date: "2030-01-14", name: "Smoke holiday" }] };
  assert.deepEqual((await call("/api/calendar", office, "PUT")).calendar, office);
  await call("/api/calendar", { ...office, officeEnd: "09:00" }, "PUT", 400);
  const { leave } = await call("/api/leave", { memberId: developer.id, startDate: "2030-02-04", endDate: "2030-02-05", note: "Smoke leave" }, "POST", 201);
  await call("/api/leave", { memberId: developer.id, startDate: "2030-02-05", endDate: "2030-02-05" }, "POST", 409);
  const team = await fetch(`${base}/team`).then((r) => r.text()); assertRendered(team, "team with leave"); assert.match(team, /Smoke leave/); assert.match(team, /2nd and 4th Saturday off/);
  for (const weeks of [2, 8, 99]) {
    const workload = await fetch(`${base}/workload?weeks=${weeks}`).then((r) => r.text()); assertRendered(workload, `workload ${weeks}`);
    assert.match(workload, /Test developer/); assert.match(workload, /Project hours available/);
    assert.match(workload, new RegExp(`aria-current="page"[^>]*>${weeks === 99 ? 4 : weeks} weeks`), "an unknown period falls back to 4 weeks");
  }
  const crossSite = await fetch(`${base}/api/leave`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: leave.id }) }); assert.equal(crossSite.status, 403);
  await call("/api/leave", { id: leave.id }, "DELETE");
}
const csrf = await fetch(`${base}/api/team`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Forbidden", role: "Lead", hoursPerWeek: 1 }) }); assert.equal(csrf.status, 403);
const platformPayload = { title: "Staged customer product", brief: "Deliver customer sign-in across a public website and mobile clients using one shared account API.", platforms: ["website", "android", "ios", "backend-api"], workType: "new", featureScopes: [{ name: "Customer sign-in", platforms: ["website", "android", "ios", "backend-api"] }, { name: "Service pages", platforms: ["website"] }], launchStrategy: "staggered", launchOrder: ["website", "android", "ios"], mobileCodebase: "shared", startDate: "2030-01-07", targetDate: "", holidays: [], repositoryUrl: "", provider: "local" };
const { project: multi } = await call("/api/projects", platformPayload, "POST", 201);
assert.deepEqual(multi.platforms, platformPayload.platforms); assert.deepEqual(multi.featureScopes, platformPayload.featureScopes); assert.equal(multi.launchStrategy, "staggered"); assert.ok(multi.plan.forecastDate);
assert.equal(multi.plan.milestones.filter((m) => m.phase === "build" && m.platforms.includes("backend-api")).length, 1);
assert.equal(multi.plan.milestones.filter((m) => m.phase === "release").length, 4);
const reloaded = await fetch(`${base}/api/projects/${multi.id}`).then((r) => r.json()); assert.deepEqual(reloaded.project.launchOrder, platformPayload.launchOrder);
const multiHtml = await fetch(`${base}/projects/${multi.id}`).then((r) => r.text()); assert.match(multiHtml, /Staged customer product/); assert.match(multiHtml, /Android/); assert.match(multiHtml, /Requires:/); assertRendered(multiHtml, "multi-platform project workspace");
const plannerHtml = await fetch(`${base}/planner`).then((r) => r.text()); assert.match(plannerHtml, /Features by platform/); assert.match(plannerHtml, /How will it launch/); assert.doesNotMatch(plannerHtml, />Project type</); assertRendered(plannerHtml, "multi-platform planner");
await call("/api/projects", { ...platformPayload, featureScopes: [{ name: "Unmapped client", platforms: ["website"] }] }, "POST", 400);
const kit = await fetch(`${base}/api/plan-format`); assert.equal(kit.status, 200); assert.match(kit.headers.get("content-disposition"), /CODEX-PLAN-FORMAT/); assert.match(await kit.text(), /dev-hub.plan/);
const downloaded = await fetch(`${base}/api/plan-format?file=template`).then((r) => r.json()); assert.equal(downloaded.format, "dev-hub.plan");
const schema = await fetch(`${base}/api/plan-format?file=schema`).then((r) => r.json()); assert.equal(schema.properties.format.const, "dev-hub.plan");
assert.equal((await fetch(`${base}/api/plan-format?file=unknown`)).status, 404);
const importDocument = JSON.parse(readFileSync(new URL("../../../docs/templates/dev-hub-plan.template.json", import.meta.url), "utf8"));
importDocument.project.title = "Imported Codex release";
importDocument.project.startDate = "2030-01-07";
const importPayload = { document: importDocument, fileName: "codex-plan.json" };
const preview = await call("/api/plan-import?preview=1", importPayload); assert.equal(preview.document.project.title, "Imported Codex release");
const beforeImport = await fetch(`${base}/api/projects`).then((r) => r.json()); assert.equal(beforeImport.projects.length, 2, "Preview must not write a project");
const { project: imported } = await call("/api/plan-import", importPayload, "POST", 201);
assert.equal(imported.plan.generatedBy, "import"); assert.equal(imported.status, "draft"); assert.ok(imported.plan.forecastDate);
assert.deepEqual(imported.importedPlan.document.features, importDocument.features);
assert.deepEqual(imported.plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks.map((t) => t.title))), importDocument.plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks.map((t) => t.title))));
const { project: repeated } = await call("/api/plan-import", importPayload, "POST", 201); assert.equal(repeated.id, imported.id);
const brokenImport = structuredClone(importPayload); brokenImport.document.plan.milestones[0].deliverables[0].featureIds = ["unknown"];
await call("/api/plan-import", brokenImport, "POST", 400);
const importedPage = await fetch(`${base}/projects/${imported.id}`).then((r) => r.text()); assert.match(importedPage, /Imported Codex release/); assert.match(importedPage, /Imported plan/); assert.match(importedPage, /Features/); assertRendered(importedPage, "imported plan workspace");
assert.match(plannerHtml, /Upload Codex plan/); assert.match(plannerHtml, /Download Codex planning kit/);
const badOriginImport = await fetch(`${base}/api/plan-import`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://attacker.example" }, body: JSON.stringify(importPayload) }); assert.equal(badOriginImport.status, 403);
const bundle = await fetch(`${base}/api/plan-format?file=bundle`); assert.equal(bundle.status, 200); assert.equal(bundle.headers.get("content-type"), "application/zip"); const zipped = new Uint8Array(await bundle.arrayBuffer()); assert.deepEqual([...zipped.slice(0, 4)], [80, 75, 3, 4]);
const validatorFile = await fetch(`${base}/api/plan-format?file=validator`); assert.equal(validatorFile.status, 200); assert.match(await validatorFile.text(), /validate-dev-hub-plan/);
const revisionRoute = `/api/projects/${imported.id}/revision`;
let currentImported = imported;
const revision = await fetch(`${base}${revisionRoute}?file=plan`).then((r) => r.json()); assert.equal(revision.revisionOf.projectId, imported.id); assert.equal(revision.plan.milestones[0].deliverables[0].tasks[0].id, "T-api");
const progress = await fetch(`${base}${revisionRoute}?file=progress`).then((r) => r.json()); assert.equal(progress.format, "dev-hub.progress"); assert.equal(progress.progress.tasks[0].id, "T-api");
revision.project.title = "Revised imported release";
const revisionPreview = await call(revisionRoute, { action: "preview", version: currentImported.version, document: revision, fileName: "revision.json" }); assert.equal(revisionPreview.report.conflicts.length, 0); assert.ok(revisionPreview.report.changes.some((c) => c.kind === "project"));
assert.equal((await fetch(`${base}/api/projects/${imported.id}`).then((r) => r.json())).project.title, "Imported Codex release");
({ project: currentImported } = await call(revisionRoute, { action: "applyDraft", version: currentImported.version, document: revision, fileName: "revision.json", confirmScope: true })); assert.equal(currentImported.id, imported.id); assert.equal(currentImported.title, "Revised imported release");
await call(revisionRoute, { action: "applyDraft", version: imported.version, document: revision, fileName: "stale.json", confirmScope: true }, "POST", 409);
await call("/api/plan-import", { document: revision, fileName: "revision.json" }, "POST", 400);
const importedActions = `/api/projects/${imported.id}`;
for (let index = 0; index < currentImported.plan.assumptions.length; index++) ({ project: currentImported } = await call(importedActions, { action: "resolveAssumption", version: currentImported.version, index, resolved: true }, "PATCH"));
({ project: currentImported } = await call(importedActions, { action: "approve", version: currentImported.version, acknowledgeRisk: false }, "PATCH"));
const activeRevision = await fetch(`${base}${revisionRoute}?file=plan`).then((r) => r.json()); activeRevision.project.brief += " Confirm the agreed operating notes.";
const { proposal } = await call(revisionRoute, { action: "propose", version: currentImported.version, document: activeRevision, fileName: "active-revision.json" }, "POST", 201);
assert.equal((await fetch(`${base}/api/projects/${imported.id}`).then((r) => r.json())).project.brief, currentImported.brief);
const pending = await fetch(`${base}${revisionRoute}`).then((r) => r.json()); assert.equal(pending.proposal.id, proposal.id); assert.ok(pending.report.changes.length);
await call(revisionRoute, { action: "apply", version: currentImported.version, proposalId: proposal.id, confirmScope: false }, "PATCH", 400);
({ project: currentImported } = await call(revisionRoute, { action: "apply", version: currentImported.version, proposalId: proposal.id, confirmScope: true }, "PATCH")); assert.equal(currentImported.status, "active"); assert.equal(currentImported.id, imported.id);
const revisions = await fetch(`${base}${revisionRoute}`).then((r) => r.json()); assert.equal(revisions.proposal, null); assert.equal(revisions.history.filter((r) => r.status === "applied").length, 2);
const revisedHtml = await fetch(`${base}/projects/${imported.id}`).then((r) => r.text()); assert.match(revisedHtml, /Revisions/); assertRendered(revisedHtml, "revised project workspace");
const revisionCsrf = await fetch(`${base}${revisionRoute}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://attacker.example" }, body: JSON.stringify({ action: "preview", version: currentImported.version, document: activeRevision, fileName: "blocked.json" }) }); assert.equal(revisionCsrf.status, 403);
const exported = await fetch(`${base}/api/export`).then((r) => r.json()); assert.equal(exported.projects.length, 3); assert.ok(exported.activity.length >= 10); assert.deepEqual(exported.projects.find((p) => p.id === multi.id).featureScopes, platformPayload.featureScopes); assert.deepEqual(exported.projects.find((p) => p.id === imported.id).importedPlan.document.features, importDocument.features); assert.equal(exported.revisions.length, 2);
console.log("HTTP smoke passed: pages, portable kit/validator downloads, exact import, plan/progress export, revision preview and draft apply, active proposals and approval, preserved project identity, history/export, stale-write and CSRF rejection, plus delivery review workflow.");
