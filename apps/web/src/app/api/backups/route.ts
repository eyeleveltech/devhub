import { requireLead } from "@/lib/access";
import { errorResponse, readMutation } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";
import { runManualBackup } from "@/lib/daily-backups";
import { AppError } from "@/lib/workflow";
export const runtime = "nodejs";
/** A Lead's "Back up now": a full copy of the database next to the daily backups on the server. */
export async function POST(request: Request) {
  try {
    const viewer = await requireLead(request); await readMutation(request); enforceLimit("backup", viewer.id);
    try { return Response.json({ backup: await runManualBackup(getStore()) }, { status: 201 }); }
    catch (error) { console.error("Dev Hub manual backup failed:", error); throw new AppError("The backup could not be written. Check the server's free disk space and the data folder.", 500); }
  } catch (error) { return errorResponse(error); }
}
