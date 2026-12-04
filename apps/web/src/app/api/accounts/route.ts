import { enforceLimit } from "@/lib/rate-limit";
import { z } from "zod";
import { requireLead,accounts } from "@/lib/access";
import { readMutation,errorResponse } from "@/lib/http";
import { AppError } from "@/lib/workflow";
export const runtime="nodejs";
export async function GET(request:Request){try{await requireLead(request);return Response.json({accounts:accounts().list()});}catch(error){return errorResponse(error);}}
export async function POST(request:Request){try{const viewer=await requireLead(request);enforceLimit("accounts",viewer.id);const body=z.strictObject({login:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/),memberId:z.string().uuid(),role:z.enum(["lead","developer"]),projectIds:z.array(z.string().uuid()).max(200),disabled:z.boolean().default(false)}).parse(await readMutation(request));const response=await fetch(`https://api.github.com/users/${encodeURIComponent(body.login)}`,{headers:{Accept:"application/vnd.github+json","User-Agent":"Dev-Hub"},cache:"no-store",signal:AbortSignal.timeout(10000)});if(!response.ok)throw new AppError("GitHub account could not be resolved. No access was changed.",502);const user=z.object({id:z.number().int().positive(),login:z.string()}).parse(await response.json());return Response.json({account:accounts().provision({...body,githubId:user.id,login:user.login})});}catch(error){return errorResponse(error);}}
