import { z } from "zod";
import { requireViewer } from "@/lib/access";
import { type Viewer } from "@/lib/accounts";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";
import { AppError } from "@/lib/workflow";
export const runtime = "nodejs";

/** A Lead records leave for anyone; a developer records and removes only their own. */
function assertMayManage(viewer: Viewer, memberId: string) {
  if (viewer.role !== "lead" && viewer.memberId !== memberId) throw new AppError("You can add or remove only your own leave. Ask your Lead for anyone else.", 403);
}
export async function GET(request: Request) {
  try { await requireViewer(request); return Response.json({ leave: getStore().leave() }); }
  catch (error) { return errorResponse(error); }
}
export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request); enforceLimit("availability", viewer.id);
    const body = await readMutation(request);
    const memberId = z.object({ memberId: z.string().uuid() }).parse(body).memberId;
    assertMayManage(viewer, memberId);
    return Response.json(getStore().addLeave(body), { status: 201 });
  } catch (error) { return errorResponse(error); }
}
export async function DELETE(request: Request) {
  try {
    const viewer = await requireViewer(request); enforceLimit("availability", viewer.id);
    const { id } = z.strictObject({ id: z.string().uuid() }).parse(await readMutation(request));
    const store = getStore(); const entry = store.leave().find((l) => l.id === id);
    if (!entry) throw new AppError("That leave entry no longer exists", 404);
    assertMayManage(viewer, entry.memberId);
    store.removeLeave(id); return Response.json({ removed: true });
  } catch (error) { return errorResponse(error); }
}
