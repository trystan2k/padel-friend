# PAF-255 findings ledger

Policy: docs/agents/completion-first.md. Round 1 = independent review of Part A diff (origin/main...f1d115ed).

| # | Sev | Scope | Location | Finding | Status | Note |
| - | --- | ----- | -------- | ------- | ------ | ---- |
| 1 | minor | required | scripts/preview-deploy-guard.mjs:474 | Fallback receipt synthesizes target=origin, so the deploy-target check always passes | superseded | U9 removed the deployments-list fallback and synthesized target; the receipt is the `cf previews deploy` JSON and `preview_urls` must be exactly one URL equal to `PREVIEW_APP_ORIGIN` (guard test receipt cases). The account ID cannot be derived from the workers.dev subdomain offline; the live CSP check plus the production-deployments check tie them in practice (owner confirms on the first run) |
| 2 | minor | required | INITIAL_SETUP.md:245,254 | Stale `wrangler secret put` / `wrangler dev`; `.dev.vars` cannot set APP_ORIGIN; dev-only push/alert secrets ignored in development mode | fixed | INITIAL_SETUP §8/§9 rewritten: APP_ORIGIN is a per-mode text binding, `.dev.vars` feeds declared secrets only. Dev push/alert secrets not declared: `vite dev` warns "Missing required secrets" for each absent declared secret (verified) and push is off in development; limit documented and pinned by a config test |
| 3 | nit | required | docs/production-release-runbook.md:225 | Stale `wrangler deploy` | fixed | Already `cf deploy` after U7 (grep confirms no `wrangler` in the runbook table) |
| 4 | nit | required | INITIAL_SETUP.md:267, runbook:147 | Wrong section refs (§4 -> §8 step 1) | fixed | INITIAL_SETUP §9 and runbook now point to §8 step 1; the other §4 references (GitHub secrets, pg_cron) are correct |
| 5 | minor | required | docs/production-release-runbook.md:147 | Dry run cannot show remote secret removal; use `cf workers secrets list` before/after | fixed | Runbook first-deploy checklist uses names-only `cf workers secrets list --worker padel-friend` before/after, not the dry run |
| 6 | minor | related | .github/workflows/release.yml:111 | cf without `--force` may refuse CI deploy after remote edits; document recovery | fixed | Runbook documents the refused-deploy case (no `--force`, migrations already applied, check state then rerun, never force blindly) |
| 7 | nit | optional | scripts/preview-deploy-guard.mjs:342 | Unverified output-record fields (`wrangler_environment`) | superseded | Receipt is no longer the wrangler-style output record; `wrangler_environment` and the output file are gone from the guard (grep) |
| 8 | nit | optional | .github/workflows/release.yml:111 | Assert recorded mode=production and name=padel-friend before deploy | fixed | release.yml step "Assert production Build Output" after the build and before migrations; workflow contract test added |

## Round 2 (delta f1d115ed..15ca0e7e; round-1 items verified fixed/superseded by the reviewer)

| # | Sev | Scope | Location | Finding | Status | Note |
| - | --- | ----- | -------- | ------- | ------ | ---- |
| R2-1 | minor | required | docs/release-preview-runbook.md:326 | Decommission order impossible: new token, PREVIEW_APP_ORIGIN, Supabase URLs must be set before first run | open | Move to setup; keep only deleting old token/Worker afterwards |
| R2-2 | minor | related | scripts/preview-deploy-guard.mjs:525 | verify no longer proves the new deployment serves; use deployment_urls / deployments API | open | Add tests |
| R2-3 | nit | related | docs/release-preview-runbook.md:190 | Unverified list lacks: Preview deployments must not appear in production deployments list | open | |
| R2-4 | minor | related | docs/release-preview-runbook.md:44 | No check that Previews Base config holds no production secrets/vars/bindings | open | Setup + D6 + section 5 + evidence checklist |
| R2-5 | nit | required | INITIAL_SETUP.md:245 | Leftover "local dev must configure APP_ORIGIN explicitly" | open | |
| R2-6 | nit | optional | scripts/preview-deploy-guard.mjs:433 | Production after-check skipped if deploy spawn throws | open | Cheap; do it |

## Round 2

Round 2 = review of the U8/U9 Part B diff. The findings were handed over in the task text (the ledger file had no Round 2 section), so they are recorded here.

| # | Sev | Scope | Location | Finding | Status | Note |
| - | --- | ----- | -------- | ------- | ------ | ---- |
| R2-1 | minor | required | docs/release-preview-runbook.md decommission | New token, `PREVIEW_APP_ORIGIN` and Supabase URLs were scheduled after the first run, but the guard only accepts the new origin | fixed | Moved into setup (A4, B5, C, migration note); decommission keeps only deleting the old token and Worker; pinned by test/preview-runbook.test.ts |
| R2-2 | minor | required | scripts/preview-deploy-guard.mjs verify | Verify did not prove the new deployment itself serves | fixed | Receipt `deployment_urls` validated (exactly one, https, one label under the alias's account subdomain); verify runs the CSP check on alias and deployment URL; guard tests for missing/extra/foreign URL and per-URL CSP failure; pattern listed as unproven |
| R2-3 | minor | required | docs/release-preview-runbook.md | Preview deployments might appear in the production deployment list | fixed | Unverified item added: how to tell (id equals receipt `deployment_id`), failure `production deployment changed`, what to do |
| R2-4 | minor | required | docs/release-preview-runbook.md | Previews Base configuration of padel-friend must carry no variables, secrets or bindings | fixed | Setup A6, D6 check, section 5 control bullet and evidence item; pinned by the runbook contract test |
| R2-5 | nit | required | INITIAL_SETUP.md:245 | Contradictory clause about configuring the development origin | fixed | Clause removed |
| R2-6 | minor | required | scripts/preview-deploy-guard.mjs deploy | A throwing spawn skipped the production after-check | fixed | Spawn failure still runs the after-check; changed production outranks `cf execution failed`; two guard tests |

## Round 3

Round 3 = automated PR review of PR #96 (b6cafc4a).

| # | Sev | Scope | Location | Finding | Status | Note |
| - | --- | ----- | -------- | ------- | ------ | ---- |
| R3-1 | minor | required | .github/workflows/ci.yml | Guard never meets a real preview build before the privileged job | fixed | Static job step "Guard a real preview build" (fake public values, no secret) runs `pnpm build:preview` then the guard `check` on a release-root copy, after the shared build is tarred and uploaded; contract test in test/ci-workflow.test.ts |
| R3-2 | minor | related | scripts/preview-deploy-guard.mjs | A concurrent production release trips the before/after check | fixed (option c) | Shared concurrency group rejected (a newer pending job replaces an older pending one and could drop an approval-gated production release); check stays fail-closed, message and runbook name the likely cause and how to confirm and rerun; message test. Owner may still want a follow-up (e.g. detect a running release workflow before deploying) |
| R3-3 | minor | required | scripts/preview-deploy-guard.mjs | `finally` cleanup failure masked the real error | fixed | Cleanup failure surfaces only when no other error is pending; tests for cf failure, spawn failure, moved production and foreign receipt plus cleanup failure, and cleanup failure alone |
| R3-4 | nit | optional | .github/workflows/ci.yml | `cf deploy --dry-run` on an e2e-mode build | fixed | Evidenced: the step runs green on the PR's CI; a comment records it (no step change) |

## Round 4 (PR bot review of 69cbf72f)

| # | Sev | Scope | Location | Finding | Status | Note |
| - | --- | ----- | -------- | ------- | ------ | ---- |
| R4-1 | minor | related | docs/release-preview-runbook.md:185,201 | Bare `production deployment changed` vs full constant text | fixed | Both places now say the reason starts with that phrase |
| R4-2 | nit | optional | scripts/preview-deploy-guard.mjs:536 | Silent leftover secrets dir when cleanup fails with another error pending | fixed | Recorded in run summary; test asserts it |
