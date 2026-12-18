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
    "- Put the task key in the branch name and the pull request title, for example `dev-012-login` and `DEV-012: Login screen`. Dev Hub then links the pull request to the task.",
    "- Open the pull request as a draft while the work is unfinished. When Dev Hub's GitHub check is on, opening it starts the task, and marking it ready for review (or merging it) submits the task for review.",
    "- When a task is finished, mark its pull request ready for review, or call `submit_task` with what changed, how to check it, and the pull request link. A Lead accepts it in Dev Hub.",
    "- If you are blocked, record why with `update_task`. Report defects outside your task with `report_bug`.",
    "- If you find work the plan does not cover, call `suggest_task` instead of doing it unasked.",
    "- If devhub is not connected or refuses something, tell the person what it said. Do not work around it.",
  ].join("\n");
}
