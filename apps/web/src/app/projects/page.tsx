import { pageViewer, visibleProjects } from "@/lib/access";
import { getStore } from "@/lib/store";
import { ProjectsView } from "@/components/project-list";
export default async function Page() { const [projects, viewer] = await Promise.all([visibleProjects(), pageViewer()]); return <ProjectsView projects={projects} hasTeam={getStore().members().length > 0} canPlan={viewer.role === "lead"} archived={viewer.role === "lead" ? getStore().archivedProjects() : []} />; }
