import { allTasks,milestoneDependencies,today,type Member,type Project } from "./model";
export function deliveryOverview(projects:Project[],members:Member[]){
  const active=projects.filter(p=>p.status==="active");const entries=active.flatMap(project=>allTasks(project.plan).map(task=>({project,task})));
  const blocked=entries.filter(({task})=>task.status!=="done"&&task.blocker);
  const overdue=entries.filter(({task})=>task.status!=="done"&&task.dueDate&&task.dueDate<today());
  const reviews=entries.filter(({task})=>task.status==="in_review");
  const next=entries.filter(({project,task})=>task.status==="ready"&&!task.blocker&&task.dependsOn.every(id=>allTasks(project.plan).find(t=>t.id===id)?.status==="done"));
  const milestones=active.flatMap(project=>project.plan.milestones.filter(m=>!m.signedOffAt&&milestoneDependencies(project.plan,m).every(parent=>parent.signedOffAt)).map(milestone=>({project,milestone,ready:milestone.deliverables.every(d=>d.acceptedAt)})));
  const workload=members.map(member=>({member,owned:entries.filter(({task})=>task.status!=="done"&&task.ownerId===member.id).length,assisting:entries.filter(({project,task})=>task.status!=="done"&&task.ownerId!==member.id&&(task.helperIds??project.helperIds??[]).includes(member.id)).length}));
  return {blocked,overdue,reviews,next,milestones,workload};
}
