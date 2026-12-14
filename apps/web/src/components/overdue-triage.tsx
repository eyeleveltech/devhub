"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, CalendarClock } from "lucide-react";
import { shortDate } from "@/lib/model";
import type { OverdueTask, RebookMove } from "@/lib/overdue";
import { Badge, Button, Field, Message, mutate } from "./ui";

type Preview = { projectId: string; title: string; message: string; moves: RebookMove[]; forecast: { from: string | null; to: string | null } };
const initials = (name: string) => name.split(" ").map((s) => s[0]).join("").slice(0, 2).toUpperCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lateBy = (days: number) => `${plural(days, "day")} late`;

/**
 * Every overdue task in one list, grouped by owner. A Lead ticks the ones to book again, sees what would move in
 * each project, and confirms it as one change.
 */
export function OverdueTriage({ tasks, today }: { tasks: OverdueTask[]; today: string }) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [dueDate, setDueDate] = useState("");
  const [preview, setPreview] = useState<Preview[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const id = (t: OverdueTask) => `${t.projectId}:${t.taskId}`;
  const people = useMemo(() => {
    const byOwner = new Map<string, { name: string; tasks: OverdueTask[] }>();
    for (const t of tasks) {
      const key = t.ownerId ?? "none"; const group = byOwner.get(key) ?? { name: t.ownerName, tasks: [] };
      group.tasks.push(t); byOwner.set(key, group);
    }
    return [...byOwner.entries()].sort((a, b) => b[1].tasks.length - a[1].tasks.length || a[1].name.localeCompare(b[1].name));
  }, [tasks]);
  const movable = tasks.filter((t) => !t.locked);
  const selected = movable.filter((t) => chosen.has(id(t)));
  const projectCount = new Set(selected.map((t) => t.projectId)).size;

  // Any change to the choice makes an earlier preview stale.
  const update = (next: Set<string>) => { setChosen(next); setPreview(null); setError(""); setDone(""); };
  const toggle = (list: OverdueTask[], on: boolean) => { const next = new Set(chosen); list.filter((t) => !t.locked).forEach((t) => on ? next.add(id(t)) : next.delete(id(t))); update(next); };
  const groups = () => [...new Set(selected.map((t) => t.projectId))].map((projectId) => {
    const inProject = selected.filter((t) => t.projectId === projectId);
    return { projectId, version: inProject[0].projectVersion, taskIds: inProject.map((t) => t.taskId) };
  });
  async function send(confirm: boolean) {
    setBusy(true); setError("");
    try {
      const result = await mutate<{ applied: boolean; projects: Preview[] }>("/api/overdue", { groups: groups(), dueDate, confirm });
      if (confirm) {
        setDone(`Booked ${plural(selected.length, "task")} again in ${plural(result.projects.length, "project")}. Each project's history records the change.`);
        setChosen(new Set()); setPreview(null); setDueDate(""); router.refresh();
      } else setPreview(result.projects);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not book the work again"); }
    finally { setBusy(false); }
  }

  if (!tasks.length) return done ? <div className="mt-6"><Message>{done}</Message></div> : null;
  return <section className="panel mt-6 triage" aria-labelledby="overdue-title">
    <div className="panel-heading"><h2 id="overdue-title">Overdue work</h2><span className="subtle-label">{plural(tasks.length, "task")} past due · {movable.length} can be booked again</span></div>
    <p className="triage-intro">Tick the tasks to book again. Each is booked on its owner from today, and the work waiting on it moves with it. Projects with the oldest work get the earliest free hours.</p>
    {people.map(([key, person]) => {
      const free = person.tasks.filter((t) => !t.locked); const all = free.length > 0 && free.every((t) => chosen.has(id(t)));
      return <div className="triage-person" key={key}>
        <div className="triage-person-head">
          <span className="avatar" aria-hidden="true">{initials(person.name)}</span>
          <strong>{person.name}</strong>
          <Badge tone="danger">{person.tasks.length} overdue</Badge>
          {free.length > 1 ? <label className="check-field triage-all"><input type="checkbox" checked={all} onChange={(e) => toggle(free, e.target.checked)} /><span>Select all {free.length}</span></label> : null}
        </div>
        <ul className="triage-list">{person.tasks.map((t) => <li key={id(t)} className={t.locked ? "locked" : undefined}>
          <label className="triage-row">
            <input type="checkbox" disabled={Boolean(t.locked)} checked={chosen.has(id(t))} onChange={(e) => toggle([t], e.target.checked)} aria-describedby={t.locked ? `${id(t)}-why` : undefined} />
            <span className="triage-task"><span className="triage-key">{t.key}</span>{t.title}<span className="subtle-label">{t.projectTitle}</span></span>
            <span className="triage-when"><span className="late-text">{lateBy(t.daysLate)}</span><span className="subtle-label">was due {shortDate(t.dueDate)}</span></span>
          </label>
          {t.locked ? <p className="triage-why" id={`${id(t)}-why`}>{t.locked} <Link className="text-link" href={`/projects/${t.projectId}`}>Open {t.projectTitle}</Link></p> : null}
        </li>)}</ul>
      </div>;
    })}
    <div className="triage-foot">
      {error ? <Message error>{error}</Message> : null}
      {done ? <Message>{done}</Message> : null}
      <div className="triage-controls">
        <Field label="Finish by (optional)" hint="Leave empty to finish each as soon as its owner's hours allow.">
          <input type="date" min={today} value={dueDate} onChange={(e) => { setDueDate(e.target.value); setPreview(null); setError(""); setDone(""); }} />
        </Field>
        <div className="triage-actions">
          <span className="subtle-label" aria-live="polite">{selected.length ? `${plural(selected.length, "task")} in ${plural(projectCount, "project")} selected` : "Tick at least one task to preview."}</span>
          <Button busy={busy && !preview} disabled={!selected.length || Boolean(preview)} onClick={() => send(false)}>Preview changes</Button>
        </div>
      </div>
      {preview ? <div className="triage-preview" aria-live="polite">
        <h3>Nothing has changed yet. This is what booking again would do:</h3>
        {preview.map((p) => <div className="triage-project" key={p.projectId}>
          <div className="triage-project-head"><Link className="text-link" href={`/projects/${p.projectId}`}>{p.title}</Link><span className="subtle-label"><CalendarClock size={14} aria-hidden="true" /> Forecast {p.forecast.from ? shortDate(p.forecast.from) : "unscheduled"} <ArrowRight size={12} aria-label="to" /> {p.forecast.to ? shortDate(p.forecast.to) : "unscheduled"}</span></div>
          <ul className="triage-moves">{p.moves.map((m) => <li key={m.key}>
            <span className="triage-key">{m.key}</span><span className="triage-move-title">{m.title}<span className="subtle-label">{m.owner}{m.chosen ? "" : " · waits on chosen work"}</span></span>
            <span className="triage-dates">{m.from ? shortDate(m.from) : "unscheduled"} <ArrowRight size={12} aria-label="to" /> <strong>{m.to ? shortDate(m.to) : "unscheduled"}</strong></span>
          </li>)}</ul>
        </div>)}
        <div className="row mt-4">
          <Button variant="primary" busy={busy} onClick={() => send(true)}>Book {plural(selected.length, "task")} again</Button>
          <Button variant="quiet" disabled={busy} onClick={() => setPreview(null)}>Change selection</Button>
        </div>
      </div> : null}
    </div>
  </section>;
}
