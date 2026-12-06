"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Bot, Lightbulb, Plus } from "lucide-react";
import { allDeliverables, allTasks, skills, type Project } from "@/lib/model";
import type { TaskSuggestion } from "@/lib/task-suggestions";
import { Badge, Button, Dialog, Message, mutate } from "./ui";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const skillNames: Record<string, string> = { lead: "Lead", design: "Design", frontend: "Frontend", backend: "Backend", qa: "QA", any: "Anyone" };
const num = (value: FormDataEntryValue | null) => { const n = Number(value); return value === null || value === "" || !Number.isFinite(n) ? null : n; };

/** Work the plan does not cover, suggested by the team or their agents. A Lead adds it to the plan or dismisses it. */
export function SuggestionsPanel({ project, suggestions, canManage, onProject }: { project: Project; suggestions: TaskSuggestion[]; canManage: boolean; onProject: (project: Project) => void }) {
  const router = useRouter();
  const [suggesting, setSuggesting] = useState(false);
  const [accepting, setAccepting] = useState<TaskSuggestion | null>(null);
  const [dismissing, setDismissing] = useState<TaskSuggestion | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const deliverables = allDeliverables(project.plan); const tasks = allTasks(project.plan);
  const pending = suggestions.filter((s) => s.status === "pending"); const decided = suggestions.filter((s) => s.status !== "pending");

  async function run(work: () => Promise<string>, close: () => void) {
    setBusy(true); setError("");
    try { setNotice(await work()); close(); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "The change could not be saved"); } finally { setBusy(false); }
  }
  function suggest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget);
    void run(async () => {
      const result = await mutate<{ suggestion: TaskSuggestion }>(`/api/projects/${project.id}/suggestions`, { title: f.get("title"), why: f.get("why"), deliverableId: f.get("deliverableId") || null, relatedTaskId: null, skill: f.get("skill") || null, lowHours: num(f.get("lowHours")), highHours: num(f.get("highHours")) });
      return `${result.suggestion.key} sent to the Lead.`;
    }, () => setSuggesting(false));
  }
  function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!accepting) return; const f = new FormData(event.currentTarget); const target = accepting;
    void run(async () => {
      const result = await mutate<{ suggestion: TaskSuggestion; project: Project }>(`/api/projects/${project.id}/suggestions/${target.id}`, { decision: "accept", version: project.version, deliverableId: f.get("deliverableId"), title: f.get("title"), description: f.get("description"), skill: f.get("skill"), lowHours: num(f.get("lowHours")), highHours: num(f.get("highHours")) });
      onProject(result.project); return `${target.key}: ${result.suggestion.decisionNote}.`;
    }, () => setAccepting(null));
  }
  function dismiss(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!dismissing) return; const target = dismissing; const note = String(new FormData(event.currentTarget).get("note") ?? "");
    void run(async () => { await mutate(`/api/projects/${project.id}/suggestions/${target.id}`, { decision: "dismiss", note }); return `${target.key} was not added.`; }, () => setDismissing(null));
  }
  const open = (setter: () => void) => { setError(""); setNotice(""); setter(); };

  const row = (s: TaskSuggestion) => {
    const deliverable = deliverables.find((d) => d.id === s.deliverableId); const related = tasks.find((t) => t.id === s.relatedTaskId);
    const details = [deliverable ? `For ${deliverable.title}` : null, related ? `Found while working on ${related.key}` : null, s.skill ? skillNames[s.skill] : null, s.lowHours !== null && s.highHours !== null ? `${s.lowHours}–${s.highHours}h` : null].filter(Boolean).join(" · ");
    return <article className="review-row suggestion-row" key={s.id}>
      <Lightbulb size={18} className="muted" aria-hidden="true" />
      <div>
        <h3><span className="task-key">{s.key}</span> {s.title}</h3>
        <p className="body-copy suggestion-why">{s.why}</p>
        {details ? <p>{details}</p> : null}
        <p>Suggested by {s.suggestedBy}{s.via ? <span className="agent-tag" title={`Made by an agent using the key "${s.via}"`}><Bot size={11} aria-hidden="true" />Agent</span> : null} · {when(s.createdAt)}</p>
        {s.status !== "pending" ? <p>{s.status === "accepted" ? <Badge tone="success">Accepted</Badge> : <Badge tone="stale">Not added</Badge>} {s.decisionNote}{s.decidedBy ? ` · ${s.decidedBy}` : ""}</p> : null}
      </div>
      {canManage && s.status === "pending" ? <div className="suggestion-actions">
        <Button variant="primary" className="button-small" disabled={busy} onClick={() => open(() => setAccepting(s))}><Plus size={14} />Add to plan</Button>
        <Button variant="quiet" className="button-small" disabled={busy} onClick={() => open(() => setDismissing(s))}>Dismiss</Button>
      </div> : null}
    </article>;
  };

  return <div className="stack">
    <section className="panel">
      <div className="panel-heading suggestion-panel-heading"><div><h2>Task suggestions</h2><p className="subtle-label" style={{ marginTop: 4 }}>Work the plan does not cover, found by the team or their agents. {canManage ? "Adding one changes the plan the same way a plan revision does." : "The Lead decides whether each one becomes a task."}</p></div>
        <Button className="button-small" onClick={() => open(() => setSuggesting(true))}><Plus size={14} />Suggest a task</Button></div>
      {notice ? <div style={{ padding: "16px 24px 0" }}><Message>{notice}</Message></div> : null}
      {error && !suggesting && !accepting && !dismissing ? <div style={{ padding: "16px 24px 0" }}><Message error>{error}</Message></div> : null}
      {pending.length ? pending.map(row) : <div className="key-empty" style={{ margin: 24 }}><Lightbulb size={20} aria-hidden="true" /><p>Nothing waiting. When someone finds work the plan misses, they or their agent suggest it here{canManage ? ", and you decide whether it becomes a task" : ""}.</p></div>}
    </section>
    {decided.length ? <section className="panel"><div className="panel-heading"><h2>Decided</h2><Badge>{decided.length}</Badge></div>{decided.slice(0, 20).map(row)}</section> : null}

    <Dialog open={suggesting} onClose={() => !busy && setSuggesting(false)} title="Suggest a task">
      <form className="form-stack" onSubmit={suggest}>
        {error ? <Message error>{error}</Message> : null}
        <label className="field">Title<input name="title" required minLength={3} maxLength={160} placeholder="Add rate limiting to the contact form" autoFocus /></label>
        <label className="field">What and why<textarea name="why" required minLength={10} maxLength={1800} rows={5} placeholder="What the work is, where you found it, and what happens if it is not done." /></label>
        <label className="field">Deliverable<select name="deliverableId" defaultValue=""><option value="">Not sure</option>{deliverables.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
        <div className="field-row"><label className="field">Skill<select name="skill" defaultValue=""><option value="">Not sure</option>{skills.map((s) => <option key={s} value={s}>{skillNames[s]}</option>)}</select></label>
          <div className="field-row"><label className="field">Low hours<input name="lowHours" type="number" min={0.5} max={160} step={0.5} /></label><label className="field">High hours<input name="highHours" type="number" min={0.5} max={240} step={0.5} /></label></div></div>
        <div className="dialog-actions"><Button type="button" variant="quiet" disabled={busy} onClick={() => setSuggesting(false)}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Send to the Lead</Button></div>
      </form>
    </Dialog>

    <Dialog open={Boolean(accepting)} onClose={() => !busy && setAccepting(null)} title={accepting ? `Add ${accepting.key} to the plan` : "Add to the plan"}>
      {accepting ? <form className="form-stack" onSubmit={accept} key={accepting.id}>
        {error ? <Message error>{error}</Message> : null}
        <Message>{project.status === "draft" ? "The task is added to this draft now and the forecast is recalculated." : "This plan is approved, so the task becomes a plan change. Review its schedule impact and apply it on the Revisions tab."}</Message>
        <label className="field">Deliverable<select name="deliverableId" required defaultValue={accepting.deliverableId ?? ""}><option value="" disabled>Choose a deliverable</option>{deliverables.map((d) => <option key={d.id} value={d.id} disabled={d.tasks.length >= 12}>{d.title}{d.tasks.length >= 12 ? " (full)" : ""}</option>)}</select></label>
        <label className="field">Title<input name="title" required minLength={3} maxLength={160} defaultValue={accepting.title} /></label>
        <label className="field">Description<textarea name="description" required minLength={5} maxLength={1800} rows={5} defaultValue={accepting.why} /></label>
        <div className="field-row"><label className="field">Skill<select name="skill" defaultValue={accepting.skill ?? "any"}>{skills.map((s) => <option key={s} value={s}>{skillNames[s]}</option>)}</select></label>
          <div className="field-row"><label className="field">Low hours<input name="lowHours" type="number" required min={0.5} max={160} step={0.5} defaultValue={accepting.lowHours ?? 2} /></label><label className="field">High hours<input name="highHours" type="number" required min={0.5} max={240} step={0.5} defaultValue={accepting.highHours ?? 4} /></label></div></div>
        <div className="dialog-actions"><Button type="button" variant="quiet" disabled={busy} onClick={() => setAccepting(null)}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>{project.status === "draft" ? "Add task" : "Propose plan change"}</Button></div>
      </form> : null}
    </Dialog>

    <Dialog open={Boolean(dismissing)} onClose={() => !busy && setDismissing(null)} title={dismissing ? `Dismiss ${dismissing.key}?` : "Dismiss"}>
      {dismissing ? <form className="form-stack" onSubmit={dismiss} key={dismissing.id}>
        {error ? <Message error>{error}</Message> : null}
        <label className="field">Reason (optional)<input name="note" maxLength={500} placeholder="Already covered by DEV-014" /><small>{dismissing.suggestedBy} and their agent see this.</small></label>
        <div className="dialog-actions"><Button type="button" variant="quiet" disabled={busy} onClick={() => setDismissing(null)}>Cancel</Button><Button type="submit" variant="danger" busy={busy}>Dismiss suggestion</Button></div>
      </form> : null}
    </Dialog>
  </div>;
}
