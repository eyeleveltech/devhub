import { AccountStore } from "./accounts";
import { syncCodeEvidence } from "./github-evidence";
import { GITHUB_SYNC_MINUTES, linkFor, planMoves, recentPulls, type PullSummary } from "./github-sync";
import { allTasks, projectRepositories } from "./model";
import { type WorkspaceStore } from "./store";
import { AppError } from "./workflow";

type Options = { projectId?: string; fetcher?: typeof fetch };

/**
 * One check of GitHub for every active project, or one project. Records when it ran and what went wrong;
 * a failing repository never stops the others. Returns how many tasks it changed and the problems.
 */
export async function syncGithubWork(store: WorkspaceStore, { projectId, fetcher = fetch }: Options = {}): Promise<{ changed: number; errors: string[] }> {
  const state = store.githubSync(); const since = state.since ?? new Date().toISOString();
  if (!state.since) store.setGithubSync({ ...state, since });
  const active = store.projects().filter((p) => p.status === "active" && !p.archivedAt);
  const users = new Map<string, number>();
  for (const p of active) for (const r of projectRepositories(p)) users.set(r.url.toLowerCase(), (users.get(r.url.toLowerCase()) ?? 0) + 1);
  const accounts = new AccountStore(store).list().filter((a) => !a.disabled);
  const memberForLogin = (login: string | null) => login ? accounts.find((a) => a.login.toLowerCase() === login.toLowerCase())?.memberId ?? null : null;
  const cache = new Map<string, Promise<PullSummary[]>>();
  const errors: string[] = []; let changed = 0;
  for (const project of active.filter((p) => !projectId || p.id === projectId)) {
    const pulls: PullSummary[] = [];
    for (const repo of projectRepositories(project)) {
      if ((users.get(repo.url.toLowerCase()) ?? 0) > 1) { errors.push(`${repo.url} is connected to more than one project, so GitHub does not move its tasks.`); continue; }
      const key = repo.url.toLowerCase();
      if (!cache.has(key)) cache.set(key, recentPulls(repo.url, fetcher));
      try { pulls.push(...await cache.get(key)!); } catch (error) { errors.push(error instanceof Error ? error.message : `${repo.url}: GitHub could not be reached.`); }
    }
    const moves = planMoves(project, pulls, since);
    for (const move of moves.filter((m) => m.submit)) {
      const task = allTasks(project.plan).find((t) => t.id === move.taskId)!;
      const evidence = await syncCodeEvidence(linkFor(task, move.pull), fetcher);
      if (!evidence.error && evidence.checkSummary) move.checks = evidence.checkSummary;
    }
    try { if (store.applyGithubMoves(project.id, moves, memberForLogin)) changed += moves.length; }
    catch (error) { if (error instanceof AppError) errors.push(`${project.title}: ${error.message} It is tried again on the next check.`); else throw error; }
  }
  store.setGithubSync({ since, lastRunAt: new Date().toISOString(), lastError: errors.length ? [...new Set(errors)].join(" ").slice(0, 2000) : null });
  return { changed, errors };
}

/** Whether the server checks GitHub on its own: it needs a token, and DEV_HUB_GITHUB_SYNC=0 turns it off. */
export function githubSyncEnabled() { return Boolean(process.env.GITHUB_TOKEN) && process.env.DEV_HUB_GITHUB_SYNC !== "0"; }

/** Checks GitHub a minute after start-up, then every few minutes. Never runs two checks at once. */
export function startGithubSync(store: () => WorkspaceStore) {
  const g = globalThis as typeof globalThis & { __devHubGithub?: NodeJS.Timeout };
  if (g.__devHubGithub || !githubSyncEnabled()) return;
  let running = false;
  const tick = () => {
    if (running) return; running = true;
    syncGithubWork(store()).catch((error) => console.error("Dev Hub GitHub check failed:", error)).finally(() => { running = false; });
  };
  g.__devHubGithub = setInterval(tick, GITHUB_SYNC_MINUTES * 60_000); g.__devHubGithub.unref();
  setTimeout(tick, 60_000).unref();
}
