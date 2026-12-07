import { z } from "zod";
import { assertProjectAction, assertReadProject, canReadProject, type Viewer } from "./accounts";
import { bugActor, visibleBugs } from "./bug-access";
import { ACTIVE_STATES, bugEditChanges, bugInput, compareBugs, isClosed, type Bug, type BugActor } from "./bugs";
import { allTasks, isOverdue, projectAction, skills, today, type Member, type Project, type ProjectAction, type Task } from "./model";
import { completePlanKit } from "./plan-format";
import { exportRevisionPlan } from "./plan-revisions";
import { validatePlanDocument } from "./plan-import";
import type { WorkspaceStore } from "./store";
import { repoInstructions } from "./repo-instructions";
import type { TaskSuggestion } from "./task-suggestions";
import { AppError } from "./workflow";

/**
 * What an AI agent can do in Dev Hub, acting as one person through their key. Every change goes through the
 * same store methods and permission checks as the browser. On top of those, agents never take the "commit"
 * steps (approve a plan, verify, close or reopen bugs): those stay browser clicks. The one exception is review:
 * an agent connected with a Lead's key may accept a task submitted for review, or send it back with feedback.
 * Developers' agents can only submit work for review.
 */
export type AgentCaller = {
  viewer: Viewer;
  /** The person's name as the team knows it. */
  name: string;
  /** The key's label, such as "Claude on my laptop". */
  keyLabel: string;
  /** Absolute app origin for links, when known. */
  origin?: string;
  /** Applies a rate limit bucket for this key. */
  limit?: (bucket: "agentPlan") => void;
  /** Remembers a successful change for the key's recent-actions list. */
  log?: (tool: string, summary: string) => void;
};
type Context = { store: WorkspaceStore; caller: AgentCaller };
type Tool<S extends z.ZodType = z.ZodType> = { name: string; description: string; leadOnly?: boolean; input: S; run: (ctx: Context, args: z.infer<S>) => unknown };
const tool = <S extends z.ZodType>(t: Tool<S>) => t as unknown as Tool;

const projectId = z.string().trim().min(1).describe("The project's id, from list_projects or my_work.");
const taskKey = z.string().trim().min(1).max(40).describe("The task's key, such as DEV-012.");
const bugKey = z.string().trim().regex(/^BUG-\d+$/i, "Use a bug key such as BUG-7").describe("The bug's key, such as BUG-7.");
const person = z.string().trim().min(1).max(120).describe("A team member's name or id, from get_project's team list.");
const planDocument = z.record(z.string(), z.unknown()).describe("A complete plan in Dev Hub's planning format (call get_plan_format first).");

const actorLabel = (c: AgentCaller) => `${c.name} via ${c.keyLabel}`;
const link = (c: AgentCaller, path: string) => (c.origin ?? "") + path;

function readable(ctx: Context, id: string): Project {
  const project = ctx.store.project(id);
  assertReadProject(ctx.caller.viewer, project);
  if (project.archivedAt) throw new AppError("This project is archived. A Lead can restore it in Dev Hub if work on it continues.", 409);
  return project;
}
function findTask(project: Project, key: string): Task {
  const wanted = key.toLowerCase();
  const task = allTasks(project.plan).find((t) => t.key.toLowerCase() === wanted || t.id === key);
  if (!task) throw new AppError(`There is no task ${key} in ${project.title}. Call get_project to see its tasks.`, 404);
  return task;
}
function findMember(members: Member[], value: string): Member {
  const exact = members.find((m) => m.id === value);
  if (exact) return exact;
  const named = members.filter((m) => m.name.toLowerCase() === value.toLowerCase());
  if (named.length === 1) return named[0];
  throw new AppError(named.length ? `More than one team member is called ${value}; use their id.` : `No team member is called ${value}. Call get_project to see the team.`, 404);
}
function findBug(ctx: Context, key: string): Bug {
  const bug = visibleBugs(ctx.caller.viewer, ctx.store).find((b) => b.key.toLowerCase() === key.toLowerCase());
  if (!bug) throw new AppError(`${key.toUpperCase()} is not a bug you can open.`, 404);
  return bug;
}
function agentBugActor(ctx: Context): BugActor {
  const actor = bugActor(ctx.caller.viewer, ctx.store);
  return { ...actor, name: actorLabel(ctx.caller) };
}

/** Runs a store change with the agent's label on every history line it records. */
function change<T>(ctx: Context, tool: string, summary: (result: T) => string, work: () => T): T {
  const result = ctx.store.asAgent(ctx.caller.keyLabel, work);
  ctx.caller.log?.(tool, summary(result));
  return result;
}
function act(ctx: Context, tool: string, project: Project, action: ProjectAction, summary: string) {
  const parsed = projectAction.parse(action);
  assertProjectAction(ctx.caller.viewer, project, parsed);
  return change(ctx, tool, () => summary, () => ctx.store.act(project.id, parsed, actorLabel(ctx.caller)));
}

const memberName = (members: Member[], id: string | null | undefined) => id ? members.find((m) => m.id === id)?.name ?? "former team member" : null;
function taskView(project: Project, task: Task, members: Member[]) {
  const tasks = allTasks(project.plan);
  return {
    key: task.key, title: task.title, description: task.description, skill: task.skill, status: task.status,
    owner: memberName(members, task.ownerId), helpers: (task.helperIds ?? []).map((id) => memberName(members, id)),
    dependsOn: task.dependsOn.map((id) => { const t = tasks.find((x) => x.id === id); return t ? { key: t.key, status: t.status } : null; }).filter(Boolean),
    estimateHours: [task.lowHours, task.highHours], startDate: task.startDate, dueDate: task.dueDate, overdue: isOverdue(task),
    notes: task.notes || undefined, evidenceUrl: task.evidenceUrl || undefined, leadFeedback: task.reviewNotes || undefined,
    blocker: task.blocker || undefined, codeLink: task.codeLink?.url,
  };
}
const suggestionView = (s: TaskSuggestion) => ({ key: s.key, title: s.title, status: s.status, suggestedBy: s.suggestedBy, decision: s.decisionNote || undefined, taskKey: s.taskKey ?? undefined });
const bugView = (b: Bug, members: Member[]) => ({ key: b.key, title: b.title, severity: b.severity, status: b.status, environment: b.environment, assignee: memberName(members, b.assigneeId), reportedBy: b.reportedBy, projectId: b.projectId });

/** Everything an agent should know before touching a project, as the browser shows it to this person. */
export function projectContext(store: WorkspaceStore, caller: AgentCaller, id: string) {
  const ctx = { store, caller }; const project = readable(ctx, id); const members = store.members();
  const notes = store.projectNotes(id); const rules = store.teamRules();
  const tasks = allTasks(project.plan);
  return {
    project: { id: project.id, title: project.title, status: project.status, kind: project.kind, brief: project.brief, startDate: project.startDate || null, targetDate: project.targetDate || null, forecastDate: project.plan.forecastDate, tracking: project.trackingMode ?? "scheduled", link: link(caller, `/projects/${project.id}`) },
    teamRules: rules.text || "(none yet)",
    projectNotes: { text: notes.text || "(none yet)", version: notes.version },
    summary: project.plan.summary,
    openAssumptions: project.plan.assumptions.filter((a) => !a.resolved).map((a) => a.text),
    team: members.map((m) => ({ id: m.id, name: m.name, role: m.role })),
    progress: { tasks: tasks.length, done: tasks.filter((t) => t.status === "done").length, inReview: tasks.filter((t) => t.status === "in_review").length, inProgress: tasks.filter((t) => t.status === "in_progress").length },
    milestones: project.plan.milestones.map((m) => ({
      title: m.title, phase: m.phase, signedOff: Boolean(m.signedOffAt),
      deliverables: m.deliverables.map((d) => ({ title: d.title, accepted: Boolean(d.acceptedAt), checks: d.checks.map((c) => c.text), tasks: d.tasks.map((t) => taskView(project, t, members)) })),
    })),
    openBugs: store.bugs().filter((b) => b.projectId === id && !isClosed(b.status)).sort(compareBugs).map((b) => bugView(b, members)),
    taskSuggestions: store.suggestions(id).filter((s, i) => s.status === "pending" || i < 10).map(suggestionView),
    recentHistory: store.activity(id, 30).map((a) => ({ at: a.createdAt, message: a.message, viaAgent: a.via ?? undefined })),
  };
}

const TOOLS: Tool[] = [
  tool({
    name: "whoami", description: "Call this first in every session. Who this key acts as, their role, and the working rules to follow in Dev Hub.", input: z.strictObject({}),
    run: ({ caller }) => ({ name: caller.name, role: caller.viewer.role, key: caller.keyLabel, workingRules: agentInstructions(caller), next: "Call get_project for the project you are working on and follow its team rules and project notes." }),
  }),
  tool({
    name: "list_projects", description: "Projects this person can open, with how much work is open.", input: z.strictObject({}),
    run: ({ store, caller }) => store.projects().filter((p) => canReadProject(caller.viewer, p)).map((p) => {
      const tasks = allTasks(p.plan); const mine = caller.viewer.memberId ? tasks.filter((t) => t.status !== "done" && (t.ownerId === caller.viewer.memberId || t.helperIds?.includes(caller.viewer.memberId!))).length : 0;
      return { id: p.id, title: p.title, status: p.status, openTasks: tasks.filter((t) => t.status !== "done").length, myOpenTasks: mine, link: link(caller, `/projects/${p.id}`) };
    }),
  }),
  tool({
    name: "get_project", description: "Read a project before working on it: team rules, project notes, plan, every task, open bugs and recent history. Follow the team rules and project notes.",
    input: z.strictObject({ projectId }), run: ({ store, caller }, a) => projectContext(store, caller, a.projectId),
  }),
  tool({
    name: "my_work", description: "Tasks and bugs assigned to this person that are not finished, most urgent first.", input: z.strictObject({}),
    run: ({ store, caller }) => {
      const me = caller.viewer.memberId; const members = store.members();
      if (!me) return { tasks: [], bugs: [], note: "This key is not linked to a team member, so nothing is assigned to it." };
      const order = { in_progress: 0, ready: 1, in_review: 2, done: 3 } as const;
      const tasks = store.projects().filter((p) => canReadProject(caller.viewer, p)).flatMap((p) => allTasks(p.plan)
        .filter((t) => t.status !== "done" && (t.ownerId === me || t.helperIds?.includes(me)))
        .map((t) => ({ projectId: p.id, project: p.title, projectStatus: p.status, ...taskView(p, t, members), role: t.ownerId === me ? "owner" : "helper" })))
        .sort((x, y) => Number(y.overdue) - Number(x.overdue) || order[x.status] - order[y.status] || (x.dueDate ?? "9999").localeCompare(y.dueDate ?? "9999"));
      const bugs = visibleBugs(caller.viewer, store).filter((b) => b.assigneeId === me && ACTIVE_STATES.includes(b.status)).sort(compareBugs).map((b) => bugView(b, members));
      return { today: today(), tasks, bugs };
    },
  }),
  tool({
    name: "get_task", description: "One task in full, with its deliverable's acceptance checks.", input: z.strictObject({ projectId, taskKey }),
    run: (ctx, a) => {
      const project = readable(ctx, a.projectId); const task = findTask(project, a.taskKey);
      const deliverable = project.plan.milestones.flatMap((m) => m.deliverables).find((d) => d.tasks.some((t) => t.id === task.id))!;
      return { projectId: project.id, project: project.title, projectStatus: project.status, deliverable: deliverable.title, acceptanceChecks: deliverable.checks.map((c) => c.text), ...taskView(project, task, ctx.store.members()) };
    },
  }),
  tool({
    name: "start_task", description: "Mark a task In progress before you work on it. Its dependencies must be done and the plan approved.", input: z.strictObject({ projectId, taskKey }),
    run: (ctx, a) => {
      const project = readable(ctx, a.projectId); const task = findTask(project, a.taskKey);
      if (task.status !== "ready") throw new AppError(task.status === "in_progress" ? `${task.key} is already in progress.` : `${task.key} is ${task.status.replace("_", " ")}; only a Ready task can be started.`, 409);
      const next = act(ctx, "start_task", project, { action: "task", version: project.version, taskId: task.id, status: "in_progress", evidenceUrl: task.evidenceUrl, notes: task.notes, blocker: task.blocker }, `Started ${task.key}`);
      return { ok: true, task: taskView(next, findTask(next, task.key), ctx.store.members()) };
    },
  }),
  tool({
    name: "submit_task", description: "Submit a finished task for the Lead's review. Say what changed and how to check it; add the pull request or commit link when there is one. A Lead then accepts it or asks for changes.",
    input: z.strictObject({ projectId, taskKey, notes: z.string().trim().min(10, "Say what changed in at least a sentence").max(2000), evidenceUrl: z.string().trim().max(1000).optional().describe("Pull request, commit or preview link.") }),
    run: (ctx, a) => {
      const project = readable(ctx, a.projectId); const task = findTask(project, a.taskKey);
      if (task.status !== "in_progress") throw new AppError(`${task.key} is ${task.status.replace("_", " ")}. Start it before submitting.`, 409);
      const next = act(ctx, "submit_task", project, { action: "task", version: project.version, taskId: task.id, status: "in_review", evidenceUrl: a.evidenceUrl ?? task.evidenceUrl, notes: a.notes, blocker: task.blocker }, `Submitted ${task.key} for review`);
      return { ok: true, message: "Submitted. A Lead reviews it and accepts it or asks for changes.", task: taskView(next, findTask(next, task.key), ctx.store.members()) };
    },
  }),
  tool({
    name: "accept_task", leadOnly: true, description: "Accept a task that is In review, marking it Done. First check the submitted notes and evidence link against the deliverable's acceptance checks (get_task), and record what you checked as feedback. The task must have no blocker and its dependencies must be done.",
    input: z.strictObject({ projectId, taskKey, feedback: z.string().trim().min(10, "Say what you checked in at least a sentence").max(2000).describe("What you checked and why the work is accepted. The developer sees this.") }),
    run: (ctx, a) => {
      const project = readable(ctx, a.projectId); const task = findTask(project, a.taskKey);
      if (task.status !== "in_review") throw new AppError(task.status === "done" ? `${task.key} is already accepted.` : `${task.key} is ${task.status.replace("_", " ")}. Only work submitted for review can be accepted.`, 409);
      const next = act(ctx, "accept_task", project, { action: "task", version: project.version, taskId: task.id, status: "done", evidenceUrl: task.evidenceUrl, notes: task.notes, reviewNotes: a.feedback, blocker: task.blocker }, `Accepted ${task.key}`);
      return { ok: true, message: "Accepted. The task is Done.", task: taskView(next, findTask(next, task.key), ctx.store.members()) };
    },
  }),
  tool({
    name: "request_changes", leadOnly: true, description: "Send a task that is In review back to In progress, explaining what needs to change. The owner's agent sees your feedback on the task.",
    input: z.strictObject({ projectId, taskKey, feedback: z.string().trim().min(10, "Explain what needs to change in at least a sentence").max(2000) }),
    run: (ctx, a) => {
      const project = readable(ctx, a.projectId); const task = findTask(project, a.taskKey);
      if (task.status !== "in_review") throw new AppError(`${task.key} is ${task.status.replace("_", " ")}. Only work submitted for review can be sent back.`, 409);
      const next = act(ctx, "request_changes", project, { action: "task", version: project.version, taskId: task.id, status: "in_progress", evidenceUrl: task.evidenceUrl, notes: task.notes, reviewNotes: a.feedback, blocker: task.blocker }, `Asked for changes on ${task.key}`);
      return { ok: true, message: "Sent back to In progress with your feedback.", task: taskView(next, findTask(next, task.key), ctx.store.members()) };
    },
  }),
  tool({
    name: "update_task", description: "Change a task's notes or evidence link, or set or clear a blocker, without moving its status. Use blocker to say what stops the work; pass an empty blocker to clear it.",
    input: z.strictObject({ projectId, taskKey, notes: z.string().trim().max(2000).optional(), evidenceUrl: z.string().trim().max(1000).optional(), blocker: z.string().trim().max(500).optional() }),
    run: (ctx, a) => {
      const project = readable(ctx, a.projectId); const task = findTask(project, a.taskKey);
      if (task.status === "done") throw new AppError(`${task.key} is accepted. Changes to accepted work are made by a Lead in the browser.`, 403);
      if (a.notes === undefined && a.evidenceUrl === undefined && a.blocker === undefined) throw new AppError("Give notes, evidenceUrl or blocker to change.", 400);
      const what = a.blocker !== undefined ? (a.blocker ? `Flagged a blocker on ${task.key}` : `Cleared the blocker on ${task.key}`) : `Updated notes on ${task.key}`;
      const next = act(ctx, "update_task", project, { action: "task", version: project.version, taskId: task.id, status: task.status, evidenceUrl: a.evidenceUrl ?? task.evidenceUrl, notes: a.notes ?? task.notes, blocker: a.blocker ?? task.blocker }, what);
      return { ok: true, task: taskView(next, findTask(next, task.key), ctx.store.members()) };
    },
  }),
  tool({
    name: "link_code", description: "Link a GitHub pull request or issue to a task.", input: z.strictObject({ projectId, taskKey, url: z.string().trim().url().max(400) }),
    run: (ctx, a) => {
      const project = readable(ctx, a.projectId); const task = findTask(project, a.taskKey);
      act(ctx, "link_code", project, { action: "linkCode", version: project.version, taskId: task.id, url: a.url }, `Linked ${a.url} to ${task.key}`);
      return { ok: true };
    },
  }),
  tool({
    name: "suggest_task", description: "Suggest work the plan does not cover, such as a missing step you found while working. Do not do that work unasked: the Lead decides in the browser whether it becomes a task.",
    input: z.strictObject({
      projectId, title: z.string().trim().min(3).max(160), why: z.string().trim().min(10).max(1800).describe("What the work is and why it is needed."),
      deliverable: z.string().trim().max(160).optional().describe("The deliverable it belongs to, by title from get_project."),
      relatedTaskKey: taskKey.optional().describe("The task where you found it."),
      skill: z.enum(skills).optional(), estimateHours: z.tuple([z.number().min(0.5).max(160), z.number().min(0.5).max(240)]).optional().describe("Low and high estimate in hours."),
    }),
    run: (ctx, a) => {
      ctx.caller.limit?.("agentPlan");
      const project = readable(ctx, a.projectId);
      let deliverableId: string | null = null;
      if (a.deliverable) {
        const found = project.plan.milestones.flatMap((m) => m.deliverables).filter((d) => d.title.toLowerCase() === a.deliverable!.toLowerCase());
        if (found.length !== 1) throw new AppError(`There is no deliverable called "${a.deliverable}" in ${project.title}. Use a title from get_project, or leave it out.`, 404);
        deliverableId = found[0].id;
      }
      const relatedTaskId = a.relatedTaskKey ? findTask(project, a.relatedTaskKey).id : null;
      const suggestion = change(ctx, "suggest_task", (s: TaskSuggestion) => `Suggested ${s.key}: ${s.title}`, () => ctx.store.suggestTask(project.id, { title: a.title, why: a.why, deliverableId, relatedTaskId, skill: a.skill ?? null, lowHours: a.estimateHours?.[0] ?? null, highHours: a.estimateHours?.[1] ?? null }, { name: ctx.caller.name, memberId: ctx.caller.viewer.memberId ?? null }));
      return { ok: true, key: suggestion.key, message: "Suggested. The Lead decides on the project's Suggestions tab whether it becomes a task. Carry on with your assigned work.", link: link(ctx.caller, `/projects/${project.id}?tab=suggestions`) };
    },
  }),
  tool({
    name: "get_repo_instructions", description: "A Dev Hub section for this project's repository AGENTS.md or CLAUDE.md, so every agent session there keeps Dev Hub up to date. Add it to that file when the person asks.",
    input: z.strictObject({ projectId }),
    run: (ctx, a) => { const project = readable(ctx, a.projectId); return { file: "AGENTS.md or CLAUDE.md at the repository root", text: repoInstructions(project, ctx.caller.origin ? link(ctx.caller, `/projects/${project.id}`) : undefined) }; },
  }),
  tool({
    name: "list_bugs", description: "Bugs on the projects this person can open, most urgent first.",
    input: z.strictObject({ projectId: projectId.optional(), show: z.enum(["not_closed", "all", "open", "in_progress", "fixed"]).default("not_closed") }),
    run: ({ store, caller }, a) => {
      const members = store.members();
      return visibleBugs(caller.viewer, store).filter((b) => (!a.projectId || b.projectId === a.projectId) && (a.show === "all" || (a.show === "not_closed" ? !isClosed(b.status) : b.status === a.show))).sort(compareBugs).slice(0, 200).map((b) => bugView(b, members));
    },
  }),
  tool({
    name: "get_bug", description: "One bug in full: steps, expected and actual result, notes and history.", input: z.strictObject({ bugKey }),
    run: (ctx, a) => { const b = findBug(ctx, a.bugKey); const members = ctx.store.members(); const task = b.taskId ? allTasks(ctx.store.project(b.projectId).plan).find((t) => t.id === b.taskId) : undefined;
      return { ...bugView(b, members), platform: b.platform, steps: b.steps, expected: b.expected, actual: b.actual, pageUrl: b.pageUrl || undefined, screenshotUrl: b.screenshotUrl || undefined, relatedTask: task?.key, fixNotes: b.fixNotes || undefined, leadNotes: b.reviewNotes || undefined, history: b.history.slice(-20), link: link(ctx.caller, `/bugs/${b.id}`) }; },
  }),
  tool({
    name: "report_bug", description: "Report a defect with clear steps to reproduce. Developers can leave it unassigned or assign it to themselves.",
    input: bugInput.omit({ taskId: true, assigneeId: true }).extend({ projectId, relatedTaskKey: taskKey.optional(), assignTo: person.optional() }),
    run: (ctx, a) => {
      const project = readable(ctx, a.projectId);
      const { relatedTaskKey, assignTo, ...fields } = a;
      const taskId = relatedTaskKey ? findTask(project, relatedTaskKey).id : null;
      const assigneeId = assignTo ? findMember(ctx.store.members(), assignTo).id : null;
      const bug = change(ctx, "report_bug", (b: Bug) => `Reported ${b.key}: ${b.title}`, () => ctx.store.reportBug({ ...fields, taskId, assigneeId }, agentBugActor(ctx)));
      return { ok: true, key: bug.key, link: link(ctx.caller, `/bugs/${bug.id}`) };
    },
  }),
  tool({
    name: "update_bug", description: "Move a bug you work on: in_progress when you start, fixed when done (say what changed), open to put it back. A Lead verifies, closes or reopens bugs in the browser.",
    input: z.strictObject({ bugKey, status: z.enum(["in_progress", "fixed", "open"]), note: z.string().trim().max(2000).optional().describe("For fixed: what changed, with the PR link.") }),
    run: (ctx, a) => {
      const bug = findBug(ctx, a.bugKey);
      if (ctx.caller.viewer.role === "lead" && (bug.status === "fixed" || isClosed(bug.status))) throw new AppError("Reopening a fixed or closed bug is a Lead's check; do it in the browser.", 403);
      if (isClosed(bug.status)) throw new AppError(`${bug.key} is closed. A Lead reopens it in the browser if it comes back.`, 403);
      const next = change(ctx, "update_bug", () => `${bug.key} → ${a.status.replace("_", " ")}`, () => ctx.store.actOnBug(bug.id, { action: "status", version: bug.version, status: a.status, note: a.note ?? "" }, agentBugActor(ctx)));
      return { ok: true, bug: bugView(next, ctx.store.members()) };
    },
  }),
  tool({
    name: "assign_bug", description: "Take an unassigned bug (assignTo: your own name), give yours back (assignTo: null). A Lead can assign to anyone.",
    input: z.strictObject({ bugKey, assignTo: person.nullable() }),
    run: (ctx, a) => {
      const bug = findBug(ctx, a.bugKey); const assigneeId = a.assignTo ? findMember(ctx.store.members(), a.assignTo).id : null;
      const next = change(ctx, "assign_bug", () => `${bug.key} ${assigneeId ? `assigned to ${a.assignTo}` : "unassigned"}`, () => ctx.store.actOnBug(bug.id, { action: "assign", version: bug.version, assigneeId }, agentBugActor(ctx)));
      return { ok: true, bug: bugView(next, ctx.store.members()) };
    },
  }),
  tool({
    name: "edit_bug", description: "Correct a bug's details: title, severity, steps, expected or actual result, links. The reporter, the assignee or a Lead may edit.",
    input: z.strictObject({ bugKey, changes: bugEditChanges.omit({ taskId: true }) }),
    run: (ctx, a) => {
      const bug = findBug(ctx, a.bugKey);
      const next = change(ctx, "edit_bug", () => `Edited ${bug.key}`, () => ctx.store.actOnBug(bug.id, { action: "edit", version: bug.version, changes: a.changes }, agentBugActor(ctx)));
      return { ok: true, bug: bugView(next, ctx.store.members()) };
    },
  }),

  // Lead only.
  tool({
    name: "get_plan_format", leadOnly: true, description: "The planning format, rules and a valid example. Read it before add_plan or propose_plan_change.", input: z.strictObject({}),
    run: () => ({ format: completePlanKit() }),
  }),
  tool({
    name: "add_plan", leadOnly: true, description: "Add a new project from a plan in the planning format. It arrives as a draft; the Lead reviews and approves it in the browser.",
    input: z.strictObject({ document: planDocument, name: z.string().trim().min(1).max(160).optional().describe("A short name for where the plan came from.") }),
    run: (ctx, a) => {
      ctx.caller.limit?.("agentPlan");
      const document = validatePlanDocument(a.document);
      const { project, existing } = change(ctx, "add_plan", (r: { project: Project; existing: boolean }) => r.existing ? `Plan "${r.project.title}" was already in Dev Hub` : `Added plan "${r.project.title}" as a draft`, () => ctx.store.importPlanResult(document, `${(a.name ?? "Plan").slice(0, 120)} (${ctx.caller.keyLabel})`.slice(0, 180)));
      if (existing) return { ok: true, existing: true, projectId: project.id, title: project.title, status: project.status, message: "This exact plan was already added, so no copy was made. To change it, use export_plan and propose_plan_change.", link: link(ctx.caller, `/projects/${project.id}`) };
      return { ok: true, projectId: project.id, title: project.title, status: project.status, tasks: allTasks(project.plan).length, forecastDate: project.plan.forecastDate, warnings: project.plan.scheduleWarnings, next: "Open the link to review and approve the plan in Dev Hub.", link: link(ctx.caller, `/projects/${project.id}`) };
    },
  }),
  tool({
    name: "export_plan", leadOnly: true, description: "The project's current plan in the planning format, to edit and send back with propose_plan_change. Keep all existing ids.", input: z.strictObject({ projectId }),
    run: (ctx, a) => ({ document: exportRevisionPlan(readable(ctx, a.projectId)) }),
  }),
  tool({
    name: "propose_plan_change", leadOnly: true, description: "Send a revised plan (from export_plan, ids kept). A draft project is revised directly; an approved project gets a proposal the Lead reviews and applies in the browser.",
    input: z.strictObject({ projectId, document: planDocument }),
    run: (ctx, a) => {
      ctx.caller.limit?.("agentPlan");
      const project = readable(ctx, a.projectId);
      const report = ctx.store.previewRevision(project.id, project.version, a.document);
      const summary = { changes: report.changes.length, conflicts: report.conflicts, preservedTasks: report.preservedTasks, forecastDate: report.forecastDate, missesTarget: report.missesTarget, warnings: report.scheduleWarnings, details: report.changes.slice(0, 40) };
      if (report.conflicts.length) throw new AppError(`The revision cannot be used: ${report.conflicts.join(" ")}`, 409);
      const fileName = `Revision (${ctx.caller.keyLabel})`.slice(0, 180);
      if (project.status === "draft") {
        change(ctx, "propose_plan_change", () => `Revised draft "${project.title}"`, () => ctx.store.applyRevision(project.id, project.version, { document: a.document, fileName, confirmScope: true, acknowledgeRisk: false }));
        return { ok: true, outcome: "The draft was revised. Approve it in the browser when it is ready.", ...summary, link: link(ctx.caller, `/projects/${project.id}`) };
      }
      change(ctx, "propose_plan_change", () => `Proposed a change to "${project.title}"`, () => ctx.store.proposeRevision(project.id, project.version, a.document, fileName));
      return { ok: true, outcome: "Proposed. The Lead reviews and applies it on the project's Revisions tab.", ...summary, link: link(ctx.caller, `/projects/${project.id}`) };
    },
  }),
  tool({
    name: "assign_task", leadOnly: true, description: "Choose who owns a task, and optional helpers. Works on draft and flexible projects; approved scheduled plans change through a plan revision.",
    input: z.strictObject({ projectId, taskKey, owner: person, helpers: z.array(person).max(10).default([]) }),
    run: (ctx, a) => {
      const project = readable(ctx, a.projectId); const task = findTask(project, a.taskKey); const members = ctx.store.members();
      const owner = findMember(members, a.owner); const helpers = a.helpers.map((h) => findMember(members, h).id).filter((id) => id !== owner.id);
      const next = act(ctx, "assign_task", project, { action: "assignTask", version: project.version, taskId: task.id, ownerId: owner.id, helperIds: [...new Set(helpers)] }, `Assigned ${task.key} to ${owner.name}`);
      return { ok: true, task: taskView(next, findTask(next, task.key), members) };
    },
  }),
  tool({
    name: "set_project_notes", leadOnly: true, description: "Replace the project's notes: rules, stack, conventions and decisions every agent must follow. Pass the version from get_project.",
    input: z.strictObject({ projectId, text: z.string(), version: z.number().int().nonnegative() }),
    run: (ctx, a) => { const project = readable(ctx, a.projectId); const notes = change(ctx, "set_project_notes", () => `Updated notes on "${project.title}"`, () => ctx.store.saveProjectNotes(project.id, a.text, a.version, actorLabel(ctx.caller))); return { ok: true, version: notes.version }; },
  }),
  tool({
    name: "set_team_rules", leadOnly: true, description: "Replace the team rules that apply to every project. Pass the current version (get_team_rules).",
    input: z.strictObject({ text: z.string(), version: z.number().int().nonnegative() }),
    run: (ctx, a) => { const rules = change(ctx, "set_team_rules", () => "Updated the team rules", () => ctx.store.saveTeamRules(a.text, a.version, actorLabel(ctx.caller))); return { ok: true, version: rules.version }; },
  }),
  tool({
    name: "get_team_rules", leadOnly: true, description: "The team rules with their version, before set_team_rules.", input: z.strictObject({}),
    run: ({ store }) => store.teamRules(),
  }),
];

/** Every tool name, Lead-only ones included. */
export const TOOL_NAMES: readonly string[] = TOOLS.map((t) => t.name);

/** The tools this person's agent sees. Lead tools are hidden from developers (and refused if called anyway). */
export function toolsFor(viewer: Viewer) {
  return TOOLS.filter((t) => !t.leadOnly || viewer.role === "lead").map((t) => ({ name: t.name, description: t.description, inputSchema: z.toJSONSchema(t.input, { io: "input", unrepresentable: "any" }) as Record<string, unknown> }));
}

/** One readable line for a rejected input, naming the field. */
export function describeError(error: unknown): { message: string; status: number } {
  if (error instanceof AppError) return { message: error.message, status: error.status };
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
    return { message: `${where}${issue?.message ?? "Invalid input"}`, status: 400 };
  }
  return { message: "Dev Hub could not complete this. Try again, or ask the Lead to check the server log.", status: 500 };
}

/** Runs one tool for one person. Throws AppError (or ZodError) with a message the agent can show or act on. */
export function callTool(store: WorkspaceStore, caller: AgentCaller, name: string, args: unknown) {
  const found = TOOLS.find((t) => t.name === name);
  if (!found) throw new AppError(`There is no tool called ${name}.`, 404);
  if (found.leadOnly && caller.viewer.role !== "lead") throw new AppError(`${name} is for Leads. Ask your Lead to do this.`, 403);
  return found.run({ store, caller }, found.input.parse(args ?? {}));
}

/** The working rules every agent receives when it connects. */
export function agentInstructions(caller: Pick<AgentCaller, "name" | "viewer">) {
  const lead = caller.viewer.role === "lead";
  return [
    `You are connected to Dev Hub, where this team plans and tracks its work. You act as ${caller.name} (${lead ? "Lead" : "developer"}).`,
    "Before working on a project, call get_project and follow its team rules and project notes.",
    lead ? "You may work on any task." : `Work only on tasks assigned to ${caller.name}; call my_work to see them.`,
    "Start a task (start_task) before working on it. When it is done, submit it for review (submit_task) with notes on what changed and the pull request or commit link.",
    lead ? `Work submitted for review is listed on the Reviews page. Review it only when ${caller.name} asks you to: read the task (get_task), check the notes and evidence link against the deliverable's acceptance checks, then accept it (accept_task) or send it back (request_changes), always with feedback saying what you checked. Never accept work you have not checked.` : "A Lead checks the work and accepts it or asks for changes; you cannot mark work done.",
    "If you are blocked, record why with update_task (blocker). If you find a defect outside your task, report it with report_bug.",
    "If you find work the plan does not cover, do not do it unasked: call suggest_task. A Lead decides whether it becomes a task.",
    lead ? "To add a plan, call get_plan_format first and follow it exactly, then add_plan. The plan arrives as a draft for the Lead to approve in the browser. To change an existing plan, call export_plan, edit it keeping every id, and send it with propose_plan_change. Task suggestions from the team are decided by a Lead in the browser, on the project's Suggestions tab." : "",
    "Dev Hub explains every refusal in plain words: tell the person what it said rather than trying other ways around it.",
  ].filter(Boolean).join("\n");
}
