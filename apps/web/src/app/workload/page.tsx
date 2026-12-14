import { pageViewer } from "@/lib/access";
import { canReadProject } from "@/lib/accounts";
import { capacityView, HORIZONS } from "@/lib/capacity";
import { today } from "@/lib/model";
import { getStore } from "@/lib/store";
import { CapacityBoard } from "@/components/capacity-board";
import { overdueTasks } from "@/lib/overdue";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [viewer, query] = await Promise.all([pageViewer(), searchParams]);
  const requested = Number(query.weeks);
  const weeks = HORIZONS.find((n) => n === requested) ?? 4;
  const store = getStore(); const lead = viewer.role === "lead";
  // Hours come from every project, because all of them share each person's time. A developer sees only
  // their own row, and only the names of projects they can open.
  const members = lead ? store.members() : store.members().filter((m) => m.id === viewer.memberId);
  const projects = store.projects();
  const view = capacityView(members, projects, store.availability(), today(), weeks);
  if (!lead) {
    const readable = new Set(projects.filter((p) => canReadProject(viewer, p)).map((p) => p.id));
    for (const row of view.rows) {
      row.projects = row.projects.map((p) => readable.has(p.projectId) ? p : { ...p, projectId: "", title: "Another project" });
      row.flexible = row.flexible.map((p) => readable.has(p.projectId) ? p : { projectId: "", title: "another project" });
      row.overdue = row.overdue.map((t) => readable.has(t.projectId) ? t : { ...t, projectId: "", projectTitle: "Another project", taskTitle: "" });
    }
  }
  // Only a Lead books work again, so only a Lead gets the list to choose from.
  const triage = lead ? overdueTasks(projects, store.members()) : [];
  return <CapacityBoard view={view} weeks={weeks} isLead={lead} triage={triage} today={today()} />;
}
