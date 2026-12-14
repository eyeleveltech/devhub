import { headers } from "next/headers";
import { accounts, agentKeys, appOrigin, authenticationRequired, pageViewer } from "@/lib/access";
import { agentKeyViews } from "@/lib/agent-key-views";
import { getStore } from "@/lib/store";
import { AgentKeysPanel } from "@/components/agent-keys-panel";
import { NotesEditor } from "@/components/notes-editor";

async function origin() {
  try { return appOrigin(); } catch {
    const h = await headers();
    const proto = h.get("x-forwarded-proto") === "https" ? "https" : "http";
    return `${proto}://${h.get("host") ?? "127.0.0.1:3100"}`;
  }
}

/** Connect a personal AI agent: keys, setup, what agents may do, and the team rules they follow. */
export default async function AgentsPage() {
  const viewer = await pageViewer(); const store = getStore(); const lead = viewer.role === "lead";
  const local = !authenticationRequired();
  const keys = agentKeyViews(viewer, agentKeys(), accounts(), store);
  return <>
    <div className="page-header"><div><h1>Agents</h1><p>Connect Claude Code, Codex, Antigravity or another agent that supports MCP. It works as you: it reads the team rules and project notes, then keeps your tasks and bugs up to date here while you work.</p></div></div>
    <ol className="agent-steps mb-8">
      <li><strong>Create a key</strong><p>One for each agent or computer. It carries your permissions, nothing more.</p></li>
      <li><strong>Paste the setup</strong><p>Dev Hub gives you the exact command or config for your agent.</p></li>
      <li><strong>Point the repository at Dev Hub</strong><p>Copy the block from a project&rsquo;s Notes tab into its AGENTS.md or CLAUDE.md, so every session checks Dev Hub on its own.</p></li>
      <li><strong>Ask your agent</strong><p>&ldquo;Check my work in Dev Hub and start the next task.&rdquo; In Claude Code, the commands /mcp__devhub__today, /mcp__devhub__start and /mcp__devhub__submit run the daily loop. Every change shows here with the agent&rsquo;s name.</p></li>
    </ol>
    <div className="stack">
      <AgentKeysPanel mine={keys.mine} others={keys.others} origin={await origin()} local={local} isLead={lead} />
      <section className="panel panel-pad agent-rules" aria-label="What agents can do">
        <div><h2>Your agent can</h2><ul>
          <li>Read your projects: plan, tasks, notes, open bugs and history, and pick your next task</li>
          <li>Start your tasks and submit them for review with notes and a PR link</li>
          <li>Flag and clear blockers, link pull requests</li>
          <li>Report bugs and work the bugs assigned to you</li>
          <li>Suggest a task the plan does not cover, for a Lead to decide</li>
          <li>Post a short status update on a project</li>
          {lead ? <><li>Accept other people's work submitted for review, or send it back with feedback, when you ask it to. Your own work you accept in the browser.</li><li>Add a new plan as a draft, and propose changes to a plan</li><li>Assign tasks and write project notes and team rules</li><li>Move a task's due date, or book several overdue tasks again at once, after showing you what else moves and you agree</li><li>Add a suggested task to the plan, or dismiss it with a reason, when you ask it to</li></> : null}
        </ul></div>
        <div><h2>Stays with a Lead, in the browser</h2><ul>
          <li>Approving a plan and applying a plan change</li>
          {lead ? null : <li>Accepting work as Done, or asking for changes</li>}
          {lead ? null : <li>Adding a suggested task to the plan, or dismissing it</li>}
          <li>Verifying, closing or reopening bugs</li>
          <li>Team, accounts, calendar and backups</li>
          {!lead ? <li>Creating or changing plans</li> : null}
        </ul></div>
      </section>
      <NotesEditor title="Team rules" description="Every agent reads these before working on any project, together with that project's own notes." initial={store.teamRules()} endpoint="/api/team-rules" canEdit={lead}
        placeholder={"- Never push to main; open a pull request.\n- Write commit messages in English.\n- Submit each task with the PR link and how to test it."} empty={lead ? "No team rules yet. Write the rules every agent should follow on every project." : "Your Lead has not written team rules yet."} />
    </div>
  </>;
}
