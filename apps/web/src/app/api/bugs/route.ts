import { requireViewer } from "@/lib/access";
import { assertReadProject } from "@/lib/accounts";
import { bugActor, visibleBugs } from "@/lib/bug-access";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";
import { AppError } from "@/lib/workflow";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try { const viewer = await requireViewer(request); return Response.json({ bugs: visibleBugs(viewer, getStore()) }); }
  catch (error) { return errorResponse(error); }
}
/** Anyone who can open the project reports a bug on it. */
export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request); const body = await readMutation(request); enforceLimit("bugs", viewer.id);
    const store = getStore(); const projectId = (body as { projectId?: unknown })?.projectId;
    if (typeof projectId !== "string") throw new AppError("Choose the project this bug belongs to");
    assertReadProject(viewer, store.project(projectId));
    return Response.json({ bug: store.reportBug(body, bugActor(viewer, store)) }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
