"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { Download, Upload } from "lucide-react";
import type { Project } from "@/lib/model";
import type { PlanDocument } from "@/lib/plan-document";
import type { RevisionProposal, RevisionReport } from "@/lib/plan-revisions";
import { Badge, Button, Message, mutate } from "./ui";

type RevisionData = { proposal: RevisionProposal | null; report: RevisionReport | null; history: { id: string; status: string; fileName: string; createdAt: string; appliedAt: string | null; previousVersion: number | null }[] };
type Candidate = { document: PlanDocument; fileName: string; version: number; report: RevisionReport };
export function PlanRevisionPanel({ project, onProject }: { project: Project; onProject: (project: Project) => void }) {
  const router = useRouter(); const endpoint = `/api/projects/${project.id}/revision`;
  const [data, setData] = useState<RevisionData | null>(null); const [reload, setReload] = useState(0);
  const [candidate, setCandidate] = useState<Candidate | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false); const [riskAccepted, setRiskAccepted] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); setData(null); setError(""); setConfirmed(false); setRiskAccepted(false);
    fetch(endpoint, { signal: controller.signal, cache: "no-store" }).then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error); if (!controller.signal.aborted) setData(result); }).catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load revision history"); });
    return () => controller.abort();
  }, [endpoint, project.version, reload]);
  async function preview(document: PlanDocument, fileName: string) {
    const result = await mutate<{ report: RevisionReport }>(endpoint, { action: "preview", document, fileName, version: project.version });
    setCandidate({ document, fileName, version: project.version, report: result.report }); setConfirmed(false); setRiskAccepted(false);
  }
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return; setError(""); setBusy(true); setCandidate(null);
    try {
      if (!file.name.toLowerCase().endsWith(".json") || file.size > 500_000) throw new Error("Upload a completed JSON plan up to 500 KB.");
      let document: PlanDocument;
      try { document = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()).replace(/^\uFEFF/, "")); } catch { throw new Error("The revision must be a UTF-8 JSON file without Markdown fences."); }
      await preview(document, file.name);
    } catch (e) { setError(e instanceof Error ? e.message : "The revision could not be read"); } finally { setBusy(false); }
  }
  const proposal = data?.proposal; const report = proposal ? data?.report : candidate?.report;
  const document = proposal?.document ?? candidate?.document;
  const stale = !proposal && Boolean(candidate && candidate.version !== project.version);
  async function perform(action: "propose" | "applyDraft" | "apply" | "dismiss") {
    setError(""); setBusy(true);
    try {
      if (action === "propose" || action === "applyDraft") {
        if (!candidate) return;
        const result = await mutate<{ project?: Project }>(endpoint, { action, version: candidate.version, document: candidate.document, fileName: candidate.fileName, confirmScope: confirmed, acknowledgeRisk: riskAccepted });
        if (result.project) onProject(result.project);
      } else {
        const result = await mutate<{ project?: Project }>(endpoint, { action, version: project.version, proposalId: proposal!.id, confirmScope: confirmed, acknowledgeRisk: riskAccepted }, "PATCH");
        if (result.project) onProject(result.project);
      }
      setCandidate(null); setReload((n) => n + 1); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "The revision could not be saved"); } finally { setBusy(false); }
  }
  const blocked = !report || Boolean(report.conflicts.length) || !report.changes.length || stale;
  return <div className="stack">
    <section className="panel panel-pad stack"><h2>Revise this plan with your AI chat</h2><p className="body-copy">Export the current plan and progress context. Ask your AI chat (ChatGPT, Claude or similar) to keep the existing IDs, revise ready work, and add follow-up tasks for work already started.</p><div className="import-actions"><a className="button" href={`${endpoint}?file=plan`} download><Download size={15} />Export current plan</a><a className="button" href={`${endpoint}?file=progress`} download>Export progress context</a><a className="text-link" href="/api/plan-format?file=bundle" download>Planning kit and validator</a></div><p className="subtle-label">The progress file is context for your AI chat. Upload its returned plan JSON here. Completed work and evidence stay in Dev Hub.</p>{!proposal ? <label className="field">Upload revised plan<input type="file" accept=".json,application/json" disabled={busy || !data} onChange={upload} /><small>Preview creates no changes. Active projects require a proposed revision before approval.</small></label> : <Message><strong>Proposed revision: {proposal.fileName}</strong><br />The active plan and capacity are unchanged until you approve this proposal.</Message>}{!data && !error ? <p className="subtle-label" role="status">Loading revision history...</p> : null}</section>
    {stale && candidate ? <Message>This project changed since the preview. <Button variant="quiet" disabled={busy} onClick={async () => { setBusy(true); setError(""); try { await preview(candidate.document, candidate.fileName); } catch (e) { setError(e instanceof Error ? e.message : "Preview failed"); } finally { setBusy(false); } }}>Preview against latest work</Button></Message> : null}
    {report ? <section className="panel panel-pad stack"><div className="section-heading"><h2>{proposal ? "Review proposed changes" : "Revision preview"}</h2><Badge>{report.changes.length} changes</Badge></div><p className="body-copy">{report.preservedTasks} tasks retain their definitions. {report.completedTasks} completed tasks stay completed when the revision can be applied.</p>{report.conflicts.length ? <Message error><strong>Resolve these conflicts in your AI chat</strong><ul className="import-list">{report.conflicts.map((c, i) => <li key={i}>{c}</li>)}</ul></Message> : null}{!report.changes.length ? <Message>This file contains no changes to the current authored plan.</Message> : null}<div>{report.changes.map((change, index) => <details className="import-feature" key={`${change.kind}-${change.id}-${index}`}><summary><span><strong>{change.name}</strong><span className="subtle-label">{change.kind} / {change.id}</span></span><Badge tone={change.change === "removed" ? "warning" : "neutral"}>{change.change}</Badge></summary><div className="revision-diff"><section><h3>Current</h3><pre>{change.before === undefined ? "Not present" : JSON.stringify(change.before, null, 2)}</pre></section><section><h3>Proposed</h3><pre>{change.after === undefined ? "Removed; prior work is kept in revision history" : JSON.stringify(change.after, null, 2)}</pre></section></div></details>)}</div><div className="detail-grid"><div><p className="subtle-label">Revised forecast</p><strong>{report.forecastDate ?? "Needs dates or capacity"}</strong></div><div><p className="subtle-label">Target</p><strong>{document?.project.targetDate || "Not set"}</strong></div></div>{report.scheduleWarnings.map((warning, i) => <Message key={i}>{warning}</Message>)}{report.missesTarget ? <Message>The revised forecast exceeds the requested target.</Message> : null}{document ? <details><summary className="import-summary">Review assumptions, risks and questions</summary><ul className="import-list">{document.plan.assumptions.map((a, i) => <li key={`a${i}`}>{a.text}{a.blocking ? " (required review)" : ""}</li>)}{document.risks.map((r, i) => <li key={`r${i}`}>Risk: {r}</li>)}{document.questions.map((q, i) => <li key={`q${i}`}>Question: {q}</li>)}</ul></details> : null}<label className="check-field"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} /><span>I reviewed the changes, assumptions and preserved work.</span></label>{project.status === "active" && report.missesTarget ? <label className="check-field"><input type="checkbox" checked={riskAccepted} disabled={busy} onChange={(e) => setRiskAccepted(e.target.checked)} /><span>I acknowledge that the revised forecast exceeds the target.</span></label> : null}<div className="import-actions">{proposal ? <><Button variant="primary" busy={busy} disabled={blocked || !confirmed || report.missesTarget && !riskAccepted} onClick={() => perform("apply")}>Approve and apply revision</Button><Button disabled={busy} variant="quiet" onClick={() => perform("dismiss")}>Dismiss proposal</Button></> : <Button variant="primary" busy={busy} disabled={blocked || !confirmed} onClick={() => perform(project.status === "active" ? "propose" : "applyDraft")}><Upload size={15} />{project.status === "active" ? "Save proposed revision" : "Apply revision to draft"}</Button>}</div></section> : null}
    {error ? <Message error>{error}{!data ? <Button variant="quiet" onClick={() => setReload((n) => n + 1)}>Retry</Button> : null}</Message> : null}
    {data?.history.length ? <section className="panel panel-pad stack-sm"><h2>Revision history</h2><p className="subtle-label">Prior source plans, task progress and acceptance evidence are archived in the workspace export.</p>{data.history.map((entry) => <div className="activity-row" key={entry.id}><div><strong>{entry.fileName}</strong><p>{entry.status}{entry.previousVersion ? ` / previous project version ${entry.previousVersion}` : ""}</p><time>{new Date(entry.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</time></div></div>)}</section> : null}
  </div>;
}
