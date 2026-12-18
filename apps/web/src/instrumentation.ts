/**
 * Runs once when the server starts. Starts the daily database backup unless DEV_HUB_DAILY_BACKUPS=0, and the
 * GitHub check that moves linked tasks when a GITHUB_TOKEN is set, unless DEV_HUB_GITHUB_SYNC=0.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getStore } = await import("./lib/store");
  if (process.env.DEV_HUB_DAILY_BACKUPS !== "0") (await import("./lib/daily-backups")).startDailyBackups(getStore);
  (await import("./lib/github-runner")).startGithubSync(getStore);
}
