---
title: Task PAF-408 Add verify-feature command
type: development-log
permalink: development-logs/task-paf-408-add-verify-feature-command
---

## Metadata

- Task ID: PAF-408
- Date: 2026-12-27
- Project: PadelFriend
- Branch: feature/PAF-408-verify-feature-command
- Commits: aa71f294, f46f338c, 69b49283, 15436804, b340e401, 1a8396d5, d5ad2594, f92ab3e2, fea34880, 8b028ea9

## Objective

A `/verify-feature <Linear ID>` command that runs a delivered feature's scenarios in a headed, recorded browser on the local test stack and then on the PR preview, so the owner only validates the result.

## Implementation summary

- `scripts/verify-feature.mjs` (`pnpm verify:feature <local|preview> <ID>`): preview target guard, credentials, data seeding, local and preview runs, preview freshness checks, result checks.
- `playwright.verify.config.ts` and `e2e/verify-fixture.ts`: 390 px, slowed, traced, one video per actor, light and dark screenshots.
- `.opencode/commands/verify-feature.md`: the agent workflow. `docs/preview-runbook.md`: credentials setup.
- Visual check now mobile only (360×800 and 414×896, no desktop).

## Files changed

- Command and docs: `.opencode/commands/verify-feature.md`, `.opencode/skills/design-system/visual-check.md`, `docs/verify-feature-design.md`, `docs/preview-runbook.md`, plan and findings under `docs/plan/`
- Script and run: `scripts/verify-feature.mjs`, `.d.mts`, `scripts/supabase-root-2021-ca.crt`, `playwright.verify.config.ts`, `e2e/verify-fixture.ts`
- Report viewer: `scripts/verify-report.mjs`, `.d.mts`, `.opencode/commands/verify-report.md`
- Tests: `test/verify-feature.test.ts`, `test/verify-report.test.ts`, `test/verify-fixture.test.ts`, `test/test-stack-call-sites.test.ts`
- Config: `package.json`, `.gitignore`, `.oxlintrc.json`, `.oxfmtrc.json`, `knip.json`

## Key decisions

- Loop locally, sign off on preview (owner). Mobile only (owner).
- Preview SQL goes through the session pooler with a pinned CA, because the direct database host is IPv6 only. This adds `PREVIEW_SUPABASE_POOLER_HOST` to `.env.operator.verify.local`.
- Preview target must equal the GitHub `preview` environment variables, not merely differ from production.
- Scenarios in `preview-only/` are never collected locally.

## Validation performed

- Fast gate and unit tests after each step.
- Local headed smoke check on stack A (two actors, seed, deliberate console error, skip and failed sign-in). Run before the preview-only and review-fix commits.
- Independent code review: four minor findings and one nit, all fixed.
- Local run on PAF-5 (`fea34880`, clean tree): 6 of 6 scenarios passed.
- First real preview run (`fea34880`) failed at user creation with `WEAK_PASSWORD`: the test password in the owner's file was not the deploy's. Fixed in 8b028ea9 with a sign-in check before any write.
- OpenCode review on PR #124: teardown handling fixed; the missing `testDir` finding dismissed after a real Playwright run; the stuck-run case recorded as observed.
- `pnpm complete-check`: see the PR.
- End-to-end manual test on PAF-5 (`189c5bd8`): preview 7 of 7 passed, local 6 of 6 passed, report generated.

## Report viewer (owner addition)

- `pnpm verify:feature report <ID> [--local] [--port=<n>]` (`scripts/verify-report.mjs`) and `/verify-report <ID>`.
- Owner decision: serves the local network by default, traces included; `--local` opts out.
- Smoke test on `.verify/PAF-5` (read-only, `--local`): index, report, video seeking in Chromium and playback in WebKit, trace viewer with snapshots, no external host, no file changed. A non-localhost HTTP address (simulated by host mapping) has no secure context, so it offers downloads.
- Not tried: a second device on the network, and Safari itself.

## Risks and follow-ups

- On the network, traces (test password and sessions) travel over plain HTTP behind a random path.

- Passing assertions did not catch app defects visible in the screenshots (wrong "more needed" count, singular plurals in es and pt-BR, "Invited by" on non-invitation notifications, reserve player told the place is confirmed, duration without unit). Pre-existing, not fixed here.
- Design comparison was not exercised: match detail is due to be rebuilt (PAF-291).
- No fix round or sub-issue creation was exercised.
