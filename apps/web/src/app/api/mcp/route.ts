import { accounts, agentKeys, appOrigin, authenticationRequired } from "@/lib/access";
import { LOCAL_VIEWER } from "@/lib/accounts";
import { accountForKey, bearerToken } from "@/lib/agent-keys";
import type { AgentCaller } from "@/lib/agent-tools";
import { readJsonBody } from "@/lib/http";
import { handleMcp } from "@/lib/mcp";
import { PLAN_REQUEST_LIMIT } from "@/lib/plan-document";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";
import { AppError } from "@/lib/workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
const rpcError = (status: number, message: string, headers: Record<string, string> = {}) => json({ jsonrpc: "2.0", id: null, error: { code: status === 401 ? -32001 : -32000, message } }, status, headers);

/** Agents are programs, not browsers. A browser page from another site must never reach this endpoint. */
function foreignOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).host.toLowerCase() !== (request.headers.get("host") ?? "").trim().toLowerCase(); } catch { return true; }
}
function linkOrigin(request: Request) {
  try { return appOrigin(); } catch { return new URL(request.url).origin; }
}

/** Who is calling: the person behind a Bearer agent key, or the local Lead when sign-in is not configured. */
function caller(request: Request): AgentCaller & { keyId: string | null } {
  const store = getStore();
  if (!authenticationRequired()) return { viewer: LOCAL_VIEWER, name: "Local lead", keyLabel: "local agent", keyId: null };
  const found = accountForKey(agentKeys(), accounts(), bearerToken(request));
  if (!found) throw new AppError("Use a valid Dev Hub agent key: Authorization: Bearer dhk_…", 401);
  const member = store.members().find((m) => m.id === found.account.memberId);
  return { viewer: found.account, name: member?.name ?? found.account.login, keyLabel: found.key.label, keyId: found.key.id };
}

export async function POST(request: Request) {
  try {
    if (foreignOrigin(request)) return rpcError(403, "Requests from web pages on other sites are not accepted");
    const who = caller(request);
    const subject = who.keyId ?? "local";
    enforceLimit("agent", subject);
    const body = await readJsonBody(request, PLAN_REQUEST_LIMIT + 64_000);
    const reply = handleMcp(body, {
      store: getStore(),
      caller: {
        ...who, origin: linkOrigin(request),
        limit: (bucket) => enforceLimit(bucket, subject),
        log: (tool, summary) => { if (who.keyId) agentKeys().logAction(who.keyId, tool, summary); },
      },
    });
    return reply === null ? new Response(null, { status: 202, headers: { "Cache-Control": "no-store" } }) : json(reply);
  } catch (error) {
    if (error instanceof AppError) return rpcError(error.status, error.message, error.status === 401 ? { "WWW-Authenticate": 'Bearer realm="Dev Hub"' } : {});
    console.error("Dev Hub agent request failed:", error instanceof Error ? error.name : "Unknown error");
    return rpcError(500, "Dev Hub could not complete this request");
  }
}

const notAllowed = () => new Response(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
