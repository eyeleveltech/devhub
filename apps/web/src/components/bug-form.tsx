"use client";

import { useState, type FormEvent } from "react";
import { environmentNames, environments, severities, severityHelp, severityNames } from "@/lib/bug-labels";
import type { Bug } from "@/lib/bugs";
import { platformNames, type Platform } from "@/lib/model";
import { Button, Message, Field } from "./ui";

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
    <Field label="Project"><select value={projectId} onChange={(e) => setProjectId(e.target.value)} required disabled={Boolean(bug)}>{!projectId ? <option value="" disabled>Choose a project</option> : null}{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></Field>
    <Field label="What is wrong?"><input name="title" defaultValue={bug?.title} required minLength={3} maxLength={160} placeholder="Contact form does not send on iPhone" /></Field>
    <div className="field-row items-start">
      <Field label="Severity" hint={severityHelp[severity as keyof typeof severityHelp]}><select name="severity" value={severity} onChange={(e) => setSeverity(e.target.value)}>{severities.map((s) => <option key={s} value={s}>{severityNames[s]}</option>)}</select></Field>
      <Field label="Where it happens"><select name="environment" defaultValue={bug?.environment ?? "production"}>{environments.map((e) => <option key={e} value={e}>{environmentNames[e]}</option>)}</select></Field>
    </div>
    <div className="field-row">
      <Field label="Platform"><select name="platform" defaultValue={bug?.platform ?? ""} key={`platform-${projectId}`}><option value="">Not specific</option>{(project?.platforms ?? []).map((p) => <option key={p} value={p}>{platformNames[p]}</option>)}</select></Field>
      <Field label="Related task (optional)"><select name="taskId" defaultValue={bug?.taskId ?? ""} key={`task-${projectId}`}><option value="">None</option>{(project?.tasks ?? []).map((t) => <option key={t.id} value={t.id}>{t.key} · {t.title}</option>)}</select></Field>
    </div>
    <Field label="Steps to reproduce"><textarea name="steps" rows={4} required minLength={5} maxLength={4000} defaultValue={bug?.steps} placeholder={"1. Open the Contact page on an iPhone\n2. Fill in every field\n3. Press Send"} /></Field>
    <div className="field-row">
      <Field label="Expected"><textarea name="expected" rows={2} maxLength={1000} defaultValue={bug?.expected} placeholder="A thank-you message" /></Field>
      <Field label="What happens instead"><textarea name="actual" rows={2} maxLength={1000} defaultValue={bug?.actual} placeholder="The button spins and nothing is sent" /></Field>
    </div>
    <div className="field-row items-start">
      <Field label="Page link (optional)"><input name="pageUrl" type="url" maxLength={400} defaultValue={bug?.pageUrl} placeholder="https://client-site.com/contact" /></Field>
      <Field label="Screenshot or video link (optional)" hint="Share link to an image or screen recording. Files are not uploaded to Dev Hub."><input name="screenshotUrl" type="url" maxLength={400} defaultValue={bug?.screenshotUrl} placeholder="https://drive.google.com/…" /></Field>
    </div>
    {!bug ? <Field label="Assign to"><select name="assigneeId" defaultValue=""><option value="">{isLead ? "Unassigned, decide later" : "Unassigned, a Lead decides"}</option>{people.map((m) => <option key={m.id} value={m.id}>{m.id === viewerMemberId ? `Me (${m.name})` : m.name}</option>)}</select></Field> : null}
    <div className="dialog-actions"><Button type="button" variant="quiet" onClick={onCancel} disabled={busy}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={!projectId}>{bug ? "Save changes" : "Report bug"}</Button></div>
  </form>;
}
