import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AppError } from "./workflow";
import type { Account, AccountStore } from "./accounts";

/**
 * Personal keys that let a person's AI agent (Claude Code, Codex, Antigravity…) act as that person.
 * Keys live in their own SQLite file next to the workspace database. Backups copy only the workspace
 * database, so restoring an old backup can never bring back a key that was revoked after it was taken.
 * Only a SHA-256 hash of each key is stored; the key itself is shown once, when it is created.
 */
export const MAX_ACTIVE_KEYS = 5;
export const ACTIONS_KEPT = 20;
export const UNUSED_AFTER_DAYS = 90;
const PREFIX = "dhk_";
const TOUCH_EVERY_MS = 60_000;

export type AgentKey = { id: string; accountId: string; label: string; createdAt: string; lastUsedAt: string | null; revokedAt: string | null };
export type AgentKeyAction = { tool: string; summary: string; at: string };
export const keyLabel = z.string().trim().min(1, "Give the key a name, such as 'Claude on my laptop'").max(60);

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
type Row = { id: string; account_id: string; label: string; created_at: string; last_used_at: string | null; revoked_at: string | null };
const decode = (r: Row): AgentKey => ({ id: r.id, accountId: r.account_id, label: r.label, createdAt: r.created_at, lastUsedAt: r.last_used_at, revokedAt: r.revoked_at });

/** The keys file sits beside the workspace database; an in-memory workspace gets in-memory keys. */
export function agentKeysPath(databasePath: string) {
  return databasePath === ":memory:" ? ":memory:" : path.join(path.dirname(databasePath), "agent-keys.sqlite");
}

export class AgentKeyStore {
  readonly db: DatabaseSync;
  constructor(readonly databasePath: string) {
    if (databasePath !== ":memory:") mkdirSync(path.dirname(databasePath), { recursive: true });
    this.db = new DatabaseSync(databasePath);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS agent_keys (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, label TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, last_used_at TEXT, revoked_at TEXT);
      CREATE INDEX IF NOT EXISTS agent_keys_account ON agent_keys(account_id);
      CREATE TABLE IF NOT EXISTS agent_key_actions (id INTEGER PRIMARY KEY AUTOINCREMENT, key_id TEXT NOT NULL, tool TEXT NOT NULL, summary TEXT NOT NULL, at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS agent_key_actions_key ON agent_key_actions(key_id, id);`);
  }
  close() { this.db.close(); }

  /** Creates a key and returns the only copy of its secret. */
  create(accountId: string, label: unknown, now = new Date()): { key: AgentKey; token: string } {
    const name = keyLabel.parse(label);
    const active = Number((this.db.prepare("SELECT COUNT(*) AS n FROM agent_keys WHERE account_id=? AND revoked_at IS NULL").get(accountId) as { n: number }).n);
    if (active >= MAX_ACTIVE_KEYS) throw new AppError(`You can have up to ${MAX_ACTIVE_KEYS} agent keys. Revoke one you no longer use first.`, 409);
    const token = PREFIX + randomBytes(32).toString("base64url");
    const key: AgentKey = { id: randomUUID(), accountId, label: name, createdAt: now.toISOString(), lastUsedAt: null, revokedAt: null };
    this.db.prepare("INSERT INTO agent_keys(id, account_id, label, token_hash, created_at) VALUES (?, ?, ?, ?, ?)").run(key.id, accountId, name, hash(token), key.createdAt);
    return { key, token };
  }

  /** Keys of one account, or every key when no account is given. Newest first, revoked last. */
  list(accountId?: string): AgentKey[] {
    const rows = (accountId
      ? this.db.prepare("SELECT * FROM agent_keys WHERE account_id=? ORDER BY revoked_at IS NOT NULL, created_at DESC").all(accountId)
      : this.db.prepare("SELECT * FROM agent_keys ORDER BY revoked_at IS NOT NULL, created_at DESC").all()) as Row[];
    return rows.map(decode);
  }

  key(id: string): AgentKey {
    const row = this.db.prepare("SELECT * FROM agent_keys WHERE id=?").get(id) as Row | undefined;
    if (!row) throw new AppError("Agent key not found", 404);
    return decode(row);
  }

  /** A person revokes their own keys; a Lead revokes anyone's. Revoking twice is harmless. */
  revoke(id: string, by: { accountId: string; lead: boolean }, now = new Date()): AgentKey {
    const key = this.key(id);
    if (key.accountId !== by.accountId && !by.lead) throw new AppError("Agent key not found", 404);
    if (!key.revokedAt) this.db.prepare("UPDATE agent_keys SET revoked_at=? WHERE id=? AND revoked_at IS NULL").run(now.toISOString(), id);
    return this.key(id);
  }

  /** Revokes every key of an account, for example when the account is removed. */
  revokeAccount(accountId: string, now = new Date()) {
    this.db.prepare("UPDATE agent_keys SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL").run(now.toISOString(), accountId);
  }

  /** The active key behind a secret, or null. Records when it was last used (at most once a minute). */
  resolve(token: string | null | undefined, now = new Date()): AgentKey | null {
    if (!token || !token.startsWith(PREFIX) || token.length > 100) return null;
    const row = this.db.prepare("SELECT * FROM agent_keys WHERE token_hash=? AND revoked_at IS NULL").get(hash(token)) as Row | undefined;
    if (!row) return null;
    if (!row.last_used_at || now.getTime() - Date.parse(row.last_used_at) >= TOUCH_EVERY_MS) {
      row.last_used_at = now.toISOString();
      this.db.prepare("UPDATE agent_keys SET last_used_at=? WHERE id=?").run(row.last_used_at, row.id);
    }
    return decode(row);
  }

  /** Remembers what an agent changed, keeping the latest few per key for the Settings page. */
  logAction(keyId: string, tool: string, summary: string, now = new Date()) {
    this.db.prepare("INSERT INTO agent_key_actions(key_id, tool, summary, at) VALUES (?, ?, ?, ?)").run(keyId, tool, summary.slice(0, 300), now.toISOString());
    this.db.prepare("DELETE FROM agent_key_actions WHERE key_id=? AND id NOT IN (SELECT id FROM agent_key_actions WHERE key_id=? ORDER BY id DESC LIMIT ?)").run(keyId, keyId, ACTIONS_KEPT);
  }
  actions(keyId: string): AgentKeyAction[] {
    return (this.db.prepare("SELECT tool, summary, at FROM agent_key_actions WHERE key_id=? ORDER BY id DESC").all(keyId) as AgentKeyAction[]).map((r) => ({ ...r }));
  }
}

/**
 * The account a key acts for, with the same checks as a browser session: the account must still exist,
 * be enabled and be linked to a current team member. Returns null for anything else.
 */
export function accountForKey(keys: AgentKeyStore, accounts: AccountStore, token: string | null | undefined, now = new Date()): { account: Account; key: AgentKey } | null {
  const key = keys.resolve(token, now);
  if (!key) return null;
  const account = accounts.list().find((a) => a.id === key.accountId && !a.disabled && accounts.workspace.members().some((m) => m.id === a.memberId));
  return account ? { account, key } : null;
}

/** Reads `Authorization: Bearer <key>`; nothing else (no cookies, no query string). */
export function bearerToken(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

/** True when a key has not been used for a long time, so a Lead can tidy it up. */
export function isUnused(key: AgentKey, now = new Date()) {
  const last = Date.parse(key.lastUsedAt ?? key.createdAt);
  return !key.revokedAt && now.getTime() - last > UNUSED_AFTER_DAYS * 86_400_000;
}
