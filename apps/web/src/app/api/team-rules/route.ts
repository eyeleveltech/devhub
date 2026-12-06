import { z } from "zod";
import { requireLead, requireViewer } from "@/lib/access";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
const input = z.strictObject({ text: z.string(), version: z.number().int().nonnegative() });

/** Rules for every project. Everyone signed in reads them; only a Lead writes them. */
export async function GET(request: Request) {
  try { await requireViewer(request); return Response.json({ rules: getStore().teamRules() }); }
  catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request) {
  try {
    const viewer = await requireLead(request); enforceLimit("notes", viewer.id);
    const body = input.parse(await readMutation(request, 60_000));
    return Response.json({ rules: getStore().saveTeamRules(body.text, body.version, viewer.login) });
  } catch (error) { return errorResponse(error); }
}
