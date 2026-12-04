import { visibleProjects } from "@/lib/access";
import { RepositoryCards } from "@/components/repository-cards";
import { getStore } from "@/lib/store";
export default async function Page() { return <RepositoryCards projects={await visibleProjects()} />; }
