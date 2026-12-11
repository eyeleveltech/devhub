import { allTasks, today, type Allocation, type Member, type Plan, type Project, type Task } from "./model";
import { validateGraph } from "./planning";
import { capacityModel, LEGACY_AVAILABILITY, type Availability } from "./calendar";

const round = (value: number) => Math.round(value * 100) / 100;
type Capacity = ReturnType<typeof capacityModel>;
/** The hours a task is booked for: its high estimate plus a 15% margin, in quarter hours. */
const bookedHours = (task: Task) => Math.ceil(task.highHours * 1.15 * 4) / 4;
function addToLedger(ledger: Map<string, number>, allocations: Allocation[]) {
  allocations.forEach((a) => { const key = `${a.memberId}:${a.date}`; ledger.set(key, round((ledger.get(key) ?? 0) + a.hours)); });
}
/** Books hours on one person from a first day, using only time the ledger leaves free. The ledger is not changed. */
function bookHours(member: Member, firstDate: string, hours: number, capacity: Capacity, ledger: Map<string, number>) {
  let remaining = hours; let date = firstDate; let iterations = 0;
  const allocations: Allocation[] = [];
  while (remaining > 0.001 && iterations++ < 1825) {
    if (capacity.workingDay(date)) {
      const free = Math.max(0, round(capacity.hours(member, date) - (ledger.get(`${member.id}:${date}`) ?? 0)));
      const take = Math.min(free, remaining);
      if (take > 0.001) { allocations.push({ date, hours: round(take), memberId: member.id }); remaining = round(remaining - take); }
    }
    date = nextDay(date);
  }
  return { allocations, complete: remaining <= 0.001 };
}
export type HeldOverdueTask = { projectId: string; projectTitle: string; taskKey: string; memberId: string; hours: number };
/**
 * Time already promised to other approved, scheduled projects, for scheduling a project around them.
 * Unfinished work keeps its booked days. Ready or in-progress work past its due date has all its booked days
 * behind it, so its hours are held again on its owner from today, after everything already booked, in the order
 * it fell due. Work in review is not held: its owner has finished their part.
 */
export function committedCapacity(others: Project[], excludeId: string | null, members: Member[], availability: Availability = LEGACY_AVAILABILITY, from: string = today()) {
  const booked = others.filter((p) => p.id !== excludeId && p.status === "active" && p.trackingMode !== "flexible");
  const reservations = booked.flatMap((p) => allTasks(p.plan).filter((t) => t.status !== "done").flatMap((t) => t.allocations));
  const ledger = new Map<string, number>(); addToLedger(ledger, reservations);
  const late = booked.flatMap((p) => allTasks(p.plan).filter((t) => (t.status === "ready" || t.status === "in_progress") && t.dueDate && t.dueDate < from).map((task) => ({ project: p, task })))
    .sort((a, b) => a.task.dueDate!.localeCompare(b.task.dueDate!) || a.project.id.localeCompare(b.project.id) || a.task.key.localeCompare(b.task.key));
  const held: HeldOverdueTask[] = [];
  for (const { project, task } of late) {
    const member = members.find((m) => m.id === task.ownerId);
    if (!member || member.hoursPerWeek <= 0) continue;
    const hours = round(task.allocations.reduce((sum, a) => sum + a.hours, 0)) || bookedHours(task);
    const { allocations } = bookHours(member, from, hours, capacityModel(availability, project.holidays), ledger);
    if (!allocations.length) continue;
    addToLedger(ledger, allocations); reservations.push(...allocations);
    held.push({ projectId: project.id, projectTitle: project.title, taskKey: task.key, memberId: member.id, hours: round(allocations.reduce((sum, a) => sum + a.hours, 0)) });
  }
  return { reservations, held };
}
/** "9 overdue tasks elsewhere (Harish 2, Jayaraman 3, Vignesh 4)", for project history. */
export function describeHeld(held: HeldOverdueTask[], members: Member[]) {
  const counts = new Map<string, number>(); held.forEach((h) => counts.set(h.memberId, (counts.get(h.memberId) ?? 0) + 1));
  const people = [...counts].map(([id, n]) => `${members.find((m) => m.id === id)?.name ?? "Someone"} ${n}`).sort();
  return `${held.length} overdue task${held.length === 1 ? "" : "s"} elsewhere (${people.join(", ")})`;
}
export function nextDay(date: string) {
  const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10);
}
function suitability(member: Member, task: Task): number {
  if (task.skill === "any") return 0;
  const exact = { lead: "Lead", design: "Designer", frontend: "Frontend", backend: "Backend", qa: "QA" }[task.skill];
  if (member.role === exact) return 0;
  if (member.role === "Full-stack" && ["frontend", "backend", "qa"].includes(task.skill)) return 1;
  if (member.role === "Lead") return 2;
  return 100;
}

/**
 * Conservative day-level scheduling: dependency completion precedes its successor's first workday.
 * Each person's weekly hours are spread over the office calendar's working days, minus holidays and leave.
 */
export function schedulePlan(source: Plan, members: Member[], startDate: string, holidays: string[] = [], reservations: Allocation[] = [], fixedTaskIds: string[] = [], availability: Availability = LEGACY_AVAILABILITY): Plan {
  const plan = structuredClone(source);
  validateGraph(plan);
  const tasks = allTasks(plan);
  const fixed = new Set(fixedTaskIds);
  tasks.filter((task) => !fixed.has(task.id)).forEach((task) => { task.startDate = null; task.dueDate = null; task.allocations = []; if (!task.ownerLocked) task.ownerId = null; });
  plan.forecastDate = null; plan.scheduleWarnings = [];
  const available = members.filter((member) => member.hoursPerWeek > 0);
  if (!startDate || !available.length && tasks.some((task) => !fixed.has(task.id))) {
    plan.scheduleWarnings = [!startDate ? "Add a start date to calculate the timeline." : "Add team availability to calculate calendar dates."];
    return plan;
  }
  const capacity = capacityModel(availability, holidays);
  const ledger = new Map<string, number>();
  addToLedger(ledger, reservations);
  const scheduled = new Map<string, Task>(); const pending = tasks.filter((task) => !fixed.has(task.id));
  for (const task of tasks.filter((task) => fixed.has(task.id))) {
    scheduled.set(task.id, task);
    if (task.status !== "done") addToLedger(ledger, task.allocations);
  }
  while (pending.length) {
    const index = pending.findIndex((task) => task.dependsOn.every((id) => scheduled.has(id)));
    if (index < 0) throw new Error("The task dependency graph could not be scheduled");
    const task = pending.splice(index, 1)[0];
    const candidates = task.ownerLocked && task.ownerId ? available.filter((member) => member.id === task.ownerId) : available.filter((member) => suitability(member, task) < 100);
    if (!candidates.length) {
      plan.scheduleWarnings.push(`Assign available capacity for ${task.key}: ${task.title} (${task.skill}).`);
      return plan;
    }
    let firstDate = startDate;
    for (const id of task.dependsOn) {
      const date = scheduled.get(id)!.dueDate;
      if (date && nextDay(date) > firstDate) firstDate = nextDay(date);
    }
    const choices = candidates.map((member) => {
      const { allocations, complete } = bookHours(member, firstDate, bookedHours(task), capacity, ledger);
      return { member, allocations, complete, due: allocations.at(-1)?.date ?? "9999-12-31", fit: suitability(member, task) };
    }).filter((choice) => choice.complete).sort((a, b) => a.due.localeCompare(b.due) || a.fit - b.fit || a.member.id.localeCompare(b.member.id));
    const best = choices[0];
    if (!best) { plan.scheduleWarnings.push("This work exceeds the five-year scheduling horizon. Review scope, estimates and capacity."); return plan; }
    task.ownerId = best.member.id; task.allocations = best.allocations;
    task.startDate = best.allocations[0].date; task.dueDate = best.due;
    addToLedger(ledger, best.allocations);
    scheduled.set(task.id, task);
  }
  plan.forecastDate = tasks.reduce((latest, task) => task.dueDate && task.dueDate > latest ? task.dueDate : latest, startDate);
  return plan;
}
