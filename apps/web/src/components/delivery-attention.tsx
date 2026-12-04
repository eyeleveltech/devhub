import Link from "next/link";
import { deliveryOverview } from "@/lib/delivery-overview";
import { plural, shortDate, type Member, type Project, type Task } from "@/lib/model";
import { Badge } from "./ui";

type Entry = { project: Project; task: Task };

function TaskList({ title, items, empty, detail, members }: { title: string; items: Entry[]; empty: string; detail: (entry: Entry) => string; members: Member[] }) {
  return <section className="panel">
    <div className="panel-heading"><h2>{title}</h2>{items.length ? <Badge>{items.length}</Badge> : null}</div>
    {items.length ? items.slice(0, 6).map((entry) => <article className="review-row" key={entry.task.id}>
      <div><h3>{entry.task.key} · {entry.task.title}</h3><p>{entry.project.title} · {members.find((m) => m.id === entry.task.ownerId)?.name ?? "No owner yet"}</p>{detail(entry) ? <p>{detail(entry)}</p> : null}</div>
      <Link className="button quiet" href={`/projects/${entry.project.id}?task=${entry.task.id}`}>Open task</Link>
    </article>) : <p className="subtle-label" style={{ padding: 20 }}>{empty}</p>}
    {items.length > 6 ? <p className="subtle-label" style={{ padding: "0 24px 20px" }}>{items.length - 6} more in My Work and project workspaces.</p> : null}
  </section>;
}

/** Attention lists for active work. Rendered on the Overview only when at least one plan is active. */
export function DeliveryAttention({ projects, members }: { projects: Project[]; members: Member[] }) {
  const view = deliveryOverview(projects, members);
  return <div className="stack" style={{ marginBottom: 32 }}>
    {view.blocked.length ? <TaskList title="Blocked" items={view.blocked} members={members} empty="" detail={({ task }) => task.blocker} /> : null}
    {view.overdue.length ? <TaskList title="Overdue" items={view.overdue} members={members} empty="" detail={({ task }) => `Was due ${shortDate(task.dueDate)}`} /> : null}
    <TaskList title="Waiting for review" items={view.reviews} members={members} empty="Nothing is waiting for a review decision." detail={({ task }) => task.notes} />
    <TaskList title="Ready to start" items={view.next} members={members} empty="No unblocked work is ready. Check blocked tasks or approve the next plan." detail={() => ""} />
    <section className="panel"><div className="panel-heading"><h2>Next checkpoints</h2></div>
      {view.milestones.length ? view.milestones.slice(0, 8).map(({ project, milestone, ready }) => <article className="review-row" key={milestone.id}>
        <div><h3>{milestone.title}</h3><p>{project.title} · {project.trackingMode === "flexible" ? "Flexible work, no promised date" : "Scheduled delivery"}</p><Badge tone={ready ? "info" : "neutral"}>{ready ? "Ready for Lead sign-off" : "Verification in progress"}</Badge></div>
        <Link className="button quiet" href={`/projects/${project.id}`}>Open milestone</Link>
      </article>) : <p className="subtle-label" style={{ padding: 20 }}>Every active milestone is signed off.</p>}
    </section>
    <section className="panel"><div className="panel-heading"><h2>Who is working on what</h2></div>
      {view.workload.length ? view.workload.map(({ member, owned, assisting }) => <article className="review-row" key={member.id}>
        <div><h3>{member.name}</h3><p>{plural(owned, "open task")} owned{assisting ? ` · assisting on ${assisting}` : ""}</p></div>
        <Badge>{member.hoursPerWeek > 0 ? `${member.hoursPerWeek} h/week scheduled` : "Capacity not set"}</Badge>
      </article>) : <p className="subtle-label" style={{ padding: 20 }}>Add team members to see ownership. <Link className="text-link" href="/team">Open Team</Link></p>}
    </section>
  </div>;
}
