import { pageProject } from "@/lib/access";
import { notFound } from "next/navigation";
import { ProjectWorkspace } from "@/components/project-workspace";
import { getStore } from "@/lib/store";
import { AppError } from "@/lib/workflow";
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const store = getStore();
  try {
    const {project,viewer}=await pageProject(id);
    return <ProjectWorkspace canManage={viewer.role === "lead"} viewerMemberId={viewer.memberId} initial={project} members={store.members()} activity={store.activity(id)} initialTask={typeof query.task === "string" ? query.task : undefined} initialReview={viewer.role === "lead" && typeof query.review === "string" ? query.review : undefined} initialTab={typeof query.tab === "string" && /^[a-z]{3,12}$/.test(query.tab) ? query.tab : undefined} />;
  } catch (error) { if (error instanceof AppError && error.status === 404) notFound(); throw error; }
}
