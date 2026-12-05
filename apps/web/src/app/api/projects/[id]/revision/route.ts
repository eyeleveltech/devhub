import { requireLead, requireViewer } from "@/lib/access";
import { assertReadProject } from "@/lib/accounts";
import { z } from "zod";
import { planDocumentSchema, PLAN_REQUEST_LIMIT } from "@/lib/plan-document";
import { errorResponse, readMutation } from "@/lib/http";
import { getStore } from "@/lib/store";
import { exportProgress, exportRevisionPlan, prepareRevision } from "@/lib/plan-revisions";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const fileAction = z.strictObject({ action: z.enum(["preview", "propose", "applyDraft"]), version: z.number().int().positive(), document: planDocumentSchema, fileName: z.string().trim().min(1).max(180), confirmScope: z.boolean().default(false), acknowledgeRisk: z.boolean().default(false) });
const proposalAction = z.strictObject({ action: z.enum(["apply", "dismiss"]), version: z.number().int().positive(), proposalId: z.string().uuid(), confirmScope: z.boolean().default(false), acknowledgeRisk: z.boolean().default(false) });

export async function GET(request: Request, context: Context) {
  try {
    const { id } = await context.params; const store = getStore(); const project = store.project(id); assertReadProject(await requireViewer(request), project);
    const file = new URL(request.url).searchParams.get("file");
    if (file === "plan" || file === "progress") return new Response(JSON.stringify(file === "plan" ? exportRevisionPlan(project) : exportProgress(project, store.members()), null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="dev-hub-${file}.json"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    const proposal = store.pendingRevision(id);
    return Response.json({ proposal, report: proposal ? prepareRevision(project, proposal.document, store.members(), store.projects(), store.availability()).report : null, history: store.revisionHistory(id) });
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    await requireLead(request);
    const { id } = await context.params; const input = fileAction.parse(await readMutation(request, PLAN_REQUEST_LIMIT)); const store = getStore();
    if (input.action === "preview") return Response.json({ report: store.previewRevision(id, input.version, input.document) });
    if (input.action === "propose") return Response.json({ proposal: store.proposeRevision(id, input.version, input.document, input.fileName) }, { status: 201 });
    return Response.json({ project: store.applyRevision(id, input.version, input) });
  } catch (error) { return errorResponse(error); }
}
export async function PATCH(request: Request, context: Context) {
  try { await requireLead(request); } catch(error) { return errorResponse(error); }
  try {
    const { id } = await context.params; const input = proposalAction.parse(await readMutation(request)); const store = getStore();
    if (input.action === "dismiss") { store.dismissRevision(id, input.version, input.proposalId); return Response.json({ dismissed: true }); }
    return Response.json({ project: store.applyRevision(id, input.version, input) });
  } catch (error) { return errorResponse(error); }
}
