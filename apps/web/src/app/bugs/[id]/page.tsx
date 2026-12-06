import { notFound } from "next/navigation";
import { pageViewer } from "@/lib/access";
import { canReadProject } from "@/lib/accounts";
import { bugProject } from "@/lib/bug-access";
import { getStore } from "@/lib/store";
import { AppError } from "@/lib/workflow";
import { BugDetail } from "@/components/bug-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [viewer, { id }] = await Promise.all([pageViewer(), params]);
  const store = getStore();
  try {
    const bug = store.bug(id); const project = store.project(bug.projectId);
    if (!canReadProject(viewer, project)) notFound();
    return <BugDetail bug={bug} project={bugProject(project)} members={store.members().map((m) => ({ id: m.id, name: m.name }))} isLead={viewer.role === "lead"} viewerMemberId={viewer.memberId} />;
  } catch (error) { if (error instanceof AppError && error.status === 404) notFound(); throw error; }
}
