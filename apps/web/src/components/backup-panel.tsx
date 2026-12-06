"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DatabaseBackup } from "lucide-react";
import type { BackupFile } from "@/lib/daily-backups";
import { Badge, Button, Message, mutate } from "./ui";

const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const STALE_MS = 36 * 60 * 60_000;

/** Lead-only: the server's automatic daily backups, and a button to take one now. */
export function BackupPanel({ files, lastError, lastErrorAt, dailyKept, manualKept, enabled, now }: { files: BackupFile[]; lastError: string | null; lastErrorAt: string | null; dailyKept: number; manualKept: number; enabled: boolean; now: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [done, setDone] = useState("");
  const latest = files[0];
  const daily = files.filter((f) => f.kind === "daily");
  const stale = !latest || now - new Date(latest.createdAt).valueOf() > STALE_MS;
  const tone = lastError ? "danger" : !enabled ? "neutral" : stale ? "warning" : "success";
  const label = lastError ? "Last backup failed" : !enabled ? "Daily backups off" : !latest ? "No backup yet" : stale ? "Out of date" : "Up to date";
  async function backupNow() {
    setBusy(true); setError(""); setDone("");
    try { const { backup } = await mutate<{ backup: BackupFile }>("/api/backups", {}); setDone(`Backup saved on the server: ${backup.name} (${size(backup.bytes)}).`); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not back up"); } finally { setBusy(false); }
  }
  return <section className="panel panel-pad form-stack" aria-labelledby="backups-title">
    <div className="section-heading" style={{ marginBottom: 0 }}><div><h2 id="backups-title">Automatic backups</h2><p>{enabled ? `Every day the server saves a full copy of the database. The last ${dailyKept} days are kept, plus your last ${manualKept} manual backups.` : "Daily backups are turned off on this server (DEV_HUB_DAILY_BACKUPS=0). Manual backups still work."} A backup is also taken before every deploy.</p></div><Badge tone={tone}>{label}</Badge></div>
    {lastError ? <Message error>The last backup failed{lastErrorAt ? ` at ${when(lastErrorAt)}` : ""}: {lastError}. It is retried every hour.</Message> : null}
    {error ? <Message error>{error}</Message> : null}
    {done ? <Message>{done}</Message> : null}
    {latest ? <ul className="backup-list">{files.slice(0, 6).map((f) => <li key={f.name}><span>{when(f.createdAt)}</span><span className="subtle-label">{f.kind === "daily" ? "Daily" : "Manual"}</span><span className="subtle-label">{size(f.bytes)}</span></li>)}</ul>
      : <p className="subtle-label">No backups yet. The first daily backup runs shortly after the server starts.</p>}
    {files.length > 6 ? <p className="subtle-label">{files.length - 6} older {files.length - 6 === 1 ? "backup" : "backups"} on the server · {daily.length} daily in total</p> : null}
    <p className="subtle-label">Backups stay on the server in <code>data/backups</code>. To restore one, stop Dev Hub on the server and replace <code>dev-hub.sqlite</code> with the backup file. For a copy you can keep elsewhere, use &ldquo;Download workspace backup&rdquo; below.</p>
    <div className="form-foot"><Button onClick={backupNow} busy={busy}><DatabaseBackup size={16} />Back up now</Button></div>
  </section>;
}
