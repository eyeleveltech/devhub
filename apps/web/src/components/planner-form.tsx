"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, Layers, ListChecks, CalendarDays, ChevronRight, Sparkles, Plus, X } from "lucide-react";
import { PlanImportForm } from "./plan-import-form";
import { Button, Message, mutate, Field } from "./ui";
import { platformIds, platformNames, type FeatureScope, type Member, type Platform, type Project } from "@/lib/model";

const platformDescriptions: Record<Platform, string> = { website: "Public pages and content", "web-app": "Browser-based product workflows", android: "Android phones and devices", ios: "iPhone and iPad", "backend-api": "Shared data, services and business rules" };
export function PlannerForm({ members, aiEnabled, today }: { members: Member[]; aiEnabled: boolean; today: string }) {
  const router = useRouter(); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [mode, setMode] = useState("import");
  const [provider, setProvider] = useState("local"); const [platforms, setPlatforms] = useState<Platform[]>(["website"]);
  const [features, setFeatures] = useState<(FeatureScope & { key: number })[]>([{ key: 0, name: "", platforms: ["website"] }]);
  const [nextKey, setNextKey] = useState(1); const [launchStrategy, setLaunchStrategy] = useState("together"); const [firstPlatform, setFirstPlatform] = useState<Platform>("website");
  // Sensible defaults, so the short form is enough: a new product, starting today when there is a team to schedule.
  const [workType, setWorkType] = useState("new"); const [startDate, setStartDate] = useState(members.length ? today : "");
  const clients = platforms.filter((p) => p !== "backend-api"); const releaseTargets = clients.length ? clients : platforms;
  const first = releaseTargets.includes(firstPlatform) ? firstPlatform : releaseTargets[0];
  function togglePlatform(target: Platform, checked: boolean) {
    setPlatforms((current) => platformIds.filter((p) => p === target ? checked : current.includes(p)));
    setFeatures((current) => current.map((f) => ({ ...f, platforms: checked ? [...new Set([...f.platforms, target])] : f.platforms.filter((p) => p !== target) })));
  }
  function toggleFeature(key: number, target: Platform, checked: boolean) {
    setFeatures((current) => current.map((f) => f.key === key ? { ...f, platforms: checked ? [...f.platforms, target] : f.platforms.filter((p) => p !== target) } : f));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!platforms.length) { setError("Select at least one platform to plan."); return; }
    const featureScopes = features.filter((f) => f.name.trim()).map((f) => ({ name: f.name.trim(), platforms: f.platforms }));
    if (featureScopes.some((f) => !f.platforms.length)) { setError("Choose at least one platform for every named feature."); return; }
    if (featureScopes.length && clients.some((p) => !featureScopes.some((f) => f.platforms.includes(p)))) { setError("Map at least one feature to each selected client platform, or remove that platform."); return; }
    setBusy(true);
    const values = new FormData(event.currentTarget); const text = (key: string) => String(values.get(key) || "").trim();
    try {
      const { project } = await mutate<{ project: Project }>("/api/projects", {
        title: text("title"), brief: text("brief"), platforms, workType: text("workType"), provider, featureScopes,
        launchStrategy, launchOrder: [first, ...releaseTargets.filter((p) => p !== first)], mobileCodebase: text("mobileCodebase") || "shared",
        startDate: text("startDate"), targetDate: text("targetDate"), repositoryUrl: text("repositoryUrl"),
        holidays: text("holidays").split(/[,\s]+/).filter(Boolean),
      });
      router.push(`/projects/${project.id}`); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "The draft could not be created"); setBusy(false); }
  }
  const named = features.filter((f) => f.name.trim()).length;
  const defaultsSummary = [workType === "new" ? "New product" : "Improvement", named ? `${named} feature${named === 1 ? "" : "s"} named` : "Features from the brief", launchStrategy === "together" ? "launch together" : "launch in stages", startDate ? (startDate === today ? "starts today" : `starts ${startDate}`) : "no start date yet"].join(" · ");
  return <><div className="tab-bar" role="group" aria-label="Planning input"><button type="button" className={`tab-button ${mode === "import" ? "active" : ""}`} aria-pressed={mode === "import"} onClick={() => setMode("import")}>Upload plan</button><button type="button" className={`tab-button ${mode === "manual" ? "active" : ""}`} aria-pressed={mode === "manual"} onClick={() => setMode("manual")}>Describe it</button></div><div hidden={mode !== "import"}><PlanImportForm memberCount={members.length} /></div><div hidden={mode !== "manual"}><div className="form-grid"><form onSubmit={submit} className="form-stack">
    {members.length === 0 ? <Message><strong>Start with the brief.</strong> You can generate an undated plan now. <Link href="/team" className="text-link">Add yourself and your team</Link> when you are ready to calculate dates.</Message> : null}
    {error ? <Message error>{error}</Message> : null}
    <section className="panel panel-pad form-stack" aria-label="Project brief">
      <Field label="Project name"><input name="title" required minLength={3} maxLength={100} placeholder="For example, Customer website and mobile app" disabled={busy} /></Field>
      <fieldset className="platform-fieldset" disabled={busy}><legend>What are we building?</legend><p className="subtle-label">Select every platform in this delivery.</p><div className="platform-options">{platformIds.map((p) => <label className={`platform-option ${platforms.includes(p) ? "selected" : ""}`} key={p}><input type="checkbox" checked={platforms.includes(p)} onChange={(e) => togglePlatform(p, e.target.checked)} /><span><strong>{platformNames[p]}</strong><small>{platformDescriptions[p]}</small></span></label>)}</div></fieldset>
      <Field label="What should it do?" hint="Name the main features and who uses them. Dev Hub builds the features and tasks from this, and you review them before approving."><textarea name="brief" rows={6} minLength={30} maxLength={8000} required disabled={busy} placeholder="Who will use it, the features they need, and what a successful delivery looks like." /></Field>
      <Field label="Target delivery" hint="Optional. The date you were asked for; Dev Hub forecasts its own."><input name="targetDate" type="date" disabled={busy} /></Field>
    </section>
    <details className="more-options panel panel-pad">
      <summary><span className="more-options-title"><ChevronRight size={15} className="more-options-chevron" aria-hidden="true" />More options</span><span className="subtle-label">{defaultsSummary}</span></summary>
      <div className="form-stack more-options-body">
        <div className="field-row"><Field label="Work type"><select name="workType" value={workType} onChange={(e) => setWorkType(e.target.value)} disabled={busy}><option value="new">New product</option><option value="improvement">Existing product improvement</option></select></Field><Field label="Proposed start" hint={members.length ? "Today unless you change it." : "Add your team first to calculate dates."}><input name="startDate" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} disabled={busy} /></Field></div>
        {aiEnabled ? <Field label="Planning method"><select value={provider} onChange={(e) => setProvider(e.target.value)} disabled={busy}><option value="local">Local planning engine</option><option value="openai">AI planner</option></select></Field> : null}
        {platforms.includes("android") && platforms.includes("ios") ? <Field label="Mobile codebase" hint="A shared codebase gets one implementation plan with separate Android and iOS device verification."><select name="mobileCodebase" disabled={busy}><option value="shared">Shared Android and iOS codebase</option><option value="separate">Separate native codebases</option></select></Field> : null}
        <div className="form-stack" aria-label="Feature mapping"><div><div className="section-heading"><h2>Features by platform</h2><span className="subtle-label">Optional · up to 12</span></div><p className="subtle-label">Leave blank and Dev Hub takes the features from the brief, across every selected platform. Name them here only to choose where each one belongs.</p></div>
          <div className="feature-mapping">{features.map((feature, index) => <fieldset className="feature-scope" disabled={busy} key={feature.key}><legend className="sr-only">Feature {index + 1}</legend><div className="feature-name-row"><label className="field"><span className="sr-only">Feature {index + 1} name</span><input value={feature.name} onChange={(e) => setFeatures((current) => current.map((f) => f.key === feature.key ? { ...f, name: e.target.value } : f))} maxLength={160} minLength={2} placeholder={index === 0 ? "For example, Customer sign-in" : "Feature name"} /></label><button type="button" className="icon-button" disabled={busy || features.length === 1} aria-label={`Remove feature ${index + 1}`} onClick={() => setFeatures((current) => current.filter((f) => f.key !== feature.key))}><X size={16} /></button></div><div className="feature-targets">{platforms.map((p) => <label className="check-field" key={p}><input type="checkbox" checked={feature.platforms.includes(p)} onChange={(e) => toggleFeature(feature.key, p, e.target.checked)} /><span>{platformNames[p]}</span></label>)}</div></fieldset>)}</div>
          <div><Button type="button" disabled={busy || features.length >= 12} onClick={() => { setFeatures((current) => [...current, { key: nextKey, name: "", platforms: [...platforms] }]); setNextKey((key) => key + 1); }}><Plus size={14} />Add feature</Button></div>
        </div>
        <div className="stack-sm" aria-label="Launch strategy"><h2>How will it launch?</h2><Field label="Launch strategy" hint={launchStrategy === "together" ? "Release waits for all selected platform checks. App store availability still needs confirmation." : "Each platform gets its own release gate. The shared backend goes first when selected."}><select value={launchStrategy} onChange={(e) => setLaunchStrategy(e.target.value)} disabled={busy}><option value="together">Launch selected platforms together</option><option value="staggered">Launch in stages</option></select></Field>{launchStrategy === "staggered" && releaseTargets.length > 1 ? <><Field label="Which client launches first?"><select value={first} onChange={(e) => setFirstPlatform(e.target.value as Platform)} disabled={busy}>{releaseTargets.map((p) => <option key={p} value={p}>{platformNames[p]}</option>)}</select></Field><p className="subtle-label">Planned order: {platforms.includes("backend-api") ? "Backend / API, then " : ""}{[first, ...releaseTargets.filter((p) => p !== first)].map((p) => platformNames[p]).join(", then ")}. Later client testing does not block the first client release.</p></> : null}</div>
        <Field label="GitHub repository" hint="Optional. Add more repositories on the project page later. Linking does not upload or inspect source code."><input name="repositoryUrl" type="url" maxLength={240} disabled={busy} placeholder="https://github.com/your-team/project" /></Field>
        <Field label="Non-working dates" hint="Project holidays, one date per line or comma-separated."><textarea name="holidays" rows={2} disabled={busy} placeholder="YYYY-MM-DD" /></Field>
      </div>
    </details>
    {provider === "openai" ? <Message>Your title, brief, platform choices, feature mapping and launch preferences will be sent to the configured OpenAI model. Source code and credentials are not included.</Message> : null}
    <div className="form-foot"><Button variant="primary" type="submit" busy={busy}><Sparkles size={16} />{busy ? "Drafting your project plan..." : "Generate project plan"}</Button><p>A draft is saved for your review. Work is committed after approval.</p></div>
  </form><aside className="context-panel"><h2>One product. Clear delivery paths.</h2><p>Plan shared work once, then verify each platform before its release.</p><ol className="context-steps">{[
    [ClipboardList, "Understand the brief", "Clarify scope, platforms and assumptions."],
    [Layers, "Define milestones", "Separate shared services and client deliverables."],
    [ListChecks, "Break down the work", "Include integration, device checks and review."],
    [CalendarDays, "Review a realistic timeline", "Use skills, availability and existing commitments."],
  ].map(([Icon, title, text]) => { const I = Icon as typeof Layers; return <li key={String(title)}><span className="step-icon"><I size={13} /></span><div>{String(title)}<p>{String(text)}</p></div></li>; })}</ol><div className="helper-box"><strong>{members.length} team member{members.length === 1 ? "" : "s"} configured</strong><br />Scheduling uses high estimates, 15% contingency and a Monday-Friday calendar. External app store review time is outside the forecast.</div></aside></div></div></>;
}
