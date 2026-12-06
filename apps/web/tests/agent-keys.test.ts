import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { WorkspaceStore } from "../src/lib/store";
import { AccountStore } from "../src/lib/accounts";
import { accountForKey, AgentKeyStore, agentKeysPath, bearerToken, isUnused, MAX_ACTIVE_KEYS, ACTIONS_KEPT } from "../src/lib/agent-keys";

function setup() {
  const store = new WorkspaceStore(":memory:");
  const lead = store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 31 });
  const dev = store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 31 });
  const auth = new AccountStore(store);
  const leadAccount = auth.provision({ githubId: 1, login: "lead-fixture", memberId: lead.id, role: "lead", projectIds: [] });
  const devAccount = auth.provision({ githubId: 2, login: "dev-fixture", memberId: dev.id, role: "developer", projectIds: [] });
  return { store, auth, keys: new AgentKeyStore(":memory:"), leadAccount, devAccount };
}

test("an agent key is shown once, stored only as a hash, and acts for its account until revoked", () => {
  const { store, auth, keys, devAccount } = setup();
  try {
    const { key, token } = keys.create(devAccount.id, "Codex on my laptop");
    assert.match(token, /^dhk_[A-Za-z0-9_-]{43}$/);
    const raw = JSON.stringify(keys.db.prepare("SELECT * FROM agent_keys").all());
    assert.ok(!raw.includes(token) && !raw.includes(token.slice(4)), "the secret is never stored");
    assert.equal(accountForKey(keys, auth, token)?.account.id, devAccount.id);
    assert.equal(accountForKey(keys, auth, token)?.key.label, "Codex on my laptop");
    assert.ok(keys.key(key.id).lastUsedAt, "use is recorded");
    for (const bad of [null, "", "dhk_wrong", token.slice(4), `${token}x`, "x".repeat(200)]) assert.equal(accountForKey(keys, auth, bad), null);
    keys.revoke(key.id, { accountId: devAccount.id, lead: false });
    assert.equal(accountForKey(keys, auth, token), null, "revoked keys stop at once");
    assert.ok(keys.key(key.id).revokedAt);
  } finally { store.close(); keys.close(); }
});

test("keys stop when the account is disabled, and only the owner or a Lead revokes them", () => {
  const { store, auth, keys, devAccount, leadAccount } = setup();
  try {
    const mine = keys.create(devAccount.id, "Claude");
    const leads = keys.create(leadAccount.id, "Claude");
    assert.throws(() => keys.revoke(leads.key.id, { accountId: devAccount.id, lead: false }), /not found/);
    keys.revoke(mine.key.id, { accountId: leadAccount.id, lead: true });
    assert.equal(accountForKey(keys, auth, mine.token), null);
    const again = keys.create(devAccount.id, "Codex");
    const { id, ...rest } = devAccount; auth.provision({ ...rest, disabled: true });
    assert.equal(accountForKey(keys, auth, again.token), null, "a disabled account's keys stop working");
    assert.ok(accountForKey(keys, auth, leads.token));
  } finally { store.close(); keys.close(); }
});

test("a person has at most five active keys, labels are required, and actions keep the latest few", () => {
  const { store, keys, devAccount } = setup();
  try {
    assert.throws(() => keys.create(devAccount.id, "   "), /name/);
    const made = Array.from({ length: MAX_ACTIVE_KEYS }, (_, i) => keys.create(devAccount.id, `Key ${i}`));
    assert.throws(() => keys.create(devAccount.id, "One more"), /up to 5/);
    keys.revoke(made[0].key.id, { accountId: devAccount.id, lead: false });
    keys.create(devAccount.id, "Replacement");
    assert.equal(keys.list(devAccount.id).length, MAX_ACTIVE_KEYS + 1);
    assert.ok(keys.list(devAccount.id).at(-1)?.revokedAt, "revoked keys are listed last");
    for (let i = 0; i < ACTIONS_KEPT + 5; i++) keys.logAction(made[1].key.id, "start_task", `Started DEV-${i}`);
    const actions = keys.actions(made[1].key.id);
    assert.equal(actions.length, ACTIONS_KEPT);
    assert.equal(actions[0].summary, `Started DEV-${ACTIONS_KEPT + 4}`);
    const old = { ...made[2].key, createdAt: "2026-01-01T00:00:00.000Z", lastUsedAt: null };
    assert.equal(isUnused(old, new Date("2026-12-06T00:00:00Z")), true);
    assert.equal(isUnused(made[2].key), false);
  } finally { store.close(); keys.close(); }
});

test("the keys file lives beside the workspace database, outside the files backups copy", () => {
  assert.equal(agentKeysPath(":memory:"), ":memory:");
  const dir = mkdtempSync(path.join(tmpdir(), "devhub-keys-"));
  try {
    const file = agentKeysPath(path.join(dir, "dev-hub.sqlite"));
    assert.equal(file, path.join(dir, "agent-keys.sqlite"));
    const keys = new AgentKeyStore(file); const { token } = keys.create("account", "Claude"); keys.close();
    const reopened = new AgentKeyStore(file); assert.ok(reopened.resolve(token)); reopened.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("only a Bearer authorization header carries a key", () => {
  const req = (headers: Record<string, string>) => new Request("http://localhost/api/mcp", { method: "POST", headers });
  assert.equal(bearerToken(req({ authorization: "Bearer dhk_abc" })), "dhk_abc");
  assert.equal(bearerToken(req({ authorization: "bearer   dhk_abc  " })), "dhk_abc");
  assert.equal(bearerToken(req({ authorization: "Basic dhk_abc" })), null);
  assert.equal(bearerToken(req({ cookie: "devhub_session=abc" })), null);
});
