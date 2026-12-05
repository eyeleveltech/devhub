import { z } from "zod";
import { isoDate, type Member } from "./model";

/**
 * The office calendar: when the whole team works, and how much of that time goes to project work.
 * The planner books each person's weekly hours across the calendar's working days, skips company
 * holidays and the configured Saturdays, and removes days on leave.
 */
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time such as 09:30");
export const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const SATURDAY = 6;
const WEEKS_PER_YEAR = 365.2425 / 7;
/** Matches the team member limit, so every saved calendar produces restorable member hours. */
export const MAX_WEEKLY_HOURS = 80;

export const calendarInput = z.strictObject({
  officeStart: clock,
  officeEnd: clock,
  breakMinutes: z.number().int().min(0).max(600),
  focusPercent: z.number().int().min(10).max(100),
  workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  /** Which Saturdays of the month are off (1 = first … 5 = fifth). Applies only when Saturday is a working day. */
  saturdaysOff: z.array(z.number().int().min(1).max(5)).max(5),
  holidays: z.array(z.strictObject({ date: isoDate, name: z.string().trim().min(1).max(80) })).max(200),
}).superRefine((c, context) => {
  const add = (message: string, path: string[]) => context.addIssue({ code: "custom", message, path });
  if (new Set(c.workingDays).size !== c.workingDays.length) add("Select each working day once", ["workingDays"]);
  if (new Set(c.saturdaysOff).size !== c.saturdaysOff.length) add("Select each Saturday once", ["saturdaysOff"]);
  if (new Set(c.holidays.map((h) => h.date)).size !== c.holidays.length) add("List each holiday date once", ["holidays"]);
  if (minutes(c.officeEnd) <= minutes(c.officeStart)) add("Office hours must end after they start", ["officeEnd"]);
  else if (officeDayHours(c) <= 0) add("Breaks must be shorter than the office day", ["breakMinutes"]);
  if (averageWorkingDays(c) <= 0) add("Keep at least one working day", ["workingDays"]);
  else if (fullTimeWeeklyHours(c) > MAX_WEEKLY_HOURS) add(`Full office time cannot exceed ${MAX_WEEKLY_HOURS} project hours a week`, ["focusPercent"]);
});
export type WorkCalendar = z.infer<typeof calendarInput>;

/** Monday to Friday with no holidays: the scheduling rule Dev Hub used before calendars existed. */
export const DEFAULT_CALENDAR: WorkCalendar = { officeStart: "09:00", officeEnd: "17:30", breakMinutes: 60, focusPercent: 80, workingDays: [1, 2, 3, 4, 5], saturdaysOff: [], holidays: [] };

export const leaveInput = z.strictObject({
  memberId: z.string().uuid(),
  startDate: isoDate,
  endDate: isoDate,
  halfDay: z.boolean().default(false),
  note: z.string().trim().max(120).default(""),
}).superRefine((l, context) => {
  if (l.endDate < l.startDate) context.addIssue({ code: "custom", message: "Leave must end on or after its first day", path: ["endDate"] });
  else if (daysBetween(l.startDate, l.endDate) > 365) context.addIssue({ code: "custom", message: "Record leave longer than a year as separate entries", path: ["endDate"] });
  if (l.halfDay && l.endDate !== l.startDate) context.addIssue({ code: "custom", message: "A half day covers a single date", path: ["halfDay"] });
});
export type LeaveInput = z.infer<typeof leaveInput>;
export type Leave = LeaveInput & { id: string; createdAt: string };
export type Availability = { calendar: WorkCalendar; leave: Leave[] };
export const LEGACY_AVAILABILITY: Availability = { calendar: DEFAULT_CALENDAR, leave: [] };

function minutes(value: string) { const [h, m] = value.split(":").map(Number); return h * 60 + m; }
/** Rounds to 1/perUnit, e.g. perUnit 2 = nearest half hour; dividing avoids float residue such as 5.6000000000000005. */
const round = (value: number, perUnit: number) => Math.round(value * perUnit) / perUnit;
function utc(date: string) { return new Date(`${date}T00:00:00Z`); }
export function addDays(date: string, days: number) { const d = utc(date); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
export function daysBetween(start: string, end: string) { return Math.round((utc(end).valueOf() - utc(start).valueOf()) / 86_400_000); }

/** Office time minus breaks, in hours. */
export function officeDayHours(c: WorkCalendar) { return (minutes(c.officeEnd) - minutes(c.officeStart) - c.breakMinutes) / 60; }
/** The share of a working day that goes to project work. */
export function projectDayHours(c: WorkCalendar) { return round(officeDayHours(c) * c.focusPercent / 100, 100); }
/** Average working days per week over a year, before holidays; 1st–4th Saturdays occur 12 times a year. */
export function averageWorkingDays(c: WorkCalendar) {
  const weekdays = c.workingDays.filter((d) => d !== SATURDAY).length;
  if (!c.workingDays.includes(SATURDAY)) return weekdays;
  const saturdaysOff = c.saturdaysOff.reduce((sum, n) => sum + (n <= 4 ? 12 : WEEKS_PER_YEAR - 48), 0);
  return weekdays + Math.max(0, 1 - saturdaysOff / WEEKS_PER_YEAR);
}
/** Project hours a full-time person gives in an average week, to the nearest half hour. */
export function fullTimeWeeklyHours(c: WorkCalendar) { return round(projectDayHours(c) * averageWorkingDays(c), 2); }

export function isOfficeDay(c: WorkCalendar, date: string) {
  const d = utc(date), day = d.getUTCDay();
  if (!c.workingDays.includes(day)) return false;
  if (day === SATURDAY && c.saturdaysOff.includes(Math.ceil(d.getUTCDate() / 7))) return false;
  return !c.holidays.some((h) => h.date === date);
}

/** Answers "how many project hours does this person have on this date?" for the scheduler. */
export function capacityModel(availability: Availability, projectHolidays: string[] = []) {
  const { calendar } = availability;
  const projectOff = new Set(projectHolidays);
  const perDay = averageWorkingDays(calendar);
  const away = new Map<string, number>();
  for (const l of availability.leave) for (let date = l.startDate; date <= l.endDate; date = addDays(date, 1)) {
    const key = `${l.memberId}:${date}`; away.set(key, Math.max(away.get(key) ?? 0, l.halfDay ? 0.5 : 1));
  }
  const workingDay = (date: string) => isOfficeDay(calendar, date) && !projectOff.has(date);
  return {
    workingDay,
    hours(member: Member, date: string) {
      if (!workingDay(date)) return 0;
      return Math.max(0, member.hoursPerWeek / perDay * (1 - (away.get(`${member.id}:${date}`) ?? 0)));
    },
  };
}

/** Plain-language rule, such as "Monday to Saturday; 2nd and 4th Saturday off". */
export function describeWorkingDays(c: WorkCalendar) {
  const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => c.workingDays.includes(d));
  const consecutive = days.every((d, i) => i === 0 || d === (days[i - 1] + 1) % 7);
  const span = days.length === 1 ? weekdayNames[days[0]] : consecutive ? `${weekdayNames[days[0]]} to ${weekdayNames[days.at(-1)!]}` : days.map((d) => weekdayNames[d].slice(0, 3)).join(", ");
  if (!c.workingDays.includes(SATURDAY) || !c.saturdaysOff.length) return span;
  const ordinal = (n: number) => ["1st", "2nd", "3rd", "4th", "5th"][n - 1];
  const off = [...c.saturdaysOff].sort();
  return `${span}; ${off.length === 1 ? ordinal(off[0]) : `${off.slice(0, -1).map(ordinal).join(", ")} and ${ordinal(off.at(-1)!)}`} Saturday off`;
}
