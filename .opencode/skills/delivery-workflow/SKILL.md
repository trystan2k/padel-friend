---
name: delivery-workflow
description: Delivery conventions — Linear issue lookup and status moves, feature branches, the Pencil design contract for UI changes, per-unit commits, push, PR creation, OpenCode review (`/oc-review`) requests, replying to and resolving PR comments, findings ledger and development logs. Use when delivering a Linear issue or doing any of those steps on their own.
---

# Delivery workflow

Repo facts (base branch, branch and commit format, Linear team/project) are in `AGENTS.md` → Conventions. This skill covers how to carry them out. Scope and deferral rules: `docs/agents/completion-first.md`.

## Linear (`linear` CLI)

Load the `linear-cli` skill for flags you don't know. Common calls:

```bash
linear issue view PAF-123                       # title, description, AC, children
linear issue update PAF-123 --state "In Progress"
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

## Design contract

Applies to every change that touches UI (`src/**/*.tsx`, StyleX styles, `*.css`, `design-tokens/`, visible copy). The Pencil file is the design; code follows it. What counts as a match is the Pencil rule in `AGENTS.md`; tokens, components and the visual check are in the `design-system` skill, which is loaded for all UI work.

1. **Frame first.** Before writing UI code, open the exact Pencil frames for the screen and each state the change covers. The issue, `docs/design/clubhouse-approval-matrix.md` and Pencil give the frame IDs. No frame for a screen or state: ask the user; don't design it in code.
2. **Component first.** Map every part of the frame to its Pencil component and its code counterpart (`design-system` → `components.md`). Reuse it. When Pencil has a component that code lacks, build it as a shared component first, then use it. Don't restyle a copy inside a feature.
3. **Tokens only.** Every value comes from a token, by the frame's variable. An accidental off-scale value snaps to the nearest token. A genuinely new token needs the user's approval.
4. **See it.** Run the visual check (`design-system` → `visual-check.md`): the running screen next to its frame, in light and dark, for every state in scope.
5. **No silent differences.** Fix each one. Only the differences `AGENTS.md` allows (accessibility, responsive, i18n, font rendering) stay without asking, and they are listed in the report. Any other needs the user's approval, recorded in the findings ledger with the frame ID and the reason.

If Pencil can't be reached, UI work and UI review are **blocked**: ask the user to open `docs/design/padel-friend-clubhouse.pen` in the Pen app. Never guess design values and never report the check as passed or skipped.

`pnpm lint` enforces what a machine can see: `design-system/no-raw-style-value` and `design-system/no-raw-control`. Never raise a baseline in `.oxlintrc.json`. Removing old violations means lowering it. A disable comment needs a reason and is reported like any other difference.

## Commits

- One commit per unit of work (per task of an epic, per sub-issue), made when that unit's fast gate is green. Review fixes go in one `fix: address review findings` commit per fix round.
- Stage exactly that unit's files (`git add <paths>`), not `git add -A`: a sweep pulls in other units' files and scratch artifacts. Check `git status --porcelain` and mention unrelated user changes rather than committing, reverting or deleting them.
- Commit the plan (`docs/plan/Plan <ID> <title>.md`), findings ledger and development log with the delivery. `docs/plan/*-bundle.md` and `*.diff` are gitignored scratch files.
- Messages: Conventional Commits per commitlint. No issue IDs, no model or agent names.
- Let hooks finish, even when slow; never `--no-verify`.

## Push and PR

One PR per top-level parent, covering all its sub-issues; the PR body links the parent and lists its sub-issues. Move sub-issues to `In Review` with the parent when the PR opens.

Push needs the user's approval for the delivery (one approval covers the PR lifecycle, including later fix-round pushes). Push once per round: after the initial commits, then once per review fix round, never per commit.

Create the PR with a quoted heredoc in a variable, so markdown, quotes and backticks survive shell quoting:

```bash
BODY=$(cat <<'EOF'
## Summary
…
## What changed
- **Area** — `path/to/file.ts`
## Tests
- `pnpm complete-check` green on <sha>
## Design
| Screen / state | Pencil frame | Components | Light / dark checked |
Differences from Pencil: none | <difference, reason, approved by>
## Linear
Resolves <link to PAF-123>
EOF
)
gh pr create --base main --head "$(git branch --show-current)" --title "feat: short description" --body "$BODY"
```

The full body structure is `docs/templates/pull-request.md`; drop the Design section when no UI changed. Title has no issue ID; the body links the Linear issue. No model/agent names. Load `gh-cli` for other `gh` operations.

## OpenCode review (`/oc-review`)

- The review is optional and runs from `.github/workflows/opencode-review.yml`, triggered by a PR comment. Never request it when creating the PR. After the PR exists, and again after every later push to it, ask the user whether to request a (new) review: on yes request it as below, on no do nothing. An earlier yes does not carry over to later pushes.
- Request: `gh pr comment <number> --body "/oc-review"`. The body must be exactly that, nothing else. The first request reviews the whole PR; later ones review only commits added since the last review. Use `/oc-review full` only if the user asks for a full re-review.
- Push before requesting: the review covers the PR head at the time the workflow starts.
- Result: a PR review from `github-actions[bot]` with a main comment (status 🟢 Approved / 🟡 Needs attention / 🔴 Blocked, findings table) plus one inline comment per finding, some with a `suggestion` block. Follow progress with `gh run list --workflow opencode-review.yml -R <owner>/<repo>`. The workflow can fail or be skipped (fork PR, missing secret, unauthorised commenter); report that as unavailable, never as a completed review.

## PR comments

Every PR comment and suggestion, from any author, is closed out on the PR: reply with the outcome, then resolve its thread. A comment round is done when a re-query shows each thread has a reply and none you handled is unresolved.

- **Fixed:** name the pushed commit and what changed. Reply after the push, so the SHA exists.
- **Discarded** (dismissed or observed in the ledger): give the evidence or reason.
- **Blocked or awaiting a user decision:** reply with what it waits on and leave the thread unresolved.
- Findings only in a review body or a plain PR comment have no thread: answer them together in one PR comment.
- A thread someone else already resolved still gets its reply.

```bash
gh api graphql -f query='query($n:Int!){repository(owner:"trystan2k",name:"padel-friend"){pullRequest(number:$n){reviewThreads(first:100){nodes{id isResolved path comments(first:20){nodes{author{login} body}}}}}}}' -F n=<number>
gh api graphql -f query='mutation($t:ID!,$b:String!){addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:$t,body:$b}){comment{url}}}' -f t=<thread id> -f b='Fixed in <sha>: …'
gh api graphql -f query='mutation($t:ID!){resolveReviewThread(input:{threadId:$t}){thread{isResolved}}}' -f t=<thread id>
```

## Merge

Only on the user's explicit, direct instruction — don't offer it as a follow-up question. The repo squash-merges. For stacked PRs: keep stacks 1–2 deep; after a base PR is squash-merged, `git rebase --onto origin/<base> <old-base-sha> <child>` (check `git log --oneline <old-base-sha>..<child>` first), push with `--force-with-lease`, and merge bottom-up once `gh pr view <n> --json mergeStateStatus` is `CLEAN`.

## Development log

Use the `memory-notes` skill. File: `docs/development-logs/Task <ID> <title>.md`; update it if it already exists. Sections: metadata (ID, date, project name, branch, commits), objective, implementation summary, files changed, key decisions, validation performed, risks and follow-ups. Record only what actually happened, including work done before any context compaction. Markdown only — no memory MCPs for dev logs.
