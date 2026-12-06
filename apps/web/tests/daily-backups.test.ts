import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { backupDirectory, backupStatus, DAILY_KEPT, MANUAL_KEPT, runDailyBackup, runManualBackup } from "../src/lib/daily-backups";
import { WorkspaceStore } from "../src/lib/store";

function workspace() {
  const dir = mkdtempSync(path.join(tmpdir(), "devhub-backups-"));
  return { dir, store: new WorkspaceStore(path.join(dir, "dev-hub.sqlite")) };
}

test("a daily backup is a complete, readable copy, taken once per date", async () => {
  const { dir, store } = workspace();
  try {
    store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 31 });
    const first = await runDailyBackup(store, "2030-01-07");
    assert.equal(first?.name, "daily-2030-01-07.sqlite");
    assert.equal(await runDailyBackup(store, "2030-01-07"), null, "the same date is not copied twice");
    const copy = new DatabaseSync(path.join(backupDirectory(store), first!.name), { readOnly: true });
    try { assert.equal((copy.prepare("SELECT COUNT(*) AS n FROM team").get() as { n: number }).n, 1); } finally { copy.close(); }
    assert.ok(!readdirSync(backupDirectory(store)).some((n) => n.endsWith(".partial")), "no half-written files are left");
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("old daily and manual backups are pruned, and other files are left alone", async () => {
  const { dir, store } = workspace();
  try {
    const keep = path.join(backupDirectory(store), "before-restore-1-x.sqlite");
    await runDailyBackup(store, "2030-01-01");
    writeFileSync(keep, "restore snapshot");
    for (let day = 2; day <= DAILY_KEPT + 3; day++) await runDailyBackup(store, `2030-01-${String(day).padStart(2, "0")}`);
    for (let i = 0; i < MANUAL_KEPT + 2; i++) await runManualBackup(store, new Date(Date.UTC(2030, 0, 1, 10, i)));
    const names = readdirSync(backupDirectory(store));
    const daily = names.filter((n) => n.startsWith("daily-")).sort();
    assert.equal(daily.length, DAILY_KEPT);
    assert.equal(daily[0], `daily-2030-01-${String(DAILY_KEPT + 3 - DAILY_KEPT + 1).padStart(2, "0")}.sqlite`, "the oldest are removed");
    assert.equal(names.filter((n) => n.startsWith("manual-")).length, MANUAL_KEPT);
    assert.ok(names.includes("before-restore-1-x.sqlite"));
    const status = backupStatus(store);
    assert.equal(status.files.length, DAILY_KEPT + MANUAL_KEPT);
    assert.equal(status.lastError, null);
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("backups run one at a time and an in-memory workspace is skipped", async () => {
  const { dir, store } = workspace();
  try {
    const [a, b] = await Promise.all([runManualBackup(store, new Date(Date.UTC(2030, 0, 1, 9))), runDailyBackup(store, "2030-01-01")]);
    assert.ok(a && b);
    assert.equal(readdirSync(backupDirectory(store)).length, 2);
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
  const memory = new WorkspaceStore(":memory:");
  try {
    assert.equal(await runDailyBackup(memory, "2030-01-01"), null);
    await assert.rejects(runManualBackup(memory), /no database file/);
  } finally { memory.close(); }
});
