import { requireLead } from "@/lib/access";
import { bugActor } from "@/lib/bug-access";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; suggestionId: string }> };

/** A Lead accepts a suggestion (it enters the plan through a revision) or dismisses it. A Lead's agent does the same through decide_suggestion. */
export async function POST(request: Request, context: Context) {
  try {
    const viewer = await requireLead(request); enforceLimit("suggestions", viewer.id);
    const { id, suggestionId } = await context.params; const store = getStore();
    const body = await readMutation(request, 16_000);
    return Response.json(store.decideSuggestion(id, suggestionId, body, bugActor(viewer, store).name));
  } catch (error) { return errorResponse(error); }
}
