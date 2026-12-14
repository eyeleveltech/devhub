import { z } from "zod";
import { requireLead } from "@/lib/access";
import { errorResponse, readMutation } from "@/lib/http";
import { isoDate } from "@/lib/model";
import type { RebookResult } from "@/lib/overdue";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";

const input = z.strictObject({
  groups: z.array(z.strictObject({ projectId: z.string().min(1).max(100), version: z.number().int().positive(), taskIds: z.array(z.string().min(1).max(100)).min(1).max(200) })).min(1).max(50),
  dueDate: z.union([isoDate, z.literal("")]),
  confirm: z.boolean().default(false),
});
const view = (r: RebookResult) => ({ projectId: r.project.id, title: r.project.title, message: r.message, moves: r.moves, forecast: r.forecast });

/**
 * A Lead books chosen overdue tasks again, across projects. Without confirm it only shows what would move; with
 * confirm it saves every project in one change, each with its own history line, or nothing at all.
 */
export async function POST(request: Request) {
  try {
    const viewer = await requireLead(request); enforceLimit("rebook", viewer.id);
    const { groups, dueDate, confirm } = input.parse(await readMutation(request, 64_000));
    const store = getStore();
    const results = confirm ? store.rebook(groups, dueDate, viewer.login) : store.previewRebook(groups, dueDate);
    return Response.json({ applied: confirm, projects: results.map(view) });
  } catch (error) { return errorResponse(error); }
}
