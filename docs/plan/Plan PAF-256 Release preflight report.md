# Plan PAF-256 — Automate read-only production release preflight report

Standalone issue, no sub-issues. Branch `feature/PAF-256-release-preflight-report`.

## Approach

Reuse the deploy helper's checks rather than re-implement them, so report and deploy gate cannot drift.

1. **Extract shared inspection** in `scripts/production-migrations.mjs`: the credential/CLI-version/workspace/project-lookup/link/history/dry-run sequence becomes one internal `inspect()` that returns `{ root, files, pending, cli… }`. `runMigrations` continues from it unchanged in behavior (all existing `test/production-migrations.test.ts` stay green, untouched). New exported `runPreflightInspection(options)` calls the same `inspect()` with a preflight policy (needs only `SUPABASE_ACCESS_TOKEN` + `SUPABASE_DB_PASSWORD`; no Cloudflare/GitHub release lookup; never reaches approval/apply stages) and always cleans up. It returns `{ files, pending: [{version,name}], applied, total }`.
2. **New `scripts/production-release-preflight.mjs`** (+ `.d.mts`), CLI entry used by the workflow:
   - validates tag shape (reuse guard `TAG`), resolves peeled tag SHA and `origin/main` via the guard's ref helpers, checks `HEAD == tag SHA`;
   - stale (tag SHA != main) → writes sanitized report with verdict `STALE`, exits 1 **before** any Supabase call;
   - otherwise runs the inspection, builds the report: freshness verdict, tag/SHA, CLI version (3.7.0), applied count, pending versions + file names, links to each pending file at the tag (`https://github.com/<repo>/blob/<sha>/supabase/migrations/<name>`), proposed marker (`Approved-pending: none` | comma-separated versions), deploy run/job reference (run URL + `Production <tag> @ <sha>` label), reminder that the human records the marker and grants a fresh `production` approval;
   - failure → fixed sanitized line `preflight: <stage>: <fixed reason>` only (stale, CLI version, target/link, history conflict/remote-only/gap/reorder, unexpected plan/seeds/roles, missing credentials); writes it to the job summary; exit 1;
   - output sanitizer (`sanitizeReport`) allowlists the report fields (14-digit versions, `.sql` names matching the manifest pattern, integers, fixed verdict strings); no raw CLI output, SQL, connection strings or secrets. Optional artifact = the same sanitized markdown.
3. **New `.github/workflows/release-preflight.yml`**: triggers `release: types [published]` and `workflow_dispatch` (input `tag`); no PR/untrusted triggers; `permissions: contents: read`; job-level `if` limits release trigger to `vX.Y.Z` tags and dispatch to `github.ref == refs/heads/main`; checkout at `refs/tags/<tag>` with `persist-credentials: false`; a secretless main-tip check right after checkout (protects `workflow_dispatch` only; `release: published` runs the tag commit's workflow file, so the `v*` tag ruleset protects it); pnpm/node setup same pins as `release.yml`; `pnpm install --frozen-lockfile`; assert `pnpm exec supabase --version` = `3.7.0`; run the script with **dedicated** secrets `PREFLIGHT_SUPABASE_ACCESS_TOKEN` / `PREFLIGHT_SUPABASE_DB_PASSWORD` mapped to the CLI's env names for that single step only; `environment: release-preflight` (dedicated, holds those secrets, only `main` and `v*`, no required reviewers; never `production`); concurrency group per tag; summary written via `$GITHUB_STEP_SUMMARY`. Does not edit the release, never approves.
4. **Docs**: runbook §2 (automated report supersedes manual run as the first source; human still reviews full SQL, records marker), §5 (workflow usage, credential model, protected refs, no untrusted triggers, rotation), §10 (preflight credentials rotation), §11 (record report link); `docs/ci.md` (new workflow entry + test coverage); `INITIAL_SETUP.md` §4 secrets table (two new `release-preflight` environment secrets, least privilege, expiry); `.opencode/command/release-preflight.md` stays valid (manual fallback) with a one-line pointer.

## Acceptance criteria → evidence

| AC | Implementation | Tests |
| --- | --- | --- |
| Report with true pending set + exact marker, matching manual behavior | inspection reuse + `buildReport` | `test/production-release-preflight.test.ts`: pending suffix incl. older files absent from tag diff; no-op → `none`; marker format matches `approvedPending` parser in migrations (round-trip) |
| Fails closed with fixed sanitized reason (stale, CLI version, target/link, history conflict/remote-only/gap/reorder, plan/seeds/roles, missing creds) | stage-prefixed `MigrationError` mapped to fixed reasons | one test per condition; stale makes zero exec calls |
| No mutating Supabase command; static test | workflow + script allowlist | static test: script and workflow contain only `link`, `migration list --remote`, `db push --remote --dry-run --skip-vault`; no `--include-all`, `reset`, `repair`, `config push`, non-dry-run `db push`; exec spy asserts every `db push` call carries `--dry-run` |
| No secret/raw output in logs, artifacts, summaries | allowlist sanitizer | canary-secret tests (token, password, SQL, connection string in CLI stdout/stderr never appear in output/summary) |
| Human keeps `production` approval; deploy job is the gate | workflow has no `environment: production`, no release edit, no deployment-review API; `release.yml` untouched | workflow structure test (`test/release-preflight-workflow.test.ts`): triggers, permissions, no production secrets/env, pinned CLI assertion, no PR triggers |
| Runbook + CI docs updated | docs edits above | docs link/consistency by `pnpm lint` / format checks |

## Gates

Unit-only (no DB): `pnpm typecheck`, `pnpm lint`, `pnpm exec vitest related --run` on touched files, then `pnpm complete-check` once on the final state. No E2E (no browser-observable behavior).

## Prerequisites outside code

The owner must create the `release-preflight` environment (deployment rules `main` and `v*`, no required reviewers), its two secrets (`PREFLIGHT_SUPABASE_ACCESS_TOKEN`, `PREFLIGHT_SUPABASE_DB_PASSWORD`) and a `v*` tag ruleset before the workflow can succeed safely; until then it fails closed with `missing credential`. Docs call out the security review requirement from the issue.
