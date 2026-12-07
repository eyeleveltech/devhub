import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { deliveryOverview } from "@/lib/delivery-overview";
import { StatusIcon } from "./ui";
import { isOverdue, plural, shortDate, type Member, type Project, type Task } from "@/lib/model";

type Entry = { project: Project; task: Task };
const SHOWN = 5;

/** One task as a single scannable line: key, title, where it belongs and the one fact that makes it need action. */
function WorkRow({ entry, members, detail, tone }: { entry: Entry; members: Member[]; detail: string; tone?: "late" | "warning" }) {
  const { project, task } = entry;
  const owner = members.find((m) => m.id === task.ownerId)?.name ?? "No owner yet";
  return <li className="work-row">
    <StatusIcon status={task.status} blocked={Boolean(task.blocker)} late={isOverdue(task)} />
    <span className="task-key">{task.key}</span>
    <span className="work-row-main">
      <Link className="work-row-title stretched" data-key={task.key} href={`/projects/${project.id}?task=${task.id}`}>{task.title}</Link>
      <span className="work-row-sub"><span className="work-row-meta">{project.title} · {owner}</span>{detail ? <span className={`work-row-detail${tone ? ` ${tone}` : ""}`}>{detail}</span> : null}</span>
    </span>
    <ChevronRight size={16} className="work-row-chevron" aria-hidden="true" />
  </li>;
}

function Group({ title, items, members, detail, tone, more }: { title: string; items: Entry[]; members: Member[]; detail: (entry: Entry) => string; tone?: (entry: Entry) => "late" | "warning" | undefined; more: string }) {
  if (!items.length) return null;
  return <section className="work-group" aria-label={title}>
    <h3 className="work-group-heading">{title}<span className="count">{items.length}</span></h3>
    <ul className="work-rows">{items.slice(0, SHOWN).map((entry) => <WorkRow key={entry.task.id} entry={entry} members={members} detail={detail(entry)} tone={tone?.(entry)} />)}</ul>
    {items.length > SHOWN ? <Link className="work-group-more" href={more}>{items.length - SHOWN} more <ChevronRight size={14} aria-hidden="true" /></Link> : null}
  </section>;
}

/** A steady colour per person, so the same teammate is recognisable across lists. */
export const avatarTone = (name: string) => `hsl(${[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)} 42% 46%)`;

const lateNote = (task: Task) => task.dueDate && isOverdue(task) ? ` · was due ${shortDate(task.dueDate)}` : "";

/** Attention lists for active work. Rendered on the Overview only when at least one plan is active. */
export function DeliveryAttention({ projects, members }: { projects: Project[]; members: Member[] }) {
  const view = deliveryOverview(projects, members);
  // A task appears once: blocked, in-review and startable work carries its lateness with it instead of repeating under Overdue.
  const listed = new Set([...view.blocked, ...view.reviews, ...view.next].map((e) => e.task.id));
  const overdue = view.overdue.filter((e) => !listed.has(e.task.id));
  const nothing = !view.blocked.length && !overdue.length && !view.reviews.length && !view.next.length;
  return <div className="overview-grid">
    <section className="panel" aria-labelledby="needs-action">
      <div className="panel-heading"><h2 id="needs-action">Needs action</h2><span className="subtle-label">Most urgent first</span></div>
      {nothing ? <p className="panel-empty">Nothing needs a decision. Approve the next plan or check Workload for free time.</p> : <>
        <Group title="Blocked" items={view.blocked} members={members} more="/my-work" detail={({ task }) => `${task.blocker}${lateNote(task)}`} tone={() => "warning"} />
        <Group title="Overdue" items={overdue} members={members} more="/workload" detail={({ task }) => `Was due ${shortDate(task.dueDate)}`} tone={() => "late"} />
        <Group title="Waiting for review" items={view.reviews} members={members} more="/reviews" detail={({ task }) => `${task.notes || "Submitted for review"}${lateNote(task)}`} tone={({ task }) => isOverdue(task) ? "late" : undefined} />
        <Group title="Ready to start" items={view.next} members={members} more="/my-work" detail={({ task }) => task.dueDate ? `${isOverdue(task) ? "Was due" : "Due"} ${shortDate(task.dueDate)}` : ""} tone={({ task }) => isOverdue(task) ? "late" : undefined} />
      </>}
    </section>
    <div className="overview-side">
      <section className="panel" aria-labelledby="next-checkpoints">
        <div className="panel-heading"><h2 id="next-checkpoints">Next checkpoints</h2></div>
        {view.milestones.length ? <ul className="side-rows">{view.milestones.slice(0, 6).map(({ project, milestone, ready }) => <li key={milestone.id}>
          <Link className="side-row-title stretched" href={`/projects/${project.id}`}>{milestone.title}</Link>
          <span className="side-row-meta">{project.title}</span>
          <span className={`side-row-state${ready ? " ready" : ""}`}>{ready ? "Ready for Lead sign-off" : project.trackingMode === "flexible" ? "Flexible work · verification in progress" : "Verification in progress"}</span>
        </li>)}</ul> : <p className="panel-empty">Every active milestone is signed off.</p>}
      </section>
      <section className="panel" aria-labelledby="who-works">
        <div className="panel-heading"><h2 id="who-works">Who is working on what</h2><Link className="text-link subtle-label" href="/workload">Workload</Link></div>
        {view.workload.length ? <ul className="side-rows people">{view.workload.map(({ member, owned, assisting }) => <li key={member.id}>
          <span className="avatar" aria-hidden="true" style={{ background: avatarTone(member.name) }}>{member.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span>
          <span><span className="side-row-title">{member.name}</span><span className="side-row-meta">{plural(owned, "open task")}{assisting ? ` · assisting on ${assisting}` : ""}</span></span>
          <span className="side-row-hours tabular">{member.hoursPerWeek > 0 ? `${member.hoursPerWeek} h/wk` : "No hours set"}</span>
        </li>)}</ul> : <p className="panel-empty">Add team members to see ownership. <Link className="text-link" href="/team">Open Team</Link></p>}
      </section>
    </div>
  </div>;
}
