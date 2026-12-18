import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { allTasks, projectRepositories, type CodeEvidence, type Activity, type Member, type Plan, type Project, type ProjectAction, type ProjectInput, type Repository } from "./model";
import { resolveFeatureScopes } from "./planning";
import { hydrateImportedPlan, importFingerprint, importedProjectInput, validatePlanDocument } from "./plan-import";
import { AppError, applyAction, refreshSchedule, repositoryUrl } from "./workflow";
import { assertRevisionApplicable, currentPlanDocument, exportRevisionPlan, identifiedProject, prepareRevision, type RevisionProposal } from "./plan-revisions";
import { calendarInput, DEFAULT_CALENDAR, fullTimeWeeklyHours, leaveInput, type Availability, type Leave, type WorkCalendar } from "./calendar";
import { applyBugAction, bugAction, bugInput, MAX_BUGS, newBug, type Bug, type BugActor, type BugContext } from "./bugs";
import { withPlanDocument } from "./plan-from-project";
import { MAX_PENDING_PER_PERSON, MAX_PENDING_PER_PROJECT, MAX_SUGGESTIONS, suggestionDecision, suggestionInput, type TaskSuggestion } from "./task-suggestions";
import { rebookAcross, type RebookGroup } from "./overdue";
import { linkFor, type GithubMove } from "./github-sync";

/** Approved work booked on a day someone is now away. Approved plans are not moved automatically. */
/** GitHub moving work: the first check (older pull requests are left alone), the last check and its last problem. */
export type GithubSyncState = { since: string | null; lastRunAt: string | null; lastError: string | null };

export type LeaveConflict = { projectId: string; projectTitle: string; taskKey: string; taskTitle: string; dates: string[]; hours: number };

/** Notes kept as one Markdown text with an edit version, for project notes and the team rules. */
export type Notes = { text: string; version: number; updatedAt: string | null; updatedBy: string | null };
export const NOTES_LIMIT = 20_000;
const EMPTY_NOTES: Notes = { text: "", version: 0, updatedAt: null, updatedBy: null };
export const notesText = z.string().max(NOTES_LIMIT, `Keep notes under ${NOTES_LIMIT.toLocaleString("en-IN")} characters`).transform((s) => s.trim());

/** A short dated status line on a project ("where we are"), kept apart from the notes so nobody rewrites them for it. */
export type ProjectUpdate = { id: string; projectId: string; text: string; by: string; memberId: string | null; via: string | null; createdAt: string };
export const UPDATE_LIMIT = 1000;
/** Older updates beyond this many per project are dropped; the history keeps a line for each one posted. */
export const UPDATES_KEPT = 200;
export const updateText = z.string().trim().min(10, "Say where things stand in at least a sentence").max(UPDATE_LIMIT, `Keep an update under ${UPDATE_LIMIT.toLocaleString("en-IN")} characters`);

type Row = { id: string; document: string; version: number; created_at: string; updated_at: string };
export class WorkspaceStore {
  readonly db: DatabaseSync;
  constructor(readonly databasePath: string) {
    if (databasePath !== ":memory:") mkdirSync(path.dirname(databasePath), { recursive: true });
    this.db = new DatabaseSync(databasePath);
    const schemaVersion = Number((this.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
    if (schemaVersion > 3) { this.db.close(); throw new Error("This workspace needs a newer Dev Hub version"); }
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS team (id TEXT PRIMARY KEY, document TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, document TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL REFERENCES projects(id), message TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS activity_project ON activity(project_id, id);
      CREATE TABLE IF NOT EXISTS plan_revisions (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), status TEXT NOT NULL CHECK(status IN ('pending','applied','dismissed')), base_fingerprint TEXT NOT NULL, document TEXT NOT NULL, file_name TEXT NOT NULL, created_at TEXT NOT NULL, applied_at TEXT, previous_document TEXT, previous_plan TEXT, previous_version INTEGER);
      CREATE UNIQUE INDEX IF NOT EXISTS one_pending_revision ON plan_revisions(project_id) WHERE status='pending';
      CREATE INDEX IF NOT EXISTS revisions_project ON plan_revisions(project_id, created_at);
      CREATE TABLE IF NOT EXISTS workspace_settings (key TEXT PRIMARY KEY, document TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS member_leave (id TEXT PRIMARY KEY, member_id TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, document TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS leave_member ON member_leave(member_id, start_date);
      CREATE TABLE IF NOT EXISTS bugs (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), number INTEGER NOT NULL UNIQUE, status TEXT NOT NULL, document TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS bugs_project ON bugs(project_id, status);
      CREATE TABLE IF NOT EXISTS project_notes (project_id TEXT PRIMARY KEY REFERENCES projects(id), document TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS task_suggestions (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), number INTEGER NOT NULL UNIQUE, status TEXT NOT NULL, document TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS suggestions_project ON task_suggestions(project_id, status);
      CREATE TABLE IF NOT EXISTS project_updates (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), created_at TEXT NOT NULL, document TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS updates_project ON project_updates(project_id, created_at);`);
    // Activity lines made through an agent key carry the key's label. Added in place; older rows stay null.
    if (!(this.db.prepare("PRAGMA table_info(activity)").all() as { name: string }[]).some((c) => c.name === "via")) this.db.exec("ALTER TABLE activity ADD COLUMN via TEXT");
    if (schemaVersion < 3) this.db.exec("PRAGMA user_version=3;");
  }
  close() { this.db.close(); }
  private depth = 0;
  /** One write transaction. A nested call joins the outer one, so composite changes commit or roll back together. */
  private transaction<T>(callback: () => T): T {
    if (this.depth) return callback();
    this.db.exec("BEGIN IMMEDIATE"); this.depth++;
    try { const result = callback(); this.db.exec("COMMIT"); return result; }
    catch (error) { this.db.exec("ROLLBACK"); throw error; }
    finally { this.depth--; }
  }
  members(): Member[] {
    return (this.db.prepare("SELECT document FROM team ORDER BY rowid").all() as { document: string }[]).map((r) => JSON.parse(r.document));
  }
  saveMember(value: Omit<Member, "id">, id?: string): Member {
    return this.transaction(() => {
      if (id && !this.members().some((m) => m.id === id)) throw new AppError("Team member not found", 404);
      const { officeHours, ...rest } = value;
      const member: Member = officeHours ? { ...rest, hoursPerWeek: fullTimeWeeklyHours(this.calendar()), officeHours: true, id: id ?? randomUUID() } : { ...rest, id: id ?? randomUUID() };
      this.db.prepare("INSERT INTO team(id, document) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET document=excluded.document").run(member.id, JSON.stringify(member));
      this.refreshDrafts("Draft forecast refreshed after team availability changed");
      return member;
    });
  }
  /**
   * Removes a team member who has no delivery history. Backups must stay restorable, and restore rejects
   * work that points at a missing member, so approved work, manual draft assignments and linked
   * sign-in accounts block removal. Automatic draft assignments are recalculated without them.
   */
  removeMember(id: string): void {
    this.transaction(() => {
      const member = this.members().find((m) => m.id === id);
      if (!member) throw new AppError("Team member not found", 404);
      const hasAccounts = this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='auth_accounts'").get();
      if (hasAccounts && this.db.prepare("SELECT 1 FROM auth_accounts WHERE member_id=?").get(id)) throw new AppError(`${member.name} has a linked GitHub account. Remove it in Settings first.`, 409);
      const blocking: string[] = [];
      for (const project of this.allProjects()) {
        const tasks = allTasks(project.plan);
        const helps = (ids?: string[]) => Boolean(ids?.includes(id));
        const historic = project.status === "active"
          ? tasks.some((t) => t.ownerId === id || helps(t.helperIds) || t.allocations.some((a) => a.memberId === id))
          : tasks.some((t) => t.ownerLocked && t.ownerId === id || helps(t.helperIds));
        if (historic || project.primaryOwnerId === id || helps(project.helperIds)) blocking.push(project.title);
      }
      if (blocking.length) throw new AppError(`${member.name} is assigned in ${blocking.slice(0, 3).join(", ")}${blocking.length > 3 ? ` and ${blocking.length - 3} more` : ""}. Reassign that work, or set their hours to 0 to keep their history.`, 409);
      this.db.prepare("DELETE FROM team WHERE id=?").run(id);
      this.db.prepare("DELETE FROM member_leave WHERE member_id=?").run(id);
      // Their open bugs go back to the unassigned list; the history keeps who worked on them.
      const now = new Date().toISOString();
      for (const bug of this.bugs().filter((b) => b.assigneeId === id)) this.saveBug({ ...bug, assigneeId: null, status: bug.status === "in_progress" ? "open" : bug.status, version: bug.version + 1, updatedAt: now, history: [...bug.history, { at: now, by: "Dev Hub", message: `Unassigned because ${member.name} left the team` }].slice(-100) });
      const members = this.members(); const projects = this.projects(); const availability = this.availability();
      for (const project of projects.filter((p) => p.status === "draft")) {
        const tasks = allTasks(project.plan);
        if (!tasks.some((t) => t.ownerId === id || t.allocations.some((a) => a.memberId === id))) continue;
        for (const t of tasks) { if (t.ownerId === id) t.ownerId = null; t.allocations = t.allocations.filter((a) => a.memberId !== id); }
        project.plan = refreshSchedule(project, members, projects, availability);
        this.persist(project, `Draft forecast refreshed after ${member.name} left the team`);
      }
    });
  }
  calendar(): WorkCalendar {
    const row = this.db.prepare("SELECT document FROM workspace_settings WHERE key='calendar'").get() as { document: string } | undefined;
    if (!row) return structuredClone(DEFAULT_CALENDAR);
    const parsed = calendarInput.safeParse(JSON.parse(row.document));
    return parsed.success ? parsed.data : structuredClone(DEFAULT_CALENDAR);
  }
  leave(): Leave[] {
    return (this.db.prepare("SELECT document FROM member_leave ORDER BY start_date, id").all() as { document: string }[]).map((r) => JSON.parse(r.document));
  }
  availability(): Availability { return { calendar: this.calendar(), leave: this.leave() }; }
  /** Recalculates every draft against current people, calendar and leave. Approved plans keep their commitments. */
  private refreshDrafts(message: string) {
    const members = this.members(); const projects = this.projects(); const availability = this.availability();
    for (const project of projects.filter((p) => p.status === "draft")) {
      project.plan = refreshSchedule(project, members, projects, availability);
      this.persist(project, message);
    }
  }
  /** Saves the office calendar, updates everyone who follows office hours, and recalculates drafts. */
  saveCalendar(value: unknown): WorkCalendar {
    const calendar = calendarInput.parse(value);
    return this.transaction(() => {
      this.db.prepare("INSERT INTO workspace_settings(key, document) VALUES ('calendar', ?) ON CONFLICT(key) DO UPDATE SET document=excluded.document").run(JSON.stringify(calendar));
      const weekly = fullTimeWeeklyHours(calendar);
      for (const m of this.members().filter((m) => m.officeHours && m.hoursPerWeek !== weekly)) this.db.prepare("UPDATE team SET document=? WHERE id=?").run(JSON.stringify({ ...m, hoursPerWeek: weekly }), m.id);
      this.refreshDrafts("Draft forecast refreshed after the office calendar changed");
      return calendar;
    });
  }
  addLeave(value: unknown): { leave: Leave; conflicts: LeaveConflict[] } {
    const input = leaveInput.parse(value);
    return this.transaction(() => {
      const member = this.members().find((m) => m.id === input.memberId);
      if (!member) throw new AppError("Choose an existing team member", 404);
      const overlap = this.db.prepare("SELECT 1 FROM member_leave WHERE member_id=? AND start_date<=? AND end_date>=?").get(input.memberId, input.endDate, input.startDate);
      if (overlap) throw new AppError(`${member.name} already has leave on some of those dates. Remove that entry first, or choose other dates.`, 409);
      if (Number((this.db.prepare("SELECT COUNT(*) AS n FROM member_leave").get() as { n: number }).n) >= 5000) throw new AppError("Remove old leave entries before adding more", 409);
      const leave: Leave = { ...input, id: randomUUID(), createdAt: new Date().toISOString() };
      this.db.prepare("INSERT INTO member_leave(id, member_id, start_date, end_date, document) VALUES (?, ?, ?, ?, ?)").run(leave.id, leave.memberId, leave.startDate, leave.endDate, JSON.stringify(leave));
      this.refreshDrafts(`Draft forecast refreshed after ${member.name}'s leave was added`);
      return { leave, conflicts: this.leaveConflicts(leave) };
    });
  }
  removeLeave(id: string): Leave {
    return this.transaction(() => {
      const row = this.db.prepare("SELECT document FROM member_leave WHERE id=?").get(id) as { document: string } | undefined;
      if (!row) throw new AppError("That leave entry no longer exists", 404);
      const leave = JSON.parse(row.document) as Leave;
      this.db.prepare("DELETE FROM member_leave WHERE id=?").run(id);
      const name = this.members().find((m) => m.id === leave.memberId)?.name ?? "A team member";
      this.refreshDrafts(`Draft forecast refreshed after ${name}'s leave was removed`);
      return leave;
    });
  }
  /** Unfinished approved work that is booked for this person on their leave days. */
  leaveConflicts(leave: Pick<Leave, "memberId" | "startDate" | "endDate">): LeaveConflict[] {
    const conflicts: LeaveConflict[] = [];
    for (const project of this.projects().filter((p) => p.status === "active" && p.trackingMode !== "flexible")) {
      for (const task of allTasks(project.plan).filter((t) => t.status !== "done")) {
        const booked = task.allocations.filter((a) => a.memberId === leave.memberId && a.date >= leave.startDate && a.date <= leave.endDate);
        if (booked.length) conflicts.push({ projectId: project.id, projectTitle: project.title, taskKey: task.key, taskTitle: task.title, dates: booked.map((a) => a.date), hours: booked.reduce((sum, a) => sum + a.hours, 0) });
      }
    }
    return conflicts;
  }
  private decode(row: Row): Project {
    return { ...JSON.parse(row.document), id: row.id, version: row.version, createdAt: row.created_at, updatedAt: row.updated_at };
  }
  /** Projects in use. Archived projects are left out everywhere: lists, agents, capacity and scheduling. */
  projects(): Project[] { return this.allProjects().filter((p) => !p.archivedAt); }
  archivedProjects(): Project[] { return this.allProjects().filter((p) => p.archivedAt); }
  /** Every project, archived included: for exports, backups and history checks. */
  allProjects(): Project[] {
    return (this.db.prepare("SELECT * FROM projects ORDER BY updated_at DESC").all() as Row[]).map((row) => this.decode(row));
  }
  project(id: string): Project {
    const row = this.db.prepare("SELECT * FROM projects WHERE id=?").get(id) as Row | undefined;
    if (!row) throw new AppError("Project not found", 404);
    return this.decode(row);
  }
  /** Set while an agent key is acting, so every history line it causes is marked with the key's label. */
  private via: string | null = null;
  /** Runs one agent request. Calls are synchronous, so the label cannot leak into another request. */
  asAgent<T>(label: string, work: () => T): T {
    const previous = this.via; this.via = label;
    try { return work(); } finally { this.via = previous; }
  }
  private record(id: string, message: string) {
    this.db.prepare("INSERT INTO activity(project_id, message, created_at, via) VALUES (?, ?, ?, ?)").run(id, message, new Date().toISOString(), this.via);
  }
  activity(id: string, limit = 60): Activity[] {
    return (this.db.prepare("SELECT id, project_id AS projectId, message, created_at AS createdAt, via FROM activity WHERE project_id=? ORDER BY id DESC LIMIT ?").all(id, limit) as Activity[]).map((row) => ({ ...row }));
  }
  /** The project's notes for people and agents: rules, stack and decisions. Version 0 means none yet. */
  /** The project, refused when archived: nothing in an archived project changes until it is restored. */
  private writable(id: string): Project {
    const project = this.project(id);
    if (project.archivedAt) throw new AppError("This project is archived. Restore it before changing it.", 409);
    return project;
  }
  projectNotes(id: string): Notes {
    this.project(id);
    const row = this.db.prepare("SELECT document FROM project_notes WHERE project_id=?").get(id) as { document: string } | undefined;
    return row ? JSON.parse(row.document) : EMPTY_NOTES;
  }
  saveProjectNotes(id: string, text: unknown, expectedVersion: number, actor: string): Notes {
    const value = notesText.parse(text);
    return this.transaction(() => {
      this.writable(id); const current = this.projectNotes(id);
      if (current.version !== expectedVersion) throw new AppError("These notes changed since you opened them. Refresh to see the latest version.", 409);
      if (value === current.text) return current;
      const next: Notes = { text: value, version: current.version + 1, updatedAt: new Date().toISOString(), updatedBy: actor };
      this.db.prepare("INSERT INTO project_notes(project_id, document) VALUES (?, ?) ON CONFLICT(project_id) DO UPDATE SET document=excluded.document").run(id, JSON.stringify(next));
      this.record(id, `Project notes updated · by ${actor}`);
      return next;
    });
  }
  /** The newest status updates first. */
  projectUpdates(id: string, limit = 10): ProjectUpdate[] {
    return (this.db.prepare("SELECT document FROM project_updates WHERE project_id=? ORDER BY created_at DESC, rowid DESC LIMIT ?").all(id, limit) as { document: string }[]).map((r) => JSON.parse(r.document));
  }
  postUpdate(id: string, text: unknown, actor: { name: string; memberId: string | null }): ProjectUpdate {
    const value = updateText.parse(text);
    return this.transaction(() => {
      this.writable(id);
      const update: ProjectUpdate = { id: randomUUID(), projectId: id, text: value, by: actor.name, memberId: actor.memberId, via: this.via, createdAt: new Date().toISOString() };
      this.db.prepare("INSERT INTO project_updates(id, project_id, created_at, document) VALUES (?, ?, ?, ?)").run(update.id, id, update.createdAt, JSON.stringify(update));
      this.db.prepare("DELETE FROM project_updates WHERE project_id=? AND id NOT IN (SELECT id FROM project_updates WHERE project_id=? ORDER BY created_at DESC, rowid DESC LIMIT ?)").run(id, id, UPDATES_KEPT);
      this.record(id, `Status update · by ${actor.name}: ${value.length > 140 ? `${value.slice(0, 139)}…` : value}`);
      return update;
    });
  }
  /** Rules every agent and person follows on every project. */
  teamRules(): Notes {
    const row = this.db.prepare("SELECT document FROM workspace_settings WHERE key='teamRules'").get() as { document: string } | undefined;
    return row ? JSON.parse(row.document) : EMPTY_NOTES;
  }
  saveTeamRules(text: unknown, expectedVersion: number, actor: string): Notes {
    const value = notesText.parse(text);
    return this.transaction(() => {
      const current = this.teamRules();
      if (current.version !== expectedVersion) throw new AppError("The team rules changed since you opened them. Refresh to see the latest version.", 409);
      if (value === current.text) return current;
      const next: Notes = { text: value, version: current.version + 1, updatedAt: new Date().toISOString(), updatedBy: actor };
      this.db.prepare("INSERT INTO workspace_settings(key, document) VALUES ('teamRules', ?) ON CONFLICT(key) DO UPDATE SET document=excluded.document").run(JSON.stringify(next));
      return next;
    });
  }
  importPlan(value: unknown, fileName: string): Project { return this.importPlanResult(value, fileName).project; }
  /** Imports a plan file. The same file imported again opens its existing project (existing: true) instead of a copy. */
  importPlanResult(value: unknown, fileName: string): { project: Project; existing: boolean } {
    const document = validatePlanDocument(value);
    if (document.revisionOf) throw new AppError("This is a revision for an existing project. Open that project's Revisions tab instead of creating a new project.");
    const fingerprint = importFingerprint(document);
    return this.transaction(() => {
      const existing = this.projects().find((p) => p.importedPlan?.fingerprint === fingerprint);
      if (existing) return { project: existing, existing: true };
      return { project: this.createProject(importedProjectInput(document), hydrateImportedPlan(document), { document, fingerprint, fileName, importedAt: new Date().toISOString() }), existing: false };
    });
  }
  createProject(input: ProjectInput, plan: Plan, importedPlan?: Project["importedPlan"]): Project {
    return this.transaction(() => {
      if (importedPlan) {
        const existing = this.projects().find((p) => p.importedPlan?.fingerprint === importedPlan.fingerprint);
        if (existing) return existing;
      }
      const url = repositoryUrl(input.repositoryUrl); const time = new Date().toISOString();
      let project: Project = {
        id: randomUUID(), title: input.title, brief: input.brief, kind: input.kind, status: "draft",
        platforms: input.platforms, workType: input.workType, featureScopes: resolveFeatureScopes(input),
        launchStrategy: input.launchStrategy, launchOrder: input.launchOrder, mobileCodebase: input.mobileCodebase,
        startDate: input.startDate, targetDate: input.targetDate, holidays: input.holidays, plan,
        repository: url ? { url, syncedAt: null, error: null, defaultBranch: null, prs: [] } : null,
        version: 1, createdAt: time, updatedAt: time,
        ...(importedPlan ? { importedPlan } : {}),
      };
      project.plan = refreshSchedule(project, this.members(), this.projects(), this.availability());
      // Planner-made plans are stored in the portable format too, so they can be revised like uploaded ones.
      if (!project.importedPlan) try { project = withPlanDocument(project); } catch { /* An unusual plan stays as planned; it is converted, with a clear reason, if it is ever revised. */ }
      this.db.prepare("INSERT INTO projects(id, document, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(project.id, JSON.stringify(project), 1, time, time);
      this.record(project.id, `${plan.generatedBy === "import" ? "External plan imported" : plan.generatedBy === "openai" ? "AI project plan drafted" : "Rules-based project plan drafted"}; approval pending`);
      return project;
    });
  }
  private persist(project: Project, message: string) {
    if (project.archivedAt) throw new AppError("This project is archived. Restore it before changing it.", 409);
    const next = { ...project, version: project.version + 1, updatedAt: new Date().toISOString() };
    const result = this.db.prepare("UPDATE projects SET document=?, version=?, updated_at=? WHERE id=? AND version=?").run(JSON.stringify(next), next.version, next.updatedAt, project.id, project.version);
    if (Number(result.changes) !== 1) throw new AppError("The project changed. Refresh before saving.", 409);
    this.record(project.id, message); return next;
  }
  pendingRevision(id: string): RevisionProposal | null {
    const row = this.db.prepare("SELECT * FROM plan_revisions WHERE project_id=? AND status='pending'").get(id) as { id: string; project_id: string; document: string; file_name: string; base_fingerprint: string; created_at: string } | undefined;
    return row ? { id: row.id, projectId: row.project_id, document: JSON.parse(row.document), fileName: row.file_name, baseFingerprint: row.base_fingerprint, createdAt: row.created_at } : null;
  }
  revisionHistory(id: string) {
    return this.db.prepare("SELECT id, status, file_name AS fileName, created_at AS createdAt, applied_at AS appliedAt, previous_version AS previousVersion FROM plan_revisions WHERE project_id=? ORDER BY created_at DESC LIMIT 50").all(id).map((row) => ({ ...row }));
  }
  previewRevision(id: string, version: number, value: unknown) {
    const source = this.project(id);
    if (source.version !== version) throw new AppError("This project changed. Refresh and preview the revision again.", 409);
    return prepareRevision(source, value, this.members(), this.projects(), this.availability()).report;
  }
  proposeRevision(id: string, version: number, value: unknown, fileName: string): RevisionProposal {
    return this.transaction(() => {
      const source = this.writable(id);
      if (source.version !== version) throw new AppError("This project changed. Preview the latest version first.", 409);
      if (source.status !== "active") throw new AppError("Apply a reviewed revision directly to this draft");
      const prepared = prepareRevision(source, value, this.members(), this.projects(), this.availability()); assertRevisionApplicable(prepared.report);
      const existing = this.pendingRevision(id);
      const document = validatePlanDocument(value);
      if (existing) {
        if (importFingerprint(existing.document) === importFingerprint(document)) return existing;
        throw new AppError("A revision is already proposed. Review or dismiss it before proposing another.", 409);
      }
      const proposal: RevisionProposal = { id: randomUUID(), projectId: id, document, fileName, baseFingerprint: prepared.report.baseFingerprint, createdAt: new Date().toISOString() };
      this.db.prepare("INSERT INTO plan_revisions(id,project_id,status,base_fingerprint,document,file_name,created_at) VALUES (?,?,'pending',?,?,?,?)").run(proposal.id, id, proposal.baseFingerprint, JSON.stringify(document), fileName, proposal.createdAt);
      this.record(id, "Plan revision proposed; active work and capacity unchanged"); return proposal;
    });
  }
  applyRevision(id: string, version: number, input: { document?: unknown; fileName?: string; proposalId?: string; confirmScope: boolean; acknowledgeRisk: boolean }): Project {
    return this.transaction(() => {
      const source = this.project(id);
      if (source.version !== version) throw new AppError("This project changed. Refresh and review the revision again.", 409);
      const pending = this.pendingRevision(id);
      if (source.status === "active" && (!input.proposalId || pending?.id !== input.proposalId)) throw new AppError("Propose this active-plan revision before approving it", 409);
      if (source.status === "draft" && input.proposalId) throw new AppError("This project is a draft; preview and apply the file directly");
      if (!input.confirmScope) throw new AppError("Confirm the revised scope, assumptions and preserved work before applying");
      const value = source.status === "active" ? pending!.document : input.document;
      if (pending && input.proposalId && pending.baseFingerprint !== importFingerprint(currentPlanDocument(source))) throw new AppError("The authored plan changed since this proposal. Dismiss it and prepare a new revision.", 409);
      const prepared = prepareRevision(source, value, this.members(), this.projects(), this.availability()); assertRevisionApplicable(prepared.report);
      const next = prepared.project;
      if (source.status === "active") {
        if (next.trackingMode !== "flexible" && !next.plan.forecastDate) throw new AppError(next.plan.scheduleWarnings[0] ?? "The revised plan needs feasible capacity before approval");
        if (prepared.report.missesTarget && !input.acknowledgeRisk) throw new AppError("The revised forecast misses the target. Explicitly acknowledge the schedule risk.");
        next.plan.assumptions.forEach((a) => { if (a.blocking) a.resolved = true; });
      }
      next.importedPlan!.fileName = input.proposalId ? pending!.fileName : input.fileName!;
      const previousDocument = JSON.stringify(currentPlanDocument(source)); const previousPlan = JSON.stringify(source.plan); const time = new Date().toISOString();
      if (input.proposalId) {
        this.db.prepare("UPDATE plan_revisions SET status='applied',applied_at=?,previous_document=?,previous_plan=?,previous_version=? WHERE id=? AND project_id=? AND status='pending'").run(time, previousDocument, previousPlan, source.version, input.proposalId, id);
      } else {
        this.db.prepare("INSERT INTO plan_revisions(id,project_id,status,base_fingerprint,document,file_name,created_at,applied_at,previous_document,previous_plan,previous_version) VALUES (?,?,'applied',?,?,?,?,?,?,?,?)").run(randomUUID(), id, prepared.report.baseFingerprint, JSON.stringify(next.importedPlan!.document), input.fileName!, time, time, previousDocument, previousPlan, source.version);
      }
      return this.persist(next, `${source.status === "active" ? "Proposed revision approved" : "Draft revised"}; existing task progress and evidence preserved`);
    });
  }
  dismissRevision(id: string, version: number, proposalId: string) {
    return this.transaction(() => {
      if (this.project(id).version !== version) throw new AppError("The project changed. Refresh first.", 409);
      const result = this.db.prepare("UPDATE plan_revisions SET status='dismissed' WHERE id=? AND project_id=? AND status='pending'").run(proposalId, id);
      if (Number(result.changes) !== 1) throw new AppError("This proposal is no longer pending", 409);
      this.record(id, "Plan revision dismissed; active work unchanged");
    });
  }
  act(id: string, action: ProjectAction, actor?: string, actorMemberId: string | null = null): Project {
    return this.transaction(() => {
      const { project, message } = applyAction(this.project(id), action, this.members(), this.projects().filter((p) => p.id !== id), this.availability(), actorMemberId);
      return this.persist(project, actor ? `${message} · by ${actor}` : message);
    });
  }
  /** What booking the chosen overdue work again would change, without saving anything. */
  previewRebook(groups: RebookGroup[], dueDate: string) {
    return rebookAcross(this.projects(), groups, dueDate, this.members(), this.availability());
  }
  /** Books the chosen work again across projects as one change: every project is saved, each with its own history line, or none is. */
  rebook(groups: RebookGroup[], dueDate: string, actor?: string) {
    return this.transaction(() => rebookAcross(this.projects(), groups, dueDate, this.members(), this.availability())
      .map((r) => ({ ...r, project: this.persist(r.project, actor ? `${r.message} · by ${actor}` : r.message) })));
  }
  updateRepository(id: string, expectedVersion: number, result: Repository): Project {
    return this.transaction(() => {
      const project = this.project(id);
      if (project.version !== expectedVersion || !projectRepositories(project).some(r=>r.url===result.url)) throw new AppError("The project changed during the refresh. Try again.", 409);
      project.repositories=projectRepositories(project).map(r=>r.url===result.url?result:r);
      project.repository = project.repositories[0]??null;
      return this.persist(project, result.error ? "Repository refresh failed; previous evidence retained" : "Repository metadata and open pull requests refreshed");
    });
  }
  updateCodeEvidence(id:string,expectedVersion:number,taskId:string,result:CodeEvidence){return this.transaction(()=>{const project=this.project(id),task=allTasks(project.plan).find(t=>t.id===taskId);if(project.version!==expectedVersion||!task||task.codeLink?.url!==result.url)throw new AppError("The task changed during refresh. Refresh and retry.",409);task.codeLink=result;return this.persist(project,result.error?"GitHub task evidence refresh failed; previous successful data retained":"GitHub task evidence refreshed; task acceptance unchanged");});}
  /** When GitHub started moving work, when it last checked, and what went wrong last. */
  githubSync(): GithubSyncState {
    const row = this.db.prepare("SELECT document FROM workspace_settings WHERE key='githubSync'").get() as { document: string } | undefined;
    return row ? JSON.parse(row.document) : { since: null, lastRunAt: null, lastError: null };
  }
  setGithubSync(next: GithubSyncState) {
    this.db.prepare("INSERT INTO workspace_settings(key, document) VALUES ('githubSync', ?) ON CONFLICT(key) DO UPDATE SET document=excluded.document").run(JSON.stringify(next));
  }
  /**
   * Applies what GitHub showed: links each pull request, then starts and submits tasks through the same
   * rules as a person would. A move the rules refuse is left out and named in the history line.
   * Saves nothing when nothing changed.
   */
  applyGithubMoves(id: string, moves: GithubMove[], memberForLogin: (login: string | null) => string | null): Project | null {
    if (!moves.length) return null;
    return this.asAgent("GitHub", () => this.transaction(() => {
      let project = this.project(id);
      if (project.archivedAt || project.status !== "active") return null;
      const lines: string[] = [];
      for (const move of moves) {
        const task = allTasks(project.plan).find((t) => t.id === move.taskId);
        if (!task || task.codeLink && !(task.codeLink.kind === "pull" && task.codeLink.number === move.pull.number)) continue;
        const pr = `PR #${move.pull.number}`; const fresh = !task.codeLink;
        task.codeLink = { ...linkFor(task, move.pull), ...(move.checks ? { checkSummary: move.checks } : {}) };
        const done: string[] = fresh ? [`linked ${pr}`] : [];
        const author = memberForLogin(move.pull.author) ?? task.ownerId;
        const step = (status: "in_progress" | "in_review") => {
          const current = allTasks(project.plan).find((t) => t.id === move.taskId)!;
          const evidenceUrl = current.evidenceUrl || move.pull.url.slice(0, 1000);
          const notes = current.notes || `${pr}: ${move.pull.title}`.slice(0, 2000);
          project = applyAction(project, { action: "task", version: project.version, taskId: current.id, status, evidenceUrl: status === "in_review" ? evidenceUrl : current.evidenceUrl, notes: status === "in_review" ? notes : current.notes, blocker: current.blocker }, this.members(), this.projects().filter((p) => p.id !== id), this.availability(), author).project;
        };
        try {
          if (move.start) { step("in_progress"); done.push("work started"); }
          const now = allTasks(project.plan).find((t) => t.id === move.taskId)!;
          if (move.submit && now.blocker) done.push("not submitted: it has a blocker");
          else if (move.submit) { step("in_review"); done.push("submitted for review"); }
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          done.push(`not moved: ${error.message}`);
        }
        if (!done.length) done.push(`${pr} is ${move.pull.state === "ready" ? "ready for review" : move.pull.state}`);
        lines.push(`${task.key} ${done.join(", ")}`);
      }
      if (!lines.length) return null;
      return this.persist(project, `GitHub: ${lines.join("; ")}`);
    }));
  }
  bugs(): Bug[] {
    return (this.db.prepare("SELECT document FROM bugs ORDER BY number DESC").all() as { document: string }[]).map((r) => JSON.parse(r.document));
  }
  bug(id: string): Bug {
    const row = this.db.prepare("SELECT document FROM bugs WHERE id=?").get(id) as { document: string } | undefined;
    if (!row) throw new AppError("Bug not found", 404);
    return JSON.parse(row.document);
  }
  private saveBug(bug: Bug) {
    this.db.prepare("INSERT INTO bugs(id, project_id, number, status, document) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET status=excluded.status, document=excluded.document").run(bug.id, bug.projectId, bug.number, bug.status, JSON.stringify(bug));
  }
  private bugContext(project: Project): BugContext {
    const members = this.members();
    return { memberIds: new Set(members.map((m) => m.id)), taskIds: new Set(allTasks(project.plan).map((t) => t.id)), memberName: (id) => members.find((m) => m.id === id)?.name ?? "a former team member" };
  }
  reportBug(value: unknown, actor: BugActor): Bug {
    const input = bugInput.parse(value);
    return this.transaction(() => {
      const project = this.project(input.projectId);
      if (project.archivedAt) throw new AppError("This project is archived. Restore it before reporting bugs on it.", 409);
      const count = this.db.prepare("SELECT COUNT(*) AS n, COALESCE(MAX(number), 0) AS last FROM bugs").get() as { n: number; last: number };
      if (Number(count.n) >= MAX_BUGS) throw new AppError(`Dev Hub holds up to ${MAX_BUGS} bugs, and this workspace has reached that.`, 409);
      const bug = newBug(input, Number(count.last) + 1, actor, this.bugContext(project));
      this.saveBug(bug); this.record(project.id, `${bug.key} reported by ${actor.name}: ${bug.title}`);
      return bug;
    });
  }
  actOnBug(id: string, value: unknown, actor: BugActor): Bug {
    const action = bugAction.parse(value);
    return this.transaction(() => {
      const current = this.bug(id);
      const { bug, message } = applyBugAction(current, action, actor, this.bugContext(this.writable(current.projectId)));
      if (bug !== current) { this.saveBug(bug); this.record(bug.projectId, `${message} (${actor.name})`); }
      return bug;
    });
  }
  suggestions(projectId?: string): TaskSuggestion[] {
    const rows = (projectId ? this.db.prepare("SELECT document FROM task_suggestions WHERE project_id=? ORDER BY number DESC").all(projectId) : this.db.prepare("SELECT document FROM task_suggestions ORDER BY number DESC").all()) as { document: string }[];
    return rows.map((r) => JSON.parse(r.document));
  }
  private saveSuggestion(s: TaskSuggestion) {
    this.db.prepare("INSERT INTO task_suggestions(id, project_id, number, status, document) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET status=excluded.status, document=excluded.document").run(s.id, s.projectId, s.number, s.status, JSON.stringify(s));
  }
  /** Records work the plan does not cover. It changes nothing in the plan until a Lead accepts it. */
  suggestTask(projectId: string, value: unknown, actor: { name: string; memberId: string | null }): TaskSuggestion {
    const input = suggestionInput.parse(value);
    return this.transaction(() => {
      const project = this.project(projectId);
      if (project.archivedAt) throw new AppError("This project is archived. Restore it before suggesting work.", 409);
      const tasks = allTasks(project.plan);
      if (input.deliverableId && !project.plan.milestones.some((m) => m.deliverables.some((d) => d.id === input.deliverableId))) throw new AppError("That deliverable is not in this project", 404);
      if (input.relatedTaskId && !tasks.some((t) => t.id === input.relatedTaskId)) throw new AppError("That task is not in this project", 404);
      const pending = this.suggestions(projectId).filter((s) => s.status === "pending");
      if (pending.length >= MAX_PENDING_PER_PROJECT) throw new AppError(`${project.title} already has ${MAX_PENDING_PER_PROJECT} suggestions waiting. Ask your Lead to decide on those first.`, 409);
      if (pending.filter((s) => s.suggestedBy === actor.name).length >= MAX_PENDING_PER_PERSON) throw new AppError(`You already have ${MAX_PENDING_PER_PERSON} suggestions waiting on ${project.title}. Ask your Lead to decide on those first.`, 409);
      if (pending.some((s) => s.title.toLowerCase() === input.title.toLowerCase())) throw new AppError("A suggestion with this title is already waiting for the Lead", 409);
      const count = this.db.prepare("SELECT COUNT(*) AS n, COALESCE(MAX(number), 0) AS last FROM task_suggestions").get() as { n: number; last: number };
      if (Number(count.n) >= MAX_SUGGESTIONS) throw new AppError(`Dev Hub holds up to ${MAX_SUGGESTIONS} task suggestions, and this workspace has reached that.`, 409);
      const number = Number(count.last) + 1;
      const suggestion: TaskSuggestion = { id: randomUUID(), projectId, number, key: `SUG-${number}`, ...input, suggestedBy: actor.name, suggestedByMemberId: actor.memberId, via: this.via, status: "pending", createdAt: new Date().toISOString(), decidedAt: null, decidedBy: null, decisionNote: "", taskKey: null };
      this.saveSuggestion(suggestion);
      this.record(projectId, `${suggestion.key} task suggested by ${actor.name}: ${suggestion.title}`);
      return suggestion;
    });
  }
  /**
   * A Lead's decision. Accepting adds the task through a plan revision: a draft is revised at once; an approved
   * plan gets a proposal the Lead applies on the Revisions tab after seeing its schedule impact.
   */
  decideSuggestion(projectId: string, suggestionId: string, value: unknown, actor: string): { suggestion: TaskSuggestion; project: Project } {
    const decision = suggestionDecision.parse(value);
    return this.transaction(() => {
      const row = this.db.prepare("SELECT document FROM task_suggestions WHERE id=? AND project_id=?").get(suggestionId, projectId) as { document: string } | undefined;
      if (!row) throw new AppError("Suggestion not found", 404);
      this.writable(projectId);
      const current = JSON.parse(row.document) as TaskSuggestion;
      if (current.status !== "pending") throw new AppError(`${current.key} was already ${current.status}`, 409);
      const time = new Date().toISOString();
      if (decision.decision === "dismiss") {
        const suggestion: TaskSuggestion = { ...current, status: "dismissed", decidedAt: time, decidedBy: actor, decisionNote: decision.note };
        this.saveSuggestion(suggestion); this.record(projectId, `${current.key} not added to the plan · by ${actor}`);
        return { suggestion, project: this.project(projectId) };
      }
      const source = this.project(projectId);
      if (source.version !== decision.version) throw new AppError("The project changed. Refresh and try again.", 409);
      const deliverable = identifiedProject(source).plan.milestones.flatMap((m) => m.deliverables).find((d) => d.id === decision.deliverableId);
      if (!deliverable) throw new AppError("Choose a deliverable in this project", 404);
      const document = exportRevisionPlan(source);
      const target = document.plan.milestones.flatMap((m) => m.deliverables).find((d) => d.id === deliverable.externalId);
      if (!target) throw new AppError("That deliverable cannot be found in the plan. Refresh and try again.", 409);
      if (target.tasks.length >= 12) throw new AppError(`${deliverable.title} already has 12 tasks, the most a deliverable can hold. Choose another deliverable.`, 409);
      const taken = new Set(document.plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks.map((t) => t.id))));
      let externalId = `suggestion-${current.number}`; for (let n = 2; taken.has(externalId); n++) externalId = `suggestion-${current.number}-${n}`;
      target.tasks.push({ id: externalId, title: decision.title, description: decision.description, skill: decision.skill, lowHours: decision.lowHours, highHours: decision.highHours, dependsOn: [] });
      const fileName = `${current.key} from ${current.suggestedBy}`.slice(0, 180);
      let project: Project; let note: string; let taskKey: string | null = null;
      if (source.status === "draft") {
        project = this.applyRevision(projectId, source.version, { document, fileName, confirmScope: true, acknowledgeRisk: false });
        taskKey = allTasks(project.plan).find((t) => t.externalId === externalId)?.key ?? null;
        note = `Added to the draft plan${taskKey ? ` as ${taskKey}` : ""}`;
      } else {
        this.proposeRevision(projectId, source.version, document, fileName);
        project = this.project(projectId);
        note = "Proposed as a plan change. Apply it on the Revisions tab to add the task";
      }
      const suggestion: TaskSuggestion = { ...current, status: "accepted", decidedAt: time, decidedBy: actor, decisionNote: note, taskKey };
      this.saveSuggestion(suggestion); this.record(projectId, `${current.key} accepted · ${note} · by ${actor}`);
      return { suggestion, project: this.project(projectId) };
    });
  }
  /** Hides a project from every list and frees its remaining booked hours. Nothing is deleted. */
  archiveProject(id: string, version: number, actor: string): Project {
    return this.transaction(() => {
      const project = this.project(id);
      if (project.version !== version) throw new AppError("The project changed. Refresh and try again.", 409);
      if (project.archivedAt) return project;
      return this.writeArchive(project, new Date().toISOString(), `Project archived · by ${actor}`);
    });
  }
  /** Brings an archived project back. Its booked hours return as they were. */
  restoreProject(id: string, version: number, actor: string): Project {
    return this.transaction(() => {
      const project = this.project(id);
      if (project.version !== version) throw new AppError("The project changed. Refresh and try again.", 409);
      if (!project.archivedAt) return project;
      return this.writeArchive(project, null, `Project restored from the archive · by ${actor}`);
    });
  }
  private writeArchive(project: Project, archivedAt: string | null, message: string): Project {
    const next: Project = { ...project, archivedAt, version: project.version + 1, updatedAt: new Date().toISOString() };
    const result = this.db.prepare("UPDATE projects SET document=?, version=?, updated_at=? WHERE id=? AND version=?").run(JSON.stringify(next), next.version, next.updatedAt, project.id, project.version);
    if (Number(result.changes) !== 1) throw new AppError("The project changed. Refresh before saving.", 409);
    this.record(project.id, message); return next;
  }
  /** Deletes a draft that was never approved, with its history, notes and suggestions. Approved work is archived instead. */
  deleteDraft(id: string, version: number): Project {
    return this.transaction(() => {
      const project = this.project(id);
      if (project.version !== version) throw new AppError("The project changed. Refresh and try again.", 409);
      if (project.status !== "draft") throw new AppError("Only a draft that was never approved can be deleted. Archive approved projects instead.", 409);
      const bugs = Number((this.db.prepare("SELECT COUNT(*) AS n FROM bugs WHERE project_id=?").get(id) as { n: number }).n);
      if (bugs) throw new AppError(`This draft has ${bugs === 1 ? "a bug" : `${bugs} bugs`} recorded against it. Archive it instead, so the bug history is kept.`, 409);
      for (const table of ["task_suggestions", "project_notes", "project_updates", "plan_revisions", "activity"]) this.db.prepare(`DELETE FROM ${table} WHERE project_id=?`).run(id);
      this.db.prepare("DELETE FROM projects WHERE id=?").run(id);
      // Sign-in accounts keep a list of projects they may open; drop the deleted one.
      if (this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='auth_accounts'").get()) {
        for (const row of this.db.prepare("SELECT id, project_ids FROM auth_accounts").all() as { id: string; project_ids: string }[]) {
          const ids = JSON.parse(row.project_ids) as string[];
          if (ids.includes(id)) this.db.prepare("UPDATE auth_accounts SET project_ids=? WHERE id=?").run(JSON.stringify(ids.filter((x) => x !== id)), row.id);
        }
      }
      return project;
    });
  }
  readExport() { return { format: "dev-hub-workspace-v1", exportedAt: new Date().toISOString(), members: this.members(), projects: this.allProjects(), activity: this.db.prepare("SELECT * FROM activity ORDER BY id").all(), revisions: this.db.prepare("SELECT * FROM plan_revisions ORDER BY created_at").all().map((row) => ({ ...row })), calendar: this.calendar(), leave: this.leave(), bugs: this.bugs(), projectNotes: (this.db.prepare("SELECT project_id, document FROM project_notes ORDER BY project_id").all() as { project_id: string; document: string }[]).map((r) => ({ projectId: r.project_id, ...JSON.parse(r.document) as Notes })), teamRules: this.teamRules(), taskSuggestions: this.suggestions().reverse(), projectUpdates: (this.db.prepare("SELECT document FROM project_updates ORDER BY created_at, rowid").all() as { document: string }[]).map((r) => JSON.parse(r.document) as ProjectUpdate) }; }
  exportData() { return this.transaction(() => this.readExport()); }
}

let store: WorkspaceStore | undefined;
export function getStore(): WorkspaceStore {
  store ??= new WorkspaceStore(process.env.DEV_HUB_DATABASE_PATH || path.join(process.cwd(), "data", "dev-hub.sqlite"));
  return store;
}
