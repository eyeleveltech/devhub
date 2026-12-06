/** Runs once when the server starts. Starts the daily database backup unless DEV_HUB_DAILY_BACKUPS=0. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.DEV_HUB_DAILY_BACKUPS === "0") return;
  const [{ startDailyBackups }, { getStore }] = await Promise.all([import("./lib/daily-backups"), import("./lib/store")]);
  startDailyBackups(getStore);
}
