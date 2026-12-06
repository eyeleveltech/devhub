"use client";

import { useState, type FormEvent } from "react";
import { environmentNames, environments, severities, severityHelp, severityNames } from "@/lib/bug-labels";
import type { Bug } from "@/lib/bugs";
import { platformNames, type Platform } from "@/lib/model";
import { Button, Message } from "./ui";

export type BugProject = { id: string; title: string; platforms: Platform[]; tasks: { id: string; key: string; title: string }[] };
export type BugPerson = { id: string; name: string };
export type BugFields = Record<string, unknown>;

/** Report a new bug, or edit one. Screenshots are links: paste a Google Drive, Loom or similar share link. */
export function BugForm({ projects, members, isLead, viewerMemberId, bug, initialProjectId, busy, error, onSubmit, onCancel }: {
  projects: BugProject[]; members: BugPerson[]; isLead: boolean; viewerMemberId: string | null; bug?: Bug; initialProjectId?: string;
  busy: boolean; error: string; onSubmit: (fields: BugFields) => void; onCancel: () => void;
}) {
  const [projectId, setProjectId] = useState(bug?.projectId ?? initialProjectId ?? (projects.length === 1 ? projects[0].id : ""));
  const [severity, setSeverity] = useState<string>(bug?.severity ?? "medium");
  const project = projects.find((p) => p.id === projectId);
  const people = isLead ? members : members.filter((m) => m.id === viewerMemberId);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget); const value = (k: string) => String(f.get(k) ?? "").trim();
    const fields: BugFields = { title: value("title"), severity: value("severity"), environment: value("environment"), platform: value("platform") || null, steps: value("steps"), expected: value("expected"), actual: value("actual"), pageUrl: value("pageUrl"), screenshotUrl: value("screenshotUrl"), taskId: value("taskId") || null };
    if (!bug) { fields.projectId = projectId; fields.assigneeId = value("assigneeId") || null; }
    onSubmit(fields);
  }
  return <form onSubmit={submit} className="form-stack">
    {error ? <Message error>{error}</Message> : null}
    <label className="field">Project<select value={projectId} onChange={(e) => setProjectId(e.target.value)} required disabled={Boolean(bug)}>{!projectId ? <option value="" disabled>Choose a project</option> : null}{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
    <label className="field">What is wrong?<input name="title" defaultValue={bug?.title} required minLength={3} maxLength={160} placeholder="Contact form does not send on iPhone" /></label>
    <div className="field-row" style={{ alignItems: "start" }}>
      <label className="field">Severity<select name="severity" value={severity} onChange={(e) => setSeverity(e.target.value)}>{severities.map((s) => <option key={s} value={s}>{severityNames[s]}</option>)}</select><small>{severityHelp[severity as keyof typeof severityHelp]}</small></label>
      <label className="field">Where it happens<select name="environment" defaultValue={bug?.environment ?? "production"}>{environments.map((e) => <option key={e} value={e}>{environmentNames[e]}</option>)}</select></label>
    </div>
    <div className="field-row">
      <label className="field">Platform<select name="platform" defaultValue={bug?.platform ?? ""} key={`platform-${projectId}`}><option value="">Not specific</option>{(project?.platforms ?? []).map((p) => <option key={p} value={p}>{platformNames[p]}</option>)}</select></label>
      <label className="field">Related task (optional)<select name="taskId" defaultValue={bug?.taskId ?? ""} key={`task-${projectId}`}><option value="">None</option>{(project?.tasks ?? []).map((t) => <option key={t.id} value={t.id}>{t.key} · {t.title}</option>)}</select></label>
    </div>
    <label className="field">Steps to reproduce<textarea name="steps" rows={4} required minLength={5} maxLength={4000} defaultValue={bug?.steps} placeholder={"1. Open the Contact page on an iPhone\n2. Fill in every field\n3. Press Send"} /></label>
    <div className="field-row">
      <label className="field">Expected<textarea name="expected" rows={2} maxLength={1000} defaultValue={bug?.expected} placeholder="A thank-you message" /></label>
      <label className="field">What happens instead<textarea name="actual" rows={2} maxLength={1000} defaultValue={bug?.actual} placeholder="The button spins and nothing is sent" /></label>
    </div>
    <div className="field-row" style={{ alignItems: "start" }}>
      <label className="field">Page link (optional)<input name="pageUrl" type="url" maxLength={400} defaultValue={bug?.pageUrl} placeholder="https://client-site.com/contact" /></label>
      <label className="field">Screenshot or video link (optional)<input name="screenshotUrl" type="url" maxLength={400} defaultValue={bug?.screenshotUrl} placeholder="https://drive.google.com/…" /><small>Share link to an image or screen recording. Files are not uploaded to Dev Hub.</small></label>
    </div>
    {!bug ? <label className="field">Assign to<select name="assigneeId" defaultValue=""><option value="">{isLead ? "Unassigned, decide later" : "Unassigned, a Lead decides"}</option>{people.map((m) => <option key={m.id} value={m.id}>{m.id === viewerMemberId ? `Me (${m.name})` : m.name}</option>)}</select></label> : null}
    <div className="dialog-actions"><Button type="button" variant="quiet" onClick={onCancel} disabled={busy}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={!projectId}>{bug ? "Save changes" : "Report bug"}</Button></div>
  </form>;
}
