import { z } from "zod";
import { agentInstructions, callTool, describeError, TOOL_NAMES, toolsFor, type AgentCaller } from "./agent-tools";
import { getPrompt, promptList } from "./agent-prompts";
import type { WorkspaceStore } from "./store";

/**
 * A small, stateless Model Context Protocol server over streamable HTTP: each POST carries JSON-RPC
 * messages and gets a JSON reply. Dev Hub offers tools and prompts (the daily loop as slash commands), so this
 * covers initialize, ping, tools/list, tools/call, prompts/list and prompts/get; notifications are accepted and
 * ignored. Authentication happens in the route.
 */
export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;
const SERVER_INFO = { name: "dev-hub", title: "Dev Hub", version: "1.0.0" };

type Id = string | number | null;
type Reply = { jsonrpc: "2.0"; id: Id; result?: unknown; error?: { code: number; message: string } };
const message = z.object({ jsonrpc: z.literal("2.0"), id: z.union([z.string(), z.number()]).optional(), method: z.string().min(1).max(100), params: z.record(z.string(), z.unknown()).optional() });
const callParams = z.object({ name: z.string().min(1).max(100), arguments: z.record(z.string(), z.unknown()).optional() });

const error = (id: Id, code: number, text: string): Reply => ({ jsonrpc: "2.0", id, error: { code, message: text } });

/** One tool result: readable text for any client, plus structured content for clients that use it. */
function toolResult(value: unknown) {
  const structured = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : { items: value };
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }], structuredContent: structured, isError: false };
}

function handleOne(raw: unknown, ctx: { store: WorkspaceStore; caller: AgentCaller }): Reply | null {
  const parsed = message.safeParse(raw);
  if (!parsed.success) {
    const id = raw && typeof raw === "object" && "id" in raw && (typeof raw.id === "string" || typeof raw.id === "number") ? raw.id : null;
    return error(id, -32600, "Invalid request");
  }
  const { id, method, params } = parsed.data;
  if (id === undefined) return null; // A notification, such as notifications/initialized: nothing to answer.
  switch (method) {
    case "initialize": {
      const asked = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
      const protocolVersion = (SUPPORTED_VERSIONS as readonly string[]).includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return { jsonrpc: "2.0", id, result: { protocolVersion, capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: agentInstructions(ctx.caller) } };
    }
    case "ping": return { jsonrpc: "2.0", id, result: {} };
    case "tools/list": return { jsonrpc: "2.0", id, result: { tools: toolsFor(ctx.caller.viewer) } };
    case "tools/call": {
      const call = callParams.safeParse(params);
      if (!call.success) return error(id, -32602, "tools/call needs a tool name");
      if (!TOOL_NAMES.includes(call.data.name)) return error(id, -32602, `Unknown tool: ${call.data.name}`);
      try { return { jsonrpc: "2.0", id, result: toolResult(callTool(ctx.store, ctx.caller, call.data.name, call.data.arguments ?? {})) }; }
      catch (failure) {
        const { message: text, status } = describeError(failure);
        if (status >= 500) console.error("Dev Hub agent tool failed:", call.data.name, failure instanceof Error ? failure.name : "Unknown error");
        return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], isError: true } };
      }
    }
    case "prompts/list": return { jsonrpc: "2.0", id, result: { prompts: promptList() } };
    case "prompts/get": {
      try { return { jsonrpc: "2.0", id, result: getPrompt(ctx.store, ctx.caller, params) }; }
      catch (failure) {
        const { message: text, status } = describeError(failure);
        if (status >= 500) console.error("Dev Hub agent prompt failed:", failure instanceof Error ? failure.name : "Unknown error");
        return error(id, status >= 500 ? -32603 : -32602, text);
      }
    }
    default: return error(id, -32601, `Method not found: ${method}`);
  }
}

/** Answers one JSON-RPC message or a batch. Returns null when nothing needs an answer (notifications only). */
export function handleMcp(body: unknown, ctx: { store: WorkspaceStore; caller: AgentCaller }): Reply | Reply[] | null {
  if (Array.isArray(body)) {
    if (!body.length || body.length > 20) return error(null, -32600, "Send between 1 and 20 messages at a time");
    const replies = body.map((m) => handleOne(m, ctx)).filter((r): r is Reply => r !== null);
    return replies.length ? replies : null;
  }
  return handleOne(body, ctx);
}
