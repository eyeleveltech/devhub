import { WorkList } from "@/components/work-list";
import { getStore } from "@/lib/store";
export default function Page() { const store = getStore(); return <WorkList projects={store.projects()} members={store.members()} />; }
