import { requireLead, requireViewer } from "@/lib/access";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try { await requireViewer(request); return Response.json({ calendar: getStore().calendar() }); }
  catch (error) { return errorResponse(error); }
}
/** Only a Lead changes the office calendar; it moves every draft forecast. */
export async function PUT(request: Request) {
  try { const viewer = await requireLead(request); enforceLimit("availability", viewer.id); return Response.json({ calendar: getStore().saveCalendar(await readMutation(request)) }); }
  catch (error) { return errorResponse(error); }
}
