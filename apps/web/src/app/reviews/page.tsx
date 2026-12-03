import { Reviews } from "@/components/work-list";
import { getStore } from "@/lib/store";
export default function Page() { return <Reviews projects={getStore().projects()} />; }
