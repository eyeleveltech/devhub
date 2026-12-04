import { enforceLimit } from "@/lib/rate-limit";
import { requireLead, requireViewer } from "@/lib/access";
import { canReadProject } from "@/lib/accounts";
import { projectInput } from "@/lib/model";
import { generateLocalPlan } from "@/lib/planning";
import { generateAiPlan } from "@/lib/integrations";
import { errorResponse, readMutation } from "@/lib/http";
import { getStore } from "@/lib/store";
import { repositoryUrl } from "@/lib/workflow";
export const runtime = "nodejs";
export async function GET(request: Request) { try { const viewer = await requireViewer(request); return Response.json({ projects: getStore().projects().filter(p => canReadProject(viewer, p)) }); } catch (error) { return errorResponse(error); } }
export async function POST(request: Request) {
  try {
    const viewer = await requireLead(request);
    const input = projectInput.parse(await readMutation(request)); repositoryUrl(input.repositoryUrl);
    if (input.provider === "openai") enforceLimit("aiPlan", viewer.id);
    const plan = input.provider === "openai" ? await generateAiPlan(input) : generateLocalPlan(input);
    return Response.json({ project: getStore().createProject(input, plan) }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
