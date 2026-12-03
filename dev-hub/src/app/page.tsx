import { getStore } from "@/lib/store";
import { ProjectsView } from "@/components/project-list";
export default function Page() { return <ProjectsView projects={getStore().projects()} overview />; }
