import { projectInput } from "@/lib/model";
import { generateLocalPlan } from "@/lib/planning";
import { generateAiPlan } from "@/lib/integrations";
import { errorResponse, readMutation } from "@/lib/http";
import { getStore } from "@/lib/store";
import { repositoryUrl } from "@/lib/workflow";
export const runtime = "nodejs";
export async function GET() { return Response.json({ projects: getStore().projects() }); }
export async function POST(request: Request) {
  try {
    const input = projectInput.parse(await readMutation(request)); repositoryUrl(input.repositoryUrl);
    const plan = input.provider === "openai" ? await generateAiPlan(input) : generateLocalPlan(input);
    return Response.json({ project: getStore().createProject(input, plan) }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
