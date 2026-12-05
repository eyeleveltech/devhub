import { allTasks, type Allocation, type Member, type Plan, type Task } from "./model";
import { validateGraph } from "./planning";
import { capacityModel, LEGACY_AVAILABILITY, type Availability } from "./calendar";

const round = (value: number) => Math.round(value * 100) / 100;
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
  reservations.forEach((a) => {
    const key = `${a.memberId}:${a.date}`; ledger.set(key, round((ledger.get(key) ?? 0) + a.hours));
  });
  const scheduled = new Map<string, Task>(); const pending = tasks.filter((task) => !fixed.has(task.id));
  for (const task of tasks.filter((task) => fixed.has(task.id))) {
    scheduled.set(task.id, task);
    if (task.status !== "done") for (const a of task.allocations) {
      const key = `${a.memberId}:${a.date}`; ledger.set(key, round((ledger.get(key) ?? 0) + a.hours));
    }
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
      let remaining = Math.ceil(task.highHours * 1.15 * 4) / 4;
      let date = firstDate; let iterations = 0;
      const allocations: Allocation[] = [];
      while (remaining > 0.001 && iterations++ < 1825) {
        if (capacity.workingDay(date)) {
          const free = Math.max(0, round(capacity.hours(member, date) - (ledger.get(`${member.id}:${date}`) ?? 0)));
          const hours = Math.min(free, remaining);
          if (hours > 0.001) { allocations.push({ date, hours: round(hours), memberId: member.id }); remaining = round(remaining - hours); }
        }
        date = nextDay(date);
      }
      return { member, allocations, complete: remaining <= 0.001, due: allocations.at(-1)?.date ?? "9999-12-31", fit: suitability(member, task) };
    }).filter((choice) => choice.complete).sort((a, b) => a.due.localeCompare(b.due) || a.fit - b.fit || a.member.id.localeCompare(b.member.id));
    const best = choices[0];
    if (!best) { plan.scheduleWarnings.push("This work exceeds the five-year scheduling horizon. Review scope, estimates and capacity."); return plan; }
    task.ownerId = best.member.id; task.allocations = best.allocations;
    task.startDate = best.allocations[0].date; task.dueDate = best.due;
    best.allocations.forEach((a) => { const key = `${a.memberId}:${a.date}`; ledger.set(key, round((ledger.get(key) ?? 0) + a.hours)); });
    scheduled.set(task.id, task);
  }
  plan.forecastDate = tasks.reduce((latest, task) => task.dueDate && task.dueDate > latest ? task.dueDate : latest, startDate);
  return plan;
}
