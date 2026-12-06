import { visibleProjects, pageViewer } from "@/lib/access";
import { visibleBugs } from "@/lib/bug-access";
import { WorkList } from "@/components/work-list";
import { getStore } from "@/lib/store";
export default async function Page() {
  const store = getStore(); const viewer = await pageViewer();
  return <WorkList projects={await visibleProjects()} viewerMemberId={viewer.memberId} members={store.members()} bugs={visibleBugs(viewer, store)} />;
}
