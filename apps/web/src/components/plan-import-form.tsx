"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, FileJson, Upload } from "lucide-react";
import { platformNames, type Project } from "@/lib/model";
import type { PlanDocument } from "@/lib/plan-document";
import { Button, Message, mutate } from "./ui";
import { FeatureInventory } from "./feature-inventory";

/** A rejected plan, with every problem listed and a ready message to paste back into the AI chat that wrote it. */
function PlanError({ message }: { message: string }) {
  const [copied, setCopied] = useState(false);
  const fixable = !/not valid JSON|exceeds 500 KB|Upload the dev-hub-plan|could not be reached|session/i.test(message);
  const prompt = `Dev Hub rejected the plan file you made. Fix every problem below, run the bundled validator, and return the complete corrected dev-hub-plan.json:

${message}`;
  return <div className="stack-sm"><Message error>{message}</Message>{fixable ? <div className="row" style={{ gap: 12, flexWrap: "wrap" }}><Button type="button" className="button-small" onClick={async () => { try { await navigator.clipboard.writeText(prompt); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* Clipboard blocked: the text above can be selected. */ } }}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy for your AI chat"}</Button><span className="subtle-label">Paste it into the chat that made the plan, then upload the corrected file.</span></div> : null}</div>;
}

export function PlanImportForm({ memberCount }: { memberCount: number }) {
  const router = useRouter(); const [document, setDocument] = useState<PlanDocument | null>(null);
  const [fileName, setFileName] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const uploadSequence = useRef(0);
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    const sequence = ++uploadSequence.current; setError(""); setDocument(null); setBusy(true);
    try {
      if (!file.name.toLowerCase().endsWith(".json")) throw new Error("Upload the dev-hub-plan.json file created by your AI chat.");
      if (file.size > 500_000) throw new Error("The plan file exceeds 500 KB. Ask your AI chat to keep the file within the format limits.");
      const contents = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()).replace(/^\uFEFF/, "");
      let value: unknown;
      try { value = JSON.parse(contents); } catch { throw new Error("This file is not valid JSON. Ask your AI chat to save the plan as a JSON file without Markdown fences."); }
      const result = await mutate<{ document: PlanDocument }>("/api/plan-import?preview=1", { document: value, fileName: file.name });
      if (sequence === uploadSequence.current) { setDocument(result.document); setFileName(file.name); }
    } catch (e) { if (sequence === uploadSequence.current) setError(e instanceof Error ? e.message : "The file could not be read"); }
    finally { if (sequence === uploadSequence.current) setBusy(false); }
  }
  function editProject(key: "title" | "brief" | "startDate" | "targetDate" | "repositoryUrl", value: string) {
    setDocument((current) => current ? { ...current, project: { ...current.project, [key]: value } } : current);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!document) return; setBusy(true); setError("");
    try {
      const result = await mutate<{ project: Project; existing?: boolean }>("/api/plan-import", { document, fileName });
      router.push(`/projects/${result.project.id}${result.existing ? "?notice=existing" : ""}`); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "The plan could not be imported"); setBusy(false); }
  }
  const p = document?.project;
  const tasks = document?.plan.milestones.flatMap((m) => m.deliverables.flatMap((d) => d.tasks)) ?? [];
  return <div className="stack">
    <section className="panel panel-pad stack"><div className="section-heading"><div><h2>Bring a plan from your AI chat</h2><p>Plan in your other chat. Upload once to fill the project, features, milestones and tasks.</p></div><FileJson size={22} aria-hidden="true" /></div><ol className="import-steps"><li><strong>Download the planning format</strong><p>Give the ZIP kit to your AI chat (ChatGPT, Claude or similar) along with your idea, documents or repository.</p></li><li><strong>Ask your AI chat to create your plan</strong><p>It should return a completed <code>dev-hub-plan.json</code> and run the bundled validator before returning it.</p></li><li><strong>Upload and review it here</strong><p>Your milestones and tasks are retained. Import creates a draft for approval.</p></li></ol><div className="import-actions"><a href="/api/plan-format?file=bundle" className="button primary" download><Download size={15} />Download planning kit</a><a href="/api/plan-format?file=template" className="button" download>JSON template</a><a href="/api/plan-format?file=schema" className="text-link" download>Format schema</a><a href="/api/plan-format?file=validator" className="text-link" download>Standalone validator</a><a href="/api/plan-format" className="text-link" download>Readable format</a></div><label className="field import-upload">Upload your completed plan<input type="file" accept=".json,application/json" onChange={upload} disabled={busy} /><small>UTF-8 JSON, up to 500 KB. Import runs locally and needs no AI key.</small></label>{busy && !document ? <p role="status" className="subtle-label">Reading and validating the plan...</p> : null}{error && !document ? <PlanError message={error} /> : null}</section>
    {document?.revisionOf ? <Message>This file is a revision of an existing project. Open its <a className="text-link" href={`/projects/${document.revisionOf.projectId}`}>project workspace</a> and use the Revisions tab.</Message> : null}
    {document && p ? <form onSubmit={save} className="stack"><section className="panel panel-pad form-stack"><div className="section-heading"><h2>Review imported details</h2><span className="subtle-label">{fileName}</span></div><div className="metrics-strip import-metrics"><div><span className="metric-label">Features retained</span><div className="metric-value">{document.features.length}</div></div><div><span className="metric-label">Milestones</span><div className="metric-value">{document.plan.milestones.length}</div></div><div><span className="metric-label">Tasks</span><div className="metric-value">{tasks.length}</div></div></div><label className="field">Project name<input value={p.title} onChange={(e) => editProject("title", e.target.value)} required minLength={3} maxLength={100} disabled={busy} /></label><label className="field">What should it do?<textarea value={p.brief} onChange={(e) => editProject("brief", e.target.value)} required minLength={30} maxLength={8000} rows={5} disabled={busy} /></label><div className="detail-grid"><div><p className="subtle-label">Work type</p><p>{p.workType === "new" ? "New product" : "Existing product improvement"}</p></div><div><p className="subtle-label">Platforms</p><p>{p.platforms.map((v) => platformNames[v]).join(", ")}</p></div><div><p className="subtle-label">Launch</p><p>{p.launchStrategy === "together" ? "Together" : `In stages: ${p.launchOrder.map((v) => platformNames[v]).join(", then ")}`}</p></div><div><p className="subtle-label">Mobile codebase</p><p>{p.mobileCodebase === "shared" ? "Shared" : "Separate"}</p></div></div><div className="field-row"><label className="field">Proposed start<input type="date" value={p.startDate} onChange={(e) => editProject("startDate", e.target.value)} disabled={busy} /></label><label className="field">Target delivery<input type="date" value={p.targetDate} onChange={(e) => editProject("targetDate", e.target.value)} disabled={busy} /></label></div><label className="field">GitHub repository<input type="url" value={p.repositoryUrl} onChange={(e) => editProject("repositoryUrl", e.target.value)} maxLength={240} disabled={busy} /></label><p className="subtle-label">Holidays: {p.holidays.length ? p.holidays.join(", ") : "None supplied"}. {memberCount ? `${memberCount} configured team members will be used for capacity scheduling.` : "Without team capacity, the imported draft remains undated."}</p></section>
      <details className="panel panel-pad"><summary className="import-summary">Features and requirements ({document.features.length})</summary><div className="import-detail"><FeatureInventory features={document.features} /></div></details>
      <section className="panel panel-pad stack"><h2>Milestone plan</h2><p className="body-copy">{document.plan.summary}</p>{document.plan.milestones.map((m) => <details className="import-feature" key={m.id}><summary><span><strong>{m.title}</strong><span className="subtle-label">{m.phase} / {m.platforms.map((v) => platformNames[v]).join(", ")}</span></span><span className="subtle-label">{m.deliverables.length} deliverables</span></summary><div className="stack-sm"><p className="body-copy">{m.description}</p>{m.dependsOnMilestones.length ? <p className="subtle-label">Requires: {m.dependsOnMilestones.map((id) => document.plan.milestones.find((x) => x.id === id)?.title ?? id).join("; ")}</p> : null}{m.deliverables.map((d) => <div className="import-deliverable" key={d.id}><h3>{d.title}</h3><ul className="import-list">{d.checks.map((c, i) => <li key={i}>{c}</li>)}</ul>{d.tasks.map((t) => <div className="import-task" key={t.id}><strong>{t.title}</strong><span className="subtle-label">{t.skill} / {t.lowHours}-{t.highHours}h</span><p className="body-copy">{t.description}</p>{t.dependsOn.length ? <p className="subtle-label">Requires: {t.dependsOn.map((id) => tasks.find((x) => x.id === id)?.title ?? id).join("; ")}</p> : null}</div>)}</div>)}</div></details>)}</section>
      <section className="panel panel-pad stack-sm"><h2>Assumptions, risks and questions</h2><ul className="import-list">{document.plan.assumptions.map((a, i) => <li key={`a${i}`}>{a.text}{a.blocking ? " (review required)" : ""}</li>)}{document.risks.map((r, i) => <li key={`r${i}`}>Risk: {r}</li>)}{document.questions.map((q, i) => <li key={`q${i}`}>Question: {q}</li>)}</ul></section>
      {error ? <PlanError message={error} /> : null}<div className="form-foot"><Button variant="primary" type="submit" busy={busy} disabled={Boolean(document.revisionOf)}><Upload size={15} />{busy ? "Importing plan..." : "Import as draft"}</Button><p>Work starts after you review and approve the draft. An identical file opens its existing project.</p></div>
    </form> : null}
  </div>;
}
