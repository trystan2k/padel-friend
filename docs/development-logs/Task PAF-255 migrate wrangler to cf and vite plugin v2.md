---
title: PAF-255 Migrate Wrangler to cf and Vite plugin v2
type: development-log
permalink: docs/development-logs/task-paf-255-migrate-wrangler-to-cf-and-vite-plugin-v2
---

# Development Log: PAF-255

## Metadata

- Task ID: PAF-255
- Date (UTC): 2026-12-20
- Project: PadelFriend
- Branch: feature/PAF-255-migrate-wrangler-to-cf
- Commits: 9a40b8c8, 672a2c8d, 5bb6fb34, a0d860b2, caef1e78, f1d115ed, 3cca22e0, 15ca0e7e, 9b2a4d22 (+ this log)

## Objective

- Move the Worker toolchain from Wrangler + `@cloudflare/vite-plugin` 1.x (`wrangler.jsonc`) to `cf` 1.2.0 + `@cloudflare/vite-plugin` 2.2.0 (`cloudflare.config.ts`, Build Output v1) with unchanged runtime behavior (Part A), and move the release preview from the separate `padel-friend-preview` Worker to a Worker Preview of `padel-friend` deployed with `cf previews deploy` (Part B, owner-accepted risk).

## Implementation Summary

- U1 spike (no commit, `docs/plan/PAF-255-cf-spike.md`): TanStack Start + StyleX + custom `src/server.ts` (`fetch` + `scheduled`) builds and runs on plugin 2.x and `cf`. `cf migrate` output was unusable, so the config is hand-written.
- U2: dependencies, `cloudflare.config.ts` (production / preview / e2e / development branches), `vite.config.ts`, scripts, post-build scripts on `.cloudflare/output/v1`, config contract test.
- U3: push adapter test moved from `unstable_dev` to Miniflare with a Vite SSR bundle of the fixture.
- U4: E2E bindings through a dedicated `e2e` mode and root `.dev.vars.e2e` (PAF-202 guarantee kept); dev-style artifact test builds from a throwaway symlinked project root.
- U5: preview deploy guard rewritten to validate Build Output v1 (exact allowlist from a real build, whole-directory digest, release-root allowlist).
- U6: `release.yml`, `preview.yml`, `ci.yml`, `scripts/ci-test-env.mjs` and workflow tests on `cf deploy --prebuilt`.
- U7: setup/runbook/README/ARCHITECTURE docs, `cf-cli` skill.
- U8 + U9 (one commit, mixed files): `wrangler.jsonc`, `wrangler` dependency and wrangler skill removed; release preview now `cf previews deploy --prebuilt --preview-name release`; guard checks preview Build Output (`isPreview:true`), the command's JSON receipt, and that production deployments are unchanged before/after.
- Two review fix rounds (`15ca0e7e`, `9b2a4d22`): stale docs and section references, secrets-list based first-deploy check, `--force` recovery notes, release-job Build Output assertion, deployment-URL pinned `verify`, Previews Base config check, spawn-failure ordering.

## Files Changed

- Config/build: `cloudflare.config.ts`, `vite.config.ts`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`, `knip.json`, `.gitignore`, `wrangler.jsonc` (deleted).
- Scripts: `scripts/preview-deploy-guard.mjs/.d.mts`, `scripts/e2e-build-env.mjs/.d.mts`, `scripts/ci-test-env.mjs`, `scripts/complete-check.mjs`, `scripts/generate-sw.mjs`, `scripts/check-client-secrets.mjs`, `scripts/verify-test-stack-isolation.mjs`, `scripts/test-stack-env.mjs`.
- Workflows: `.github/workflows/release.yml`, `preview.yml`, `ci.yml`.
- Tests: `test/cloudflare-config.test.ts`, `test/cf-docs.test.ts` (new), `test/preview-deploy-guard.test.ts`, `test/preview-workflow.test.ts`, `test/preview-runbook.test.ts`, `test/preview-migrations.test.ts`, `test/production-release-workflow.test.ts`, `test/ci-workflow.test.ts`, `test/ci-changes.test.ts`, `test/push.worker-adapter.test.ts` (+ fixture), `test/build.dev-style-artifact.test.ts`, `test/complete-check.test.ts`, `test/e2e-shards.test.ts`, `test/integration-execution.test.ts`, `test/styles.cascade.test.ts`, `test/community.admin-extraction.integration.test.ts`.
- Docs/skills: `INITIAL_SETUP.md`, `README.md`, `ARCHITECTURE.md`, `docs/production-release-runbook.md`, `docs/release-preview-runbook.md`, `docs/account-deletion-design.md`, `skills.txt`, `skills-lock.json`, `.agents/skills/cf-cli`, wrangler skill removed.
- Delivery docs: `docs/plan/Plan PAF-255 ...md`, `PAF-255-cf-spike.md`, `PAF-255-findings.md`, `PAF-255-harness-issues.md`.

## Key Decisions

- Plugin 2.x cannot redirect output; `dist/` no longer exists, everything lives in `.cloudflare/output/v1/`.
- Local text bindings are fixed by config; only declared secrets read `.dev.vars`. E2E uses an `e2e` config mode (`E2E_BUILD=true`) and `.dev.vars.e2e`.
- Production and preview configs do not declare `SUPABASE_SERVICE_ROLE_KEY` for production (secret-retention on first `cf deploy` unverified); the preview branch declares it because `--secrets-file` uploads only declared keys.
- Guard runs the trusted `cf` binary with cwd = release root, so release code is never executed and no parent `cloudflare.config.ts` can be loaded.
- Part B accepted by the owner: the preview CI token is Editor on `padel-friend` (no preview-only scope exists in the docs). Compensating controls: guard allowlist, secrets-file contents, production-unchanged check before/after/verify, step-scoped credentials; recorded in `docs/release-preview-runbook.md` §5.
- `wrangler.jsonc` removed in this PR at the owner's request (rollback = git revert + new release).
- No account-vs-subdomain API check added: not derivable offline; covered by CSP and deployment-URL checks, to be confirmed on the first real run.

## Validation Performed

- Per-unit fast gate: typecheck, lint, knip, format, build, affected tests; final unit suite 5616 tests green; actionlint green.
- E2E at U4: `community-onboarding` and `matches-provisional` specs green on the `e2e` mode.
- `pnpm build`, `pnpm build:preview` and `cf deploy --prebuilt --dry-run` credential-free for production.
- Independent code review round 1 (Part A) and round 2 (U8/U9 + fixes): no critical/major; all required/related findings fixed (`docs/plan/PAF-255-findings.md`).
- `pnpm complete-check`: see the final report/PR (run on the final state).

## Risks and Follow-ups

- Unproven without a real Cloudflare account: `cf previews deploy` JSON and `deployment_urls` pattern, Editor token can create the Preview, coexistence with production settings, Preview deployments absent from the production deployments list, production secrets retained on the first `cf deploy` without declared bindings, `cf deploy` without `--force` in CI after remote changes.
- Owner actions: Editor token on `padel-friend`, `PREVIEW_APP_ORIGIN`, Supabase preview Site/Redirect URLs, empty Previews Base config, first-deploy secrets list before/after, then delete the old `padel-friend-preview` Worker and token.
- Accepted risk: the preview token can also deploy production.
