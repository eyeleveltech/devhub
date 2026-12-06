import { z } from "zod";
import { platformSchema, type Platform } from "./model";
import { AppError } from "./workflow";

/**
 * Bugs belong to a project. A developer reports bugs on projects they can open and works the bugs assigned
 * to them: Open → In progress → Fixed. A Lead checks the fix and verifies it or reopens it, and can close a
 * bug as "won't fix". Screenshots are links (no uploads).
 */
export * from "./bug-labels";
import { bugStates, environments, isClosed, severities, severityNames, type BugState } from "./bug-labels";
export const MAX_BUGS = 5000;

const link = z.string().trim().max(400).refine((s) => !s || /^https?:\/\/[^\s]+$/i.test(s), "Use a full link starting with https://");
const text = (max: number) => z.string().trim().max(max);
const details = {
  title: z.string().trim().min(3, "Give the bug a short title").max(160),
  severity: z.enum(severities),
  environment: z.enum(environments),
  platform: platformSchema.nullable().default(null),
  steps: text(4000).min(5, "Describe the steps to reproduce"),
  expected: text(1000).default(""),
  actual: text(1000).default(""),
  pageUrl: link.default(""),
  screenshotUrl: link.default(""),
  taskId: z.string().uuid().nullable().default(null),
};
export const bugInput = z.strictObject({ projectId: z.string().uuid(), ...details, assigneeId: z.string().uuid().nullable().default(null) });
export type BugInput = z.infer<typeof bugInput>;
// Edits name only the fields that change: no defaults here, or a partial edit would blank the fields it leaves out.
export const bugEditChanges = z.strictObject({
  title: details.title, severity: details.severity, environment: details.environment, platform: platformSchema.nullable(),
  steps: details.steps, expected: text(1000), actual: text(1000), pageUrl: link, screenshotUrl: link, taskId: z.string().uuid().nullable(),
}).partial();
const editable = bugEditChanges;
export const bugAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("edit"), version: z.number().int().positive(), changes: editable }),
  z.strictObject({ action: z.literal("assign"), version: z.number().int().positive(), assigneeId: z.string().uuid().nullable() }),
  z.strictObject({ action: z.literal("status"), version: z.number().int().positive(), status: z.enum(bugStates), note: text(2000).default("") }),
]);
export type BugAction = z.infer<typeof bugAction>;

export type BugEvent = { at: string; by: string; message: string };
export type Bug = Omit<BugInput, "platform"> & {
  platform: Platform | null;
  id: string; number: number; key: string; status: BugState;
  reportedBy: string; reportedByMemberId: string | null;
  /** The developer's note on what was changed. */
  fixNotes: string;
  /** The Lead's reason when reopening or closing without a fix. */
  reviewNotes: string;
  history: BugEvent[];
  createdAt: string; updatedAt: string; fixedAt: string | null; closedAt: string | null; version: number;
};
export type BugActor = { role: "lead" | "developer"; memberId: string | null; name: string };
export type BugContext = { memberIds: Set<string>; taskIds: Set<string>; memberName: (id: string | null) => string };

const HISTORY_KEPT = 100;
function record(bug: Bug, actor: BugActor, message: string, at: string) {
  bug.history = [...bug.history, { at, by: actor.name, message }].slice(-HISTORY_KEPT);
  bug.updatedAt = at;
}
function checkReferences(value: { assigneeId?: string | null; taskId?: string | null }, context: BugContext) {
  if (value.assigneeId && !context.memberIds.has(value.assigneeId)) throw new AppError("Choose an existing team member", 404);
  if (value.taskId && !context.taskIds.has(value.taskId)) throw new AppError("The linked task is not in this project", 404);
}

export function newBug(input: BugInput, number: number, actor: BugActor, context: BugContext, at = new Date().toISOString()): Bug {
  checkReferences(input, context);
  if (actor.role !== "lead" && input.assigneeId && input.assigneeId !== actor.memberId) throw new AppError("A Lead assigns bugs to other people", 403);
  const bug: Bug = { ...input, id: crypto.randomUUID(), number, key: `BUG-${number}`, status: "open", reportedBy: actor.name, reportedByMemberId: actor.memberId, fixNotes: "", reviewNotes: "", history: [], createdAt: at, updatedAt: at, fixedAt: null, closedAt: null, version: 1 };
  record(bug, actor, `Reported (${severityNames[input.severity].toLowerCase()})${input.assigneeId ? ` and assigned to ${context.memberName(input.assigneeId)}` : ""}`, at);
  return bug;
}

/** Applies one change after checking who may make it. Returns the updated bug and a line for the project log. */
export function applyBugAction(source: Bug, action: BugAction, actor: BugActor, context: BugContext, at = new Date().toISOString()): { bug: Bug; message: string } {
  if (action.version !== source.version) throw new AppError("This bug changed since you opened it. Refresh to see the latest version.", 409);
  const bug = structuredClone(source);
  const lead = actor.role === "lead";
  const mine = Boolean(actor.memberId) && bug.assigneeId === actor.memberId;
  let message: string;
  if (action.action === "edit") {
    const reporter = Boolean(actor.memberId) && bug.reportedByMemberId === actor.memberId;
    if (!lead && !mine && !reporter) throw new AppError("Only the reporter, the assignee or a Lead edits this bug", 403);
    if (!lead && isClosed(bug.status)) throw new AppError("A Lead reopens a closed bug before it changes", 403);
    checkReferences(action.changes, context);
    const changed = (Object.keys(action.changes) as (keyof typeof action.changes)[]).filter((k) => action.changes[k] !== undefined && JSON.stringify(action.changes[k]) !== JSON.stringify(bug[k]));
    if (!changed.length) return { bug: source, message: "" };
    Object.assign(bug, Object.fromEntries(changed.map((k) => [k, action.changes[k]])));
    message = action.changes.severity && changed.includes("severity") ? `Severity changed to ${severityNames[action.changes.severity].toLowerCase()}` : "Details updated";
  } else if (action.action === "assign") {
    checkReferences(action, context);
    if (action.assigneeId === bug.assigneeId) return { bug: source, message: "" };
    if (!lead) {
      const takes = action.assigneeId === actor.memberId && !bug.assigneeId;
      const releases = action.assigneeId === null && mine;
      if (!takes && !releases) throw new AppError("You can take an unassigned bug or give back your own. A Lead assigns everything else.", 403);
    }
    if (isClosed(bug.status)) throw new AppError("Reopen the bug before assigning it", 409);
    bug.assigneeId = action.assigneeId;
    if (!bug.assigneeId && bug.status === "in_progress") bug.status = "open";
    message = bug.assigneeId ? `Assigned to ${context.memberName(bug.assigneeId)}` : "Unassigned";
  } else {
    const { status, note } = action;
    if (status === bug.status) return { bug: source, message: "" };
    const from = bug.status;
    if (!lead) {
      const taking = !bug.assigneeId && from === "open" && status === "in_progress" && actor.memberId;
      if (!mine && !taking) throw new AppError("Only the assignee or a Lead changes this bug's status", 403);
      const allowed: Partial<Record<BugState, BugState[]>> = { open: ["in_progress", "fixed"], in_progress: ["open", "fixed"], fixed: ["in_progress"] };
      if (!allowed[from]?.includes(status)) throw new AppError(status === "verified" || status === "wont_fix" || isClosed(from) ? "A Lead checks fixes and closes bugs" : "That status change is not available", 403);
      if (taking) bug.assigneeId = actor.memberId;
    }
    if (status === "verified" && from !== "fixed") throw new AppError("Mark the bug fixed before verifying it", 409);
    if (status === "wont_fix" && !note) throw new AppError("Give a reason for closing without a fix, such as 'Duplicate of BUG-12'", 400);
    if ((status === "open" || status === "in_progress") && (from === "fixed" || isClosed(from)) && lead && !note) throw new AppError("Say what is still wrong when reopening", 400);
    bug.status = status;
    if (status === "fixed") { bug.fixedAt = at; bug.closedAt = null; if (note) bug.fixNotes = note; }
    else if (isClosed(status)) { bug.closedAt = at; if (note) bug.reviewNotes = note; }
    else { bug.closedAt = null; if (from === "fixed" || isClosed(from)) { bug.fixedAt = null; if (note) bug.reviewNotes = note; } }
    message = status === "fixed" ? "Marked fixed" : status === "verified" ? "Fix verified" : status === "wont_fix" ? "Closed without a fix" : (from === "fixed" || isClosed(from)) ? "Reopened" : status === "in_progress" ? "Work started" : "Moved back to open";
    if (note) message += `: ${note.length > 140 ? `${note.slice(0, 140)}…` : note}`;
  }
  bug.version += 1;
  record(bug, actor, message, at);
  return { bug, message: `${bug.key} ${message.charAt(0).toLowerCase()}${message.slice(1)}` };
}
