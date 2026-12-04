import { requireLead } from "@/lib/access";
import { importRequestSchema, PLAN_REQUEST_LIMIT } from "@/lib/plan-document";
import { validatePlanDocument } from "@/lib/plan-import";
import { readMutation, errorResponse } from "@/lib/http";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    await requireLead(request);
    const input = importRequestSchema.parse(await readMutation(request, PLAN_REQUEST_LIMIT));
    const document = validatePlanDocument(input.document);
    if (new URL(request.url).searchParams.get("preview") === "1") return Response.json({ document });
    return Response.json({ project: getStore().importPlan(document, input.fileName) }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
