import { visibleProjects } from "@/lib/access";
import { Reviews } from "@/components/work-list";
import { getStore } from "@/lib/store";
export default async function Page() { return <Reviews projects={await visibleProjects()} />; }
