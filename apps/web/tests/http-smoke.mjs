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
for (const route of ["/", "/planner", "/projects", "/team", "/my-work", "/workload", "/reviews", "/bugs", "/repositories", "/settings"]) {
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
  const { backup } = await call("/api/backups", {}, "POST", 201); assert.match(backup.name, /^manual-\d{8}T\d{6}Z\.sqlite$/); assert.ok(backup.bytes > 0);
  const crossSiteBackup = await fetch(`${base}/api/backups`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); assert.equal(crossSiteBackup.status, 403);
  const settings = await fetch(`${base}/settings`).then((r) => r.text()); assertRendered(settings, "settings with backups"); assert.match(settings, /Automatic backups/); assert.match(settings, /Manual/);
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
{
  // A planner-made project exports and revises like an uploaded plan.
  assert.equal(multi.importedPlan.fileName, "Dev Hub planner"); assert.equal(multi.plan.generatedBy, "local");
  const multiRoute = `/api/projects/${multi.id}/revision`;
  const plan = await fetch(`${base}${multiRoute}?file=plan`).then((r) => r.json()); assert.equal(plan.revisionOf.projectId, multi.id);
  plan.plan.milestones.find((m) => m.phase === "build").deliverables[0].tasks.push({ id: "smoke-extra", title: "Smoke follow-up task", description: "Added through a planner project revision.", skill: "backend", lowHours: 2, highHours: 3, dependsOn: [] });
  const applied = (await call(multiRoute, { action: "applyDraft", version: multi.version, document: plan, fileName: "planner-revision.json", confirmScope: true })).project;
  assert.ok(applied.plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks)).some((t) => t.title === "Smoke follow-up task"));
  const multiPage = await fetch(`${base}/projects/${multi.id}?tab=revisions`).then((r) => r.text()); assertRendered(multiPage, "planner project revisions"); assert.match(multiPage, /Revisions/);
}
const kit = await fetch(`${base}/api/plan-format`); assert.equal(kit.status, 200); assert.match(kit.headers.get("content-disposition"), /PLAN-FORMAT/); assert.match(await kit.text(), /dev-hub.plan/);
const downloaded = await fetch(`${base}/api/plan-format?file=template`).then((r) => r.json()); assert.equal(downloaded.format, "dev-hub.plan");
const schema = await fetch(`${base}/api/plan-format?file=schema`).then((r) => r.json()); assert.equal(schema.properties.format.const, "dev-hub.plan");
assert.equal((await fetch(`${base}/api/plan-format?file=unknown`)).status, 404);
const importDocument = JSON.parse(readFileSync(new URL("../../../docs/templates/dev-hub-plan.template.json", import.meta.url), "utf8"));
importDocument.project.title = "Imported release";
importDocument.project.startDate = "2030-01-07";
const importPayload = { document: importDocument, fileName: "ai-plan.json" };
const preview = await call("/api/plan-import?preview=1", importPayload); assert.equal(preview.document.project.title, "Imported release");
const beforeImport = await fetch(`${base}/api/projects`).then((r) => r.json()); assert.equal(beforeImport.projects.length, 2, "Preview must not write a project");
const { project: imported } = await call("/api/plan-import", importPayload, "POST", 201);
assert.equal(imported.plan.generatedBy, "import"); assert.equal(imported.status, "draft"); assert.ok(imported.plan.forecastDate);
assert.deepEqual(imported.importedPlan.document.features, importDocument.features);
assert.deepEqual(imported.plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks.map((t) => t.title))), importDocument.plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks.map((t) => t.title))));
// The same file again opens the existing project and says so, rather than making a copy.
const repeated = await call("/api/plan-import", importPayload, "POST", 200); assert.equal(repeated.project.id, imported.id); assert.equal(repeated.existing, true);
assert.match(await fetch(`${base}/projects/${imported.id}?notice=existing`).then((r) => r.text()), /already imported, so Dev Hub opened its project/);
// A broken file lists every problem at once, each with where it is.
const brokenImport = structuredClone(importPayload); brokenImport.document.project.title = ""; delete brokenImport.document.plan.milestones[0].deliverables[0].tasks[0].lowHours;
const brokenResult = JSON.stringify(await call("/api/plan-import", brokenImport, "POST", 400)); assert.match(brokenResult, /This plan has 2 problems/); assert.match(brokenResult, /lowHours is missing/);
const importedPage = await fetch(`${base}/projects/${imported.id}`).then((r) => r.text()); assert.match(importedPage, /Imported release/); assert.match(importedPage, /Imported plan/); assert.match(importedPage, /Features/); assertRendered(importedPage, "imported plan workspace");
{
  const { bug } = await call("/api/bugs", { projectId: imported.id, title: "Smoke bug: form does not send", severity: "critical", environment: "staging", steps: "Open the contact page and press Send.", screenshotUrl: "https://example.com/shot.png" }, "POST", 201);
  assert.match(bug.key, /^BUG-\d+$/);
  await call("/api/bugs", { projectId: imported.id, title: "Bad", severity: "low", environment: "staging", steps: "x" }, "POST", 400);
  const started = (await call(`/api/bugs/${bug.id}`, { action: "status", version: bug.version, status: "in_progress" }, "PATCH")).bug;
  await call(`/api/bugs/${bug.id}`, { action: "status", version: bug.version, status: "fixed" }, "PATCH", 409);
  const fixed = (await call(`/api/bugs/${bug.id}`, { action: "status", version: started.version, status: "fixed", note: "Smoke fix" }, "PATCH")).bug; assert.equal(fixed.status, "fixed");
  const crossSiteBug = await fetch(`${base}/api/bugs/${bug.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "status", version: fixed.version, status: "verified" }) }); assert.equal(crossSiteBug.status, 403);
  const listPage = await fetch(`${base}/bugs?project=${imported.id}`).then((r) => r.text()); assertRendered(listPage, "bugs"); assert.match(listPage, /Smoke bug: form does not send/);
  const bugPage = await fetch(`${base}/bugs/${bug.id}`).then((r) => r.text()); assertRendered(bugPage, "bug detail"); assert.match(bugPage, /Smoke fix/); assert.match(bugPage, /Verify fix/);
  const reviewsPage = await fetch(`${base}/reviews`).then((r) => r.text()); assert.match(reviewsPage, /Bug fixes to check/);
  assert.match(await fetch(`${base}/bugs/00000000-0000-4000-8000-000000000000`).then((r) => r.text()), /That bug is not here/);
  await call(`/api/bugs/${bug.id}`, { action: "status", version: fixed.version, status: "verified" }, "PATCH");
}
assert.match(plannerHtml, /Upload plan/); assert.match(plannerHtml, /More options/); assert.match(plannerHtml, /Download planning kit/);
const badOriginImport = await fetch(`${base}/api/plan-import`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://attacker.example" }, body: JSON.stringify(importPayload) }); assert.equal(badOriginImport.status, 403);
const bundle = await fetch(`${base}/api/plan-format?file=bundle`); assert.equal(bundle.status, 200); assert.equal(bundle.headers.get("content-type"), "application/zip"); const zipped = new Uint8Array(await bundle.arrayBuffer()); assert.deepEqual([...zipped.slice(0, 4)], [80, 75, 3, 4]);
const validatorFile = await fetch(`${base}/api/plan-format?file=validator`); assert.equal(validatorFile.status, 200); assert.match(await validatorFile.text(), /validate-dev-hub-plan/);
const revisionRoute = `/api/projects/${imported.id}/revision`;
let currentImported = imported;
const revision = await fetch(`${base}${revisionRoute}?file=plan`).then((r) => r.json()); assert.equal(revision.revisionOf.projectId, imported.id); assert.equal(revision.plan.milestones[0].deliverables[0].tasks[0].id, "T-api");
const progress = await fetch(`${base}${revisionRoute}?file=progress`).then((r) => r.json()); assert.equal(progress.format, "dev-hub.progress"); assert.equal(progress.progress.tasks[0].id, "T-api");
revision.project.title = "Revised imported release";
const revisionPreview = await call(revisionRoute, { action: "preview", version: currentImported.version, document: revision, fileName: "revision.json" }); assert.equal(revisionPreview.report.conflicts.length, 0); assert.ok(revisionPreview.report.changes.some((c) => c.kind === "project"));
assert.equal((await fetch(`${base}/api/projects/${imported.id}`).then((r) => r.json())).project.title, "Imported release");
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
const exported = await fetch(`${base}/api/export`).then((r) => r.json()); assert.equal(exported.projects.length, 3); assert.ok(exported.activity.length >= 10); assert.deepEqual(exported.projects.find((p) => p.id === multi.id).featureScopes, platformPayload.featureScopes); assert.deepEqual(exported.projects.find((p) => p.id === imported.id).importedPlan.document.features, importDocument.features); assert.equal(exported.revisions.length, 3, "two on the imported plan, one on the planner project");
// Agents: page, notes, team rules, and the MCP endpoint. With sign-in off, agents act as the local Lead without a key;
// with sign-in on (as in CI), the signed-in Lead creates a key and the agent sends it.
{
  const signedIn = Boolean(process.env.DEV_HUB_TEST_COOKIE);
  const page = await fetch(`${base}/agents`); assert.equal(page.status, 200); const html = await page.text(); assert.match(html, signedIn ? /Your agent keys/ : /Connect an agent on this computer/); assertRendered(html, "/agents");
  const { notes } = await call(`/api/projects/${imported.id}/notes`, { text: "Use pnpm. Never push to main.", version: 0 }, "PUT");
  assert.equal(notes.version, 1);
  await call(`/api/projects/${imported.id}/notes`, { text: "Stale write", version: 0 }, "PUT", 409);
  await call("/api/team-rules", { text: "Submit every task with its PR link.", version: 0 }, "PUT");
  const notesCsrf = await fetch(`${base}/api/team-rules`, { method: "PUT", headers: { "Content-Type": "application/json", Origin: "https://attacker.example" }, body: JSON.stringify({ text: "x", version: 1 }) }); assert.equal(notesCsrf.status, 403);
  const agentKey = signedIn ? (await call("/api/agent-keys", { label: "Smoke agent" }, "POST", 201)).token : (await call("/api/agent-keys", { label: "Claude" }, "POST", 409), null);
  if (signedIn) assert.match(agentKey, /^dhk_/);
  const notesTab = await fetch(`${base}/projects/${imported.id}?tab=notes`).then((r) => r.text()); assert.match(notesTab, /Use pnpm\. Never push to main\./); assertRendered(notesTab, "project notes tab");

  const mcp = (body, headers = {}) => globalThis.fetch(`${base}/api/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(agentKey ? { Authorization: `Bearer ${agentKey}` } : {}), ...headers }, body: JSON.stringify(body) });
  if (signedIn) assert.equal((await mcp({ jsonrpc: "2.0", id: 1, method: "ping" }, { Authorization: "" })).status, 401, "agents need a key when sign-in is on");
  const rpc = async (method, params, id = 1) => { const r = await mcp({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) }); assert.equal(r.status, 200); return (await r.json()).result; };
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } });
  assert.equal(init.protocolVersion, "2025-06-18"); assert.match(init.instructions, /connected to Dev Hub/);
  assert.equal((await mcp({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  const tools = (await rpc("tools/list")).tools.map((t) => t.name); assert.ok(tools.includes("add_plan") && tools.includes("submit_task"));
  const context = await rpc("tools/call", { name: "get_project", arguments: { projectId: imported.id } });
  assert.equal(context.isError, false); assert.equal(context.structuredContent.projectNotes.text, "Use pnpm. Never push to main."); assert.equal(context.structuredContent.teamRules, "Submit every task with its PR link.");
  const refusedCall = await rpc("tools/call", { name: "get_project", arguments: { projectId: "00000000-0000-4000-8000-000000000000" } }); assert.equal(refusedCall.isError, true);
  const added = await rpc("tools/call", { name: "add_plan", arguments: { document: { ...importPayload.document, project: { ...importPayload.document.project, title: "Agent added release" } }, name: "smoke" } });
  assert.equal(added.isError, false, JSON.stringify(added.content)); assert.equal(added.structuredContent.status, "draft");
  const history = await fetch(`${base}/projects/${added.structuredContent.projectId}?tab=activity`).then((r) => r.text()); assert.match(history, /Agent/);
  // An agent adding a plan that is already here gets the existing project back.
  const again = await rpc("tools/call", { name: "add_plan", arguments: { document: { ...importPayload.document, project: { ...importPayload.document.project, title: "Agent added release" } }, name: "smoke" } });
  assert.equal(again.isError, false); assert.equal(again.structuredContent.existing, true); assert.equal(again.structuredContent.projectId, added.structuredContent.projectId);
  assert.equal((await mcp({ jsonrpc: "2.0", id: 9, method: "ping" }, { Origin: "https://attacker.example" })).status, 403, "web pages on other sites cannot call agents' endpoint");
  assert.equal((await globalThis.fetch(`${base}/api/mcp`)).status, 405);

  // Working rules arrive even when a client ignores the connect instructions; the repo block is on the notes tab.
  const me = await rpc("tools/call", { name: "whoami", arguments: {} }); assert.match(me.structuredContent.workingRules, /suggest_task/);
  assert.match(notesTab, /Keep agents in step from the repository/); assert.match(notesTab, new RegExp(`projectId: ${imported.id}`));
  // Task suggestions: an agent and a person suggest, the Lead decides in the browser.
  const draftId = added.structuredContent.projectId;
  const viaAgent = await rpc("tools/call", { name: "suggest_task", arguments: { projectId: draftId, title: "Add rate limiting to the form", why: "Spam bots can submit the contact form without limit." } });
  assert.equal(viaAgent.isError, false, JSON.stringify(viaAgent)); assert.match(viaAgent.structuredContent.key, /^SUG-\d+$/);
  const { suggestion: byPerson } = await call(`/api/projects/${draftId}/suggestions`, { title: "Write the privacy page", why: "The contact form collects personal data." }, "POST", 201);
  await call(`/api/projects/${draftId}/suggestions`, { title: "x", why: "short" }, "POST", 400);
  const suggestionsTab = await fetch(`${base}/projects/${draftId}?tab=suggestions`).then((r) => r.text()); assertRendered(suggestionsTab, "suggestions tab");
  assert.match(suggestionsTab, /Add rate limiting to the form/); assert.match(suggestionsTab, /Write the privacy page/);
  assert.match(await fetch(`${base}/reviews`).then((r) => r.text()), /Task suggestions to decide/);
  const draftProject = await fetch(`${base}/api/projects/${draftId}`).then((r) => r.json()).then((j) => j.project);
  const firstDeliverable = draftProject.plan.milestones[0].deliverables[0];
  const decisionCsrf = await fetch(`${base}/api/projects/${draftId}/suggestions/${byPerson.id}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://attacker.example" }, body: JSON.stringify({ decision: "dismiss" }) }); assert.equal(decisionCsrf.status, 403);
  const decided = await call(`/api/projects/${draftId}/suggestions/${byPerson.id}`, { decision: "accept", version: draftProject.version, deliverableId: firstDeliverable.id, title: "Write the privacy page", description: "Explain what the form collects and why.", skill: "any", lowHours: 1, highHours: 2 });
  assert.equal(decided.suggestion.status, "accepted"); assert.match(decided.suggestion.decisionNote, /Added to the draft plan as/);
  assert.ok(decided.project.plan.milestones[0].deliverables[0].tasks.some((t) => t.title === "Write the privacy page"));
  await call(`/api/projects/${draftId}/suggestions/${byPerson.id}`, { decision: "dismiss" }, "POST", 409);
  // Agents can export a planner-made project too.
  const plannerExport = await rpc("tools/call", { name: "export_plan", arguments: { projectId: project.id } }); assert.equal(plannerExport.isError, false, JSON.stringify(plannerExport.content));
}
{
  // Archive: hidden from lists and refused for changes, then restored. Drafts can be deleted; approved projects cannot.
  const multiNow = (await fetch(`${base}/api/projects/${multi.id}`).then((r) => r.json())).project;
  const archiveCsrf = await fetch(`${base}/api/projects/${multi.id}/archive`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://attacker.example" }, body: JSON.stringify({ archived: true, version: multiNow.version }) }); assert.equal(archiveCsrf.status, 403);
  const { project: archived } = await call(`/api/projects/${multi.id}/archive`, { archived: true, version: multiNow.version }); assert.ok(archived.archivedAt);
  assert.ok(!(await fetch(`${base}/api/projects`).then((r) => r.json())).projects.some((p) => p.id === multi.id), "archived projects leave the list");
  const projectsPage = await fetch(`${base}/projects`).then((r) => r.text()); assertRendered(projectsPage, "projects with archive"); assert.match(projectsPage, /Archived/);
  const archivedPage = await fetch(`${base}/projects/${multi.id}`).then((r) => r.text()); assertRendered(archivedPage, "archived project"); assert.match(archivedPage, /hidden from lists, agents and Workload/);
  await call(`/api/projects/${multi.id}/notes`, { text: "Should be refused", version: 0 }, "PUT", 409);
  const { project: restored } = await call(`/api/projects/${multi.id}/archive`, { archived: false, version: archived.version }); assert.equal(restored.archivedAt, null);
  const approved = (await fetch(`${base}/api/projects/${project.id}`).then((r) => r.json())).project; assert.match(JSON.stringify(await call(`/api/projects/${project.id}`, { version: approved.version }, "DELETE", 409)), /Archive approved projects/);
  const { project: scratch } = await call("/api/projects", { ...platformPayload, title: "Draft to delete" }, "POST", 201);
  await call(`/api/projects/${scratch.id}`, { version: scratch.version + 1 }, "DELETE", 409);
  await call(`/api/projects/${scratch.id}`, { version: scratch.version }, "DELETE");
  assert.equal((await fetch(`${base}/api/projects/${scratch.id}`)).status, 404);
}
console.log("HTTP smoke passed: pages, portable kit/validator downloads, exact import, plan/progress export, revision preview and draft apply, active proposals and approval, preserved project identity, history/export, stale-write and CSRF rejection, plus delivery review workflow, agent connections, task suggestions, planner-project revisions, duplicate and multi-problem uploads, archive/restore and draft deletion.");
