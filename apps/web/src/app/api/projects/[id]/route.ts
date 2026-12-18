import { enforceLimit } from "@/lib/rate-limit";
import { projectRepositories, allTasks } from "@/lib/model";
import { codeLinkFor } from "@/lib/workflow";
import { syncCodeEvidence } from "@/lib/github-evidence";
import { requireLead, requireViewer } from "@/lib/access";
import { assertReadProject, assertProjectAction } from "@/lib/accounts";
import { z } from "zod";
import { projectAction } from "@/lib/model";
import { errorResponse, readMutation } from "@/lib/http";
import { getStore } from "@/lib/store";
import { syncRepository } from "@/lib/integrations";
import { syncGithubWork } from "@/lib/github-runner";
import { AppError } from "@/lib/workflow";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  try { const project=getStore().project((await context.params).id); assertReadProject(await requireViewer(request),project); return Response.json({project}); } catch (error) { return errorResponse(error); }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params; const viewer=await requireViewer(request); const body = await readMutation(request);
    const sync = z.object({ action: z.literal("syncRepository"), version: z.number().int().positive(), repositoryUrl:z.string().optional() }).safeParse(body);
    if (sync.success) {
      await requireLead(request); enforceLimit("github", viewer.id);
      const project = getStore().project(id);
      if (project.version !== sync.data.version) throw new AppError("Project changed. Refresh first.", 409);
      const repository=projectRepositories(project).find(r=>r.url===(sync.data.repositoryUrl??project.repository?.url));
      if (!repository) throw new AppError("Add this repository to the project first");
      const result = await syncRepository(repository);
      getStore().updateRepository(id, sync.data.version, result);
      // The same refresh lets GitHub move this project's linked tasks now, without waiting for the next check.
      if (!result.error) await syncGithubWork(getStore(), { projectId: id });
      return Response.json({ project: getStore().project(id) });
    }
    const code=z.object({action:z.literal("syncCodeLink"),version:z.number().int().positive(),taskId:z.string()}).safeParse(body);
    if(code.success){const p=getStore().project(id);assertReadProject(viewer,p);enforceLimit("github",viewer.id);if(p.version!==code.data.version)throw new AppError("Project changed. Refresh first.",409);const task=allTasks(p.plan).find(t=>t.id===code.data.taskId);if(!task?.codeLink)throw new AppError("Link a GitHub issue or pull request first");codeLinkFor(p,task.codeLink.url);return Response.json({project:getStore().updateCodeEvidence(id,p.version,task.id,await syncCodeEvidence(task.codeLink))});}
    const action=projectAction.parse(body); assertProjectAction(viewer,getStore().project(id),action);
    return Response.json({ project: getStore().act(id, action, viewer.login, viewer.memberId ?? null) });
  } catch (error) { return errorResponse(error); }
}
/** A Lead deletes a draft that was never approved. Approved projects are archived instead. */
export async function DELETE(request: Request, context: Context) {
  try {
    await requireLead(request); const { id } = await context.params;
    const { version } = z.strictObject({ version: z.number().int().positive() }).parse(await readMutation(request, 4_000));
    getStore().deleteDraft(id, version); return Response.json({ deleted: true });
  } catch (error) { return errorResponse(error); }
}
