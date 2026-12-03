import { notFound } from "next/navigation";
import { ProjectWorkspace } from "@/components/project-workspace";
import { getStore } from "@/lib/store";
import { AppError } from "@/lib/workflow";
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const store = getStore();
  try {
    return <ProjectWorkspace initial={store.project(id)} members={store.members()} activity={store.activity(id)} initialTask={typeof query.task === "string" ? query.task : undefined} initialReview={typeof query.review === "string" ? query.review : undefined} />;
  } catch (error) { if (error instanceof AppError && error.status === 404) notFound(); throw error; }
}
