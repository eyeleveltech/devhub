import { z } from "zod";
import { assertReadProject, canReadProject } from "./accounts";
import { agentInstructions, nextTask, type AgentCaller } from "./agent-tools";
import { allTasks, isOverdue, waitingOn, type Project, type Task } from "./model";
import type { WorkspaceStore } from "./store";
import { AppError } from "./workflow";

/**
 * MCP prompts: the daily loop as slash commands (Claude Code shows them as /mcp__devhub__today and so on).
 * A prompt only reads. It hands the agent what Dev Hub says right now and the steps to take; every change still
 * goes through the tools, with their permission checks, and only when the person agrees.
 */
type Argument = { name: string; description: string; required: boolean };
type Prompt = { name: string; title: string; description: string; arguments: Argument[]; build: (ctx: Context, args: Record<string, string>) => string };
type Context = { store: WorkspaceStore; caller: AgentCaller };

const projectArgument: Argument = { name: "project", description: "The project's name or id. Leave it out to use every project you can open.", required: false };
const taskArgument: Argument = { name: "task", description: "The task's key, such as DEV-054.", required: true };

/** A project this person can open, found by id or by (part of) its title. */
function findProject(ctx: Context, value: string): Project {
  const wanted = value.trim().toLowerCase();
  const open = ctx.store.projects().filter((p) => canReadProject(ctx.caller.viewer, p));
  const exact = open.find((p) => p.id === value.trim() || p.title.toLowerCase() === wanted);
  if (exact) return exact;
  const partial = open.filter((p) => p.title.toLowerCase().includes(wanted));
  if (partial.length === 1) return partial[0];
  throw new AppError(partial.length ? `More than one project matches "${value}": ${partial.map((p) => p.title).join(", ")}. Give the full name.` : `No project you can open matches "${value}".`, 404);
}

/** The task with this key, in the given project or in the one project that has it. */
function findTaskAnywhere(ctx: Context, key: string, project?: string): { project: Project; task: Task } {
  const wanted = key.trim().toLowerCase();
  if (!wanted) throw new AppError("Give the task's key, such as DEV-054.", 400);
  const projects = project ? [findProject(ctx, project)] : ctx.store.projects().filter((p) => canReadProject(ctx.caller.viewer, p));
  const found = projects.flatMap((p) => allTasks(p.plan).filter((t) => t.key.toLowerCase() === wanted).map((task) => ({ project: p, task })));
  if (found.length === 1) { assertReadProject(ctx.caller.viewer, found[0].project); return found[0]; }
  throw new AppError(found.length ? `${key.toUpperCase()} is in more than one project (${found.map((f) => f.project.title).join(", ")}). Give the project as well.` : `There is no task ${key.toUpperCase()} in ${project ? "that project" : "the projects you can open"}.`, 404);
}

function taskBrief(ctx: Context, project: Project, task: Task) {
  const deliverable = project.plan.milestones.flatMap((m) => m.deliverables).find((d) => d.tasks.some((t) => t.id === task.id))!;
  const members = ctx.store.members(); const name = (id: string | null | undefined) => id ? members.find((m) => m.id === id)?.name ?? "former team member" : "nobody";
  return {
    projectId: project.id, project: project.title, key: task.key, title: task.title, description: task.description, status: task.status,
    owner: name(task.ownerId), deliverable: deliverable.title, acceptanceChecks: deliverable.checks.map((c) => c.text),
    dueDate: task.dueDate ?? undefined, overdue: isOverdue(task) || undefined, blocker: task.blocker || undefined,
    waitingOn: waitingOn(project.plan, task).map((t) => `${t.key} (${t.status.replace("_", " ")})`), notes: task.notes || undefined,
    evidenceUrl: task.evidenceUrl || undefined, leadFeedback: task.reviewNotes || undefined,
  };
}
const json = (value: unknown) => "```json\n" + JSON.stringify(value, null, 2) + "\n```";

const PROMPTS: Prompt[] = [
  {
    name: "today", title: "Dev Hub: today",
    description: "Start of the day: your next task and why, what is blocked or waiting, and (for a Lead) what waits for review.",
    arguments: [projectArgument],
    build: (ctx, args) => {
      const { caller } = ctx; const lead = caller.viewer.role === "lead";
      const project = args.project ? findProject(ctx, args.project) : undefined;
      const state = nextTask(ctx.store, caller, project?.id);
      const updates = (project ? [project] : ctx.store.projects().filter((p) => canReadProject(caller.viewer, p) && p.status === "active"))
        .map((p) => ({ project: p.title, latest: ctx.store.projectUpdates(p.id, 1)[0] })).filter((u) => u.latest).map((u) => ({ project: u.project, at: u.latest.createdAt, by: u.latest.by, text: u.latest.text }));
      return [
        `Start of the day in Dev Hub for ${caller.name} (${lead ? "Lead" : "developer"}). This is what Dev Hub says right now:`,
        json({ next: state.next, reason: state.reason, waiting: state.waiting, blocked: state.blocked, ...("waitingForReview" in state ? { waitingForReview: state.waitingForReview } : {}), latestUpdates: updates }),
        `Tell ${caller.name}, in a few short lines:`,
        "1. The next task, why it is next, and its acceptance checks in one line.",
        "2. Anything blocked or waiting, and on what.",
        lead ? "3. Work waiting for review, oldest first. Do not review anything unless they ask." : "3. Lead feedback on any task that was sent back.",
        `Then ask whether to start the next task. Do not start a task or change anything in Dev Hub until ${caller.name} says so. When they agree, call get_project for its project, follow the team rules and project notes, and call start_task.`,
      ].join("\n\n");
    },
  },
  {
    name: "start", title: "Dev Hub: start a task",
    description: "Start a task: loads its acceptance checks, the team rules and project notes, then has your agent mark it In progress.",
    arguments: [taskArgument, projectArgument],
    build: (ctx, args) => {
      const { project, task } = findTaskAnywhere(ctx, args.task ?? "", args.project);
      const notes = ctx.store.projectNotes(project.id).text || "(none yet)"; const rules = ctx.store.teamRules().text || "(none yet)";
      const brief = taskBrief(ctx, project, task);
      const step = task.status === "in_progress" ? `${task.key} is already in progress, so do not call start_task again; carry on with it.`
        : task.status === "ready" ? `Call start_task with projectId ${project.id} and taskKey ${task.key}. If Dev Hub refuses, tell ${ctx.caller.name} exactly what it said and stop; do not work around it.`
        : `${task.key} is ${task.status.replace("_", " ")}, so it cannot be started. Tell ${ctx.caller.name} and stop.`;
      return [
        `${ctx.caller.name} wants to start ${task.key} in Dev Hub.`, json(brief),
        `Team rules:\n${rules}`, `Project notes for ${project.title}:\n${notes}`,
        "Steps:", `1. ${step}`,
        "2. Follow the team rules and project notes above. If they say how to branch or commit, do that.",
        "3. Plan the work against the acceptance checks and say briefly how you will meet each one before you change code.",
        "4. If something stops you, record it with update_task (blocker). If you find work the plan does not cover, call suggest_task instead of doing it.",
        "5. When the work is done, committed and pushed, use the Dev Hub submit prompt (or call submit_task) to send it for review.",
      ].join("\n\n");
    },
  },
  {
    name: "submit", title: "Dev Hub: submit for review",
    description: "Submit finished work: checks it against the acceptance checks, gathers the commit or PR and test results, and sends it for review.",
    arguments: [taskArgument, projectArgument],
    build: (ctx, args) => {
      const { project, task } = findTaskAnywhere(ctx, args.task ?? "", args.project);
      const brief = taskBrief(ctx, project, task);
      if (task.status !== "in_progress") return `${task.key} is ${task.status.replace("_", " ")}, not in progress, so it cannot be submitted. Tell ${ctx.caller.name} and stop.\n\n${json(brief)}`;
      return [
        `${ctx.caller.name} wants to submit ${task.key} for review in Dev Hub.`, json(brief),
        "Before submitting:",
        "1. Check every acceptance check above against the actual work. If one is not met, tell them which and stop.",
        "2. Make sure the work is committed and pushed. Run the tests the project notes ask for. If they fail, tell them and stop.",
        "3. Find the evidence link: the pull request, or the pushed commit on the repository host.",
        `Then call submit_task with projectId ${project.id}, taskKey ${task.key}, evidenceUrl set to that link, and notes in this shape (under 2000 characters):`,
        "What changed: one or two sentences.\nHow to check: the steps a reviewer follows.\nTests run: commands and results.\nAcceptance checks: which ones this meets.",
        `If Dev Hub refuses, tell ${ctx.caller.name} what it said. A Lead accepts the work or sends it back.`,
      ].join("\n\n");
    },
  },
];

export const PROMPT_NAMES: readonly string[] = PROMPTS.map((p) => p.name);

/** prompts/list: the same commands for everyone; their content follows the person's role. */
export function promptList() {
  return PROMPTS.map(({ name, title, description, arguments: args }) => ({ name, title, description, arguments: args }));
}

const getParams = z.object({ name: z.string().min(1).max(100), arguments: z.record(z.string(), z.string().max(200)).optional() });

/** prompts/get: one prompt filled in with what Dev Hub says now. Throws AppError with a readable message. */
export function getPrompt(store: WorkspaceStore, caller: AgentCaller, params: unknown) {
  const parsed = getParams.safeParse(params);
  if (!parsed.success) throw new AppError("prompts/get needs a prompt name, and arguments as short text", 400);
  const prompt = PROMPTS.find((p) => p.name === parsed.data.name);
  if (!prompt) throw new AppError(`There is no Dev Hub prompt called ${parsed.data.name}.`, 404);
  const args = parsed.data.arguments ?? {};
  for (const a of prompt.arguments) if (a.required && !args[a.name]?.trim()) throw new AppError(`The ${prompt.name} prompt needs ${a.name}: ${a.description}`, 400);
  const text = prompt.build({ store, caller }, args);
  return { description: prompt.description, messages: [{ role: "user", content: { type: "text", text: `${text}\n\nWorking rules for this connection:\n${agentInstructions(caller)}` } }] };
}
