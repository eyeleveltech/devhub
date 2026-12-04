import { requireLead, requireViewer } from "@/lib/access";
import { z } from "zod";
import { teamInput } from "@/lib/model";
import { errorResponse, readMutation } from "@/lib/http";
import { getStore } from "@/lib/store";
export const runtime = "nodejs";
export async function GET(request: Request) { try { await requireViewer(request); return Response.json({ members: getStore().members() }); } catch (error) { return errorResponse(error); } }
export async function POST(request: Request) {
  try { await requireLead(request); const value = teamInput.extend({ id: z.string().optional() }).parse(await readMutation(request)); return Response.json({ member: getStore().saveMember(value, value.id) }, { status: value.id ? 200 : 201 }); }
  catch (error) { return errorResponse(error); }
}
export async function DELETE(request: Request) {
  try { await requireLead(request); const { id } = z.strictObject({ id: z.string().uuid() }).parse(await readMutation(request)); getStore().removeMember(id); return Response.json({ removed: true }); }
  catch (error) { return errorResponse(error); }
}
