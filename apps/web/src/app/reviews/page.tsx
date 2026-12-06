import { pageViewer, visibleProjects } from "@/lib/access";
import { visibleBugs } from "@/lib/bug-access";
import { Reviews } from "@/components/work-list";
import { getStore } from "@/lib/store";
export default async function Page() {
  const viewer = await pageViewer();
  const projects = await visibleProjects(); const lead = viewer.role === "lead"; const ids = new Set(projects.map((p) => p.id));
  return <Reviews projects={projects} bugs={lead ? visibleBugs(viewer, getStore()) : []} suggestions={lead ? getStore().suggestions().filter((s) => s.status === "pending" && ids.has(s.projectId)) : []} />;
}
