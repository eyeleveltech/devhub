import { backup, DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { today } from "./model";
import type { WorkspaceStore } from "./store";

/**
 * Automatic database backups on the server. One copy a day (Indian date) plus copies a Lead takes by hand.
 * Each copy is a complete SQLite file in data/backups, written under a temporary name, checked, then renamed,
 * so a crash never leaves a half-written file that looks like a good backup.
 */
export const DAILY_KEPT = 14;
export const MANUAL_KEPT = 10;
const DAILY = /^daily-(\d{4}-\d{2}-\d{2})\.sqlite$/;
const MANUAL = /^manual-(\d{8}T\d{6}Z)\.sqlite$/;
export type BackupFile = { name: string; kind: "daily" | "manual"; createdAt: string; bytes: number };
export type BackupStatus = { directory: string; files: BackupFile[]; lastError: string | null; lastErrorAt: string | null };

let lastError: { message: string; at: string } | null = null;
/** The queue of copies; it always settles, so a failed copy never blocks or rejects the next one. */
let running: Promise<void> = Promise.resolve();

export function backupDirectory(store: WorkspaceStore) { return path.join(path.dirname(store.databasePath), "backups"); }

export function listBackups(directory: string): BackupFile[] {
  let names: string[];
  try { names = readdirSync(directory); } catch { return []; }
  return names.flatMap((name): BackupFile[] => {
    const kind = DAILY.test(name) ? "daily" : MANUAL.test(name) ? "manual" : null;
    if (!kind) return [];
    try { const stat = statSync(path.join(directory, name)); return [{ name, kind, createdAt: stat.mtime.toISOString(), bytes: stat.size }]; }
    catch { return []; }
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name));
}

export function backupStatus(store: WorkspaceStore): BackupStatus {
  const directory = backupDirectory(store);
  return { directory, files: listBackups(directory), lastError: lastError?.message ?? null, lastErrorAt: lastError?.at ?? null };
}

function prune(directory: string, pattern: RegExp, keep: number) {
  const old = readdirSync(directory).filter((n) => pattern.test(n)).sort().reverse().slice(keep);
  for (const name of old) { try { rmSync(path.join(directory, name)); } catch { /* A locked file is removed next time. */ } }
}

async function copy(store: WorkspaceStore, name: string): Promise<BackupFile> {
  const directory = backupDirectory(store);
  mkdirSync(directory, { recursive: true });
  const target = path.join(directory, name), partial = `${target}.partial`;
  rmSync(partial, { force: true });
  try {
    await backup(store.db, partial);
    // A single self-contained file (no -wal side files), proven to open and be intact before it counts.
    const check = new DatabaseSync(partial);
    try {
      check.exec("PRAGMA journal_mode=DELETE");
      const result = check.prepare("PRAGMA quick_check").get() as Record<string, unknown> | undefined;
      if (Object.values(result ?? {})[0] !== "ok") throw new Error("The backup copy failed its integrity check");
    } finally { check.close(); }
    renameSync(partial, target);
  } catch (error) { rmSync(partial, { force: true }); throw error; }
  finally { for (const side of ["-wal", "-shm", "-journal"]) rmSync(partial + side, { force: true }); }
  const stat = statSync(target);
  return { name, kind: name.startsWith("daily-") ? "daily" : "manual", createdAt: stat.mtime.toISOString(), bytes: stat.size };
}

function guarded(work: () => Promise<BackupFile | null>) {
  // One copy at a time: a scheduled run and a button press never write together.
  const next = running.then(work);
  running = next.then(() => undefined, () => undefined);
  return next.then((file) => { lastError = null; return file; }, (error: unknown) => {
    lastError = { message: error instanceof Error ? error.message : String(error), at: new Date().toISOString() };
    throw error;
  });
}

/** Takes today's backup unless it exists. Returns the new file, or null when today is already covered. */
export function runDailyBackup(store: WorkspaceStore, date = today()) {
  return guarded(async () => {
    if (store.databasePath === ":memory:") return null;
    const name = `daily-${date}.sqlite`;
    if (listBackups(backupDirectory(store)).some((f) => f.name === name)) return null;
    const file = await copy(store, name);
    prune(backupDirectory(store), DAILY, DAILY_KEPT);
    return file;
  });
}

/** A Lead's "Back up now". */
export function runManualBackup(store: WorkspaceStore, now = new Date()) {
  return guarded(async () => {
    if (store.databasePath === ":memory:") throw new Error("This workspace has no database file to back up");
    const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const file = await copy(store, `manual-${stamp}.sqlite`);
    prune(backupDirectory(store), MANUAL, MANUAL_KEPT);
    return file;
  }) as Promise<BackupFile>;
}

const HOUR = 60 * 60_000;
/** Checks at start-up and then every hour, so the first check after midnight takes the day's copy. */
export function startDailyBackups(store: () => WorkspaceStore) {
  const g = globalThis as typeof globalThis & { __devHubBackups?: NodeJS.Timeout };
  if (g.__devHubBackups) return;
  const tick = () => { runDailyBackup(store()).catch((error) => console.error("Dev Hub daily backup failed:", error)); };
  g.__devHubBackups = setInterval(tick, HOUR); g.__devHubBackups.unref();
  setTimeout(tick, 30_000).unref(); // after start-up, once the server is answering requests
}
