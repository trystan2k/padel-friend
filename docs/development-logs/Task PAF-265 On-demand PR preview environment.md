# PAF-265 — On-demand PR preview environment

## Metadata

- Task: PAF-265
- Date: 2026-12-23
- Project: PadelFriend
- Branch: `feature/PAF-265-on-demand-pr-preview`
- Commits: `108d2883` (feature), `e9fb62a9` (review fixes), plus the closing docs commit

## Objective

Make a preview that works, deployed on demand from any PR. The earlier release preview (PAF-180, PAF-255) was never deployed: workflow disabled, GitHub `preview` environment empty.

## Implementation summary

- `/deploy-preview` PR comment from a write-access user deploys that head to the separate Worker `padel-friend-preview`.
- Every deploy wipes the preview Supabase database, applies the PR's migrations, creates test users and seeds sample data.
- The bot reports URL and SHA or a failure reason, and tells the replaced PR.
- A queued deploy stops when a newer accepted command exists.

## Files changed

- Workflow: `.github/workflows/preview.yml`, `.github/workflows/ci.yml`
- Config: `cloudflare.config.ts`, `package.json`, `knip.json`
- Scripts: `preview-deploy-guard`, `preview-database`, `preview-report`, `preview-order`; `preview-migrations` removed; `ci-changes`
- Data: `supabase/preview-seed.sql`
- Tests: `test/preview-*`, plus config and workflow contract tests
- Docs: `docs/preview-runbook.md` (replaces `release-preview-runbook.md`), `README.md`, `INITIAL_SETUP.md`, `ARCHITECTURE.md`

## Key decisions (owner)

- One preview for all PRs, release PR included; no automatic deploys.
- One Supabase Free project shared, to stay within two active projects.
- Separate Worker with its own token, removing the accepted risk that the preview token could edit production.
- Reset and seed on every deploy; email and Google sign-in.

## Validation

- Reset and seed run twice with leftover data against local test stack A, through the CLI's non-local path. `link`, the pooler connection and the Management API were faked.
- Independent review: four minor and two nit findings, all fixed (`docs/plan/PAF-265-findings.md`).
- `pnpm complete-check`: run on the final state after this log; result is recorded in the PR.

## Risks and follow-ups

- No real deploy yet: `issue_comment` workflows run only from `main`, and the owner setup is pending.
- Unproven until then: Cloudflare and Supabase token permissions, hosted reset behaviour, `queue: max`, Google sign-in for pre-created testers.
- PAF-239 is superseded; not changed.
