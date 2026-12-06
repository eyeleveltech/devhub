import { pageViewer, visibleProjects } from "@/lib/access";
import { bugProject, visibleBugs } from "@/lib/bug-access";
import { getStore } from "@/lib/store";
import { BugList } from "@/components/bug-list";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [viewer, query, projects] = await Promise.all([pageViewer(), searchParams, visibleProjects()]);
  const store = getStore(); const one = (k: string) => typeof query[k] === "string" ? query[k] as string : undefined;
  return <BugList bugs={visibleBugs(viewer, store)} projects={projects.map(bugProject)} members={store.members().map((m) => ({ id: m.id, name: m.name }))} isLead={viewer.role === "lead"} viewerMemberId={viewer.memberId} initial={{ project: one("project"), view: one("view"), person: one("person"), report: one("report") === "1" }} />;
}
