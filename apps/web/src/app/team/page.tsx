import { TeamEditor } from "@/components/team-editor";
import { getStore } from "@/lib/store";
export default function Page() { return <TeamEditor members={getStore().members()} />; }
