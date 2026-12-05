"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarOff, Plus, TriangleAlert } from "lucide-react";
import { addDays, isOfficeDay, type Leave, type WorkCalendar } from "@/lib/calendar";
import type { Member } from "@/lib/model";
import type { LeaveConflict } from "@/lib/store";
import { Button, Dialog, Message, mutate } from "./ui";

const format = (date: string, year = false) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
function officeDays(calendar: WorkCalendar, l: Leave) {
  let count = 0; for (let d = l.startDate; d <= l.endDate; d = addDays(d, 1)) if (isOfficeDay(calendar, d)) count++;
  return l.halfDay ? (count ? 0.5 : 0) : count;
}
function describe(calendar: WorkCalendar, l: Leave) {
  const range = l.startDate === l.endDate ? format(l.startDate, true) : `${format(l.startDate)} – ${format(l.endDate, true)}`;
  const days = officeDays(calendar, l);
  return `${range} · ${l.halfDay ? "half day" : `${days} office ${days === 1 ? "day" : "days"}`}`;
}

/** Upcoming leave. A Lead records anyone's leave; a developer records their own. */
export function LeavePanel({ members, leave, calendar, isLead, viewerMemberId, today }: { members: Member[]; leave: Leave[]; calendar: WorkCalendar; isLead: boolean; viewerMemberId: string | null; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState(""); const [conflicts, setConflicts] = useState<{ name: string; items: LeaveConflict[] } | null>(null);
  const [range, setRange] = useState({ start: today, end: today });
  const choosable = isLead ? members : members.filter((m) => m.id === viewerMemberId);
  const canAdd = choosable.length > 0;
  const canRemove = (l: Leave) => isLead || l.memberId === viewerMemberId;
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "Former team member";
  const current = leave.filter((l) => l.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = leave.length - current.length;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget); setBusy(true); setError("");
    const memberId = String(f.get("member"));
    try {
      const result = await mutate<{ leave: Leave; conflicts: LeaveConflict[] }>("/api/leave", { memberId, startDate: range.start, endDate: range.end, halfDay: range.start === range.end && f.get("half") === "on", note: String(f.get("note") ?? "") });
      setOpen(false); setConflicts(result.conflicts.length ? { name: name(memberId), items: result.conflicts } : null); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save leave"); } finally { setBusy(false); }
  }
  async function remove(l: Leave) {
    setRemoving(l.id); setError("");
    try { await mutate("/api/leave", { id: l.id }, "DELETE"); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not remove leave"); } finally { setRemoving(null); }
  }
  function start() { setRange({ start: today, end: today }); setError(""); setOpen(true); }

  return <section className="panel" aria-labelledby="leave-title" style={{ marginTop: 24 }}>
    <div className="integration-setting"><div><h2 id="leave-title">Leave</h2><p className="subtle-label">Draft plans skip these days and move the work to someone free. Approved plans keep their dates; if work is already booked on those days, you get a list to review.</p></div>
      <Button variant="primary" onClick={start} disabled={!canAdd} title={canAdd ? undefined : "Your sign-in is not linked to a team member"}><Plus size={16} />Add leave</Button></div>
    {error && !open ? <div style={{ padding: "0 24px 16px" }}><Message error>{error}</Message></div> : null}
    {conflicts ? <div className="notice" style={{ margin: "0 24px 16px" }} role="status"><TriangleAlert size={18} aria-hidden="true" /><div><strong>{conflicts.name} has approved work booked on those days</strong>
      <ul className="leave-conflicts">{conflicts.items.map((c) => <li key={`${c.projectId}-${c.taskKey}`}><Link className="text-link" href={`/projects/${c.projectId}`}>{c.projectTitle}</Link> · {c.taskKey} {c.taskTitle} · {Number(c.hours.toFixed(2))} h on {c.dates.length} {c.dates.length === 1 ? "day" : "days"}</li>)}</ul>
      Approved plans don&apos;t move on their own. Ask a teammate to cover, or update the plan through a revision.<div><Button variant="quiet" className="button-small" onClick={() => setConflicts(null)}>Dismiss</Button></div></div></div> : null}
    {current.length ? current.map((l) => <article className="team-row" key={l.id}><span className="avatar">{name(l.memberId).split(" ").map((s) => s[0]).join("").slice(0, 2).toUpperCase()}</span><div style={{ flex: 1, minWidth: 0 }}><strong style={{ fontSize: 14 }}>{name(l.memberId)}</strong>{l.startDate <= today ? <span className="subtle-label" style={{ display: "inline", marginLeft: 8 }}>On leave now</span> : null}<p>{describe(calendar, l)}{l.note ? ` · ${l.note}` : ""}</p></div>{canRemove(l) ? <Button variant="quiet" busy={removing === l.id} disabled={Boolean(removing)} aria-label={`Remove leave for ${name(l.memberId)} from ${l.startDate}`} onClick={() => remove(l)}>Remove</Button> : null}</article>)
      : <div className="team-row"><span className="empty-icon" aria-hidden="true"><CalendarOff size={18} strokeWidth={1.5} /></span><p>No upcoming leave.{past ? ` ${past} past ${past === 1 ? "entry is" : "entries are"} kept for the record.` : ""}</p></div>}
    <Dialog open={open} onClose={() => !busy && setOpen(false)} title="Add leave">{open ? <form onSubmit={save} className="form-stack">
      {error ? <Message error>{error}</Message> : null}
      <label className="field">Person<select name="member" defaultValue={isLead ? "" : viewerMemberId ?? ""} required>{isLead ? <option value="" disabled>Choose a team member</option> : null}{choosable.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <div className="field-row"><label className="field">First day<input type="date" value={range.start} required onChange={(e) => setRange((r) => ({ start: e.target.value, end: r.end < e.target.value ? e.target.value : r.end }))} /></label><label className="field">Last day<input type="date" value={range.end} min={range.start} required onChange={(e) => setRange((r) => ({ ...r, end: e.target.value }))} /></label></div>
      {range.start === range.end ? <label className="check-field"><input type="checkbox" name="half" /><span>Half day<small>Counts half of that day&apos;s project hours.</small></span></label> : null}
      <label className="field">Note (optional)<input name="note" maxLength={120} placeholder="Family function" /></label>
      <div className="dialog-actions"><Button type="button" variant="quiet" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Save leave</Button></div>
    </form> : null}</Dialog>
  </section>;
}
