import { requireViewer } from "@/lib/access";
import { assertReadProject } from "@/lib/accounts";
import { bugActor } from "@/lib/bug-access";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";
import { AppError } from "@/lib/workflow";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
function readable(viewer: Awaited<ReturnType<typeof requireViewer>>, id: string) {
  const store = getStore(); const bug = store.bug(id);
  try { assertReadProject(viewer, store.project(bug.projectId)); } catch { throw new AppError("Bug not found", 404); }
  return { store, bug };
}
export async function GET(request: Request, { params }: Context) {
  try { const viewer = await requireViewer(request); return Response.json({ bug: readable(viewer, (await params).id).bug }); }
  catch (error) { return errorResponse(error); }
}
/** Edit, assign or move a bug through its statuses; the rules for who may do what live in lib/bugs. */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const viewer = await requireViewer(request); const body = await readMutation(request); enforceLimit("bugs", viewer.id);
    const { store, bug } = readable(viewer, (await params).id);
    return Response.json({ bug: store.actOnBug(bug.id, body, bugActor(viewer, store)) });
  } catch (error) { return errorResponse(error); }
}
