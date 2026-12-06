import { z } from "zod";
import { requireLead, requireViewer } from "@/lib/access";
import { assertReadProject } from "@/lib/accounts";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const input = z.strictObject({ text: z.string(), version: z.number().int().nonnegative() });

/** Everyone who can open the project reads its notes; only a Lead writes them. */
export async function GET(request: Request, context: Context) {
  try { const { id } = await context.params; const store = getStore(); assertReadProject(await requireViewer(request), store.project(id)); return Response.json({ notes: store.projectNotes(id) }); }
  catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request, context: Context) {
  try {
    const viewer = await requireLead(request); enforceLimit("notes", viewer.id);
    const { id } = await context.params; const body = input.parse(await readMutation(request, 60_000));
    return Response.json({ notes: getStore().saveProjectNotes(id, body.text, body.version, viewer.login) });
  } catch (error) { return errorResponse(error); }
}
