# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A small in-house development team at a studio: one Lead and about five developers (full-stack, frontend, backend, QA). The Lead plans projects, approves plans, assigns work, reviews and accepts deliverables, and watches who is free or overbooked. Developers open their assigned tasks, start them, flag blockers, link pull requests and submit work for review. Each developer may also work through their own AI coding agent (Claude Code, Codex, Antigravity), which reads and updates Dev Hub over MCP. The team works Monday to Saturday, 10:00–18:30, with the 2nd and 4th Saturday off, on office monitors for long sessions.

## Product Purpose

Dev Hub turns a project brief or an AI-made plan file into milestones, deliverables and tasks with forecast dates based on real team capacity, then tracks that work to an accepted, evidenced result. Success: the team stops keeping a second tracker; the Lead sees in seconds what is late, blocked or waiting for a decision; nothing is called done without a named review of recorded evidence.

## Positioning

Plans come from the brief (or the team's own AI chat) and are scheduled against real people, office calendar and leave, not guessed dates. Every delivery claim is tied to evidence and a named reviewer. The team's own AI agents work inside the same plan instead of beside it.

## Operating Context

Self-hosted (Docker) at the studio's own domain with staging and production; GitHub sign-in; SQLite storage with daily backups. Used beside code editors, GitHub pull requests and AI chats. Rituals: plan approval, daily check of My Work and Reviews, weekly look at Workload, milestone sign-off.

## Capabilities and Constraints

Projects (planner or uploaded plan file, drafts, approval, revisions, archive), milestones, deliverables with acceptance checks, tasks with owners, dependencies, blockers and evidence links; My Work; Reviews; Workload with leave and office calendar; Bugs; Repositories (GitHub PR metadata); Agents (MCP keys, team rules, task suggestions); activity history; backups. Roles: Lead and Developer. Not in scope: timesheets, file uploads, notifications (not built yet), task comments (not built yet).

Terminology is fixed (see docs/design/DESIGN.md §1): Project, Milestone, Deliverable, Task, Target, Forecast, Accepted.

## Brand Commitments

Name **Dev Hub** (with a space). Design manual: docs/design/DESIGN.md section 14. Confirmed 7 Dec 2026 by the user for the redesign: the closest look is Linear, designed dark first (light follows, and the computer's setting picks by default). It must feel modern and premium: layered surfaces with real depth, soft light and shadow, and smooth motion. Not flat or plain boxes, and not "printed paper" or form-style worlds, which the user rejected as old-fashioned. Still calm rather than flashy, information density kept, a brand accent colour welcome. The redesign may change layouts as well as the look.

## Evidence on Hand

Real product: the running application and its seeded test workspace. No customer logos, testimonials or metrics exist; none may be invented.

## Product Principles

- The next action is obvious on every screen.
- Status, forecast and acceptance are separate facts and never merged into one badge.
- Density serves people who use it all day; nothing hides behind hover alone.
- Agents and people see the same plan and the same rules.

## Accessibility & Inclusion

WCAG 2.2 AA contrast in both themes, full keyboard operation, visible focus, reduced-motion support, 44px touch targets on coarse pointers.
