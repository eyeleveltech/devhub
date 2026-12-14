import Link from "next/link";
import { CalendarClock, TriangleAlert, Users } from "lucide-react";
import { HORIZONS, type CapacityView, type MemberLoad, type WeekColumn, type WeekLoad } from "@/lib/capacity";
import { shortDate } from "@/lib/model";
import { Badge } from "./ui";
import { EmptyState } from "./empty-state";
import { OverdueTriage } from "./overdue-triage";
import type { OverdueTask } from "@/lib/overdue";

const h = (value: number) => `${Number(value.toFixed(1))} h`;
const percent = (part: number, whole: number) => whole > 0 ? Math.round(part / whole * 100) : 0;
const initials = (name: string) => name.split(" ").map((s) => s[0]).join("").slice(0, 2).toUpperCase();
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function weekLabel(week: WeekColumn, index: number) {
  return index === 0 ? "This week" : index === 1 ? "Next week" : `Week of ${shortDate(week.start)}`;
}
function cellNote(w: WeekLoad) {
  if (w.state === "away") return w.leaveDays > 0 ? "On leave" : "No office days";
  if (w.state === "over") return w.booked > w.available + 0.05 ? `Overbooked by ${h(w.booked - w.available)}` : `${h(w.clash)} booked on days off`;
  if (w.state === "full") return "Fully booked";
  if (w.state === "free") return "Free";
  return `${h(w.available - w.booked)} free`;
}

function LoadCell({ week, load }: { week: WeekColumn; load: WeekLoad }) {
  const scale = Math.max(load.available, load.booked + load.tentative, 0.001);
  const bookedWidth = Math.min(100, load.booked / scale * 100);
  const draftWidth = Math.min(100 - bookedWidth, load.tentative / scale * 100);
  const capacityAt = load.available / scale * 100;
  const extras = [load.leaveDays > 0 && load.state !== "away" ? `${days(load.leaveDays)} leave` : "", load.tentative > 0 ? `+${h(load.tentative)} in drafts` : ""].filter(Boolean);
  return <td className={`load-cell ${load.state}`}>
    <div className="load-bar" aria-hidden="true"><span className="booked" style={{ width: `${bookedWidth}%` }} /><span className="tentative" style={{ width: `${draftWidth}%` }} />{load.booked + load.tentative > load.available && load.available > 0 ? <i style={{ left: `${capacityAt}%` }} /> : null}</div>
    <span className="load-hours">{h(load.booked)} <span>of {h(load.available)}</span></span>
    <span className="load-note">{cellNote(load)}</span>
    {extras.length ? <span className="load-extra">{extras.join(" · ")}</span> : null}
    <span className="sr-only"> for the week of {shortDate(week.start)}</span>
  </td>;
}

function freeFrom(row: MemberLoad, view: CapacityView) {
  if (row.member.hoursPerWeek <= 0) return "No project hours set";
  if (!row.freeFrom) return `Booked through ${shortDate(view.to)}`;
  return row.freeFrom === view.from ? "Has room today" : `Has room from ${shortDate(row.freeFrom)}`;
}

function Breakdown({ row, view }: { row: MemberLoad; view: CapacityView }) {
  const attention = row.overdue.length > 0 || row.weeks.some((w) => w.state === "over");
  return <details className="capacity-detail" open={attention || undefined}>
    <summary><span className="avatar" aria-hidden="true">{initials(row.member.name)}</span><span><strong>{row.member.name}</strong><span className="subtle-label">{h(row.booked)} booked of {h(row.available)} · {percent(row.booked, row.available)}%{row.tentative ? ` · +${h(row.tentative)} in drafts` : ""}</span></span>{row.overdue.length ? <Badge tone="danger">{row.overdue.length} overdue</Badge> : null}</summary>
    <div className="capacity-detail-body">
      {row.projects.length ? <ul className="capacity-projects">{row.projects.map((p) => <li key={p.projectId}>{p.projectId ? <Link className="text-link" href={`/projects/${p.projectId}`}>{p.title}</Link> : <span>{p.title}</span>}<span className="subtle-label">{p.status === "draft" ? "Draft plan" : "Approved"}</span><span className="capacity-hours">{p.status === "draft" ? `+${h(p.tentative)}` : h(p.booked)}</span></li>)}</ul>
        : <p className="subtle-label">No scheduled work between {shortDate(view.from)} and {shortDate(view.to)}.</p>}
      {row.flexible.length ? <p className="subtle-label">Also responsible for, with no calendar booking: {row.flexible.map((p, i) => <span key={p.projectId}>{i ? ", " : ""}{p.projectId ? <Link className="text-link" href={`/projects/${p.projectId}`}>{p.title}</Link> : p.title}</span>)}.</p> : null}
      {row.overdue.length ? <div className="capacity-overdue"><strong>Past their due date, not on the calendar above</strong><ul>{row.overdue.map((t) => <li key={`${t.projectId}-${t.taskKey}`}>{t.projectId ? <Link className="text-link" href={`/projects/${t.projectId}`}>{t.projectTitle}</Link> : t.projectTitle} · {t.taskKey} {t.taskTitle} · <span className="late-text">was due {shortDate(t.dueDate)}</span></li>)}</ul></div> : null}
    </div>
  </details>;
}

/** Week-by-week workload: who has room for new work and who is overbooked. */
export function CapacityBoard({ view, weeks, isLead, triage = [], today }: { view: CapacityView; weeks: number; isLead: boolean; triage?: OverdueTask[]; today: string }) {
  const free = Math.max(0, view.available - view.booked);
  const header = <div className="page-header"><div><h1>Workload</h1><p>{isLead ? "Who has room for new work and who is overbooked, week by week." : "Your booked work and free time, week by week."} Approved plans count as booked. Draft plans show what approving them would add. Leave, company holidays and the office calendar are already taken out.</p></div>
    <nav className="segmented" aria-label="Period">{HORIZONS.map((n) => <Link key={n} href={`/workload?weeks=${n}`} className={n === weeks ? "active" : undefined} aria-current={n === weeks ? "page" : undefined}>{`${n} weeks`}</Link>)}</nav></div>;
  if (!view.rows.length) return <>{header}<EmptyState icon={Users} title={isLead ? "Add your team first." : "Your sign-in is not linked to a team member."} action={isLead ? <Link href="/team" className="button primary">Open Team & capacity</Link> : null}>{isLead ? "Workload compares each person's project hours with the work booked for them." : "Ask your Lead to link your GitHub account to your team member in Settings."}</EmptyState></>;
  const overdue = view.rows.reduce((s, r) => s + r.overdue.length, 0);
  return <>{header}
    <div className="metrics-strip">
      <div><div className="metric-label">Project hours available</div><div className="metric-value">{h(view.available)}</div><div className="metric-context">{shortDate(view.from)} – {shortDate(view.to)}{isLead ? ` · ${view.rows.length} ${view.rows.length === 1 ? "person" : "people"}` : ""}</div></div>
      <div><div className="metric-label">Booked by approved plans</div><div className="metric-value">{percent(view.booked, view.available)}%</div><div className="metric-context">{h(view.booked)}{view.tentative ? ` · +${h(view.tentative)} in draft plans` : ""}</div></div>
      <div><div className="metric-label">Free for new work</div><div className="metric-value">{h(free)}</div><div className="metric-context">{view.overbooked ? <span className="late-text">{view.overbooked} {view.overbooked === 1 ? "person" : "people"} overbooked</span> : "No one is overbooked"}</div></div>
    </div>
    {view.overbooked || overdue ? <div className="notice"><TriangleAlert size={18} aria-hidden="true" /><div><strong>{view.overbooked ? "Some weeks have more approved work than time" : "Some work is past its due date"}</strong>{view.overbooked ? "This usually follows leave or a change to someone's hours after a plan was approved. Approved plans don't move on their own: ask a teammate to cover, or update the plan through a revision. " : ""}{overdue ? `${overdue} unfinished ${overdue === 1 ? "task is" : "tasks are"} past due and not counted in the weeks below.` : ""}{triage.length ? <> <a className="text-link" href="#overdue-title">Book overdue work again</a></> : null}</div></div> : null}
    <div className="panel capacity-scroll" role="region" aria-label="Workload by week" tabIndex={0}>
      <table className="capacity-table" style={{ minWidth: 170 + view.weeks.length * 130 }}>
        <thead><tr><th scope="col">Person</th>{view.weeks.map((w, i) => <th scope="col" key={w.start}>{weekLabel(w, i)}<span>{shortDate(w.from)} – {shortDate(w.end)}</span>{w.holidays.map((x) => <span key={x.date} className="capacity-holiday"><CalendarClock size={12} aria-hidden="true" />{x.name}</span>)}</th>)}</tr></thead>
        <tbody>{view.rows.map((row) => <tr key={row.member.id}>
          <th scope="row"><div className="capacity-person"><span className="avatar" aria-hidden="true">{initials(row.member.name)}</span><span><strong>{row.member.name}</strong><span className="subtle-label">{row.member.role} · {h(row.member.hoursPerWeek)} a week</span><span className={`capacity-free ${row.freeFrom ? "" : "late-text"}`}>{freeFrom(row, view)}</span></span></div></th>
          {row.weeks.map((load, i) => <LoadCell key={view.weeks[i].start} week={view.weeks[i]} load={load} />)}
        </tr>)}</tbody>
      </table>
    </div>
    <div className="capacity-legend" aria-hidden="true"><span><i className="booked" />Approved work</span><span><i className="tentative" />Draft plans</span><span><i className="over" />More than the time available</span></div>
    {/* Always mounted for a Lead, so its confirmation survives the refresh that empties the list. */}
    {isLead ? <OverdueTriage tasks={triage} today={today} /> : null}
    <section className="panel mt-6" aria-labelledby="breakdown-title">
      <div className="panel-heading"><h2 id="breakdown-title">Where the time goes</h2><span className="subtle-label">{shortDate(view.from)} – {shortDate(view.to)}</span></div>
      {view.rows.map((row) => <Breakdown key={row.member.id} row={row} view={view} />)}
    </section>
  </>;
}
