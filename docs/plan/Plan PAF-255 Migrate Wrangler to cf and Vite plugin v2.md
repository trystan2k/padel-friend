# Plan PAF-255 — Migrate Worker toolchain from Wrangler to `cf` + Vite plugin v2 (+ gated Worker Previews)

Spec and acceptance criteria: Linear PAF-255. Spike evidence: `docs/plan/PAF-255-cf-spike.md` (Part A GO, Part B owner input needed).

## Verified facts that shape the plan

- `cf@1.2.0` + `@cloudflare/vite-plugin@2.2.0` build TanStack Start + StyleX + `src/server.ts` (`fetch` + `scheduled`); no `wrangler` needed by either. `cf migrate` output is unusable here, so `cloudflare.config.ts` is hand-written.
- Build output is only `.cloudflare/output/v1/` (`config.json` with `buildContext{isPreview,mode}`, `workers/default/worker.config.json`, `bundle/`, `assets/`); `dist/` is gone. `config.json` has no `accountId` unless the config sets one.
- Local vars: only `bindings.secret()` values come from `.dev.vars.<mode>` / `.dev.vars` (first file wins, no merge). Text bindings are fixed by config. PAF-202 replacement: `e2e` config mode reading `process.env`, `.dev.vars.e2e` written by `scripts/e2e-build-env.mjs`, selected via `E2E_BUILD=true`.
- `CLOUDFLARE_INCLUDE_PROCESS_ENV` / `CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV` no longer exist.
- `cf deploy --prebuilt --dry-run` works credential-free (stderr only). `--secrets-file` uploads every key in the file; the guard owns that file.
- Deploy receipt: `WRANGLER_OUTPUT_FILE_PATH` probably still honored by the embedded core (unproven). Fallback `cf workers deployments list --worker <name>`.
- Push adapter test: replace `unstable_dev` with Miniflare + Vite SSR bundle of the fixture (`miniflare` direct devDependency); fallback test-only `wrangler`.

## Decisions

- Part A (Wrangler → cf, preview stays a separate `padel-friend-preview` Worker deployed via `cf deploy --prebuilt --mode preview`) is delivered in this PR.
- Part B (Worker Previews) is gated on the owner: needs a token-scope negative test or written risk acceptance. Ask the user when Part A is green; if no, drop B and record it in the dev log (follow-up issue only with user approval).
- Preview build selection uses `vite build --mode preview` (`build:preview` script).
- `wrangler.jsonc` stays (header comment: not read by cf, rollback) until the owner confirms the first real `cf` deploys; its removal is the last unit and is reported as an owner-gated criterion.

## Units (one commit each, fast gate green per unit: `pnpm typecheck`, `pnpm lint`, affected tests)

| Unit | Commit | Scope | AC covered |
| --- | --- | --- | --- |
| U1 | (spike, no commit) | Done. | — |
| U2 | `chore: add cf toolchain and cloudflare config` | deps (`cf`, plugin 2.x, drop stale `@cloudflare/vite-plugin@1.64.0` exclude), `cloudflare.config.ts` (production/preview/e2e/development branches), `vite.config.ts`, tsconfig/knip/gitignore (`.cloudflare/`, `.dev.vars.*`, `.env.preview*`), scripts (`deploy`, `cf:typegen`, `build:preview`), post-build scripts read `.cloudflare/output/v1`. Test: config contract test asserting production and preview effective values (name, compat, vars, cron, workersDev/previewUrls, no crons in preview, push off). | AC1, AC2, AC3 (build/dry-run) |
| U3 | `test: run push adapter on miniflare` | Replace `unstable_dev`; keep prod compat date + `nodejs_compat`. | AC8 |
| U4 | `fix: pin e2e bindings through e2e mode` | `scripts/e2e-build-env.mjs`, `.dev.vars.e2e`, regression test for explicit-binding precedence; update `test/build.dev-style-artifact.test.ts` to new paths. E2E smoke run once. | AC7 |
| U5 | `refactor: validate preview build output in deploy guard` | Rewrite `scripts/preview-deploy-guard.mjs` on Build Output v1 (allowlist from a real preview build, directory digest, secrets file holds only `SUPABASE_SERVICE_ROLE_KEY`, deploy via `cf deploy --prebuilt --no-provision`, receipt via output file with `deployments list` fallback); port tamper tests to real fixtures. | AC4 |
| U6 | `chore: deploy workflows with cf` | `release.yml` (`cf deploy --prebuilt --no-provision`, `CF_SEND_TELEMETRY=false`), `preview.yml`, `ci.yml` artifact/path checks, optional credential-free `--dry-run` step; update `production-release-workflow`, `preview-workflow`, `ci-changes` tests. | AC5, AC6 |
| U7 | `docs: document cf toolchain` | INITIAL_SETUP, README, ARCHITECTURE, runbooks (`cf workers secrets update`, `deployments list`, `/cdn-cgi/local/scheduled`, `cf auth login`), skills/skills.txt. | AC9 |
| U8 | (owner-gated) | Remove `wrangler.jsonc`/`wrangler` after first real `cf` deploys. | AC10 |
| U9 | (owner-gated) | Part B; only if the owner passes the gate. | Part B AC |

U2 builds on the spike's uncommitted files (keep list in the spike report); U2 must also make the 6 failing unit tests green only where they belong to U2; the rest are fixed in U4–U6.

## Risks to surface in the PR

- Declared `bindings.secret()` without `--secrets-file` on production deploy: unverified whether existing secrets are kept. Owner runs first production deploy with `--dry-run` and checks.
- Receipt and Part B coexistence need a real account.

## Final gate

`pnpm complete-check` (timeout 3600000 ms) once on the final state; CI watch after PR.
