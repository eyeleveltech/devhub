import test from "node:test";
import assert from "node:assert/strict";
import { WorkspaceStore } from "../src/lib/store";
import { AccountStore } from "../src/lib/accounts";
import { handleMcp, SUPPORTED_VERSIONS } from "../src/lib/mcp";
import type { AgentCaller } from "../src/lib/agent-tools";
import example from "../src/lib/plan-example.json";

function setup() {
  const store = new WorkspaceStore(":memory:");
  const lead = store.saveMember({ name: "Akmal", role: "Lead", hoursPerWeek: 0 });
  const dev = store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 0 });
  const project = store.importPlan(example, "plan.json");
  const auth = new AccountStore(store);
  const leadCaller: AgentCaller = { viewer: auth.provision({ githubId: 1, login: "akmal", memberId: lead.id, role: "lead", projectIds: [] }), name: "Akmal", keyLabel: "Claude" };
  const devCaller: AgentCaller = { viewer: auth.provision({ githubId: 2, login: "ravi", memberId: dev.id, role: "developer", projectIds: [project.id] }), name: "Ravi", keyLabel: "Codex" };
  return { store, project, leadCaller, devCaller };
}
const rpc = (id: number, method: string, params?: Record<string, unknown>) => ({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });

test("initialize agrees a protocol version and hands the agent its working rules", () => {
  const { store, devCaller } = setup();
  try {
    const reply = handleMcp(rpc(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "codex", version: "1" } }), { store, caller: devCaller }) as any;
    assert.equal(reply.result.protocolVersion, "2025-06-18");
    assert.deepEqual(reply.result.capabilities, { tools: { listChanged: false } });
    assert.match(reply.result.instructions, /You act as Ravi \(developer\)/);
    const unknown = handleMcp(rpc(2, "initialize", { protocolVersion: "1999-01-01" }), { store, caller: devCaller }) as any;
    assert.equal(unknown.result.protocolVersion, SUPPORTED_VERSIONS[0]);
    assert.equal(handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, { store, caller: devCaller }), null, "notifications get no reply");
    assert.deepEqual((handleMcp(rpc(3, "ping"), { store, caller: devCaller }) as any).result, {});
  } finally { store.close(); }
});

test("tools/list differs by role, and tools/call returns text plus structured content", () => {
  const { store, project, leadCaller, devCaller } = setup();
  try {
    const devTools = (handleMcp(rpc(1, "tools/list"), { store, caller: devCaller }) as any).result.tools.map((t: { name: string }) => t.name);
    const leadTools = (handleMcp(rpc(1, "tools/list"), { store, caller: leadCaller }) as any).result.tools.map((t: { name: string }) => t.name);
    assert.ok(leadTools.includes("add_plan") && !devTools.includes("add_plan"));
    const result = (handleMcp(rpc(2, "tools/call", { name: "get_project", arguments: { projectId: project.id } }), { store, caller: devCaller }) as any).result;
    assert.equal(result.isError, false);
    assert.equal(result.structuredContent.project.id, project.id);
    assert.equal(JSON.parse(result.content[0].text).project.title, project.title);
    const list = (handleMcp(rpc(3, "tools/call", { name: "list_projects" }), { store, caller: devCaller }) as any).result;
    assert.equal(list.structuredContent.items.length, 1, "lists are wrapped so structured content is an object");
  } finally { store.close(); }
});

test("refusals come back as tool errors the agent can read; protocol mistakes as JSON-RPC errors", () => {
  const { store, devCaller } = setup();
  try {
    const refused = (handleMcp(rpc(1, "tools/call", { name: "add_plan", arguments: { document: example } }), { store, caller: devCaller }) as any).result;
    assert.equal(refused.isError, true); assert.match(refused.content[0].text, /for Leads/);
    const bad = (handleMcp(rpc(2, "tools/call", { name: "get_project", arguments: {} }), { store, caller: devCaller }) as any).result;
    assert.equal(bad.isError, true); assert.match(bad.content[0].text, /projectId/);
    assert.equal((handleMcp(rpc(3, "tools/call", { name: "drop_tables" }), { store, caller: devCaller }) as any).error.code, -32602);
    assert.equal((handleMcp(rpc(4, "resources/list"), { store, caller: devCaller }) as any).error.code, -32601);
    assert.equal((handleMcp({ hello: "world" }, { store, caller: devCaller }) as any).error.code, -32600);
    const batch = handleMcp([rpc(5, "ping"), { jsonrpc: "2.0", method: "notifications/initialized" }, rpc(6, "ping")], { store, caller: devCaller }) as any[];
    assert.deepEqual(batch.map((r) => r.id), [5, 6]);
    assert.equal((handleMcp([], { store, caller: devCaller }) as any).error.code, -32600);
  } finally { store.close(); }
});
