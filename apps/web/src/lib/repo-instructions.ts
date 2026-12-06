/**
 * A block to paste into a repository's AGENTS.md or CLAUDE.md. Coding agents read that file at the start of every
 * session, so the agent keeps Dev Hub up to date without anyone having to ask. It is committed to the repository
 * and shared by everyone who works there, so it names the project, never a person or a key.
 */
export function repoInstructions(project: { id: string; title: string }, link?: string) {
  return [
    "## Dev Hub",
    "",
    `This repository's work is planned and tracked in Dev Hub, project "${project.title}" (projectId: ${project.id}${link ? `, ${link}` : ""}).`,
    "Use the devhub MCP server. Each person connects it with their own key from the Agents page in Dev Hub.",
    "",
    "- At the start of every session, call devhub `whoami`, then `get_project` with this projectId. Follow the team rules and project notes it returns.",
    "- Work on tasks assigned to the person you act as (`my_work`). Call `start_task` before you begin one.",
    "- When a task is finished, call `submit_task` with what changed, how to check it, and the pull request link. A Lead accepts it in Dev Hub.",
    "- If you are blocked, record why with `update_task`. Report defects outside your task with `report_bug`.",
    "- If you find work the plan does not cover, call `suggest_task` instead of doing it unasked.",
    "- If devhub is not connected or refuses something, tell the person what it said. Do not work around it.",
  ].join("\n");
}
