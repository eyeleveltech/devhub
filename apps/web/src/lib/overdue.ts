import { allTasks, today, type Member, type Project, type TaskState } from "./model";
import { AppError, applyAction } from "./workflow";
import type { Availability } from "./calendar";

/** One unfinished task on an approved, scheduled project whose due date has passed. */
export type OverdueTask = {
  projectId: string; projectTitle: string; projectVersion: number;
  taskId: string; key: string; title: string; status: TaskState;
  ownerId: string | null; ownerName: string; dueDate: string; daysLate: number;
  /** Why it cannot be booked again here, or null when it can. */
  locked: string | null;
};
/** The tasks a Lead chose in one project, with the project version they saw. */
export type RebookGroup = { projectId: string; version: number; taskIds: string[] };
export type RebookMove = { key: string; title: string; owner: string; from: string | null; to: string | null; chosen: boolean };
export type RebookResult = { project: Project; message: string; moves: RebookMove[]; forecast: { from: string | null; to: string | null } };

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const nameOf = (members: Member[], id: string | null | undefined) => id ? members.find((m) => m.id === id)?.name ?? "Former team member" : "No owner";

/** Every overdue unfinished task on active, scheduled, unarchived projects, oldest first. */
export function overdueTasks(projects: Project[], members: Member[], on = today()): OverdueTask[] {
  return projects.filter((p) => p.status === "active" && p.trackingMode !== "flexible" && !p.archivedAt).flatMap((p) => allTasks(p.plan)
    .filter((t) => t.status !== "done" && t.dueDate && t.dueDate < on)
    .map((t) => ({
      projectId: p.id, projectTitle: p.title, projectVersion: p.version,
      taskId: t.id, key: t.key, title: t.title, status: t.status,
      ownerId: t.ownerId ?? null, ownerName: nameOf(members, t.ownerId), dueDate: t.dueDate!, daysLate: daysBetween(t.dueDate!, on),
      locked: t.status === "in_review" ? "Waiting for review. Accept it or send it back first." : null,
    })))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.projectTitle.localeCompare(b.projectTitle) || a.key.localeCompare(b.key, undefined, { numeric: true }));
}

/**
 * Books the chosen tasks of several projects again, one project after another, so each booking sees the hours the
 * ones before it took. The project with the oldest chosen work goes first. Nothing is saved here: the caller saves
 * every result, or none. Throws with the project's name when one of them cannot be booked.
 */
export function rebookAcross(projects: Project[], groups: RebookGroup[], dueDate: string, members: Member[], availability: Availability): RebookResult[] {
  const merged = new Map<string, RebookGroup>();
  for (const g of groups) {
    if (!g.taskIds.length) continue;
    const seen = merged.get(g.projectId);
    if (seen && seen.version !== g.version) throw new AppError("The selection mixes two versions of one project. Refresh and choose again.", 409);
    merged.set(g.projectId, { ...g, taskIds: [...new Set([...(seen?.taskIds ?? []), ...g.taskIds])] });
  }
  if (!merged.size) throw new AppError("Choose at least one task to book again.");
  const current = new Map(projects.map((p) => [p.id, p]));
  const oldest = (g: RebookGroup) => {
    const p = current.get(g.projectId);
    return p ? allTasks(p.plan).filter((t) => g.taskIds.includes(t.id)).map((t) => t.dueDate ?? "9999-12-31").sort()[0] ?? "9999-12-31" : "";
  };
  const order = [...merged.values()].sort((a, b) => oldest(a).localeCompare(oldest(b)) || (current.get(a.projectId)?.title ?? "").localeCompare(current.get(b.projectId)?.title ?? ""));
  // Chosen work in a project not booked yet, and the Ready work waiting on it, is about to get a new booking. While
  // the projects before it are booked, its old days must not count and it must not be held on its owner from today
  // (as overdue work elsewhere normally is), or the same hours would be taken twice.
  const moving = (p: Project, ids: string[]) => {
    const set = new Set(ids); const tasks = allTasks(p.plan);
    for (let changed = true; changed;) {
      changed = false;
      for (const t of tasks) if (t.status === "ready" && !set.has(t.id) && t.dependsOn.some((id) => set.has(id))) { set.add(t.id); changed = true; }
    }
    return set;
  };
  const pending = new Map(order.filter((g) => current.has(g.projectId)).map((g) => [g.projectId, moving(current.get(g.projectId)!, g.taskIds)]));
  const asOthers = (p: Project) => {
    const ids = pending.get(p.id);
    if (!ids) return p;
    const copy = structuredClone(p);
    allTasks(copy.plan).filter((t) => ids.has(t.id)).forEach((t) => { t.dueDate = null; t.allocations = []; });
    return copy;
  };
  const results: RebookResult[] = [];
  for (const g of order) {
    const source = current.get(g.projectId);
    if (!source) throw new AppError("A selected project no longer exists. Refresh and choose again.", 404);
    if (source.archivedAt) throw new AppError(`${source.title} is archived. Restore it before booking its work again.`, 409);
    if (source.version !== g.version) throw new AppError(`${source.title} changed since you opened this list. Refresh and review it again.`, 409);
    let next: { project: Project; message: string };
    try {
      next = applyAction(source, { action: "rebookTasks", version: g.version, taskIds: g.taskIds, dueDate }, members, [...current.values()].filter((p) => p.id !== source.id).map(asOthers), availability);
    } catch (error) {
      if (error instanceof AppError) throw new AppError(`${source.title}: ${error.message}`, error.status);
      throw error;
    }
    const before = new Map(allTasks(source.plan).map((t) => [t.id, t.dueDate]));
    const chosen = new Set(g.taskIds);
    const moves = allTasks(next.project.plan).filter((t) => chosen.has(t.id) || t.dueDate !== before.get(t.id))
      .map((t) => ({ key: t.key, title: t.title, owner: nameOf(members, t.ownerId), from: before.get(t.id) ?? null, to: t.dueDate, chosen: chosen.has(t.id) }));
    results.push({ project: next.project, message: next.message, moves, forecast: { from: source.plan.forecastDate, to: next.project.plan.forecastDate } });
    current.set(source.id, next.project); pending.delete(source.id);
  }
  return results;
}

