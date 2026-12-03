import { z } from "zod";
import { projectAction } from "@/lib/model";
import { errorResponse, readMutation } from "@/lib/http";
import { getStore } from "@/lib/store";
import { syncRepository } from "@/lib/integrations";
import { AppError } from "@/lib/workflow";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, context: Context) {
  try { return Response.json({ project: getStore().project((await context.params).id) }); } catch (error) { return errorResponse(error); }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params; const body = await readMutation(request);
    const sync = z.object({ action: z.literal("syncRepository"), version: z.number().int().positive() }).safeParse(body);
    if (sync.success) {
      const project = getStore().project(id);
      if (project.version !== sync.data.version) throw new AppError("Project changed. Refresh first.", 409);
      if (!project.repository) throw new AppError("Add a repository link first");
      const result = await syncRepository(project.repository);
      return Response.json({ project: getStore().updateRepository(id, sync.data.version, result) });
    }
    return Response.json({ project: getStore().act(id, projectAction.parse(body)) });
  } catch (error) { return errorResponse(error); }
}
