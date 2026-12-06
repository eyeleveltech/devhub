import { z } from "zod";
import { accounts, agentKeys, requireViewer } from "@/lib/access";
import { agentKeyViews } from "@/lib/agent-key-views";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";
import { AppError } from "@/lib/workflow";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try { const viewer = await requireViewer(request); return Response.json(agentKeyViews(viewer, agentKeys(), accounts(), getStore()), { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return errorResponse(error); }
}
/** Creates a key for the signed-in person. The secret is in this response only. */
export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request); enforceLimit("agentKeys", viewer.id);
    if (viewer.id === "local") throw new AppError("Sign-in is not set up on this server, so agents connect here without a key.", 409);
    const { label } = z.strictObject({ label: z.string() }).parse(await readMutation(request));
    const created = agentKeys().create(viewer.id, label);
    return Response.json(created, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
