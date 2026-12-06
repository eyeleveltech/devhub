import { requireLead } from "@/lib/access";
import { z } from "zod";
import { PLAN_REQUEST_LIMIT } from "@/lib/plan-document";
import { validatePlanDocument } from "@/lib/plan-import";
import { readMutation, errorResponse } from "@/lib/http";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
// The document is checked by validatePlanDocument, which reports every problem at once in plain words.
const importRequest = z.strictObject({ document: z.unknown(), fileName: z.string().trim().min(1).max(180) });
export async function POST(request: Request) {
  try {
    await requireLead(request);
    const input = importRequest.parse(await readMutation(request, PLAN_REQUEST_LIMIT));
    const document = validatePlanDocument(input.document);
    if (new URL(request.url).searchParams.get("preview") === "1") return Response.json({ document });
    const { project, existing } = getStore().importPlanResult(document, input.fileName);
    return Response.json({ project, existing }, { status: existing ? 200 : 201 });
  } catch (error) { return errorResponse(error); }
}
