"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bug as BugIcon, Plus } from "lucide-react";
import { ACTIVE_STATES, bugStateNames, compareBugs, environmentNames, isClosed, severities, severityNames, type BugState, type Severity } from "@/lib/bug-labels";
import type { Bug } from "@/lib/bugs";
import { shortDate } from "@/lib/model";
import { BugForm, type BugFields, type BugPerson, type BugProject } from "./bug-form";
import { Badge, Button, Dialog, mutate } from "./ui";

export const severityTone: Record<Severity, string> = { critical: "danger", high: "warning", medium: "info", low: "neutral" };
export const stateTone: Record<BugState, string> = { open: "neutral", in_progress: "info", fixed: "warning", verified: "success", wont_fix: "stale" };
const VIEWS = { active: "Not closed", open: "Open", in_progress: "In progress", fixed: "Fixed, to check", closed: "Closed", all: "All bugs" } as const;
type View = keyof typeof VIEWS;

/** Every bug on the projects you can open, most urgent first. */
export function BugList({ bugs, projects, members, isLead, viewerMemberId, initial }: {
  bugs: Bug[]; projects: BugProject[]; members: BugPerson[]; isLead: boolean; viewerMemberId: string | null;
  initial: { project?: string; view?: string; person?: string; report?: boolean };
}) {
  const router = useRouter();
  const [project, setProject] = useState(initial.project && projects.some((p) => p.id === initial.project) ? initial.project : "");
  const [view, setView] = useState<View>(initial.view && initial.view in VIEWS ? initial.view as View : "active");
  const [person, setPerson] = useState(initial.person ?? ""); const [severity, setSeverity] = useState("");
  const [open, setOpen] = useState(Boolean(initial.report) && projects.length > 0); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const name = (id: string | null) => id ? members.find((m) => m.id === id)?.name ?? "Former team member" : "Unassigned";
  const title = (id: string) => projects.find((p) => p.id === id)?.title ?? "Project";
  const scoped = bugs.filter((b) => !project || b.projectId === project);
  const shown = useMemo(() => scoped.filter((b) =>
    (view === "all" || (view === "active" ? ACTIVE_STATES.includes(b.status) : view === "closed" ? isClosed(b.status) : b.status === view)) &&
    (!severity || b.severity === severity) &&
    (!person || (person === "me" ? b.assigneeId === viewerMemberId : person === "none" ? !b.assigneeId : b.assigneeId === person))
  ).sort(compareBugs), [scoped, view, severity, person, viewerMemberId]);
  const active = scoped.filter((b) => ACTIVE_STATES.includes(b.status));
  const urgent = active.filter((b) => b.severity === "critical" || b.severity === "high");
  const toCheck = scoped.filter((b) => b.status === "fixed");

  async function report(fields: BugFields) {
    setBusy(true); setError("");
    try { const { bug } = await mutate<{ bug: Bug }>("/api/bugs", fields); setOpen(false); router.push(`/bugs/${bug.id}`); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not report the bug"); } finally { setBusy(false); }
  }

  return <>
    <div className="page-header"><div><p className="eyebrow">Quality</p><h1>Bugs</h1><p>Report what is broken with clear steps, fix it, and have a Lead check the fix before it is closed.</p></div>
      <Button variant="primary" onClick={() => { setError(""); setOpen(true); }} disabled={!projects.length} title={projects.length ? undefined : "No projects are shared with you yet"}><Plus size={16} />Report bug</Button></div>
    <div className="metrics-strip">
      <div><div className="metric-label">Not closed</div><div className="metric-value">{active.length}</div><div className="metric-context">{active.filter((b) => !b.assigneeId).length} unassigned</div></div>
      <div><div className="metric-label">Critical or high</div><div className="metric-value">{urgent.length}</div><div className="metric-context">{urgent.length ? <span className="late-text">{urgent.filter((b) => b.severity === "critical").length} critical</span> : "Nothing urgent"}</div></div>
      <div><div className="metric-label">Fixed, waiting for a check</div><div className="metric-value">{toCheck.length}</div><div className="metric-context">{isLead ? "Verify or reopen" : "A Lead verifies each fix"}</div></div>
    </div>
    <div className="filter-row">
      <label className="field">Project<select value={project} onChange={(e) => setProject(e.target.value)}><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      <label className="field">Show<select value={view} onChange={(e) => setView(e.target.value as View)}>{Object.entries(VIEWS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="field">Severity<select value={severity} onChange={(e) => setSeverity(e.target.value)}><option value="">Any</option>{severities.map((s) => <option key={s} value={s}>{severityNames[s]}</option>)}</select></label>
      <label className="field">Assigned to<select value={person} onChange={(e) => setPerson(e.target.value)}><option value="">Anyone</option>{viewerMemberId ? <option value="me">Me</option> : null}<option value="none">Unassigned</option>{members.filter((m) => m.id !== viewerMemberId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
    </div>
    {shown.length ? <div className="panel">{shown.map((b) => <Link key={b.id} href={`/bugs/${b.id}`} className={`bug-row${isClosed(b.status) ? " closed" : ""}`}>
      <span className="bug-key mono">{b.key}</span>
      <span className="bug-main"><strong>{b.title}</strong><span className="subtle-label">{title(b.projectId)} · {environmentNames[b.environment]} · reported {shortDate(b.createdAt)} by {b.reportedBy}</span></span>
      <span className="bug-meta"><Badge tone={severityTone[b.severity]}>{severityNames[b.severity]}</Badge><Badge tone={stateTone[b.status]}>{bugStateNames[b.status]}</Badge></span>
      <span className="bug-owner subtle-label">{name(b.assigneeId)}</span>
    </Link>)}</div>
      : <div className="panel empty"><div className="empty-icon"><BugIcon size={25} strokeWidth={1.5} /></div><h2>{bugs.length ? "No bugs match these filters." : "No bugs reported yet."}</h2><p>{bugs.length ? "Change the filters above to see more." : "When something is broken, report it here with the steps to reproduce it, so whoever fixes it can see the problem straight away."}</p></div>}
    <Dialog open={open} onClose={() => !busy && setOpen(false)} title="Report a bug">{open ? <BugForm projects={projects} members={members} isLead={isLead} viewerMemberId={viewerMemberId} initialProjectId={project || undefined} busy={busy} error={error} onSubmit={report} onCancel={() => setOpen(false)} /> : null}</Dialog>
  </>;
}
