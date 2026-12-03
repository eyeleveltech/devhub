import { z } from "zod";
import { teamInput } from "@/lib/model";
import { errorResponse, readMutation } from "@/lib/http";
import { getStore } from "@/lib/store";
export const runtime = "nodejs";
export async function GET() { return Response.json({ members: getStore().members() }); }
export async function POST(request: Request) {
  try { const value = teamInput.extend({ id: z.string().optional() }).parse(await readMutation(request)); return Response.json({ member: getStore().saveMember(value, value.id) }, { status: value.id ? 200 : 201 }); }
  catch (error) { return errorResponse(error); }
}
