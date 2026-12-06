import { canReadProject, type Viewer } from "./accounts";
import type { Bug, BugActor } from "./bugs";
import type { WorkspaceStore } from "./store";
import { allTasks, deliveryConfiguration, type Project } from "./model";

/** Who is acting, named the way the team knows them. */
export function bugActor(viewer: Viewer, store: WorkspaceStore): BugActor {
  const member = viewer.memberId ? store.members().find((m) => m.id === viewer.memberId) : undefined;
  return { role: viewer.role, memberId: viewer.memberId, name: member?.name ?? viewer.login };
}
/** Bugs on the projects this viewer can open. */
export function visibleBugs(viewer: Viewer, store: WorkspaceStore): Bug[] {
  const readable = new Set(store.projects().filter((p) => canReadProject(viewer, p)).map((p) => p.id));
  return store.bugs().filter((b) => readable.has(b.projectId));
}
/** What the bug form needs from a project, without sending the whole plan to the browser. */
export function bugProject(p: Project) {
  return { id: p.id, title: p.title, platforms: deliveryConfiguration(p).platforms, tasks: allTasks(p.plan).map((t) => ({ id: t.id, key: t.key, title: t.title })) };
}
