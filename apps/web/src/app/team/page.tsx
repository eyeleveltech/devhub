import { pageViewer } from "@/lib/access";
import { TeamEditor } from "@/components/team-editor";
import { LeavePanel } from "@/components/leave-panel";
import { today } from "@/lib/model";
import { getStore } from "@/lib/store";
export default async function Page() {
  const viewer = await pageViewer(); const store = getStore(); const lead = viewer.role === "lead";
  const members = store.members(); const calendar = store.calendar();
  return <><TeamEditor canManage={lead} members={members} calendar={calendar} /><LeavePanel members={members} leave={store.leave()} calendar={calendar} isLead={lead} viewerMemberId={viewer.memberId} today={today()} /></>;
}
