import { RepositoryCards } from "@/components/repository-cards";
import { getStore } from "@/lib/store";
export default function Page() { return <RepositoryCards projects={getStore().projects()} />; }
