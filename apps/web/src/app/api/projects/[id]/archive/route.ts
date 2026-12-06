import { z } from "zod";
import { requireLead } from "@/lib/access";
import { bugActor } from "@/lib/bug-access";
import { errorResponse, readMutation } from "@/lib/http";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const input = z.strictObject({ archived: z.boolean(), version: z.number().int().positive() });

/** A Lead archives a project (hidden, read-only, its booked hours freed) or restores it. */
export async function POST(request: Request, context: Context) {
  try {
    const viewer = await requireLead(request); const { id } = await context.params;
    const body = input.parse(await readMutation(request, 4_000)); const store = getStore(); const actor = bugActor(viewer, store).name;
    return Response.json({ project: body.archived ? store.archiveProject(id, body.version, actor) : store.restoreProject(id, body.version, actor) });
  } catch (error) { return errorResponse(error); }
}
