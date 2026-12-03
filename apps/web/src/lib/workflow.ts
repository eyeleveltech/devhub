import { randomUUID } from "node:crypto";
import { allDeliverables, allTasks, milestoneDependencies, type Member, type Milestone, type Project, type ProjectAction, today } from "./model";
import { validateGraph } from "./planning";
import { schedulePlan } from "./scheduler";

export class AppError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function repositoryUrl(value: string): string {
  if (!value) return "";
  let url: URL;
  try { url = new URL(value); } catch { throw new AppError("Use a GitHub repository URL, such as https://github.com/owner/repository"); }
  if (url.protocol !== "https:" || url.hostname !== "github.com" || url.username || url.password || !/^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/.test(url.pathname) || url.search || url.hash) throw new AppError("Use the https://github.com/owner/repository URL without extra paths or parameters");
  return `https://github.com${url.pathname.replace(/\/$/, "").replace(/\.git$/, "")}`;
}
export function refreshSchedule(project: Project, members: Member[], others: Project[]) {
  const reservations = others.filter((p) => p.status === "active" && p.id !== project.id).flatMap((p) => allTasks(p.plan).filter((t) => t.status !== "done").flatMap((t) => t.allocations));
  return schedulePlan(project.plan, members, project.startDate, project.holidays, reservations);
}
export function applyAction(source: Project, action: ProjectAction, members: Member[], others: Project[]): { project: Project; message: string } {
  if (source.version !== action.version) throw new AppError("This project changed while you were editing. Refresh and review the latest version.", 409);
  const project = structuredClone(source); const plan = project.plan;
  function invalidateSignOff(container: Milestone) {
    const affected = new Set([container.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const m of plan.milestones) {
        if (!affected.has(m.id) && milestoneDependencies(plan, m).some((dependency) => affected.has(dependency.id))) { affected.add(m.id); changed = true; }
      }
    }
    plan.milestones.filter((m) => affected.has(m.id)).forEach((m) => { m.signedOffAt = null; });
  }
  const task = "taskId" in action ? allTasks(plan).find((t) => t.id === action.taskId) : undefined;
  const milestone = "milestoneId" in action ? plan.milestones.find((m) => m.id === action.milestoneId) : undefined;
  if ("taskId" in action && !task || "milestoneId" in action && !milestone) throw new AppError("The selected item no longer exists", 404);
  let message = "Project updated";
  function draftOnly() { if (project.status !== "draft") throw new AppError("An approved plan is locked. Use the Revisions tab on imported projects to propose scope changes."); }
  if (action.action === "editTask" && task) {
    draftOnly();
    if (action.highHours < action.lowHours) throw new AppError("The high estimate must be at least the low estimate");
    if (action.ownerId && !members.some((m) => m.id === action.ownerId)) throw new AppError("Choose an existing team member");
    Object.assign(task, { title: action.title, lowHours: action.lowHours, highHours: action.highHours, ownerId: action.ownerId, ownerLocked: Boolean(action.ownerId) });
    project.plan = refreshSchedule(project, members, others); message = `${task.key} scope and estimate updated`;
  } else if (action.action === "resolveAssumption") {
    draftOnly();
    if (!plan.assumptions[action.index]) throw new AppError("That assumption no longer exists", 404);
    plan.assumptions[action.index].resolved = action.resolved; message = "Planning assumption reviewed";
  } else if (action.action === "renameMilestone" && milestone) {
    draftOnly(); milestone.title = action.title; message = "Milestone title updated";
  } else if (action.action === "editDeliverable") {
    draftOnly();
    if (new Set(action.checks.map((check) => check.trim().toLowerCase())).size !== action.checks.length) throw new AppError("Each acceptance check must describe a distinct behavior");
    const deliverable = allDeliverables(plan).find((d) => d.id === action.deliverableId);
    if (!deliverable) throw new AppError("Deliverable not found", 404);
    deliverable.title = action.title;
    deliverable.checks = action.checks.map((text) => ({ id: deliverable.checks.find((c) => c.text === text)?.id ?? randomUUID(), text, passed: false }));
    message = "Deliverable scope and acceptance checks updated";
  } else if (action.action === "setSchedule") {
    draftOnly();
    if (action.startDate && action.targetDate && action.targetDate < action.startDate) throw new AppError("Target date must be on or after the start date");
    project.startDate = action.startDate; project.targetDate = action.targetDate;
    // Automatic suggestions are recalculated; explicit task-owner edits remain respected.
    project.plan = refreshSchedule(project, members, others); message = "Draft timeline recalculated";
  } else if (action.action === "approve") {
    draftOnly();
    if (plan.assumptions.some((a) => a.blocking && !a.resolved)) throw new AppError("Review and confirm the blocking assumptions before approving");
    const overdue = others.filter((p) => p.status === "active").some((p) => allTasks(p.plan).some((t) => t.status !== "done" && t.dueDate && t.dueDate < today()));
    if (overdue) throw new AppError("Another active project has overdue unfinished work. Review that work before reserving new capacity.");
    project.plan = refreshSchedule(project, members, others);
    if (!project.plan.forecastDate) throw new AppError(project.plan.scheduleWarnings[0] ?? "Add start date, team availability and valid assignments before approval");
    if (project.targetDate && project.plan.forecastDate > project.targetDate && !action.acknowledgeRisk) throw new AppError("The forecast misses the target. Adjust the plan or explicitly acknowledge the schedule risk.");
    project.status = "active"; message = "Plan approved and capacity reserved";
  } else if (action.action === "task" && task) {
    if (project.status !== "active") throw new AppError("Approve this plan before starting work");
    const allowed = { ready: ["ready", "in_progress"], in_progress: ["in_progress", "in_review"], in_review: ["in_review", "in_progress", "done"], done: ["done", "in_progress"] };
    if (!allowed[task.status].includes(action.status)) throw new AppError("Use Start work, Submit for review, then Accept task in order");
    if (action.status !== "ready" && task.dependsOn.some((id) => allTasks(plan).find((t) => t.id === id)?.status !== "done")) throw new AppError("Complete this task's dependencies before proceeding");
    if (action.status === "in_review" && !action.evidenceUrl && !action.notes) throw new AppError("Add a working evidence link or completion notes before submitting");
    if (action.status === "done" && (!action.notes || action.blocker)) throw new AppError("Record review notes and resolve the blocker before accepting the task");
    if (task.status === "done" && action.status === "in_progress" && !action.notes) throw new AppError("Explain why accepted work is being reopened");
    const container = plan.milestones.find((m) => m.deliverables.some((d) => d.tasks.some((t) => t.id === task.id)))!;
    const deliverable = container.deliverables.find((d) => d.tasks.some((t) => t.id === task.id))!;
    if (deliverable.acceptedAt && (action.status !== "done" || action.evidenceUrl !== task.evidenceUrl || action.notes !== task.notes || action.blocker !== task.blocker)) {
      deliverable.acceptedAt = null; deliverable.checks.forEach((c) => { c.passed = false; });
      invalidateSignOff(container);
    }
    Object.assign(task, { status: action.status, evidenceUrl: action.evidenceUrl, notes: action.notes, blocker: action.blocker });
    message = `${task.key}: ${action.status.replaceAll("_", " ")}`;
  } else if (action.action === "review") {
    if (project.status !== "active") throw new AppError("Approve the plan before reviewing delivery");
    const container = plan.milestones.find((m) => m.deliverables.some((d) => d.id === action.deliverableId));
    const deliverable = container?.deliverables.find((d) => d.id === action.deliverableId);
    if (!deliverable || !container) throw new AppError("Deliverable not found", 404);
    if (action.checks.some((id) => !deliverable.checks.some((c) => c.id === id))) throw new AppError("The acceptance checks changed. Refresh before reviewing.", 409);
    if (action.decision === "accept") {
      if (deliverable.tasks.some((t) => t.status !== "done" || t.blocker)) throw new AppError("All required tasks must be accepted and unblocked first");
      if (deliverable.checks.some((c) => !action.checks.includes(c.id)) || !action.evidenceUrl || !action.revision) throw new AppError("Confirm every check and record the evidence URL and version");
      if (deliverable.acceptedAt && (deliverable.evidenceRevision !== action.revision || deliverable.evidenceUrl !== action.evidenceUrl)) {
        invalidateSignOff(container);
      }
      deliverable.acceptedAt = new Date().toISOString();
    } else {
      if (!action.notes) throw new AppError("Explain what needs to change");
      deliverable.acceptedAt = null;
      const reviewTask = deliverable.tasks.at(-1)!;
      reviewTask.status = "in_progress"; reviewTask.notes = action.notes;
      invalidateSignOff(container);
    }
    deliverable.checks.forEach((check) => { check.passed = action.checks.includes(check.id); });
    deliverable.evidenceUrl = action.evidenceUrl; deliverable.evidenceRevision = action.revision; deliverable.reviewNotes = action.notes;
    message = action.decision === "accept" ? `Deliverable accepted: ${deliverable.title}` : `Changes requested: ${deliverable.title}`;
  } else if (action.action === "signOff" && milestone) {
    if (project.status !== "active") throw new AppError("Approve the plan first");
    if (milestone.deliverables.some((d) => !d.acceptedAt)) throw new AppError("Accept all required deliverables before signing off");
    if (milestoneDependencies(plan, milestone).some((m) => !m.signedOffAt)) throw new AppError("Sign off the required dependency milestones first");
    milestone.signedOffAt = new Date().toISOString(); message = `Milestone signed off: ${milestone.title}`;
  } else if (action.action === "repository") {
    const url = repositoryUrl(action.repositoryUrl);
    project.repository = url ? { url, syncedAt: null, error: null, defaultBranch: null, prs: [] } : null;
    message = url ? "Repository link updated; refresh to retrieve metadata" : "Repository link removed";
  }
  validateGraph(project.plan);
  return { project, message };
}
