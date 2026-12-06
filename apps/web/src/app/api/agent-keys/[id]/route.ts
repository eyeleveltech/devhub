import { agentKeys, requireViewer } from "@/lib/access";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

/** Revokes a key at once. A person revokes their own; a Lead revokes anyone's. */
export async function DELETE(request: Request, context: Context) {
  try {
    const viewer = await requireViewer(request); await readMutation(request); enforceLimit("agentKeys", viewer.id);
    const { id } = await context.params;
    const key = agentKeys().revoke(id, { accountId: viewer.id, lead: viewer.role === "lead" });
    return Response.json({ key: { id: key.id, revokedAt: key.revokedAt } });
  } catch (error) { return errorResponse(error); }
}
