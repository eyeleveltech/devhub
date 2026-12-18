import { randomUUID } from "node:crypto";
import { allDeliverables, allTasks, milestoneDependencies, projectRepositories, taskStateNames, type CodeEvidence, type Member, type Milestone, type Project, type ProjectAction, settleAcceptance, today } from "./model";
import { validateGraph } from "./planning";
import { committedCapacity, describeHeld, schedulePlan } from "./scheduler";
import { LEGACY_AVAILABILITY, type Availability } from "./calendar";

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
export function refreshSchedule(project: Project, members: Member[], others: Project[], availability: Availability = LEGACY_AVAILABILITY) {
  if (project.trackingMode === "flexible") return flexiblePlan(project);
  const { reservations } = committedCapacity(others, project.id, members, availability);
  return schedulePlan(project.plan, members, project.startDate, project.holidays, reservations, [], availability);
}
/**
 * Books tasks on an approved, scheduled project again from today, with any not-yet-started work that waits on them.
 * Everything else keeps its owner, dates and hours, and the moved tasks keep their owners. With a due date, every
 * chosen task must be able to finish by then. The chosen tasks that no other chosen task waits on keep that date as
 * their due date when they could finish earlier, and the waiting work starts after it; a chosen task that another one
 * waits on keeps its earliest finish, so the one after it still fits. If the booking cannot be made, it throws and
 * nothing changes.
 */
function rebookFromToday(project: Project, taskIds: string[], members: Member[], others: Project[], availability: Availability, dueBy: string | null, failure: string) {
  const plan = structuredClone(project.plan); const tasks = allTasks(plan);
  const chosen = new Set(taskIds); const moving = new Set(taskIds);
  for (let changed = true; changed;) {
    changed = false;
    for (const t of tasks) if (t.status === "ready" && !moving.has(t.id) && t.dependsOn.some((id) => moving.has(id))) { moving.add(t.id); changed = true; }
  }
  const pinned = tasks.filter((t) => moving.has(t.id) && t.ownerId && !t.ownerLocked).map((t) => t.id);
  tasks.filter((t) => pinned.includes(t.id)).forEach((t) => { t.ownerLocked = true; });
  const { reservations } = committedCapacity(others, project.id, members, availability);
  const start = project.startDate ? [project.startDate, today()].sort().at(-1)! : project.startDate;
  const fixed = tasks.filter((t) => !moving.has(t.id)).map((t) => t.id);
  let next = schedulePlan(plan, members, start, project.holidays, reservations, fixed, availability);
  if (next.scheduleWarnings.length) throw new AppError(`${failure}: ${next.scheduleWarnings.join(" ")}`);
  const booked = allTasks(next).filter((t) => chosen.has(t.id));
  if (dueBy) {
    const late = booked.filter((t) => t.dueDate! > dueBy);
    if (late.length === 1) {
      const t = late[0]; const hours = Math.round(t.allocations.reduce((sum, a) => sum + a.hours, 0) * 100) / 100;
      const owner = members.find((m) => m.id === t.ownerId)?.name ?? "its owner";
      throw new AppError(`${t.key} needs ${hours} h of ${owner}'s time, so the earliest it can finish is ${t.dueDate}. Choose ${t.dueDate} or later, or reassign it.`);
    }
    if (late.length) {
      const latest = late.map((t) => t.dueDate!).sort().at(-1)!;
      throw new AppError(`Not everything fits by ${dueBy}: ${late.map((t) => `${t.key} can finish ${t.dueDate} at the earliest`).join(", ")}. Choose ${latest} or later, or leave those tasks out.`);
    }
    // Only the end of each chain of chosen tasks takes the later date; the tasks before it stay as booked.
    const waitedOn = new Set(booked.flatMap((t) => t.dependsOn).filter((id) => chosen.has(id)));
    const slack = booked.filter((t) => t.dueDate! < dueBy && !waitedOn.has(t.id));
    if (slack.length) {
      slack.forEach((t) => { t.dueDate = dueBy; });
      next = schedulePlan(next, members, start, project.holidays, reservations, [...fixed, ...booked.map((t) => t.id)], availability);
      if (next.scheduleWarnings.length) throw new AppError(`${failure}: ${next.scheduleWarnings.join(" ")}`);
    }
  }
  allTasks(next).filter((t) => pinned.includes(t.id)).forEach((t) => { t.ownerLocked = false; });
  return next;
}
/** Books a reassigned task, and the work waiting on it, on the new owner from today. */
export function rescheduleReassigned(project: Project, taskId: string, members: Member[], others: Project[], availability: Availability = LEGACY_AVAILABILITY) {
  return rebookFromToday(project, [taskId], members, others, availability, null, "The task could not be booked for its new owner");
}
export function codeLinkFor(project:Project,value:string):CodeEvidence {
  let url:URL;try{url=new URL(value);}catch{throw new AppError("Use a GitHub issue or pull request URL");}
  const match=url.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/(issues|pull)\/([1-9]\d*)\/?$/);
  if(url.protocol!=="https:"||url.hostname!=="github.com"||url.username||url.password||url.port||url.search||url.hash||!match)throw new AppError("Use the canonical HTTPS GitHub issue or pull request URL");
  const repositoryUrl=`https://github.com/${match[1]}/${match[2]}`;
  if(!projectRepositories(project).some(r=>r.url.toLowerCase()===repositoryUrl.toLowerCase()))throw new AppError("Connect this repository to the project before linking its work");
  const number=Number(match[4]);if(!Number.isSafeInteger(number))throw new AppError("Invalid GitHub work number");
  return {url:`${repositoryUrl}/${match[3]}/${number}`,repositoryUrl,kind:match[3]==="pull"?"pull":"issue",number};
}
export function flexiblePlan(project: Project) {
  const plan = structuredClone(project.plan);
  for (const task of allTasks(plan)) {
    task.startDate = null; task.dueDate = null; task.allocations = [];
    task.ownerId ??= project.primaryOwnerId ?? null;
  }
  plan.forecastDate = null;
  plan.scheduleWarnings = ["Flexible tracking: no weekly capacity reserved and no calculated delivery date."];
  return plan;
}
function validatePeople(owner: string | null | undefined, helpers: string[], members: Member[]) {
  if (!owner || !members.some((m) => m.id === owner)) throw new AppError("Choose an existing primary owner");
  if (new Set(helpers).size !== helpers.length || helpers.includes(owner)) throw new AppError("Choose each helper once, separately from the owner");
  if (helpers.some((id) => !members.some((m) => m.id === id))) throw new AppError("Choose existing team members as helpers");
}
export function applyAction(source: Project, action: ProjectAction, members: Member[], others: Project[], availability: Availability = LEGACY_AVAILABILITY, actorMemberId: string | null = null): { project: Project; message: string } {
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
  if (action.action === "repositories") {
    const urls=action.repositoryUrls.map(repositoryUrl);if(urls.some(url=>!url)||new Set(urls.map(u=>u.toLowerCase())).size!==urls.length)throw new AppError("Connect each repository once");
    const previous=projectRepositories(project);const used=allTasks(project.plan).filter(t=>t.codeLink).map(t=>t.codeLink!.repositoryUrl.toLowerCase());if(used.some(url=>!urls.some(u=>u.toLowerCase()===url)))throw new AppError("Remove or update linked task evidence before disconnecting its repository");
    project.repositories=urls.map(url=>previous.find(r=>r.url.toLowerCase()===url.toLowerCase())??{url,syncedAt:null,error:null,defaultBranch:null,prs:[]});project.repository=project.repositories[0]??null;message="Project repositories updated";
  } else if(action.action === "linkCode" && task) {
    task.codeLink=action.url?codeLinkFor(project,action.url):undefined;message=`${task.key}: GitHub evidence link updated; acceptance unchanged`;
  } else if (action.action === "setTracking") {
    draftOnly();
    if (action.trackingMode === "flexible") validatePeople(action.primaryOwnerId, action.helperIds, members);
    Object.assign(project, { trackingMode: action.trackingMode, primaryOwnerId: action.primaryOwnerId, helperIds: action.helperIds });
    for (const t of allTasks(project.plan)) if (!t.ownerLocked) t.ownerId = null;
    project.plan = refreshSchedule(project, members, others, availability);
    message = action.trackingMode === "flexible" ? "Flexible tracking selected; no calendar commitment or capacity reservation" : "Capacity scheduling selected";
  } else if (action.action === "assignTask" && task) {
    validatePeople(action.ownerId, action.helperIds, members);
    const owner = members.find((m) => m.id === action.ownerId)!;
    const previous = members.find((m) => m.id === task.ownerId)?.name;
    if (project.status === "active") {
      // Submitted and accepted work keeps the people who did it.
      if (task.status === "in_review" || task.status === "done") throw new AppError(`${task.key} is ${taskStateNames[task.status].toLowerCase()}. Only Ready or In progress tasks can be reassigned; send it back first if someone else should finish it.`, 409);
      if (project.trackingMode !== "flexible" && owner.hoursPerWeek <= 0) throw new AppError(`${owner.name} has no weekly hours, so nothing can be booked for them. Give them hours on the Team page first.`);
    }
    const ownerChanged = task.ownerId !== action.ownerId;
    Object.assign(task, { ownerId: action.ownerId, ownerLocked: true, helperIds: action.helperIds });
    if (project.status === "draft") project.plan = refreshSchedule(project, members, others, availability);
    else if (project.trackingMode !== "flexible" && ownerChanged) project.plan = rescheduleReassigned(project, task.id, members, others, availability);
    const moved = allTasks(project.plan).find((t) => t.id === task.id)!;
    const dates = project.status === "active" && project.trackingMode !== "flexible" ? `; due ${moved.dueDate ?? "unscheduled"}, project forecast ${project.plan.forecastDate ?? "unscheduled"}` : "";
    message = ownerChanged ? `${task.key}: reassigned ${previous ? `from ${previous} ` : ""}to ${owner.name}${dates}` : `${task.key}: owner and helpers updated`;
  } else if (action.action === "setTaskDue" && task) {
    if (project.status !== "active") throw new AppError("A draft's dates come from its start date and the team's hours. Change the start date, estimates or owners instead.");
    if (project.trackingMode === "flexible") throw new AppError("This project uses flexible tracking, so its tasks have no calendar dates.");
    if (task.status !== "ready" && task.status !== "in_progress") throw new AppError(`${task.key} is ${taskStateNames[task.status].toLowerCase()}. Only Ready or In progress tasks get new dates.`, 409);
    if (action.dueDate && action.dueDate < today()) throw new AppError(`Choose today (${today()}) or a later date.`);
    const before = new Map(allTasks(source.plan).map((t) => [t.id, t.dueDate]));
    project.plan = rebookFromToday(project, [task.id], members, others, availability, action.dueDate || null, `${task.key} could not be booked again`);
    const moved = allTasks(project.plan).find((t) => t.id === task.id)!;
    const waiting = allTasks(project.plan).filter((t) => t.id !== task.id && t.dueDate !== before.get(t.id)).length;
    message = `${task.key}: due date ${before.get(task.id) ? `moved from ${before.get(task.id)} ` : "set "}to ${moved.dueDate}${action.dueDate ? "" : " (as soon as possible)"}${waiting ? `; ${waiting} waiting task${waiting === 1 ? "" : "s"} moved` : ""}; project forecast ${project.plan.forecastDate ?? "unscheduled"}`;
  } else if (action.action === "rebookTasks") {
    if (project.status !== "active") throw new AppError("A draft's dates come from its start date and the team's hours. Change the start date, estimates or owners instead.");
    if (project.trackingMode === "flexible") throw new AppError("This project uses flexible tracking, so its tasks have no calendar dates.");
    if (action.dueDate && action.dueDate < today()) throw new AppError(`Choose today (${today()}) or a later date.`);
    const chosen = [...new Set(action.taskIds)].map((id) => allTasks(plan).find((t) => t.id === id));
    if (chosen.some((t) => !t)) throw new AppError("A selected task no longer exists. Refresh and choose again.", 404);
    const stuck = chosen.filter((t) => t!.status !== "ready" && t!.status !== "in_progress");
    if (stuck.length) throw new AppError(`${stuck.map((t) => `${t!.key} is ${taskStateNames[t!.status].toLowerCase()}`).join(", ")}. Only Ready or In progress tasks get new dates.`, 409);
    const keys = chosen.map((t) => t!.key);
    const before = new Map(allTasks(source.plan).map((t) => [t.id, t.dueDate]));
    project.plan = rebookFromToday(project, chosen.map((t) => t!.id), members, others, availability, action.dueDate || null, `${keys.join(", ")} could not be booked again`);
    const ids = new Set(chosen.map((t) => t!.id));
    const waiting = allTasks(project.plan).filter((t) => !ids.has(t.id) && t.dueDate !== before.get(t.id)).length;
    const due = allTasks(project.plan).filter((t) => ids.has(t.id)).map((t) => t.dueDate!).sort();
    const range = due[0] === due.at(-1) ? `due ${due[0]}` : `due ${due[0]} to ${due.at(-1)}`;
    message = `Booked again ${action.dueDate ? `to finish by ${action.dueDate}` : "from today, as soon as possible"}: ${keys.join(", ")}, now ${range}${waiting ? `; ${waiting} waiting task${waiting === 1 ? "" : "s"} moved` : ""}; project forecast ${project.plan.forecastDate ?? "unscheduled"}`;
  } else if (action.action === "editTask" && task) {
    draftOnly();
    if (action.highHours < action.lowHours) throw new AppError("The high estimate must be at least the low estimate");
    if (action.ownerId && !members.some((m) => m.id === action.ownerId)) throw new AppError("Choose an existing team member");
    Object.assign(task, { title: action.title, lowHours: action.lowHours, highHours: action.highHours, ownerId: action.ownerId, ownerLocked: Boolean(action.ownerId) });
    project.plan = refreshSchedule(project, members, others, availability); message = `${task.key} scope and estimate updated`;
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
    project.plan = refreshSchedule(project, members, others, availability); message = "Draft timeline recalculated";
  } else if (action.action === "approve") {
    draftOnly();
    if (plan.assumptions.some((a) => a.blocking && !a.resolved)) throw new AppError("Review and confirm the blocking assumptions before approving");
    // Overdue work elsewhere is held on its owners from today, so this plan is booked around it.
    const { held } = committedCapacity(others, project.id, members, availability);
    project.plan = refreshSchedule(project, members, others, availability);
    if (project.trackingMode === "flexible") {
      validatePeople(project.primaryOwnerId, project.helperIds ?? [], members);
      for (const t of allTasks(project.plan)) validatePeople(t.ownerId, (t.helperIds ?? project.helperIds ?? []).filter((id) => id !== t.ownerId), members);
    } else if (!project.plan.forecastDate) throw new AppError(project.plan.scheduleWarnings[0] ?? "Add start date, team availability and valid assignments before approval");
    if (project.targetDate && project.plan.forecastDate && project.plan.forecastDate > project.targetDate && !action.acknowledgeRisk) throw new AppError("The forecast misses the target. Adjust the plan or explicitly acknowledge the schedule risk.");
    project.status = "active"; message = project.trackingMode === "flexible" ? "Flexible plan approved; responsibility confirmed without a calendar commitment" : `Plan approved and capacity reserved${held.length ? `; booked after ${describeHeld(held, members)}` : ""}`;
  } else if (action.action === "task" && task) {
    if (project.status !== "active") throw new AppError("Approve this plan before starting work");
    const allowed = { ready: ["ready", "in_progress"], in_progress: ["in_progress", "in_review"], in_review: ["in_review", "in_progress", "done"], done: ["done", "in_progress"] };
    if (!allowed[task.status].includes(action.status)) throw new AppError("Use Start work, Submit for review, then Accept task in order");
    if (action.status !== "ready" && task.dependsOn.some((id) => allTasks(plan).find((t) => t.id === id)?.status !== "done")) throw new AppError("Complete this task's dependencies before proceeding");
    if (action.status === "in_review" && !action.evidenceUrl && !action.notes) throw new AppError("Add a working evidence link or completion notes before submitting");
    // Lead decisions record their own feedback, never the developer's notes.
    const decision = task.status === "in_review" && action.status === "done" ? "accept" : task.status === "in_review" && action.status === "in_progress" ? "changes" : task.status === "done" && action.status === "in_progress" ? "reopen" : null;
    if (decision && !action.reviewNotes) throw new AppError(decision === "accept" ? "Record review feedback before accepting the task" : decision === "changes" ? "Explain what needs to change" : "Explain why accepted work is being reopened");
    if (action.status === "done" && action.blocker) throw new AppError("Resolve the blocker before accepting the task");
    const container = plan.milestones.find((m) => m.deliverables.some((d) => d.tasks.some((t) => t.id === task.id)))!;
    const deliverable = container.deliverables.find((d) => d.tasks.some((t) => t.id === task.id))!;
    if (deliverable.acceptedAt && (action.status !== "done" || action.evidenceUrl !== task.evidenceUrl || action.notes !== task.notes || action.blocker !== task.blocker)) {
      deliverable.acceptedAt = null; deliverable.checks.forEach((c) => { c.passed = false; });
      invalidateSignOff(container);
    }
    const before = { status: task.status, blocker: task.blocker };
    Object.assign(task, { status: action.status, evidenceUrl: action.evidenceUrl, notes: action.notes, blocker: action.blocker });
    if (action.reviewNotes !== undefined) task.reviewNotes = action.reviewNotes;
    if (action.status === "in_review" && before.status !== "in_review") task.submittedById = actorMemberId;
    const transitions: Record<string, string> = { "ready>in_progress": "work started", "in_progress>in_review": "submitted for review", "in_review>done": "accepted", "in_review>in_progress": "changes requested", "done>in_progress": "reopened" };
    const parts = [before.status !== action.status ? transitions[`${before.status}>${action.status}`] ?? taskStateNames[action.status].toLowerCase() : "",
      action.blocker && action.blocker !== before.blocker ? `blocked: ${action.blocker.slice(0, 120)}` : !action.blocker && before.blocker ? "unblocked" : ""].filter(Boolean);
    message = `${task.key}: ${parts.join("; ") || "notes and evidence updated"}`;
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
      const reviewTask = action.reopenTaskId ? deliverable.tasks.find((t) => t.id === action.reopenTaskId) : deliverable.tasks.at(-1);
      if (!reviewTask) throw new AppError("Choose a task from this deliverable to reopen");
      // The feedback goes to the reviewer field; the developer's own notes stay as written.
      reviewTask.status = "in_progress"; reviewTask.reviewNotes = `Deliverable change request: ${action.notes}`.slice(0, 2000);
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
    if(allTasks(project.plan).some(t=>t.codeLink)&&projectRepositories(project).some(r=>r.url===project.repository?.url)&&url!==project.repository?.url)throw new AppError("Use the repository list to preserve linked work when changing repositories");
    project.repository = url ? projectRepositories(project).find(r=>r.url===url)??{ url, syncedAt: null, error: null, defaultBranch: null, prs: [] } : null;
    project.repositories=[...(project.repository?[project.repository]:[]),...projectRepositories(source).filter(r=>r.url!==source.repository?.url&&r.url!==url)];
    message = url ? "Repository link updated; refresh to retrieve metadata" : "Repository link removed";
  }
  if (project.status === "active" && (action.action === "task" || action.action === "review" && action.decision === "accept")) {
    const settled = settleAcceptance(plan, task);
    if (settled.length) message = `${message}; ${settled.join("; ")}`;
  }
  validateGraph(project.plan);
  return { project, message };
}
