import { z } from "zod";
import { allTasks, projectRepositories, type CodeEvidence, type Project, type Task } from "./model";

/**
 * GitHub moves the work. A pull request whose title or branch names a task key (DEV-012, dev-12-login)
 * is linked to that task. Opening it starts the task; marking it ready for review, or merging it,
 * submits the task for review with the pull request as evidence. Dev Hub only reacts to a change it
 * sees, never to a state it already recorded, so a Lead's "request changes" is not undone by the next
 * check. Pull requests last updated before the first check are left alone.
 */
export const GITHUB_SYNC_MINUTES = 5;

export type PullState = "draft" | "ready" | "merged" | "closed";
export type PullSummary = { repositoryUrl: string; number: number; title: string; url: string; state: PullState; branch: string; sha: string; author: string | null; updatedAt: string };
export type GithubMove = { taskId: string; key: string; pull: PullSummary; start: boolean; submit: boolean; checks?: string };

const pulls = z.array(z.object({
  number: z.number().int().positive(), title: z.string().max(1000), html_url: z.string().url(), state: z.string(),
  draft: z.boolean().optional(), merged_at: z.string().nullable().optional(), updated_at: z.string(),
  head: z.object({ ref: z.string().max(300), sha: z.string().max(64) }), user: z.object({ login: z.string() }).nullable().optional(),
}));

export function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "Dev-Hub" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return headers;
}

/** The 50 most recently updated pull requests in a repository, newest first. */
export async function recentPulls(repositoryUrl: string, fetcher: typeof fetch = fetch): Promise<PullSummary[]> {
  const path = new URL(repositoryUrl).pathname;
  const response = await fetcher(`https://api.github.com/repos${path}/pulls?state=all&sort=updated&direction=desc&per_page=50`, { headers: githubHeaders(), cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(response.status === 404 ? `${path.slice(1)}: repository unavailable. Check the token's access to it.` : `${path.slice(1)}: GitHub refused the request (${response.status}).`);
  return pulls.parse(await response.json()).map((p) => ({
    repositoryUrl, number: p.number, title: p.title, url: p.html_url,
    state: p.merged_at ? "merged" : p.state === "open" ? (p.draft ? "draft" : "ready") : "closed",
    branch: p.head.ref, sha: p.head.sha, author: p.user?.login ?? null, updatedAt: p.updated_at,
  }));
}

/** "DEV-012" and "dev-12" are the same key. */
const normal = (prefix: string, number: string) => `${prefix.toUpperCase()}-${Number(number)}`;
const KEY = /(?<![A-Za-z0-9])([A-Za-z]{2,10})[-_](\d{1,5})(?![0-9])/g;

/** Task keys named in a pull request's title or branch, in the order they appear. */
export function keysIn(pull: Pick<PullSummary, "title" | "branch">): string[] {
  const found: string[] = [];
  for (const text of [pull.title, pull.branch]) for (const match of text.matchAll(KEY)) { const key = normal(match[1], match[2]); if (!found.includes(key)) found.push(key); }
  return found;
}

/** The state Dev Hub last recorded for a linked pull request, or null when nothing is linked. */
export function recordedState(link: CodeEvidence | undefined): PullState | "unknown" | null {
  if (!link) return null;
  if (link.state === "merged") return "merged";
  if (link.state === "closed") return "closed";
  if (link.state === "open") return link.draft ? "draft" : "ready";
  return "unknown";
}

function sameRepository(a: string, b: string) { return a.toLowerCase() === b.toLowerCase(); }

/** What to do with each task a pull request names. A pure decision, so it can be checked without GitHub. */
export function planMoves(project: Project, pullList: PullSummary[], since: string): GithubMove[] {
  if (project.status !== "active" || project.archivedAt) return [];
  const repos = projectRepositories(project).map((r) => r.url);
  const byKey = new Map(allTasks(project.plan).map((t) => { const [prefix, number] = t.key.split("-"); return [normal(prefix, number ?? ""), t] as const; }));
  const moves: GithubMove[] = [];
  const seen = new Set<string>();
  for (const pull of pullList) {
    if (pull.updatedAt < since || pull.state === "closed" || !repos.some((r) => sameRepository(r, pull.repositoryUrl))) continue;
    for (const key of keysIn(pull)) {
      const task = byKey.get(key);
      if (!task || seen.has(task.id)) continue;
      const link = task.codeLink;
      if (link && !(link.kind === "pull" && link.number === pull.number && sameRepository(link.repositoryUrl, pull.repositoryUrl))) continue; // linked to other work
      seen.add(task.id);
      const before = recordedState(link);
      if (before === pull.state) continue;
      const fresh = before === null || before === "unknown";
      const start = task.status === "ready";
      const submit = (pull.state === "ready" && (fresh || before === "draft")) || (pull.state === "merged" && before !== "merged");
      moves.push({ taskId: task.id, key: task.key, pull, start, submit: submit && (task.status === "ready" || task.status === "in_progress") });
    }
  }
  return moves;
}

/** The link Dev Hub keeps for a pull request, keeping the check results it already has. */
export function linkFor(task: Task, pull: PullSummary): CodeEvidence {
  const base = task.codeLink?.kind === "pull" && task.codeLink.number === pull.number ? task.codeLink : undefined;
  return { ...base, url: `${pull.repositoryUrl}/pull/${pull.number}`, repositoryUrl: pull.repositoryUrl, kind: "pull", number: pull.number, title: pull.title.slice(0, 1000), state: pull.state === "merged" ? "merged" : pull.state === "closed" ? "closed" : "open", draft: pull.state === "draft", headSha: /^[a-f0-9]{40,64}$/.test(pull.sha) ? pull.sha : base?.headSha, syncedAt: new Date().toISOString(), error: undefined };
}
