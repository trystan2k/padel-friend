# Plan PAF-254 — Fix and harden OpenCode PR review workflow

## Approach

Run OpenCode from a clean, trusted working dir so PR-controlled config/plugins/MCP/skills never load with the API key. The PR is checked out as a nested data dir (`oc/pr`) and read through git/read tools only.

Layout on the runner (inside `$GITHUB_WORKSPACE`):

- `trusted/` — default-branch checkout (source of `AGENTS.md`, skills, CI config).
- `oc/` — OpenCode cwd, built from `trusted/`: `opencode.jsonc` (CI config), `.opencode/agents/pr-reviewer.md`, `AGENTS.md`, `.agents/skills`, `.opencode/skills`, `pr-context.md` (untrusted PR title/body).
- `oc/pr/` — PR head checkout, full history.

New tracked files: `.github/opencode-review/opencode.jsonc`, `.github/opencode-review/pr-reviewer.md`. Edited: workflow, root `opencode.jsonc` (provider key).

## Acceptance criteria → evidence

| AC | Implementation | Evidence |
| -- | -------------- | -------- |
| Dedicated read-only reviewer agent | `pr-reviewer.md`: primary, `zai-coding-plan/glm-5.4`, deny-all then allow read/glob/grep/skill + `git -C pr <read-only>`; `--agent pr-reviewer` | `opencode debug agents/config` in a simulated `oc/` dir; actionlint |
| `--standalone`, pinned CLI, pinned checkout | `v2/install --version <pin>`, `--standalone --archived`, checkout SHA from other workflows | actionlint; grep |
| No PR-controlled code runs with the key | cwd is trusted `oc/`; PR only nested data; MCPs/plugins absent; shell denied except read-only git | config inspection via `opencode debug config` |
| Actor permission via API; closed PRs skipped | first step `collaborators/$ACTOR/permission` ∈ admin/maintain/write; job `if` has `issue.state == 'open'` | actionlint; review |
| MCP works on Linux or disabled | CI config has no `mcp` | config inspection |
| GLM provider config applies | root `opencode.jsonc` key `zai` → `zai-coding-plan`; same block in CI config | diff |
| Timeouts + failure feedback | job 25 min, review step 15 min; `if: failure()` comment with run link + reason file; empty key check | actionlint |
| Anchored marker, injection-resistant | marker regex anchored to end of comment, so a marker inside the review body never matches | local shell test of jq/sed pipeline |
| Exact command matching | job `if` compares body to `/oc-review` or `/oc-review full`; script uses `=` | review |
| Large diff / long output | prompt: stat first, per-file, exclude lockfiles; `tool_output` raised; comment capped < 60k chars | local test of truncation snippet |
| Incremental/full verified on a test PR | cannot run before merge (`issue_comment` runs from default branch) — logic verified by a local git-repo simulation of the range step; real-PR check listed as post-merge manual step in PR body | simulation output |

## Unavailable prerequisite

`issue_comment` workflows execute only from the default branch, and `ZHIPU_API_KEY` is repo-secret: end-to-end run on a real PR is possible only after merge. Stated honestly in the PR.

## Units

Single commit (one issue, one cohesive change): `fix: harden opencode pr review workflow`; plan/ledger/dev log committed separately as `docs:`.
