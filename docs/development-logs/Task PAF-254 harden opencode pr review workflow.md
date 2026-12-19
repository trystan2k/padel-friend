---
title: PAF-254 Harden OpenCode PR review workflow
type: development-log
permalink: docs/development-logs/task-paf-254-harden-opencode-pr-review-workflow
---

# Development Log: PAF-254

## Metadata

- Task ID: PAF-254
- Date (UTC): 2026-12-19T00:00:00Z
- Project: padel-friend
- Branch: feature/PAF-254-harden-opencode-pr-review-workflow
- Commit: see branch (`fix: harden opencode pr review workflow` + review-fix commit)

## Objective

- Make the `/oc-review` GitHub workflow (OpenCode V2 + Z.ai GLM Coding Plan) safe and reliable to enable: no PR-controlled code or secret exposure, correct agent, Linux-safe config, exact full/incremental behavior.

## Implementation Summary

- Workflow rewritten: commenter permission checked via the collaborators API, open PRs only, exact commands `/oc-review` and `/oc-review full`, pinned checkout SHA and OpenCode 2.6.4 (v2 installer), job and step timeouts, failure comment with run link, review capped under GitHub's comment limit, job-level concurrency.
- Trust boundary: OpenCode runs in `oc/`, built from default-branch files only; the PR is checked out as data in `oc/pr`. Git output (`log`, `stat`, `diff`) is precomputed in a secret-free step into `oc/review/`; the agent has no shell. Symlinks in the PR checkout are removed.
- New `.github/opencode-review/opencode.jsonc` (no MCP, no plugins, deny-all permissions) and `pr-reviewer.md` (read/glob/grep/skill only, `zai-coding-plan/glm-5.4`).
- Incremental logic: marker anchored at end of the bot comment; full review on first run, `/oc-review full`, force-push, or when the base branch moved (merge-base no longer ancestor of last reviewed SHA).
- Root `opencode.jsonc`: provider key `zai` → `zai-coding-plan` so the GLM settings apply.

## Files Changed

- Workflow: `.github/workflows/opencode-review.yml`
- CI reviewer config: `.github/opencode-review/opencode.jsonc`, `.github/opencode-review/pr-reviewer.md`
- Repo config: `opencode.jsonc`
- Docs: `docs/plan/Plan PAF-254 Fix and harden OpenCode PR review workflow.md`, `docs/plan/PAF-254-findings.md`, this log

## Key Decisions

- No shell for the reviewer. A git allowlist (`git -C pr diff *`) still permits `--no-index`, `--output`, `--contents`, so env (including the API key) could leak and files be written. Precomputing the diff removes the class.
- CI-specific config instead of the repo's: the repo config targets macOS MCP binaries and the delivery-orchestrator agent (Claude models).
- MCP servers dropped for CI (user asked for repo settings; skills and AGENTS.md are loaded, MCPs are macOS-only and an attack surface).

## Validation Performed

- `actionlint` clean; `pnpm format:check` clean; pre-commit build/knip/typecheck/lint pass.
- `opencode debug agents` loads `pr-reviewer` from a simulated review dir.
- Local simulation (throwaway git repo) of full, incremental, nothing-new, force-push and base-moved range logic; jq marker regex with injected fake markers; symlink removal.
- Independent code review: 1 major, 2 minor, 1 nit, all fixed (see findings ledger).
- `pnpm complete-check` on the final state (see PR).

## Risks and Follow-ups

- No end-to-end run before merge: `issue_comment` workflows run only from the default branch and need `ZHIPU_API_KEY`. After merge, test on a PR: first `/oc-review` (full), second after a new commit (incremental), `/oc-review full`, force-push.
- Unverified: whether OpenCode accepts a project dir that is not a git repo and how `--standalone` picks the key from `ZHIPU_API_KEY`; the OpenCode pin (2.6.4) needs manual bumps.
- A review of a very large diff reads `full.diff` in chunks; quality depends on model context.
