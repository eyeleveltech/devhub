import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { backup } from "node:sqlite";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { contentSchema, isoDate, platformSchema, teamInput, states, skills, codeEvidenceSchema, type Project } from "./model";
import { validateGraph } from "./planning";
import { validatePlanDocument } from "./plan-import";
import { AppError, repositoryUrl } from "./workflow";
import { NOTES_LIMIT, UPDATE_LIMIT, type Notes, type ProjectUpdate, type WorkspaceStore } from "./store";
import { calendarInput, leaveInput } from "./calendar";
import { bugInput, bugStates, MAX_BUGS, type Bug } from "./bugs";
import { MAX_SUGGESTIONS, type TaskSuggestion } from "./task-suggestions";

const uuid = z.string().uuid();
const date = z.union([isoDate, z.literal("")]);
const stamp = z.string().datetime();
const evidence = z.string().max(2000).refine(s => !s || /^https?:\/\//i.test(s), "Use HTTP evidence links");
const nullableStamp = stamp.nullable();
const taskDefinition = contentSchema.shape.milestones.element.shape.deliverables.element.shape.tasks.element;
const task = taskDefinition.extend({ codeLink:codeEvidenceSchema.optional(), id: uuid, externalId: z.string().optional(), key: z.string().max(40), ownerId: uuid.nullable(), helperIds: z.array(uuid).max(200).optional(), ownerLocked: z.boolean(), status: z.enum(states), startDate: isoDate.nullable(), dueDate: isoDate.nullable(), allocations: z.array(z.strictObject({date:isoDate,hours:z.number().positive().max(24),memberId:uuid})).max(5000), evidenceUrl:evidence, notes:z.string().max(2000),reviewNotes:z.string().max(2000).optional(),submittedById:uuid.nullable().optional(),blocker:z.string().max(500),platforms:z.array(platformSchema).max(5).optional() });
const deliverable = z.strictObject({ id:uuid,externalId:z.string().optional(),title:z.string().min(2).max(160),checks:z.array(z.strictObject({id:uuid,text:z.string().min(5).max(300),passed:z.boolean()})).min(1).max(8),tasks:z.array(task).min(1).max(12),acceptedAt:nullableStamp,evidenceUrl:evidence,evidenceRevision:z.string().max(120),reviewNotes:z.string().max(2000),platforms:z.array(platformSchema).max(5).optional(),featureIds:z.array(z.string()).max(200).optional() });
const plan = z.strictObject({summary:z.string().max(1600),assumptions:z.array(z.strictObject({text:z.string().max(400),blocking:z.boolean(),resolved:z.boolean()})).max(20),milestones:z.array(z.strictObject({id:uuid,externalId:z.string().optional(),title:z.string().min(3).max(120),description:z.string().max(600),deliverables:z.array(deliverable).min(1).max(12),signedOffAt:nullableStamp,platforms:z.array(platformSchema).max(5).optional(),phase:z.enum(["scope","design","build","quality","release"]).optional(),dependsOnMilestones:z.array(uuid).max(20).optional()})).min(2).max(20),generatedBy:z.enum(["local","openai","import"]),forecastDate:isoDate.nullable(),scheduleWarnings:z.array(z.string().max(600)).max(400)});
export const repositoryBackupSchema = z.strictObject({url:z.string().max(240),syncedAt:nullableStamp,error:z.string().max(1000).nullable(),defaultBranch:z.string().max(300).nullable(),prs:z.array(z.strictObject({number:z.number().int().positive(),title:z.string().max(1000),url:evidence,state:z.string().max(30),draft:z.boolean()})).max(100)});
const project = z.strictObject({id:uuid,title:z.string().min(3).max(100),brief:z.string().min(30).max(8000),kind:z.string().max(40),status:z.enum(["draft","active"]),startDate:date,targetDate:date,holidays:z.array(isoDate).max(120),plan,repository:repositoryBackupSchema.nullable(),repositories:z.array(repositoryBackupSchema).max(10).optional(),version:z.number().int().positive(),createdAt:stamp,updatedAt:stamp,platforms:z.array(platformSchema).max(5).optional(),workType:z.enum(["new","improvement"]).optional(),featureScopes:z.array(z.strictObject({name:z.string().max(160),platforms:z.array(platformSchema).max(5)})).max(200).optional(),launchStrategy:z.enum(["together","staggered"]).optional(),launchOrder:z.array(platformSchema).max(5).optional(),mobileCodebase:z.enum(["shared","separate"]).optional(),trackingMode:z.enum(["scheduled","flexible"]).optional(),primaryOwnerId:uuid.nullable().optional(),helperIds:z.array(uuid).max(200).optional(),importedPlan:z.strictObject({document:z.unknown(),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),fileName:z.string().max(180),importedAt:stamp}).optional(),archivedAt:nullableStamp.optional()});
const revision = z.strictObject({id:uuid,project_id:uuid,status:z.enum(["pending","applied","dismissed"]),base_fingerprint:z.string().regex(/^[a-f0-9]{64}$/),document:z.string().max(500000),file_name:z.string().max(180),created_at:stamp,applied_at:nullableStamp,previous_document:z.string().max(500000).nullable(),previous_plan:z.string().max(2000000).nullable(),previous_version:z.number().int().positive().nullable()});
const leaveRecord=z.strictObject({id:uuid,memberId:uuid,startDate:isoDate,endDate:isoDate,halfDay:z.boolean(),note:z.string().max(120),createdAt:stamp});
const bugRecord=bugInput.extend({id:uuid,number:z.number().int().positive(),key:z.string().regex(/^BUG-\d+$/),status:z.enum(bugStates),reportedBy:z.string().max(120),reportedByMemberId:uuid.nullable(),fixNotes:z.string().max(2000),reviewNotes:z.string().max(2000),history:z.array(z.strictObject({at:stamp,by:z.string().max(120),message:z.string().max(3000)})).max(100),createdAt:stamp,updatedAt:stamp,fixedAt:nullableStamp,closedAt:nullableStamp,version:z.number().int().positive()});
const notesRecord=z.strictObject({text:z.string().max(NOTES_LIMIT),version:z.number().int().nonnegative(),updatedAt:nullableStamp,updatedBy:z.string().max(200).nullable()});
const suggestionRecord=z.strictObject({id:uuid,projectId:uuid,number:z.number().int().positive(),key:z.string().regex(/^SUG-\d+$/),title:z.string().min(3).max(160),why:z.string().min(1).max(1800),deliverableId:z.string().max(80).nullable(),relatedTaskId:z.string().max(80).nullable(),skill:z.enum(skills).nullable(),lowHours:z.number().min(0.5).max(240).nullable(),highHours:z.number().min(0.5).max(240).nullable(),suggestedBy:z.string().max(200),suggestedByMemberId:uuid.nullable(),via:z.string().max(200).nullable(),status:z.enum(["pending","accepted","dismissed"]),createdAt:stamp,decidedAt:nullableStamp,decidedBy:z.string().max(200).nullable(),decisionNote:z.string().max(600),taskKey:z.string().max(40).nullable()});
const updateRecord=z.strictObject({id:uuid,projectId:uuid,text:z.string().min(1).max(UPDATE_LIMIT),by:z.string().max(200),memberId:uuid.nullable(),via:z.string().max(200).nullable(),createdAt:stamp});
const schema=z.strictObject({format:z.literal("dev-hub-workspace-v1"),exportedAt:stamp,members:z.array(teamInput.extend({id:uuid})).max(200),projects:z.array(project).max(200),activity:z.array(z.strictObject({id:z.number().int().positive(),project_id:uuid,message:z.string().max(3000),created_at:stamp,via:z.string().max(200).nullable().optional()})).max(100000),revisions:z.array(revision).max(10000).default([]),calendar:calendarInput.optional(),leave:z.array(leaveRecord).max(5000).optional(),bugs:z.array(bugRecord).max(MAX_BUGS).optional(),projectNotes:z.array(notesRecord.extend({projectId:uuid})).max(200).optional(),teamRules:notesRecord.optional(),taskSuggestions:z.array(suggestionRecord).max(MAX_SUGGESTIONS).optional(),projectUpdates:z.array(updateRecord).max(50000).optional()});
export type WorkspaceBackup=z.infer<typeof schema>;
export const WORKSPACE_RESTORE_LIMIT=10_000_000;
function unique(values:(string|number)[],label:string){if(new Set(values).size!==values.length)throw new AppError(`Duplicate ${label} in backup`);}
export function validateWorkspaceBackup(value:unknown):WorkspaceBackup {
  const parsed=schema.parse(value);unique(parsed.members.map(m=>m.id),"member");unique(parsed.projects.map(p=>p.id),"project");unique(parsed.activity.map(a=>a.id),"activity");unique(parsed.revisions.map(r=>r.id),"revision");
  const members=new Set(parsed.members.map(m=>m.id)),projects=new Map(parsed.projects.map(p=>[p.id,p]));
  for(const p of parsed.projects){
    validateGraph(p.plan);if(p.startDate&&p.targetDate&&p.targetDate<p.startDate)throw new AppError("Backup has inverted project dates");
    if(p.repository)repositoryUrl(p.repository.url);for(const repo of p.repositories??[])repositoryUrl(repo.url);
    if(p.importedPlan){validatePlanDocument(p.importedPlan.document);}
    const people=(owner:string|null|undefined,helpers:string[])=>{if(owner&&!members.has(owner))throw new AppError("Backup refers to an unknown owner");unique(helpers,"helper");if(helpers.some(id=>!members.has(id)||id===owner))throw new AppError("Backup contains invalid helpers");};
    people(p.primaryOwnerId,p.helperIds??[]);
    if(p.trackingMode==="flexible"&&p.status==="active"&&!p.primaryOwnerId)throw new AppError("Active flexible work needs its primary owner");
    for(const m of p.plan.milestones)for(const d of m.deliverables){unique(d.checks.map(c=>c.id),"acceptance check");if(d.acceptedAt&&(!d.evidenceUrl||!d.evidenceRevision||d.checks.some(c=>!c.passed)||d.tasks.some(t=>t.status!=="done"||t.blocker)))throw new AppError("Backup contains unsupported delivery acceptance");for(const t of d.tasks){people(t.ownerId,t.helperIds??[]);if(t.allocations.some(a=>!members.has(a.memberId)))throw new AppError("Backup allocation refers to an unknown member");if(p.trackingMode==="flexible"&&(t.allocations.length||t.dueDate||t.startDate||p.plan.forecastDate))throw new AppError("Flexible work cannot contain calendar commitments");}if(m.signedOffAt&&m.deliverables.some(d=>!d.acceptedAt))throw new AppError("Backup contains an unsupported milestone sign-off");}
  }
  const pending=new Set<string>();
  for(const r of parsed.revisions){if(!projects.has(r.project_id))throw new AppError("Backup revision refers to an unknown project");validatePlanDocument(JSON.parse(r.document));if(r.previous_document)validatePlanDocument(JSON.parse(r.previous_document));if(r.previous_plan)validateGraph(plan.parse(JSON.parse(r.previous_plan)));if(r.status==="pending"){if(pending.has(r.project_id))throw new AppError("Backup contains duplicate pending proposals");pending.add(r.project_id);}}
  if(parsed.activity.some(a=>!projects.has(a.project_id)))throw new AppError("Backup activity refers to an unknown project");
  unique((parsed.leave??[]).map(l=>l.id),"leave entry");
  for(const l of parsed.leave??[]){leaveInput.parse({memberId:l.memberId,startDate:l.startDate,endDate:l.endDate,halfDay:l.halfDay,note:l.note});if(!members.has(l.memberId))throw new AppError("Backup leave refers to an unknown member");}
  const bugs=parsed.bugs??[];unique(bugs.map(b=>b.id),"bug");unique(bugs.map(b=>b.number),"bug number");
  for(const b of bugs){const p=projects.get(b.projectId);if(!p)throw new AppError("Backup bug refers to an unknown project");if(b.key!==`BUG-${b.number}`)throw new AppError("Backup bug has a mismatched key");if(b.assigneeId&&!members.has(b.assigneeId))throw new AppError("Backup bug refers to an unknown member");if(b.taskId&&!p.plan.milestones.some(m=>m.deliverables.some(d=>d.tasks.some(t=>t.id===b.taskId))))throw new AppError("Backup bug refers to an unknown task");}
  unique((parsed.projectNotes??[]).map(n=>n.projectId),"project notes");
  if((parsed.projectNotes??[]).some(n=>!projects.has(n.projectId)))throw new AppError("Backup project notes refer to an unknown project");
  const suggestions=parsed.taskSuggestions??[];unique(suggestions.map(s=>s.id),"task suggestion");unique(suggestions.map(s=>s.number),"task suggestion number");
  for(const s of suggestions){if(!projects.has(s.projectId))throw new AppError("Backup task suggestion refers to an unknown project");if(s.key!==`SUG-${s.number}`)throw new AppError("Backup task suggestion has a mismatched key");}
  const updates=parsed.projectUpdates??[];unique(updates.map(u=>u.id),"status update");
  if(updates.some(u=>!projects.has(u.projectId)))throw new AppError("Backup status update refers to an unknown project");
  return parsed;
}
export function workspaceFingerprint(value:ReturnType<WorkspaceStore["exportData"]>){const {exportedAt,...business}=value;return createHash("sha256").update(JSON.stringify(business)).digest("hex");}
export function previewWorkspaceRestore(store:WorkspaceStore,value:unknown){const parsed=validateWorkspaceBackup(value);return {fingerprint:workspaceFingerprint(store.exportData()),members:parsed.members.length,projects:parsed.projects.length,tasks:parsed.projects.flatMap(p=>p.plan.milestones.flatMap(m=>m.deliverables.flatMap(d=>d.tasks))).length,activity:parsed.activity.length,revisions:parsed.revisions.length};}
export const SNAPSHOTS_KEPT=20;
export async function snapshotWorkspace(store:WorkspaceStore){const directory=path.join(path.dirname(store.databasePath),"backups");mkdirSync(directory,{recursive:true});const filename=`before-restore-${Date.now()}-${randomUUID()}.sqlite`;await backup(store.db,path.join(directory,filename));pruneSnapshots(directory);return filename;}
/** Each safety snapshot is a full database copy; keep the newest few so restores cannot fill the disk. */
function pruneSnapshots(directory:string){const old=readdirSync(directory).filter(name=>/^before-restore-\d+-[0-9a-f-]+\.sqlite$/.test(name)).sort((a,b)=>Number(b.split("-")[2])-Number(a.split("-")[2])).slice(SNAPSHOTS_KEPT);for(const name of old){try{rmSync(path.join(directory,name));}catch{/* A locked or missing file is left for the next restore. */}}}

export function restoreBusinessRecords(store:WorkspaceStore,value:unknown,fingerprint:string){
  const data=validateWorkspaceBackup(value);
  // Recheck and replace on one connection under the write lock. Authentication is never imported.
  store.db.exec("BEGIN IMMEDIATE");
  try{
    const current=store.readExport();if(workspaceFingerprint(current)!==fingerprint)throw new AppError("The workspace changed. Preview the backup again before replacing data.",409);
    const hasAccounts=store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='auth_accounts'").get();
    if(hasAccounts){const ids=new Set(data.members.map(m=>m.id));for(const a of store.db.prepare("SELECT member_id FROM auth_accounts WHERE disabled=0").all())if(!ids.has(String(a.member_id)))throw new AppError("This backup would remove a member linked to an enabled account. Keep that member or disable its account first.");}
    // Older backups have no bugs: keep current bugs for projects that remain, without links that no longer resolve.
    const keptBugs:Bug[]=data.bugs?[]:store.bugs().filter(b=>data.projects.some(p=>p.id===b.projectId));
    // Older backups have no notes: keep the current notes of projects that remain.
    const keptNotes=data.projectNotes??current.projectNotes.filter(n=>data.projects.some(p=>p.id===n.projectId));
    // Older backups have no task suggestions: keep those of projects that remain.
    const keptSuggestions:TaskSuggestion[]=data.taskSuggestions??current.taskSuggestions.filter(s=>data.projects.some(p=>p.id===s.projectId));
    // Older backups have no status updates: keep those of projects that remain.
    const keptUpdates:ProjectUpdate[]=data.projectUpdates??current.projectUpdates.filter(u=>data.projects.some(p=>p.id===u.projectId));
    store.db.exec("DELETE FROM project_updates; DELETE FROM task_suggestions; DELETE FROM project_notes; DELETE FROM bugs; DELETE FROM plan_revisions; DELETE FROM activity; DELETE FROM projects; DELETE FROM team;");
    for(const m of data.members)store.db.prepare("INSERT INTO team(id,document) VALUES (?,?)").run(m.id,JSON.stringify(m));
    for(const p of data.projects)store.db.prepare("INSERT INTO projects(id,document,version,created_at,updated_at) VALUES (?,?,?,?,?)").run(p.id,JSON.stringify(p),p.version,p.createdAt,p.updatedAt);
    for(const a of data.activity)store.db.prepare("INSERT INTO activity(id,project_id,message,created_at,via) VALUES (?,?,?,?,?)").run(a.id,a.project_id,a.message,a.created_at,a.via??null);
    // Older backups have no calendar or leave: keep the current calendar and the leave of members who remain.
    if(data.calendar)store.db.prepare("INSERT INTO workspace_settings(key,document) VALUES ('calendar',?) ON CONFLICT(key) DO UPDATE SET document=excluded.document").run(JSON.stringify(data.calendar));
    if(data.leave){store.db.exec("DELETE FROM member_leave");for(const l of data.leave)store.db.prepare("INSERT INTO member_leave(id,member_id,start_date,end_date,document) VALUES (?,?,?,?,?)").run(l.id,l.memberId,l.startDate,l.endDate,JSON.stringify(l));}
    else{const ids=new Set(data.members.map(m=>m.id));for(const l of store.leave())if(!ids.has(l.memberId))store.db.prepare("DELETE FROM member_leave WHERE id=?").run(l.id);}
    const memberIds=new Set(data.members.map(m=>m.id));
    for(const b of data.bugs??keptBugs.map(b=>{const p=data.projects.find(x=>x.id===b.projectId)!;const task=b.taskId&&p.plan.milestones.some(m=>m.deliverables.some(d=>d.tasks.some(t=>t.id===b.taskId)));return {...b,assigneeId:b.assigneeId&&memberIds.has(b.assigneeId)?b.assigneeId:null,taskId:task?b.taskId:null};}))store.db.prepare("INSERT INTO bugs(id,project_id,number,status,document) VALUES (?,?,?,?,?)").run(b.id,b.projectId,b.number,b.status,JSON.stringify(b));
    for(const n of keptNotes){const {projectId,...notes}=n;store.db.prepare("INSERT INTO project_notes(project_id,document) VALUES (?,?)").run(projectId,JSON.stringify(notes satisfies Notes));}
    for(const s of keptSuggestions)store.db.prepare("INSERT INTO task_suggestions(id,project_id,number,status,document) VALUES (?,?,?,?,?)").run(s.id,s.projectId,s.number,s.status,JSON.stringify(s));
    for(const u of keptUpdates)store.db.prepare("INSERT INTO project_updates(id,project_id,created_at,document) VALUES (?,?,?,?)").run(u.id,u.projectId,u.createdAt,JSON.stringify(u));
    if(data.teamRules)store.db.prepare("INSERT INTO workspace_settings(key,document) VALUES ('teamRules',?) ON CONFLICT(key) DO UPDATE SET document=excluded.document").run(JSON.stringify(data.teamRules));
    for(const r of data.revisions)store.db.prepare("INSERT INTO plan_revisions(id,project_id,status,base_fingerprint,document,file_name,created_at,applied_at,previous_document,previous_plan,previous_version) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(r.id,r.project_id,r.status,r.base_fingerprint,r.document,r.file_name,r.created_at,r.applied_at,r.previous_document,r.previous_plan,r.previous_version);
    // Avoid stale pre-restore clients writing to a restored version with the same number.
    for(const p of data.projects){const previous=current.projects.find(old=>old.id===p.id);const version=Math.max(p.version,previous?.version??0)+1;const updatedAt=new Date().toISOString();store.db.prepare("UPDATE projects SET version=?,updated_at=? WHERE id=?").run(version,updatedAt,p.id);}
    store.db.exec("COMMIT");return {projects:data.projects.length,members:data.members.length};
  }catch(error){store.db.exec("ROLLBACK");throw error;}
}
