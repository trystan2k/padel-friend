---
title: PAF-240 Slim down E2E suite and fix red main CI
type: development-log
permalink: docs/development-logs/task-PAF-240-slim-down-e2e-suite-and-fix-red-main-ci
---

# Development Log: PAF-240

## Metadata

- Task ID: PAF-240 (epic) with sub-issues PAF-241..PAF-245 — "Slim down E2E suite and fix red main CI"
- Date (UTC): 2026-12-17
- Project: padel-friend
- Branch: feature/PAF-240-slim-e2e-suite (base `origin/main` `5c9a454`); one branch and one PR for the epic, one commit per unit plus a review-fix commit.
- Commits: see `git log main..HEAD` (units 1-5, plan/doc commits, `fix: address review findings`).

## Objective

- Make main CI green again and cut E2E/integration cost: analysis of CI run 49925093646 showed 673 E2E tests (318 visual, 355 functional, ~62 min runner time), 1,434 integration and 5,252 unit tests.
- Reduce E2E to happy-path journeys plus smoke tests; keep rule-level coverage in integration/unit tests.

## Implementation Summary

- **PAF-241** — Red main: `matches-visual` create-wizard test depended on today's date (December weekend chip labels wrap to two rows: 52px vs frame). Pinned `page.clock.setFixedTime`. `matches-management-visual` `started-unavailable` rendered `starts_at = now - 1 min`; pinned the instant to the baseline's value. The CI 1,719 px diff was not reproduced; the date-dependent text is the cause found, not a confirmed match.
- **PAF-242** — Visual E2E 318 -> 7 tests (login, Home, create wizard, matches list, notifications, community overview, statistics error state; only screens with an existing committed Chromium baseline). Deleted 12 visual specs, `e2e/references/` (295 files), 74 snapshots, `frame-regions`/`png-mask` helpers and 9 reference-pinning unit tests. `AGENTS.md` Pencil bullet: fidelity checked at review time.
- **PAF-243** — Functional E2E 355 -> 69 per the keep list in the plan; 5 specs deleted whole. One new integration test (League window uses community-local start, Europe/Madrid). Covering-test table was produced per spec (see Key decisions).
- **PAF-244** — CI E2E lanes 6 -> 2 (`functional` 64 tests, `serial` 12). Removed `visual-N` lanes, `VISUAL_SHARDS`, `SPEC_WEIGHTS`, `planGroups`, `RATING_LOCK_SPECS`. `notifications.spec.ts` left the serial list.
- **PAF-245** — `HEAVY_INTEGRATION_FILES` (7 files, ~55s) skipped on pull_request CI via `INTEGRATION_HEAVY=skip`; new `nightly-integration.yml` (cron 03:17 UTC + dispatch) runs only them. Local `pnpm test`/`complete-check` run everything. `AGENTS.md` E2E policy added.
- **Review fixes** — partition test now loads the real vitest config; heavy skip only on `pull_request` (main pushes gate releases, so run all); mark-all `created_at = before` boundary asserted; `release-integrity.performance` dropped from heavy list; `complete-check` clears inherited `INTEGRATION_HEAVY`; stale leftovers removed; UX reviewer prompt aligned with the new policy.
- **PAF-246** — Added `.ts` extensions to vitest config imports (+ `allowImportingTsExtensions`); the Vite native-config-loader warning (4 lines) is gone.
- **PAF-247** — No new tests. Signed-out create-password gate was already covered by `test/auth.routes.test.ts` (verified by breaking the guard: 2 tests fail). Offline result-draft, member-sheet scroll/focus, NBSP through the form, browser-timezone Home tile: no cheap test added (partial coverage exists or jsdom cannot assert it).
- **PAF-248** — Login smoke is now a Chromium baseline (budget 0.002, pinned clock), no Pencil export; stable over two consecutive runs. Not yet proven on Linux CI: if it exceeds the budget, recapture from the CI artifact, never raise the budget.
- **PAF-249** — Integration: 4 CI shards (`INTEGRATION_SHARDS=4`; simulated slowest shard ~341s -> ~170s of test time from CI run 49925093646 durations; local stays one stack/serial). Five read-only reviews of all 161 files produced `docs/plan/PAF-249-integration-prune-list.md`; applied the low-risk set: ~77 tests removed in 24 files, ~22s measured saved (the ~80s estimate was too high: PR-only moves and noise). Fingerprint benchmark moved to a heavy file. Skipped/changed items and reasons are in the status table of the prune list. Delta review found two deletions that were the only proof of a rule (mixed-device 401/403 push dispatch; repair-attempt counters); both proofs re-added.
- **Process** — Docs: one branch/PR per top-level parent now explicit in the orchestrator agent and `delivery-workflow` skill.

## Files Changed

- `e2e/**`, `test/**` (large deletions, ~42k lines), `scripts/e2e-shards.mjs`, `scripts/ci-integration-shards.mjs`, `scripts/complete-check.mjs`, `integration-partition.ts`, `vitest.integration.config.ts`, `.github/workflows/ci.yml`, `.github/workflows/nightly-integration.yml`, `docs/ci.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.opencode` agent/skill docs, plans and this log.

## Key Decisions

- Pencil fidelity moves from CI pixel/geometry gates to review time (user decision). Kept visual smoke screenshots use existing baselines; no macOS-generated baselines committed.
- Deleted behaviors were mapped to lower-level tests (Ranked guest/non-member rules -> `matches.ranked.admission/reconfirmation.integration`; hostile `next`/callback errors -> `auth.callback.test`; private event visibility -> `matches.visibility.integration`; stale registration decisions -> `matches.registration.actions.integration`; auto-confirm deadline -> `matches.results.races.integration`; League community-day window -> new `matches.ranked.publication.integration` test). Review spot-checked these six: all true.
- Consciously dropped (no lower-level equivalent): locale/theme/width grids, 320px/44px target probes, signed-out create-password gate, offline result-draft, member-sheet scroll/focus, browser-timezone Home tile, NBSP through the real form.
- Nightly implemented at the user's request despite a small saving (~55s of test time).

## Validation Performed

- Per unit: typecheck, lint, format:check, knip, `pnpm test:unit`. Unit 3: full `pnpm test:e2e` (76 passed). Unit 5: heavy files passed alone (38 passed, 1 skipped). Review fixes: unit tests plus the notifications store integration file.
- Independent code review (code-review-specialist; 3 earlier sessions failed on an expired auth token, see `docs/plan/PAF-240-harness-issues.md`): no critical/major; findings in `docs/plan/PAF-240-findings.md`.
- Review round 2 (delta f6f43ef..HEAD): ledger in `docs/plan/PAF-240-findings.md`.
- Final `pnpm complete-check`: see PR / final report.

## Risks and Follow-ups

- Wall-time gains are estimates until the first CI runs; the 2-lane functional lane shares one rating-lock worker pool.
- The nightly workflow has not run on GitHub; its 30-minute timeout is a guess.
- Login smoke still compares to a Pencil export (no Linux baseline); revisit with a CI-captured baseline.
- `docs/design/clubhouse-approval-matrix.md` still points at deleted `e2e/references/**` manifests.
- `community.integration` failed once at the public discovery assertion on a non-reset DB and passed after reset (suspected DB accumulation, unproven); watch for it in CI.
- Branch protection could not be inspected (API 404); required checks named per old lane (`e2e (functional-N)`, `e2e (visual-N)`) would need updating.
