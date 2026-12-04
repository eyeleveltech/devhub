import { visibleProjects, pageViewer } from "@/lib/access";
import { WorkList } from "@/components/work-list";
import { getStore } from "@/lib/store";
export default async function Page() { const store = getStore(); return <WorkList projects={await visibleProjects()} viewerMemberId={(await pageViewer()).memberId} members={store.members()} />; }
