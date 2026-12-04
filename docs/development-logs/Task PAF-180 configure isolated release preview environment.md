---
title: PAF-180 Configure isolated release preview environment
type: development-log
permalink: docs/development-logs/task-PAF-180-configure-isolated-release-preview-environment
---

# Development Log: PAF-180

## Metadata

- Task ID: PAF-180 — "P5 - Configure isolated release preview environment" (Linear PadelFriend project; sub-issues PAF-237 and PAF-238 delivered in-repo, PAF-239 owner-run provisioning pending, no code)
- Date (UTC): 2026-12-04T13:41:39Z
- Project: padel-friend
- Branch: `feature/PAF-180-isolated-release-preview-environment` (base `main` at `e935d3d7132fc07abdd29a1a0532a6f780a97651`)
- Commits (3 on the branch, chronological):
  - `18edce6` — `fix: isolate release preview deployments` (PAF-237; 12 files, +2706/−16)
  - `ac6d1d3` — `docs: add release preview setup and runbook` (PAF-238; 6 files, +402/−24)
  - `4a80574` — `fix: address review findings` (review fix loop, iterations 1–3; 9 files, +711/−268)
- Related: `docs/release-preview-runbook.md` (owner guide). The context bundle, findings ledger (F1–F20) and plan under `docs/plan/` are untracked delivery artifacts, not part of the change set.

## Objective

- Make the Release Please PR preview build and deploy target the `padel-friend-preview` Worker with preview-only configuration and a dedicated preview Supabase project, and prove the production Worker cannot be overwritten (PAF-237).
- Give the repository owner a step-by-step setup guide covering costs, security, lifecycle and failures, with no drift against the workflow (PAF-238).
- Background: Release PR #57 passed CI but Preview workflow run `43644604128` failed because preview Cloudflare credentials were absent. The previous `preview.yml` ran `wrangler deploy --env preview` on a build flattened for the production Worker, reading generic `CLOUDFLARE_*` secrets and `VITE_*` variables; `wrangler.jsonc` `env.preview` held only a name and a cron.
- Binding intake: the owner performs all remote provisioning (PAF-239). Never reuse the production database, service-role secrets or data. Production workflow and scripts are out of scope.

## Implementation Summary

**Commit 1 — `18edce6` (PAF-237):**

- **Build-time environment selection.** The preview build sets `CLOUDFLARE_ENV=preview`, so the Vite plugin writes a flattened Wrangler config for `padel-friend-preview`. Deploy-time `--env preview` is removed: it neither rebuilds nor retargets a config flattened for the production Worker.
- **`wrangler.jsonc` `env.preview` explicit and non-production.** `workers_dev: true`, `preview_urls: false`, `triggers.crons: []`, `WEB_PUSH_ENABLED: "false"`, empty VAPID values and an undeployable `APP_ORIGIN` placeholder that the guard rejects. Production block unchanged.
- **`vite.config.ts`.** The plugin `config` customizer sets `vars.APP_ORIGIN` from `PREVIEW_APP_ORIGIN` only when the resolved Worker is `padel-friend-preview`.
- **`scripts/preview-deploy-guard.mjs` (+ `.d.mts`).** Four commands. `preflight`: public preview tuple shape, account ID shape, secret presence, no local env files in the release root. `check`: validates the generated config and bundles, emits `config_sha256` and a sanitized job summary. `deploy`: re-checks, compares the digest, deploys the exact validated file (never `--env`, never `--name`). `verify`: Cloudflare active version equals the deploy receipt; the live `/login` CSP names only the preview project.
- **`scripts/preview-migrations.mjs` (+ `.d.mts`).** Applies pending migrations to the preview Supabase project before the Worker deploy, from an isolated migration-only workdir: asserts CLI `2.121.0`, links by explicit project ref, verifies project identity and history, dry-runs, then `db push --linked --skip-vault`.
- **Tests and tooling.** `test/preview-deploy-guard.test.ts`, `test/preview-migrations.test.ts`, `test/preview-workflow.test.ts` (new); one targeted exception for the preview migration runner in `test/test-stack-call-sites.test.ts`; `knip.json` entries for the two `.d.mts` files.

**Commit 2 — `ac6d1d3` (PAF-238):**

- **`docs/release-preview-runbook.md` (new).** Owner guide: decisions, step-by-step provisioning (Cloudflare, Supabase, GitHub `preview` environment, first run, confirming production is untouched, evidence), costs, access and security, lifecycle, failure runbook (guard and migration messages, sign-in and mail), cleanup and teardown, sanitized evidence checklist.
- **`test/preview-runbook.test.ts` (new).** Drift test: the guide's name table equals the workflow's `PREVIEW_*` references; links; policy statements; no secret-looking values; no old deploy recipe.
- **`README.md`, `INITIAL_SETUP.md`.** Preview-related corrections and links only: preview uses separate `PREVIEW_*` values and its own Supabase project; credential tables labelled production; no shared Google client or preview callback hints; Web Push off in preview; preview service-role key installed by the workflow, not by hand.
- **`scripts/ci-changes.mjs`, `test/ci-changes.test.ts`.** Runbook path added to `ALWAYS_CODE_PATTERNS` (the guide is read by a test), plus one classifier case.

**Commit 3 — `4a80574` (review findings):**

- **Two-job split (F1, F5).** Trigger: a successful CI `workflow_run` for a `pull_request` from `release-please--branches--main` in the same repository. `build` ("Build preview") checks out the release head, references no secret and reads only public `preview` variables; it rejects local env files and uploads artifact `preview-build-<sha>` (hidden files included, 3-day retention). `deploy` ("Deploy preview") checks out the default branch only, installs trusted tooling and treats the downloaded artifact as untrusted data: preflight → guard → migrate → deploy → verify → report incomplete.
- **Generated-config allowlist (F9, F15).** Replaces the denylists. The config must equal exactly what the pinned toolchain emits (`@cloudflare/vite-plugin` 1.64.0, Wrangler 4.151.0): `config field not allowed (<key>)`, `config value not allowed (<key>)`, `config field missing (<key>)`.
- **Source-map rule (F14).** A script may carry no `sourceMappingURL`, or exactly one last-line reference to its own sibling `.map`, which must be a regular file in the artifact (`source map reference not allowed`, `source map missing`).
- **Deploy receipt (F12).** Exactly one `workers.dev` target equal to `PREVIEW_APP_ORIGIN` (`deploy target missing`, `deploy target count invalid`, `deploy target mismatch`), shared by `deploy` and `verify`.
- **Preflight (F3, F4).** Account ID shape checked before migrations; errors name the failing input.
- **`cache-mode` pin (F16).** `test/preview-workflow.test.ts` rejects any `cache-mode` other than `read` in `preview.yml`.
- **Stale contract replaced (F2).** `test/production-release-workflow.test.ts` no longer expects `wrangler deploy --env preview`; it pins one guarded deploy step, no direct or environment-selected Wrangler deploy, and no production database secret names.
- **Runbook synced (F13, F19, F20).** Two-job workflow, read-only cache dependency, concurrency behavior (a newer waiting deploy job replaces an older waiting one; admission order is not guaranteed), release-branch writer risk.

**Review loop.** Full code and architecture review of the fix pass, then a delta review after iteration 2. Ledger: `docs/plan/PAF-180-findings.md`, F1–F20. Fixed: F1–F5, F9, F12–F16, F19, F20. Dismissed: F6. Observed: F7, F8, F10, F11, F17, F18.

## Files Changed

19 files, +3558/−47 against base `e935d3d` (git-verified).

- Workflow: `.github/workflows/preview.yml` (rewritten as the two-job pipeline)
- Scripts (new): `scripts/preview-deploy-guard.mjs`, `scripts/preview-deploy-guard.d.mts`, `scripts/preview-migrations.mjs`, `scripts/preview-migrations.d.mts`
- Build configuration: `wrangler.jsonc` (`env.preview` explicit), `vite.config.ts` (`APP_ORIGIN` customizer), `knip.json`
- Tests (new): `test/preview-deploy-guard.test.ts`, `test/preview-migrations.test.ts`, `test/preview-workflow.test.ts`, `test/preview-runbook.test.ts`
- Tests (modified): `test/production-release-workflow.test.ts`, `test/test-stack-call-sites.test.ts`, `test/ci-changes.test.ts`
- Documentation: `docs/release-preview-runbook.md` (new), `README.md`, `INITIAL_SETUP.md`
- CI classification: `scripts/ci-changes.mjs`
- Unchanged by decision: `.github/workflows/release.yml`, production scripts, schema files, CI topology

## Key Decisions

- **Build-time targeting; deploy the exact validated file.** `CLOUDFLARE_ENV=preview` at build; the guard digest is compared between `check` and `deploy`; no `--env`, no `--name`.
- **Per-Worker Cloudflare Editor token is the production-write barrier.** Cloudflare granular permissions (changelog 2026-09-15) allow an account token scoped to specified Workers. The owner creates the Worker; CI holds Editor for `padel-friend-preview` only. Account-wide credentials, product-level Editor/Admin, the global API key and Workers Routes Write are ruled out.
- **`PREVIEW_*` names live in the GitHub `preview` environment only.** The workflow references only `vars.PREVIEW_*` and `secrets.PREVIEW_*`; the owner audits that no same-named values exist at repository or organization level.
- **Trust boundary.** Release-head code runs only in the secret-free `build` job; the `deploy` job runs default-branch code and treats build output as data. The boundary covers these two runners only.
- **Runtime secret installed at deploy.** The preview service-role key comes from a `preview` secret, is written to an owner-readable file in a private temp directory, is passed once through `--secrets-file` and is removed in `finally`. Never a build input, never `vars`.
- **Defaults accepted with the owner.** Public `workers.dev` origin, signups disabled, invited testers; preview cron triggers, Web Push and Turnstile off; observability on.
- **Production out of scope.** `release.yml` and production scripts must not change (verified: no diff against base).
- **Plan step U1.1 reduced.** The release-head Git-tree comparison against `main` and the freshness check were removed as beyond PAF-237's written criteria; the owner declined the optional integrity check when re-asked (F7, F8 observed).
- **F6 cache poisoning dismissed.** GitHub documents read-only access to default-branch caches for `workflow_run` runs unless a write-capable `cache-mode` is declared. `preview.yml` declares none, and the test pin (F16) keeps it so.
- **Allowlist over denylist.** Fails closed on any unknown generated-config key, at the cost of failing Preview closed after a toolchain or Worker-config change on `main` (F17). Reviewers split on F17 (`related` vs `optional`); reconciled `optional`, offered as a follow-up, not scheduled.

## Validation Performed

Figures are as recorded in `docs/plan/PAF-180-bundle.md` §5 and the findings ledger; the Final gate figures come from the QA report. No gate was re-run to write this log.

- **Commit 1 fast gate: green.** `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm knip`; affected unit tests 148 + 87 passing; pre-commit static stages pass.
- **Commit 1 local artifact validation: green.** Credential-free preview build targets `padel-friend-preview`; the guard passes on it and fails on a production-shaped build (`check: worker name mismatch`); `wrangler deploy --dry-run` needs no authentication.
- **Commit 2 fast gate: green.** typecheck, lint, format; `preview-runbook` (5) and `ci-changes` tests passing; pre-commit static stages pass.
- **QA `pnpm test:unit` on `ac6d1d3`: red.** 1 failed / 5387: `test/production-release-workflow.test.ts` stale contract (F2), introduced by commit 1. Fixed in the review-fix pass.
- **Review-fix pass: green.** Fast gate (typecheck, lint, format, knip); related tests 160 passing; `pnpm test:unit` 330 files, 5403 tests passing.
- **Fix-loop iteration 2: green.** Fast gate; related tests 183 passing; `pnpm test:unit` 330 files, 5463 tests passing. No dedicated unit run is recorded after the two runbook-only edits of iteration 3 (F19, F20); that file is covered by `test/preview-runbook.test.ts`. The unit figure (330 files, 5463 tests) was confirmed by the final gate on the final state, which covers the two runbook-only edits (F19, F20) made after the last dedicated unit run.
- **Credential-free artifact simulations (fake values, no authentication).** A clean copy of the real preview build passes the guard; `wrangler deploy --dry-run` from a separate trusted directory reads 229 assets. Tampered copies are rejected: production name or cron → `worker name mismatch`; production route → `routes or custom domains present`; `build.command` → `config field not allowed (build)`; unknown key or nested value → `config field not allowed (<key>)` / `config value not allowed (<key>)`; source-map traversal (`../`, absolute, `file://`, encoded) → `source map reference not allowed`; map removed → `source map missing`; missing pointer → `deploy pointer missing`; symlink → `unexpected artifact entry`; receipt target missing, from another account or duplicated → `deploy target missing` / `deploy target mismatch` / `deploy target count invalid`.
- **Reviews.** Full code and architecture review of the fix pass; delta review after iteration 2. The ledger records no open or blocked required or related finding.
- **Nothing deployed, migrated or called with real credentials.** The Preview workflow cannot run before this change reaches `main`; static workflow tests and local artifact validation are the only pre-merge proof.

### Final gate

`pnpm complete-check` passed: run once on 2026-12-04 from 14:44:19 to 15:15:03 (+0100), wall clock 30 min 44 s, exit code 0. It is the delivery gate for the final state and a PAF-237 acceptance criterion. State: branch `feature/PAF-180-isolated-release-preview-environment`, HEAD `4a8057450b171a6b58726c149ce748c646486e99`, plus the untracked delivery files. Facts below are verbatim from the QA report.

- **Stages.** All stages passed: build 5.1 s, knip 1.4 s, typecheck 2.3 s, lint 2.5 s, format:check 0.2 s, check:server-errors 0.1 s, test:unit 33.3 s, db:reset 32.8 s, db:types:check 0.6 s, test:integration 605.6 s, db:reset:e2e 30.2 s, test:e2e 1128.9 s. Summary line: `[complete-check] all stages passed`.
- **Unit.** `Test Files 330 passed (330)`, `Tests 5463 passed (5463)`. Coverage: 100% statements, branches, functions and lines against 80 thresholds (coverage scope is one pre-existing file, not changed by this branch).
- **Integration.** Two blocks: 8 files / 43 tests passed, then 152 files passed and 1 skipped (153) / 1390 tests passed and 1 skipped (1391). Totals: 160 files passed, 1 skipped; 1433 tests passed, 1 skipped.
- **E2E.** Two Playwright invocations on a fresh preview: 521 passed (2 workers) and 152 passed (1 worker); 0 failed, 0 skipped, 0 flaky, 0 did not run.
- **Failures.** No failures to classify.

## Risks and Follow-ups

- **Pending, not done.** PAF-239 owner provisioning and the first hosted Preview run. All four parent acceptance criteria still need live evidence; this delivery provides and tests the mechanism and the guide only. Do not mark PAF-180 complete before that.
- **Hosted behavior unverified (the runbook marks it).** Artifact re-run with `overwrite: true`; required-reviewer semantics across the two jobs (approval can be requested twice); scoped Cloudflare and Supabase token behavior (F10).
- **Open observations, no issue created.** F7 (no freshness check: a re-run or a slower older run can deploy stale code; compare `Release SHA`); F8 (no release-head tree comparison; owner declined); F10; F17 (allowlist and fixture are a snapshot; a CI contract that builds and validates a real artifact was suggested, not scheduled); F18 (the receipt target check runs after upload: it prevents a false success, not the upload).
- **Pre-existing, unrelated (F11).** `INITIAL_SETUP.md` §4 steps 2 and 6 disagree on whether a classic PAT is allowed for `RELEASE_PLEASE_TOKEN`. Left unchanged; report to the owner.
- **Residual risk (documented, F19).** Anyone who can push to `release-please--branches--main` gets that code built and deployed with the preview service-role key and full database authority for its SQL. Control: limit branch writers and review the release PR.
- **Platform dependency.** The trust boundary relies on GitHub's read-only default cache access for `workflow_run` runs. Never add a write-capable `cache-mode` (test pin).
- **Rollback (plan).** Pause the Preview workflow at GitHub Actions first, then revert code; never bypass the guard or broaden token scope as troubleshooting. A failed migration may leave the preview schema partially changed: inspect the preview history, do not retry blindly.
