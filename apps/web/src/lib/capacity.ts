import { addDays, capacityModel, daysBetween, isOfficeDay, type Availability } from "./calendar";
import { allTasks, type Member, type Project } from "./model";

/**
 * The capacity view: for each person and week, the project hours they have (office calendar minus leave),
 * the hours approved plans have booked, and the hours draft plans would book if approved.
 * Counting starts today, so the current week shows only what is left of it.
 */
export const HORIZONS = [2, 4, 8] as const;
export type LoadState = "away" | "over" | "full" | "busy" | "room" | "free";
export type WeekColumn = { start: string; end: string; from: string; holidays: { date: string; name: string }[] };
export type WeekLoad = {
  available: number; booked: number; tentative: number; leaveDays: number;
  /** Approved hours booked beyond a single day's time, such as work left on a day that became leave. */
  clash: number;
  state: LoadState;
};
export type ProjectLoad = { projectId: string; title: string; status: Project["status"]; booked: number; tentative: number };
export type OverdueTask = { projectId: string; projectTitle: string; taskKey: string; taskTitle: string; dueDate: string };
export type MemberLoad = {
  member: Member;
  weeks: WeekLoad[];
  available: number; booked: number; tentative: number;
  /** First office day in the period with at least half a day free after approved work. */
  freeFrom: string | null;
  projects: ProjectLoad[];
  flexible: { projectId: string; title: string }[];
  overdue: OverdueTask[];
};
export type CapacityView = { from: string; to: string; weeks: WeekColumn[]; rows: MemberLoad[]; available: number; booked: number; tentative: number; overbooked: number };

const round = (value: number) => Math.round(value * 100) / 100;
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
/** The Monday on or before a date. */
export function weekStart(date: string) { return addDays(date, -((weekday(date) + 6) % 7)); }

export function loadState(available: number, booked: number, clash = 0): LoadState {
  if (available <= 0.001) return booked > 0.001 ? "over" : "away";
  if (booked > available + 0.05 || clash > 0.05) return "over";
  const share = booked / available;
  return share >= 0.85 ? "full" : share >= 0.5 ? "busy" : booked > 0.001 ? "room" : "free";
}

export function capacityView(members: Member[], projects: Project[], availability: Availability, from: string, weeks: number): CapacityView {
  const count = HORIZONS.includes(weeks as typeof HORIZONS[number]) ? weeks : 4;
  const first = weekStart(from);
  const columns: WeekColumn[] = Array.from({ length: count }, (_, i) => {
    const start = addDays(first, i * 7), end = addDays(start, 6);
    return { start, end, from: start < from ? from : start, holidays: availability.calendar.holidays.filter((h) => h.date >= (start < from ? from : start) && h.date <= end) };
  });
  const to = columns.at(-1)!.end;
  const capacity = capacityModel(availability);
  const column = (date: string) => date < from || date > to ? -1 : Math.floor(daysBetween(first, date) / 7);

  // Booked hours by person, day and project. Finished tasks and flexible projects reserve nothing.
  const booked = new Map<string, number>(); const tentative = new Map<string, number>();
  const perProject = new Map<string, Map<string, { booked: number; tentative: number }>>();
  const add = (map: Map<string, number>, key: string, hours: number) => map.set(key, (map.get(key) ?? 0) + hours);
  for (const project of projects) {
    if (project.trackingMode === "flexible") continue;
    const draft = project.status === "draft";
    for (const task of allTasks(project.plan)) {
      if (task.status === "done") continue;
      for (const a of task.allocations) {
        if (column(a.date) < 0) continue;
        add(draft ? tentative : booked, `${a.memberId}:${a.date}`, a.hours);
        const byMember = perProject.get(a.memberId) ?? new Map(); perProject.set(a.memberId, byMember);
        const entry = byMember.get(project.id) ?? { booked: 0, tentative: 0 }; byMember.set(project.id, entry);
        if (draft) entry.tentative += a.hours; else entry.booked += a.hours;
      }
    }
  }
  const away = new Map<string, number>();
  for (const l of availability.leave) for (let d = l.startDate < from ? from : l.startDate; d <= l.endDate && d <= to; d = addDays(d, 1)) {
    if (isOfficeDay(availability.calendar, d)) away.set(`${l.memberId}:${d}`, Math.max(away.get(`${l.memberId}:${d}`) ?? 0, l.halfDay ? 0.5 : 1));
  }

  const rows = members.map((member): MemberLoad => {
    const weeksLoad = columns.map(() => ({ available: 0, booked: 0, tentative: 0, leaveDays: 0, clash: 0 }));
    let freeFrom: string | null = null;
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const w = weeksLoad[column(d)], key = `${member.id}:${d}`;
      const hours = capacity.hours(member, d), taken = booked.get(key) ?? 0;
      w.available += hours; w.booked += taken; w.tentative += tentative.get(key) ?? 0; w.leaveDays += away.get(key) ?? 0;
      w.clash += Math.max(0, taken - hours);
      const fullDay = member.hoursPerWeek > 0 && capacity.workingDay(d) ? capacity.hours({ ...member, id: "" }, d) : 0;
      if (!freeFrom && fullDay > 0 && hours - taken >= fullDay / 2 - 0.001) freeFrom = d;
    }
    const memberProjects = [...(perProject.get(member.id) ?? new Map<string, { booked: number; tentative: number }>()).entries()].map(([projectId, hours]) => {
      const project = projects.find((p) => p.id === projectId)!;
      return { projectId, title: project.title, status: project.status, booked: round(hours.booked), tentative: round(hours.tentative) };
    }).sort((a, b) => (a.status === b.status ? 0 : a.status === "active" ? -1 : 1) || b.booked + b.tentative - (a.booked + a.tentative) || a.title.localeCompare(b.title));
    const overdue = projects.filter((p) => p.status === "active").flatMap((p) => allTasks(p.plan)
      .filter((t) => t.status !== "done" && t.ownerId === member.id && t.dueDate && t.dueDate < from)
      .map((t) => ({ projectId: p.id, projectTitle: p.title, taskKey: t.key, taskTitle: t.title, dueDate: t.dueDate! })))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const flexible = projects.filter((p) => p.trackingMode === "flexible" && (p.primaryOwnerId === member.id || (p.helperIds ?? []).includes(member.id))).map((p) => ({ projectId: p.id, title: p.title }));
    const finished = weeksLoad.map((w) => ({ available: round(w.available), booked: round(w.booked), tentative: round(w.tentative), leaveDays: w.leaveDays, clash: round(w.clash), state: loadState(w.available, w.booked, w.clash) }));
    const sum = (k: "available" | "booked" | "tentative") => round(finished.reduce((s, w) => s + w[k], 0));
    return { member, weeks: finished, available: sum("available"), booked: sum("booked"), tentative: sum("tentative"), freeFrom, projects: memberProjects, flexible, overdue };
  });
  const total = (k: "available" | "booked" | "tentative") => round(rows.reduce((s, r) => s + r[k], 0));
  return { from, to, weeks: columns, rows, available: total("available"), booked: total("booked"), tentative: total("tentative"), overbooked: rows.filter((r) => r.weeks.some((w) => w.state === "over")).length };
}
