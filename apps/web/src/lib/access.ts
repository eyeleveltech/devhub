import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { AccountStore, LOCAL_VIEWER, assertLead, assertReadProject, canReadProject, type Viewer } from "./accounts";
import { getStore } from "./store";
import { AgentKeyStore, agentKeysPath } from "./agent-keys";
import { isPublicHostingConfigured } from "./http";
import { AppError } from "./workflow";

export const SESSION_COOKIE="devhub_session";
export function accounts(){return new AccountStore(getStore());}
let keyStore:AgentKeyStore|undefined;
/** Agent keys, kept in their own file beside the workspace database (never inside backups). */
export function agentKeys(){keyStore??=new AgentKeyStore(agentKeysPath(getStore().databasePath));return keyStore;}
export function authConfigured(){return Boolean(process.env.GITHUB_CLIENT_ID&&process.env.GITHUB_CLIENT_SECRET&&process.env.DEV_HUB_APP_ORIGIN);}
export function authenticationRequired(){return process.env.DEV_HUB_AUTH_REQUIRED==="1"||isPublicHostingConfigured()||authConfigured();}
export function appOrigin(){const raw=process.env.DEV_HUB_APP_ORIGIN;if(!raw)throw new AppError("Configure DEV_HUB_APP_ORIGIN for GitHub sign-in",503);const url=new URL(raw);if(url.username||url.password||url.pathname!=="/"||url.search||url.hash||url.protocol!=="https:"&&!(url.protocol==="http:"&&["localhost","127.0.0.1"].includes(url.hostname)))throw new AppError("Use a fixed HTTPS app origin, or HTTP loopback for local development",503);return url.origin;}
export async function requireViewer(request?:Request):Promise<Viewer>{
  if(!authenticationRequired())return LOCAL_VIEWER;
  const token=request?request.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(SESSION_COOKIE+"="))?.slice(SESSION_COOKIE.length+1):(await cookies()).get(SESSION_COOKIE)?.value;
  const viewer=accounts().session(token);if(!viewer)throw new AppError("Sign in with an authorized GitHub account",401);return viewer;
}
export async function requireLead(request?:Request){const viewer=await requireViewer(request);assertLead(viewer);return viewer;}
export async function pageViewer(){try{return await requireViewer();}catch(error){if(error instanceof AppError&&error.status===401)redirect("/login");throw error;}}
export async function visibleProjects(){const viewer=await pageViewer();return getStore().projects().filter(p=>canReadProject(viewer,p));}
export async function pageProject(id:string){const viewer=await pageViewer();try{const project=getStore().project(id);assertReadProject(viewer,project);return {project,viewer};}catch(error){if(error instanceof AppError&&error.status===404)notFound();throw error;}}
