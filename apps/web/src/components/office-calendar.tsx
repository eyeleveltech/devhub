"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { averageWorkingDays, calendarInput, describeWorkingDays, fullTimeWeeklyHours, officeDayHours, projectDayHours, SATURDAY, weekdayNames, type WorkCalendar } from "@/lib/calendar";
import { today } from "@/lib/model";
import { Button, Message, mutate } from "./ui";

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th"];
const hours = (value: number) => `${Number(value.toFixed(2))} h`;

/** Lead-only: office hours, working days, Saturday rule and company holidays for the whole workspace. */
export function OfficeCalendar({ calendar }: { calendar: WorkCalendar }) {
  const router = useRouter();
  const [value, setValue] = useState<WorkCalendar>(calendar);
  const [holiday, setHoliday] = useState({ date: "", name: "" });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [saved, setSaved] = useState(false);
  const set = (patch: Partial<WorkCalendar>) => { setValue((v) => ({ ...v, ...patch })); setSaved(false); };
  const check = calendarInput.safeParse(value);
  const saturday = value.workingDays.includes(SATURDAY);
  const toggle = (list: number[], item: number) => list.includes(item) ? list.filter((x) => x !== item) : [...list, item].sort((a, b) => a - b);
  function addHoliday() {
    if (!holiday.date || !holiday.name.trim()) { setError("Enter the holiday's date and name, then add it."); return; }
    if (value.holidays.some((h) => h.date === holiday.date)) { setError("That date is already a holiday."); return; }
    setError(""); set({ holidays: [...value.holidays, { date: holiday.date, name: holiday.name.trim() }].sort((a, b) => a.date.localeCompare(b.date)) }); setHoliday({ date: "", name: "" });
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setSaved(false);
    try { const result = await mutate<{ calendar: WorkCalendar }>("/api/calendar", value, "PUT"); setValue(result.calendar); setSaved(true); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save the office calendar"); } finally { setBusy(false); }
  }
  const now = today(); const upcoming = value.holidays.filter((h) => h.date >= now);
  return <section className="panel panel-pad" aria-labelledby="calendar-title"><form onSubmit={save} className="form-stack">
    <div className="section-heading"><div><h2 id="calendar-title">Office calendar</h2><p>Plans book work only on office days, skip company holidays, and use each person&apos;s project share of the day.</p></div></div>
    {error ? <Message error>{error}</Message> : null}
    {saved ? <Message>Saved. Draft plans and everyone on full office time were updated. Approved plans keep their dates.</Message> : null}
    <div className="calendar-grid">
      <label className="field">Office opens<input type="time" value={value.officeStart} onChange={(e) => set({ officeStart: e.target.value })} required /></label>
      <label className="field">Office closes<input type="time" value={value.officeEnd} onChange={(e) => set({ officeEnd: e.target.value })} required /></label>
      <label className="field">Breaks per day (minutes)<input type="number" min={0} max={600} step={5} value={value.breakMinutes} onChange={(e) => set({ breakMinutes: Number(e.target.value) })} required /><small className="subtle-label">Lunch and tea breaks combined.</small></label>
      <label className="field">Time for project work (%)<input type="number" min={10} max={100} step={5} value={value.focusPercent} onChange={(e) => set({ focusPercent: Number(e.target.value) })} required /><small className="subtle-label">The rest goes to meetings, calls and reviews.</small></label>
    </div>
    <fieldset className="calendar-fieldset"><legend>Working days</legend><div className="calendar-days">{WEEK.map((d) => <label className="check-field" key={d}><input type="checkbox" checked={value.workingDays.includes(d)} onChange={() => set({ workingDays: toggle(value.workingDays, d) })} />{weekdayNames[d]}</label>)}</div></fieldset>
    {saturday ? <fieldset className="calendar-fieldset"><legend>Saturdays off each month</legend><div className="calendar-days">{ORDINALS.map((label, i) => <label className="check-field" key={label}><input type="checkbox" checked={value.saturdaysOff.includes(i + 1)} onChange={() => set({ saturdaysOff: toggle(value.saturdaysOff, i + 1) })} />{label} Saturday</label>)}</div></fieldset> : null}
    <div className="calendar-summary" aria-live="polite">{check.success
      ? <><strong>{describeWorkingDays(value)}</strong><span>{hours(officeDayHours(value))} office day after breaks · {hours(projectDayHours(value))} of project work a day · {Number(averageWorkingDays(value).toFixed(2))} working days in an average week</span><span>Full office time = <strong>{fullTimeWeeklyHours(value)} h a week</strong> of project work</span></>
      : <span>{check.error.issues[0]?.message}</span>}</div>
    <fieldset className="calendar-fieldset"><legend>Company holidays</legend><p className="subtle-label">No one is scheduled on these dates. Add next year&apos;s holidays when the list is announced.</p>
      <div className="holiday-add"><label className="field">Date<input type="date" value={holiday.date} onChange={(e) => setHoliday((h) => ({ ...h, date: e.target.value }))} /></label><label className="field">Name<input value={holiday.name} maxLength={80} placeholder="Diwali" onChange={(e) => setHoliday((h) => ({ ...h, name: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addHoliday(); } }} /></label><Button type="button" onClick={addHoliday}><Plus size={16} />Add holiday</Button></div>
      {value.holidays.length ? <ul className="holiday-list">{value.holidays.map((h) => <li key={h.date} className={h.date < now ? "muted" : undefined}><span className="mono">{h.date}</span><span>{h.name}</span><Button type="button" variant="quiet" className="button-small" aria-label={`Remove ${h.name}`} onClick={() => set({ holidays: value.holidays.filter((x) => x.date !== h.date) })}><Trash2 size={14} /></Button></li>)}</ul> : <p className="subtle-label">No company holidays yet.</p>}
      {value.holidays.length && !upcoming.length ? <p className="subtle-label">Every listed holiday is in the past.</p> : null}
    </fieldset>
    <div className="form-foot"><Button type="submit" variant="primary" busy={busy} disabled={!check.success}>Save office calendar</Button></div>
  </form></section>;
}
