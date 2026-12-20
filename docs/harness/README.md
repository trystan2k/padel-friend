# Delivery harness

How the OpenCode agent setup in this repo is put together, and why. The 2026-12 restructure followed Anthropic's "Unhobbling agent harnesses" guidance. The analysis is in `docs/harness-audit-2026-12-13.md`, and earlier designs are in git history (`git log -- docs/harness .opencode`).

## Design principles

- Give agents the goal, the reason and the completion criteria, and let them pick the steps. Rules stay only where order or completeness matters, and each says why.
- Verify finished work once, against objective criteria: `pnpm complete-check`, one independent review, OpenCode PR review (`/oc-review`). No per-step review rituals and no tool-usage compliance reports.
- Delegate only when it pays: a large fresh context, an independent view, or parallel work. Mechanical steps (git, Linear, gates, logs) run in the orchestrator through skills.
- Real boundaries live in permissions, not prose: reviewers can't edit, the planner writes only `docs/plan/*`, and risky shell commands ask first.
- Each rule lives in one place. `AGENTS.md` is injected into every session, including subagents, so agent files don't restate it.

## Layout

| Piece                | File                                                              | Role                                                                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project instructions | `AGENTS.md`                                                       | Stack, conventions, testing/gates, Serena usage. Loaded everywhere.                                                                                                                            |
| CI internals         | `docs/ci.md`                                                      | Read when changing CI or gate scripts.                                                                                                                                                         |
| Scope policy         | `docs/agents/completion-first.md`                                 | Scope classes, deferral rules, findings ledger format.                                                                                                                                         |
| Shared permissions   | `opencode.jsonc` → `permissions`                                  | `ask` for `rm -r*`, `sudo`, force-push; hides off-stack skills.                                                                                                                                |
| Primary              | `.opencode/agents/delivery-orchestrator.md`                       | Linear issue → reviewed PR. Does mechanical work itself.                                                                                                                                       |
| Primary              | `.opencode/agents/prd-planning-orchestrator.md`                   | PRD → approved vertical-slice Linear tasks.                                                                                                                                                    |
| Subagent             | `subagents/implementation-specialist`                             | Features, fixes and test work, with tests; fast gate green; no commits.                                                                                                                        |
| Subagent             | `subagents/code-review-specialist`                                | Independent final-diff review (correctness, security, architecture, conventions, tests). Read-only.                                                                                            |
| Subagent             | `subagents/ux-ui-reviewer-specialist`                             | Pencil fidelity, tokens, i18n, a11y. Only when UI changed. Read-only; can't save `.pen`.                                                                                                       |
| Subagent             | `subagents/execution-planner-specialist`                          | Plans for epics and non-obvious issues. Writes only `docs/plan/*`.                                                                                                                             |
| Command              | `.opencode/commands/release-preflight.md`                         | Read-only production release preflight.                                                                                                                                                        |
| Skill                | `.opencode/skills/delivery-workflow`                              | Linear, branch, commit, PR, `/oc-review`, merge and dev-log procedures.                                                                                                                        |
| Skill overrides      | `.opencode/skills/{git,gh-cli,brainstorming,modern-web-guidance}` | Same IDs as imported skills in `.agents/skills`; `.opencode/skills` wins. They shorten heavy skills or fix over-broad trigger descriptions and point to the imported file for full procedures. |

Subagent models are pinned in each agent's frontmatter. The orchestrator passes a different `model` only when the user names one.

## Imported skills

`.agents/skills/**` is installed from upstream sources (`skills-lock.json`) and is not edited in place. To change one, override it by ID in `.opencode/skills/`, or hide it with a `skill` deny in `opencode.jsonc`. Currently hidden: `cro-methodology`, `top-design`, `api-design`, `teach`, `improve-codebase-architecture`. Where an imported skill conflicts with `AGENTS.md`, `AGENTS.md` wins. Known examples are the CSS Modules and "Padel Buddy Web" references in `react-development` and `typescript-development`.

## Feedback loop

Agents note harness friction in `docs/plan/<ID>-harness-issues.md` during deliveries. Review these files, plus the time tables in final reports and the findings ledgers, before changing the harness. Then measure the next few deliveries before and after the change.
