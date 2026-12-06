import { requireViewer } from "@/lib/access";
import { assertReadProject } from "@/lib/accounts";
import { bugActor } from "@/lib/bug-access";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

/** Everyone who can open the project sees its task suggestions. */
export async function GET(request: Request, context: Context) {
  try { const { id } = await context.params; const store = getStore(); assertReadProject(await requireViewer(request), store.project(id)); return Response.json({ suggestions: store.suggestions(id) }); }
  catch (error) { return errorResponse(error); }
}
/** Anyone who can open the project may suggest a task; nothing changes in the plan until a Lead accepts it. */
export async function POST(request: Request, context: Context) {
  try {
    const viewer = await requireViewer(request); enforceLimit("suggestions", viewer.id);
    const { id } = await context.params; const store = getStore(); assertReadProject(viewer, store.project(id));
    const body = await readMutation(request, 16_000); const actor = bugActor(viewer, store);
    return Response.json({ suggestion: store.suggestTask(id, body, { name: actor.name, memberId: actor.memberId }) }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
