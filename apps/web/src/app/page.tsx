import { DeliveryAttention } from "@/components/delivery-attention";
import { pageViewer, visibleProjects } from "@/lib/access";
import { getStore } from "@/lib/store";
import { ProjectsView } from "@/components/project-list";

export default async function Page() {
  const [projects, viewer] = await Promise.all([visibleProjects(), pageViewer()]);
  const members = getStore().members();
  const attention = projects.some((p) => p.status === "active") ? <DeliveryAttention projects={projects} members={members} /> : null;
  return <ProjectsView projects={projects} overview attention={attention} hasTeam={members.length > 0} canPlan={viewer.role === "lead"} />;
}
