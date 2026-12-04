import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { type WorkspaceStore } from "./store";
import { AppError } from "./workflow";
import { allTasks, type Project, type ProjectAction } from "./model";

export type Account={id:string;githubId:number;login:string;memberId:string;role:"lead"|"developer";projectIds:string[];disabled:boolean};
export type Viewer=Account|{id:"local";role:"lead";memberId:null;login:"Local lead";projectIds:string[];disabled:false};
export const MAX_PENDING_SIGN_INS=500;
const hash=(value:string)=>createHash("sha256").update(value).digest("hex");
export const accountInput=z.strictObject({githubId:z.number().int().positive(),login:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/),memberId:z.string().uuid(),role:z.enum(["lead","developer"]),projectIds:z.array(z.string().uuid()).max(200),disabled:z.boolean().default(false)});
export const LOCAL_VIEWER:Viewer={id:"local",role:"lead",memberId:null,login:"Local lead",projectIds:[],disabled:false};

export class AccountStore {
  constructor(readonly workspace:WorkspaceStore){workspace.db.exec(`
    CREATE TABLE IF NOT EXISTS auth_accounts(id TEXT PRIMARY KEY,github_id INTEGER NOT NULL UNIQUE,login TEXT NOT NULL,member_id TEXT NOT NULL UNIQUE,role TEXT NOT NULL CHECK(role IN ('lead','developer')),project_ids TEXT NOT NULL,disabled INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS auth_sessions(token_hash TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES auth_accounts(id),expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS auth_oauth(state_hash TEXT PRIMARY KEY,browser_hash TEXT NOT NULL,verifier TEXT NOT NULL,expires_at INTEGER NOT NULL);
  `);}
  list():Account[]{return this.workspace.db.prepare("SELECT * FROM auth_accounts ORDER BY login").all().map(row=>({id:String(row.id),githubId:Number(row.github_id),login:String(row.login),memberId:String(row.member_id),role:row.role as Account["role"],projectIds:JSON.parse(String(row.project_ids)),disabled:Boolean(row.disabled)}));}
  provision(value:unknown){const input=accountInput.parse(value);if(!this.workspace.members().some(m=>m.id===input.memberId))throw new AppError("Choose an existing team member");if(new Set(input.projectIds).size!==input.projectIds.length||input.projectIds.some(id=>!this.workspace.projects().some(p=>p.id===id)))throw new AppError("Choose existing projects once each");const existing=this.list().find(a=>a.githubId===input.githubId);if(this.list().some(a=>a.memberId===input.memberId&&a.id!==existing?.id))throw new AppError("This member already has an account");if(existing?.role==="lead"&&(!input.disabled&&input.role!=="lead"||input.disabled)&&this.list().filter(a=>a.role==="lead"&&!a.disabled).length<=1)throw new AppError("Keep at least one enabled Lead account");const id=existing?.id??randomUUID();this.workspace.db.prepare("INSERT INTO auth_accounts(id,github_id,login,member_id,role,project_ids,disabled) VALUES (?,?,?,?,?,?,?) ON CONFLICT(github_id) DO UPDATE SET login=excluded.login,member_id=excluded.member_id,role=excluded.role,project_ids=excluded.project_ids,disabled=excluded.disabled").run(id,input.githubId,input.login,input.memberId,input.role,JSON.stringify(input.projectIds),Number(input.disabled));if(existing)this.workspace.db.prepare("DELETE FROM auth_sessions WHERE account_id=?").run(id);return this.list().find(a=>a.id===id)!;}
  createSession(githubId:number){const account=this.list().find(a=>a.githubId===githubId&&!a.disabled);if(!account)throw new AppError("This GitHub account has not been granted workspace access",403);const token=randomBytes(32).toString("base64url");this.workspace.db.prepare("DELETE FROM auth_sessions WHERE expires_at<=?").run(Date.now());this.workspace.db.prepare("INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES (?,?,?)").run(hash(token),account.id,Date.now()+7*86400000);return {token,account};}
  session(token:string|undefined):Account|null{if(!token||token.length>100)return null;const row=this.workspace.db.prepare("SELECT account_id FROM auth_sessions WHERE token_hash=? AND expires_at>?").get(hash(token),Date.now());if(!row)return null;return this.list().find(a=>a.id===row.account_id&&!a.disabled&&this.workspace.members().some(m=>m.id===a.memberId))??null;}
  logout(token:string|undefined){if(token)this.workspace.db.prepare("DELETE FROM auth_sessions WHERE token_hash=?").run(hash(token));}
  startOAuth(){this.workspace.db.prepare("DELETE FROM auth_oauth WHERE expires_at<=?").run(Date.now());
    // Sign-in starts are unauthenticated: bound the pending rows so repeated hits cannot grow the database.
    if(Number((this.workspace.db.prepare("SELECT COUNT(*) AS n FROM auth_oauth").get() as {n:number}).n)>=MAX_PENDING_SIGN_INS)throw new AppError("Too many sign-ins are in progress. Try again in a few minutes.",429);
    const state=randomBytes(32).toString("base64url"),browser=randomBytes(32).toString("base64url"),verifier=randomBytes(48).toString("base64url");this.workspace.db.prepare("INSERT INTO auth_oauth VALUES (?,?,?,?)").run(hash(state),hash(browser),verifier,Date.now()+600000);return {state,browser,challenge:createHash("sha256").update(verifier).digest("base64url")};}
  consumeOAuth(state:string,browser:string){if(state.length>100||browser.length>100)throw new AppError("Invalid sign-in state",400);const row=this.workspace.db.prepare("DELETE FROM auth_oauth WHERE state_hash=? AND browser_hash=? AND expires_at>? RETURNING verifier").get(hash(state),hash(browser),Date.now());if(!row)throw new AppError("Sign-in expired or did not match this browser. Start again.",400);return String(row.verifier);}
}
export function canReadProject(viewer:Viewer,p:Project){return viewer.role==="lead"||viewer.projectIds.includes(p.id);}
export function assertReadProject(viewer:Viewer,p:Project){if(!canReadProject(viewer,p))throw new AppError("Project not found",404);}
export function assertLead(viewer:Viewer){if(viewer.role!=="lead")throw new AppError("Lead access is required",403);}
export function assertProjectAction(viewer:Viewer,p:Project,action:ProjectAction){assertReadProject(viewer,p);if(viewer.role==="lead")return;const task="taskId"in action?allTasks(p.plan).find(t=>t.id===action.taskId):undefined;const helpers=task?(task.helperIds??p.helperIds??[]):[];if(!["task","linkCode"].includes(action.action)||!task||task.ownerId!==viewer.memberId&&!helpers.includes(viewer.memberId))throw new AppError("You can update only work assigned to you or where you assist",403);if(task.status==="done"||action.action==="task"&&(action.status==="done"||task.status==="in_review"&&action.status!=="in_review"))throw new AppError("A Lead must review, accept or reopen this task",403);}
