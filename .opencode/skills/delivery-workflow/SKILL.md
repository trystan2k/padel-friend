---
name: delivery-workflow
description: Delivery conventions — Linear issue lookup and status moves, feature branches, per-unit commits, push, PR creation, Copilot review re-requests, findings ledger and development logs. Use when delivering a Linear issue or doing any of those steps on their own.
---

# Delivery workflow

Repo facts (base branch, branch and commit format, Linear team/project) are in `AGENTS.md` → Conventions. This skill covers how to carry them out. Scope and deferral rules: `docs/agents/completion-first.md`.

## Linear (`linear` CLI)

Load the `linear-cli` skill for flags you don't know. Common calls:

```bash
linear issue view PAF-123                       # title, description, AC, children
linear issue update PAF-123 --status "In Progress"
linear issue create --title "…" --description-file "$TMPDIR/desc.md" --team PadelFriend --project PadelFriend [--parent PAF-100]
```

- Statuses: `Ready → In Progress → In Review → Done`, plus `Blocked` and `Canceled`. Work that is implemented and awaiting review/merge is `In Review`. Move several issues in one shell command; the update output shows the resulting state, so no separate verification call is needed.
- Move a parent to `Done` only after merge and only when all its sub-issues are done and its acceptance criteria have evidence. A linked follow-up isn't evidence.
- New issue descriptions follow `docs/templates/task.md`. Write multi-line bodies to a temp file and pass `--description-file`.
- Follow-up issues for unfinished delivery work need explicit user approval (completion-first policy). User-requested new issues and planned breakdowns don't.

## Branch

**One branch and one PR per top-level parent issue (epic or standalone issue), named after the parent's ID and title. Never create a branch, PR or plan file for a sub-issue**: sub-issues are commits on the parent's branch, and the plan is `docs/plan/Plan <parent ID> <title>.md`. Before branching, run `linear issue view <ID>` and walk up to the parent; if a branch for the parent already exists (`git branch -a | grep <parent ID>`), continue on it.

Branch name depends on the parent's title, so fetch the issue first. Create from the remote base without touching local `main` (worktree-safe):

```bash
git fetch origin main
git switch -c feature/PAF-123-short-title origin/main   # carries uncommitted changes along
```

Reopened work continues on its existing branch instead of creating a duplicate.

## Commits

- One commit per unit of work (per task of an epic, per sub-issue), made when that unit's fast gate is green. Review fixes go in one `fix: address review findings` commit per fix round.
- Stage exactly that unit's files (`git add <paths>`), not `git add -A`: a sweep pulls in other units' files and scratch artifacts. Check `git status --porcelain` and mention unrelated user changes rather than committing, reverting or deleting them.
- Commit the plan (`docs/plan/Plan <ID> <title>.md`), findings ledger and development log with the delivery. `docs/plan/*-bundle.md` and `*.diff` are gitignored scratch files.
- Messages: Conventional Commits per commitlint. No issue IDs, no model or agent names.
- Let hooks finish, even when slow; never `--no-verify`.

## Push and PR

One PR per top-level parent, covering all its sub-issues; the PR body links the parent and lists its sub-issues. Move sub-issues to `In Review` with the parent when the PR opens.

Push needs the user's approval for the delivery (one approval covers the PR lifecycle, including later fix-round pushes). Push once per round: after the initial commits, then once per review/Copilot fix round, never per commit.

Create the PR with a quoted heredoc in a variable, so markdown, quotes and backticks survive shell quoting:

```bash
BODY=$(cat <<'EOF'
## Summary
…
## What changed
- **Area** — `path/to/file.ts`
## Tests
- `pnpm complete-check` green on <sha>
## Linear
Resolves <link to PAF-123>
EOF
)
gh pr create --base main --head "$(git branch --show-current)" --title "feat: short description" --body "$BODY"
```

Title has no issue ID; the body links the Linear issue. No model/agent names. Load `gh-cli` for other `gh` operations.

## Copilot review

- Copilot review is optional. Never request it when creating the PR. After the PR exists, ask the user whether to request it; on yes, request it as below, on no do nothing.
- Request (and any re-request) explicitly:
  - `gh copilot-review <owner>/<repo> <number>` if the extension exists; otherwise
  - `gh api /repos/<owner>/<repo>/pulls/<number>/requested_reviewers -f "reviewers[]=copilot-pull-request-reviewer[bot]" --method POST` (drop `[bot]` if that 422s). Don't post `@copilot review` comments.

## Merge

Only on the user's explicit, direct instruction — don't offer it as a follow-up question. The repo squash-merges. For stacked PRs: keep stacks 1–2 deep; after a base PR is squash-merged, `git rebase --onto origin/<base> <old-base-sha> <child>` (check `git log --oneline <old-base-sha>..<child>` first), push with `--force-with-lease`, and merge bottom-up once `gh pr view <n> --json mergeStateStatus` is `CLEAN`.

## Development log

Use the `memory-notes` skill. File: `docs/development-logs/Task <ID> <title>.md`; update it if it already exists. Sections: metadata (ID, date, project name, branch, commits), objective, implementation summary, files changed, key decisions, validation performed, risks and follow-ups. Record only what actually happened, including work done before any context compaction. Markdown only — no memory MCPs for dev logs.
