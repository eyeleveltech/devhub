import { enforceLimit } from "@/lib/rate-limit";
import { z } from "zod";
import { requireLead } from "@/lib/access";
import { readMutation,errorResponse } from "@/lib/http";
import { getStore } from "@/lib/store";
import { previewWorkspaceRestore,restoreBusinessRecords,snapshotWorkspace,WORKSPACE_RESTORE_LIMIT } from "@/lib/workspace-backup";
import { AppError } from "@/lib/workflow";
export const runtime="nodejs";
const input=z.strictObject({action:z.enum(["preview","apply"]),document:z.unknown(),fingerprint:z.string().regex(/^[a-f0-9]{64}$/).optional(),confirmation:z.string().optional()});
export async function POST(request:Request){try{const viewer=await requireLead(request);enforceLimit("restore",viewer.id);const body=input.parse(await readMutation(request,WORKSPACE_RESTORE_LIMIT+100000));const store=getStore();const preview=previewWorkspaceRestore(store,body.document);if(body.action==="preview")return Response.json(preview);if(body.confirmation!=="REPLACE WORKSPACE"||!body.fingerprint)throw new AppError("Type REPLACE WORKSPACE after reviewing the preview");if(preview.fingerprint!==body.fingerprint)throw new AppError("Workspace changed. Preview again.",409);const snapshot=await snapshotWorkspace(store);const restored=restoreBusinessRecords(store,body.document,body.fingerprint);return Response.json({...restored,safetySnapshot:snapshot});}catch(error){return errorResponse(error);}}
