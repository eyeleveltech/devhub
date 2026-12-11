"use client";

import { useState, type FormEvent } from "react";
import { shortDate, today, type Member, type Project, type Task } from "@/lib/model";
import { Button, Message } from "./ui";

type Save = (body: Record<string, unknown>) => Promise<void>;
function People({ members, owner, helpers, onOwner, onHelpers, needsHours = false }: { members: Member[]; owner: string; helpers: string[]; onOwner: (id: string) => void; onHelpers: (ids: string[]) => void; needsHours?: boolean }) {
  return <><label className="field">Primary owner<select value={owner} required onChange={(e) => { onOwner(e.target.value); onHelpers(helpers.filter((id) => id !== e.target.value)); }}><option value="">Choose a person</option>{members.map((m) => <option key={m.id} value={m.id} disabled={needsHours && m.hoursPerWeek <= 0 && m.id !== owner}>{m.name}{needsHours ? ` · ${m.hoursPerWeek > 0 ? `${m.hoursPerWeek} h a week` : "no weekly hours"}` : ""}</option>)}</select></label><fieldset className="stack-sm"><legend>Helpers · optional</legend>{members.filter((m) => m.id !== owner).map((m) => <label className="check-field" key={m.id}><input type="checkbox" checked={helpers.includes(m.id)} onChange={(e) => onHelpers(e.target.checked ? [...helpers, m.id] : helpers.filter((id) => id !== m.id))} /><span>{m.name}</span></label>)}</fieldset></>;
}
export function TrackingSettings({ project, members, onSave }: { project: Project; members: Member[]; onSave: Save }) {
  const [mode, setMode] = useState(project.trackingMode ?? "scheduled");
  const [owner, setOwner] = useState(project.primaryOwnerId ?? ""); const [helpers, setHelpers] = useState(project.helperIds ?? []);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); setError(""); try { await onSave({ action: "setTracking", trackingMode: mode, primaryOwnerId: owner || null, helperIds: helpers }); } catch (e) { setError(e instanceof Error ? e.message : "Could not save tracking mode"); } finally { setBusy(false); } }
  return <section className="panel panel-pad stack"><h2>How this team works</h2><form className="form-stack" onSubmit={submit}>{error ? <Message error>{error}</Message> : null}<label className="field">Tracking mode<select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="scheduled">Schedule with weekly capacity</option><option value="flexible">Flexible · owner and occasional helpers</option></select></label>{mode === "flexible" ? <><p className="subtle-label">Approve the work without weekly hours or a calculated finish date. Task dependencies, evidence and review still apply.</p><People members={members} owner={owner} helpers={helpers} onOwner={setOwner} onHelpers={setHelpers} /></> : <p className="subtle-label">A start date and available weekly capacity are required before approval.</p>}<Button type="submit" busy={busy}>Save working method</Button></form></section>;
}
export function TaskResponsibilities({ project, task, members, onSave }: { project: Project; task: Task; members: Member[]; onSave: Save }) {
  const [owner, setOwner] = useState(task.ownerId ?? project.primaryOwnerId ?? ""); const [helpers, setHelpers] = useState((task.helperIds ?? project.helperIds ?? []).filter((id) => id !== owner));
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  // On an approved scheduled plan the owner's weekly hours are booked, so a new owner moves the task's dates.
  const booked = project.status === "active" && project.trackingMode !== "flexible";
  const reassigning = booked && Boolean(owner) && owner !== task.ownerId;
  return <form className="form-stack" style={{ marginTop: 24 }} onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await onSave({ action: "assignTask", version: project.version, taskId: task.id, ownerId: owner, helperIds: helpers }); } catch (error) { setError(error instanceof Error ? error.message : "Could not update responsibility"); } finally { setBusy(false); } }}><h3>Task responsibility</h3>{error ? <Message error>{error}</Message> : null}<People members={members} owner={owner} helpers={helpers} onOwner={setOwner} onHelpers={setHelpers} needsHours={booked} />{booked ? <p className="subtle-label" aria-live="polite">{reassigning ? `${task.key} will be booked again on ${members.find((m) => m.id === owner)?.name}'s hours, and the work waiting on it moves with it. Earlier work keeps its dates.` : "A new owner gets this task booked on their weekly hours, with new dates for it and the work waiting on it."}</p> : null}<Button type="submit" busy={busy}>{reassigning ? "Reassign and update dates" : "Save owner and helpers"}</Button></form>;
}
/** A Lead moves a task's due date on an approved, scheduled plan. Dev Hub books it again so the date fits the owner's hours. */
export function TaskDueDate({ project, task, members, onSave }: { project: Project; task: Task; members: Member[]; onSave: Save }) {
  const [date, setDate] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const owner = members.find((m) => m.id === task.ownerId)?.name ?? "its owner";
  const late = Boolean(task.dueDate && task.dueDate < today());
  const explain = date
    ? `${task.key} will be booked again on ${owner}'s hours from today, to finish by ${shortDate(date)}. Work waiting on it moves with it.`
    : `Leave the date empty to book ${task.key} again from today, finishing as soon as ${owner}'s hours allow. Work waiting on it moves with it.`;
  return <form className="form-stack" style={{ marginTop: 24 }} onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await onSave({ action: "setTaskDue", version: project.version, taskId: task.id, dueDate: date }); setDate(""); } catch (error) { setError(error instanceof Error ? error.message : "Could not change the due date"); } finally { setBusy(false); } }}><h3>Due date</h3>{error ? <Message error>{error}</Message> : null}<p className="subtle-label">{task.dueDate ? <>Due {shortDate(task.dueDate)}{late ? <> · <span className="late-text">overdue</span></> : null}</> : "Not scheduled"}</p><label className="field">New due date · optional<input type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label><p className="subtle-label" aria-live="polite">{explain}</p><Button type="submit" busy={busy}>{date ? "Set due date" : "Book again from today"}</Button></form>;
}
