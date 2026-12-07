"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, TriangleAlert } from "lucide-react";
import { bugStateNames, environmentNames, isClosed, severityNames, type BugState } from "@/lib/bug-labels";
import type { Bug } from "@/lib/bugs";
import { platformNames } from "@/lib/model";
import { BugForm, type BugFields, type BugPerson, type BugProject } from "./bug-form";
import { severityTone, stateTone } from "./bug-list";
import { Badge, Button, Dialog, Message, mutate } from "./ui";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
type Step = { status: BugState; title: string; label: string; help: string; required: boolean; button: string; variant?: "primary" | "danger" | "secondary" };

/** One bug: what is wrong, how to see it, who is on it, and the actions this viewer may take. */
export function BugDetail({ bug, project, members, isLead, viewerMemberId }: { bug: Bug; project: BugProject; members: BugPerson[]; isLead: boolean; viewerMemberId: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [editing, setEditing] = useState(false); const [step, setStep] = useState<Step | null>(null); const [formError, setFormError] = useState("");
  const name = (id: string | null) => id ? members.find((m) => m.id === id)?.name ?? "Former team member" : "Unassigned";
  const mine = Boolean(viewerMemberId) && bug.assigneeId === viewerMemberId;
  const reporter = Boolean(viewerMemberId) && bug.reportedByMemberId === viewerMemberId;
  const closed = isClosed(bug.status);
  const task = project.tasks.find((t) => t.id === bug.taskId);

  async function send(body: Record<string, unknown>, inDialog = false) {
    setBusy(true); setError(""); setFormError("");
    try { await mutate(`/api/bugs/${bug.id}`, { ...body, version: bug.version }, "PATCH"); setEditing(false); setStep(null); router.refresh(); }
    catch (e) { const message = e instanceof Error ? e.message : "Could not update the bug"; if (inDialog) setFormError(message); else setError(message); }
    finally { setBusy(false); }
  }
  const status = (s: BugState) => send({ action: "status", status: s });
  function confirmStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!step) return;
    void send({ action: "status", status: step.status, note: String(new FormData(event.currentTarget).get("note") ?? "").trim() }, true);
  }
  const fixStep: Step = { status: "fixed", title: "Mark as fixed", label: "What did you change? (optional)", help: "A Lead checks the fix next. Mention the PR or commit if there is one.", required: false, button: "Mark fixed", variant: "primary" };
  const reopenStep: Step = { status: "open", title: "Reopen this bug", label: "What is still wrong?", help: "The assignee sees this note.", required: true, button: "Reopen" };
  const closeStep: Step = { status: "wont_fix", title: "Close without a fix", label: "Reason", help: "For example: duplicate of BUG-12, works as intended, or cannot reproduce.", required: true, button: "Close bug", variant: "danger" };

  const actions: ReactNode[] = [];
  if (!closed) {
    if (bug.status === "open" && (mine || isLead || (!bug.assigneeId && viewerMemberId))) actions.push(<Button key="start" variant={mine || !bug.assigneeId ? "primary" : "secondary"} busy={busy} onClick={() => status("in_progress")}>{!bug.assigneeId && !isLead ? "Take it and start" : "Start fixing"}</Button>);
    if ((bug.status === "open" || bug.status === "in_progress") && (mine || isLead)) actions.push(<Button key="fix" variant={bug.status === "in_progress" ? "primary" : "secondary"} disabled={busy} onClick={() => { setFormError(""); setStep(fixStep); }}>Mark fixed</Button>);
    if (bug.status === "in_progress" && (mine || isLead)) actions.push(<Button key="back" variant="quiet" busy={busy} onClick={() => status("open")}>Move back to open</Button>);
    if (bug.status === "fixed" && isLead) actions.push(<Button key="verify" variant="primary" busy={busy} onClick={() => status("verified")}>Verify fix</Button>, <Button key="reopen" disabled={busy} onClick={() => { setFormError(""); setStep(reopenStep); }}>Reopen</Button>);
    if (bug.status === "fixed" && mine && !isLead) actions.push(<Button key="undo" busy={busy} onClick={() => status("in_progress")}>Not fixed yet</Button>);
    if (isLead) actions.push(<Button key="close" variant="quiet" disabled={busy} onClick={() => { setFormError(""); setStep(closeStep); }}>Close without a fix</Button>);
  } else if (isLead) actions.push(<Button key="reopen" disabled={busy} onClick={() => { setFormError(""); setStep(reopenStep); }}>Reopen</Button>);

  return <>
    <nav aria-label="Breadcrumb" className="back-link"><Link href="/bugs">Bugs</Link><span aria-hidden="true">/</span><span aria-current="page">{bug.key}</span></nav>
    <div className="page-header"><div><p className="page-context"><span className="task-key">{bug.key}</span> · <Link className="text-link" href={`/projects/${project.id}`}>{project.title}</Link></p><h1>{bug.title}</h1><div className="row" style={{ marginTop: 14 }}><Badge tone={severityTone[bug.severity]}>{severityNames[bug.severity]}</Badge><Badge tone={stateTone[bug.status]}>{bugStateNames[bug.status]}</Badge></div></div>
      {(isLead || mine || reporter) && (!closed || isLead) ? <Button onClick={() => { setFormError(""); setEditing(true); }}>Edit details</Button> : null}</div>
    {error ? <div style={{ marginBottom: 20 }}><Message error>{error}</Message></div> : null}
    {bug.reviewNotes && !closed && bug.status !== "fixed" ? <div className="notice"><TriangleAlert size={18} aria-hidden="true" /><div><strong>Reopened: still to fix</strong>{bug.reviewNotes}</div></div> : null}
    <div className="workspace-grid">
      <div className="stack">
        <section className="panel panel-pad bug-section"><h2>Steps to reproduce</h2><p className="body-copy">{bug.steps}</p>
          {bug.expected || bug.actual ? <div className="detail-grid"><div><h3>Expected</h3><p className="body-copy">{bug.expected || "Not given"}</p></div><div><h3>What happens instead</h3><p className="body-copy">{bug.actual || "Not given"}</p></div></div> : null}
          {bug.pageUrl || bug.screenshotUrl ? <div className="row">{bug.pageUrl ? <a className="button button-small" href={bug.pageUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />Open the page</a> : null}{bug.screenshotUrl ? <a className="button button-small" href={bug.screenshotUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />Screenshot or video</a> : null}</div> : null}
        </section>
        {bug.fixNotes || (closed && bug.reviewNotes) ? <section className="panel panel-pad bug-section">{bug.fixNotes ? <><h2>Fix notes</h2><p className="body-copy">{bug.fixNotes}</p></> : null}{closed && bug.reviewNotes ? <><h2>{bug.status === "wont_fix" ? "Why it was closed" : "Lead's note"}</h2><p className="body-copy">{bug.reviewNotes}</p></> : null}</section> : null}
        <section className="panel panel-pad"><h2 style={{ marginBottom: 8 }}>History</h2>{[...bug.history].reverse().map((h, i) => <div className="activity-row" key={`${h.at}-${i}`}><span className="activity-marker" aria-hidden="true" /><div>{h.message}<time dateTime={h.at}>{when(h.at)} · {h.by}</time></div></div>)}</section>
      </div>
      <aside className="stack">
        <section className="panel panel-pad stack">
          <h2>{closed ? "Closed" : "Next step"}</h2>
          {actions.length ? <div className="bug-actions">{actions}</div> : <p className="subtle-label">{closed ? "A Lead can reopen this bug if it comes back." : bug.status === "fixed" ? "Waiting for a Lead to check the fix." : "Only the assignee or a Lead changes this bug."}</p>}
          <AssignControl bug={bug} members={members} isLead={isLead} viewerMemberId={viewerMemberId} busy={busy} onAssign={(assigneeId) => send({ action: "assign", assigneeId })} name={name} />
        </section>
        <section className="panel panel-pad"><div className="project-facts">
          <div className="fact"><span>Where</span><strong>{environmentNames[bug.environment]}</strong></div>
          <div className="fact"><span>Platform</span><strong>{bug.platform ? platformNames[bug.platform] : "Not specific"}</strong></div>
          <div className="fact"><span>Related task</span><strong>{task ? <Link className="text-link" href={`/projects/${project.id}?task=${task.id}`}>{task.key} {task.title}</Link> : "None"}</strong></div>
          <div className="fact"><span>Reported</span><strong>{when(bug.createdAt)} by {bug.reportedBy}</strong></div>
          {bug.fixedAt ? <div className="fact"><span>Fixed</span><strong>{when(bug.fixedAt)}</strong></div> : null}
          {bug.closedAt ? <div className="fact"><span>Closed</span><strong>{when(bug.closedAt)}</strong></div> : null}
        </div></section>
      </aside>
    </div>
    <Dialog open={editing} onClose={() => !busy && setEditing(false)} title={`Edit ${bug.key}`}>{editing ? <BugForm projects={[project]} members={members} isLead={isLead} viewerMemberId={viewerMemberId} bug={bug} busy={busy} error={formError} onSubmit={(changes: BugFields) => send({ action: "edit", changes }, true)} onCancel={() => setEditing(false)} /> : null}</Dialog>
    <Dialog open={Boolean(step)} onClose={() => !busy && setStep(null)} title={step?.title ?? ""}>{step ? <form onSubmit={confirmStep} className="form-stack">
      {formError ? <Message error>{formError}</Message> : null}
      <label className="field">{step.label}<textarea name="note" rows={3} maxLength={2000} required={step.required} autoFocus /><small>{step.help}</small></label>
      <div className="dialog-actions"><Button type="button" variant="quiet" onClick={() => setStep(null)} disabled={busy}>Cancel</Button><Button type="submit" variant={step.variant ?? "secondary"} busy={busy}>{step.button}</Button></div>
    </form> : null}</Dialog>
  </>;
}

function AssignControl({ bug, members, isLead, viewerMemberId, busy, onAssign, name }: { bug: Bug; members: BugPerson[]; isLead: boolean; viewerMemberId: string | null; busy: boolean; onAssign: (id: string | null) => void; name: (id: string | null) => string }) {
  if (isClosed(bug.status)) return <p className="subtle-label">Assigned to {name(bug.assigneeId)}</p>;
  if (isLead) return <label className="field">Assigned to<select value={bug.assigneeId ?? ""} disabled={busy} onChange={(e) => onAssign(e.target.value || null)}><option value="">Unassigned</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>;
  return <div className="stack-sm"><p className="subtle-label">Assigned to {name(bug.assigneeId)}</p>
    {!bug.assigneeId && viewerMemberId ? <Button variant="quiet" className="button-small" disabled={busy} onClick={() => onAssign(viewerMemberId)}>Assign to me</Button> : null}
    {bug.assigneeId === viewerMemberId ? <Button variant="quiet" className="button-small" disabled={busy} onClick={() => onAssign(null)}>Give it back</Button> : null}
  </div>;
}
