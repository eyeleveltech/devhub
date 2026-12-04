import { requireLead } from "@/lib/access";
import { errorResponse } from "@/lib/http";
import { getStore } from "@/lib/store";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try { await requireLead(request);
  return Response.json(getStore().exportData(), { headers: { "Content-Disposition": `attachment; filename="dev-hub-workspace-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "no-store" } });
  } catch(error) { return errorResponse(error); }
}
