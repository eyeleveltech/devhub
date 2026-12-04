import { pageViewer } from "@/lib/access";
import { TeamEditor } from "@/components/team-editor";
import { getStore } from "@/lib/store";
export default async function Page() { return <TeamEditor canManage={(await pageViewer()).role === "lead"} members={getStore().members()} />; }
