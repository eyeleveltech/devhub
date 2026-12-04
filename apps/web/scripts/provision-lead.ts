// Operator command: connect a GitHub account as a workspace Lead.
// Use it once to bootstrap a hosted workspace (sign-in is required there, and only a Lead can
// add accounts in Settings), or to recover when every Lead account is lost or disabled.
// It runs on the server against the configured database; it never opens a network endpoint.
//
//   pnpm account:lead --login <github-username> [--name "Team member name"] [--github-id <numeric id>]
//
// Docker (run as the app user): docker compose exec -u node devhub node --import tsx scripts/provision-lead.ts --login <github-username>
import { parseArgs } from "node:util";
import { z } from "zod";
import { getStore } from "../src/lib/store";
import { AccountStore } from "../src/lib/accounts";

const { values } = parseArgs({ options: { login: { type: "string" }, name: { type: "string" }, "github-id": { type: "string" }, help: { type: "boolean" } } });
if (values.help || !values.login) {
  console.log('Usage: pnpm account:lead --login <github-username> [--name "Team member name"] [--github-id <id>]');
  console.log("Links the GitHub account to the named team member (created as a Lead if missing) with Lead access.");
  process.exit(values.help ? 0 : 1);
}
const login = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/, "Use a valid GitHub username").parse(values.login);

async function resolveGitHubId(): Promise<{ id: number; login: string }> {
  if (values["github-id"]) return { id: z.coerce.number().int().positive().parse(values["github-id"]), login };
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "Dev-Hub" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}`, { headers, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`GitHub could not resolve "${login}" (HTTP ${response.status}). Pass --github-id to skip the lookup.`);
  return z.object({ id: z.number().int().positive(), login: z.string() }).parse(await response.json());
}

async function main() {
  const identity = await resolveGitHubId();
  const store = getStore(); const accounts = new AccountStore(store);
  const name = (values.name ?? identity.login).trim();
  const linked = accounts.list().find((a) => a.githubId === identity.id);
  let member = (linked && store.members().find((m) => m.id === linked.memberId)) ?? store.members().find((m) => m.name.toLowerCase() === name.toLowerCase());
  const created = !member;
  member ??= store.saveMember({ name, role: "Lead", hoursPerWeek: 0 });
  const account = accounts.provision({ githubId: identity.id, login: identity.login, memberId: member.id, role: "lead", projectIds: [], disabled: false });
  console.log(`${account.login} (GitHub ID ${account.githubId}) is now a Lead linked to team member "${member.name}"${created ? " (created; set capacity in Team & capacity)" : ""}.`);
  console.log("Existing sessions for this account were ended. Sign in with GitHub to continue.");
  store.close();
}
main().catch((error) => {
  console.error(error instanceof z.ZodError ? error.issues.map((i) => i.message).join("; ") : error instanceof Error ? error.message : error);
  process.exit(1);
});
