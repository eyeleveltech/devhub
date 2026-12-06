import type { Viewer } from "./accounts";
import { isUnused, type AgentKey, type AgentKeyStore } from "./agent-keys";
import type { AccountStore } from "./accounts";
import type { WorkspaceStore } from "./store";

/** A key as people see it: never the secret, with who owns it and what it did lately. */
export type AgentKeyView = AgentKey & { owner: string; mine: boolean; unused: boolean; actions: { tool: string; summary: string; at: string }[] };

/** Your own keys; a Lead also sees everyone else's, to revoke ones that are lost or unused. */
export function agentKeyViews(viewer: Viewer, keys: AgentKeyStore, accounts: AccountStore, store: WorkspaceStore, now = new Date()): { mine: AgentKeyView[]; others: AgentKeyView[] } {
  if (viewer.id === "local") return { mine: [], others: [] };
  const all = accounts.list(); const members = store.members();
  const owner = (accountId: string) => { const a = all.find((x) => x.id === accountId); return (a && members.find((m) => m.id === a.memberId)?.name) ?? a?.login ?? "Removed account"; };
  const view = (k: AgentKey): AgentKeyView => ({ ...k, owner: owner(k.accountId), mine: k.accountId === viewer.id, unused: isUnused(k, now), actions: keys.actions(k.id) });
  return { mine: keys.list(viewer.id).map(view), others: viewer.role === "lead" ? keys.list().filter((k) => k.accountId !== viewer.id).map(view) : [] };
}
