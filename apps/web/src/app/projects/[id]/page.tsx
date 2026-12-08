import { headers } from "next/headers";
import { appOrigin, pageProject } from "@/lib/access";
import { repoInstructions } from "@/lib/repo-instructions";
import { notFound } from "next/navigation";
import { ProjectWorkspace } from "@/components/project-workspace";
import { getStore } from "@/lib/store";
import { AppError } from "@/lib/workflow";
import { ACTIVE_STATES } from "@/lib/bug-labels";
async function origin() {
  try { return appOrigin(); } catch {
    const h = await headers(); const host = h.get("host");
    return host ? `${h.get("x-forwarded-proto") === "https" ? "https" : "http"}://${host}` : undefined;
  }
}
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const store = getStore();
  try {
    const {project,viewer}=await pageProject(id);
    const base = await origin();
    const bugs = store.bugs().filter((b) => b.projectId === id && ACTIVE_STATES.includes(b.status));
    return <ProjectWorkspace bugs={{ open: bugs.length, urgent: bugs.filter((b) => b.severity === "critical" || b.severity === "high").length }} canManage={viewer.role === "lead"} viewerMemberId={viewer.memberId} initial={project} members={store.members()} activity={store.activity(id)} notes={store.projectNotes(id)} updates={store.projectUpdates(id, 5)} suggestions={store.suggestions(id)} repoSnippet={repoInstructions(project, base ? `${base}/projects/${id}` : undefined)} notice={query.notice === "existing" ? "This plan was already imported, so Dev Hub opened its project instead of making a copy." : undefined} initialTask={typeof query.task === "string" ? query.task : undefined} initialReview={viewer.role === "lead" && typeof query.review === "string" ? query.review : undefined} initialTab={typeof query.tab === "string" && /^[a-z]{3,12}$/.test(query.tab) ? query.tab : undefined} />;
  } catch (error) { if (error instanceof AppError && error.status === 404) notFound(); throw error; }
}
