"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GitBranch, GitPullRequest } from "lucide-react";
import { projectRepositories, type Project } from "@/lib/model";
import { Badge, Button, Message, mutate } from "./ui";

export function RepositoryCards({ projects }: { projects: Project[] }) {
  const connected = projects.filter((p) => p.repository); const router = useRouter(); const [busy, setBusy] = useState<string | null>(null); const [error, setError] = useState("");
  async function refresh(project: Project, repositoryUrl: string) {
    setBusy(project.id); setError("");
    try { await mutate(`/api/projects/${project.id}`, { action: "syncRepository", version: project.version, repositoryUrl }, "PATCH"); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not refresh repository"); } finally { setBusy(null); }
  }
  return <><div className="page-header"><div><p className="eyebrow">Code evidence beside the work</p><h1>Repositories</h1><p>Explicit repository refreshes show the current default branch and open pull requests. Code state remains separate from acceptance.</p></div></div>{error ? <div style={{ marginBottom: 24 }}><Message error>{error}</Message></div> : null}{connected.length ? <div className="stack">{connected.flatMap((project) => projectRepositories(project).map(repo => { return <section className="panel repo-card" key={project.id + repo.url}><div className="section-heading"><div><h2><a href={repo.url} target="_blank" rel="noreferrer">{new URL(repo.url).pathname.slice(1)}</a></h2><p><Link href={`/projects/${project.id}`} className="text-link">{project.title}</Link></p></div><Button onClick={() => refresh(project, repo.url)} busy={busy === project.id} disabled={Boolean(busy)}>Refresh GitHub</Button></div><div className="repo-meta"><Badge tone={repo.error ? "warning" : repo.syncedAt ? "info" : "neutral"}>{repo.error ? "Refresh failed" : repo.syncedAt ? "Retrieved metadata" : "Not synced"}</Badge><span>{repo.defaultBranch ? `Default branch: ${repo.defaultBranch}` : "Default branch not retrieved"}</span><span>{repo.syncedAt ? `Last refresh: ${new Date(repo.syncedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST` : "No successful refresh yet"}</span></div>{repo.error ? <Message error>{repo.error}</Message> : null}{repo.prs.length ? repo.prs.map((pr) => <div className="pr-row" key={pr.number}><span>#{pr.number}</span><a href={pr.url} target="_blank" rel="noreferrer">{pr.title}</a><span style={{ marginLeft: 12 }}>{pr.draft ? "Draft" : "Open"}</span></div>) : <p className="subtle-label">{repo.syncedAt ? "No open pull requests were returned at the last refresh." : "Refresh to retrieve open pull requests. Private repositories require configured read access."}</p>}<p className="subtle-label" style={{ marginTop: 16 }}><GitPullRequest size={13} style={{ display: "inline", marginRight: 6 }} />This slice reads metadata. Link an issue or PR from a task to retrieve its state, head commit and checks. Acceptance remains a Lead decision.</p></section>; }))}</div> : <div className="panel empty"><div className="empty-icon"><GitBranch size={25} /></div><h2>Connect a project to its code.</h2><p>Add a GitHub repository URL in a project workspace. Refresh it when you want to retrieve metadata and open pull requests.</p><Link href="/projects" className="button">Choose a project</Link></div>}</>;
}
