# Task PAF-252 upgrade Supabase CLI to 3.x

## Metadata

- ID: PAF-252
- Date: 2026-12-18
- Project: PadelFriend
- Branch: `feature/PAF-252-upgrade-supabase-cli`
- Commits: `53cb042c` chore: upgrade supabase cli to 3.7.0; `009c3353` fix: address review findings

## Objective

Upgrade the Supabase CLI from 2.121.0 to current stable 3.7.0, with every pin, parser, doc and test updated. Tooling only.

## Implementation summary

- Bumped `supabase` to `~3.7.0` (lockfile, `minimumReleaseAgeExclude` for `supabase` and the 8 `@supabase/cli-*` platform packages).
- Updated the version assertion in `release.yml` and both migration scripts, plus tests, runbooks, `INITIAL_SETUP.md` and the release-preflight command.
- 3.x targets the local stack by default, so `--linked` became `--remote` in `production-migrations.mjs` and `preview-migrations.mjs`.
- Review fix: both scripts now fail closed (`target mismatch`) unless the CLI result `target` is `{kind:'linked', project_ref: expected}`.
- `migration list` / `db push --dry-run` output shapes verified unchanged on the local stack (3.x only adds `message` and `target`). `supabase start` container keys, `config.toml` (stacks A/B) and `db:types:check` verified. Image cache key hashes `pnpm-lock.yaml`, so it needed no change.

## Files changed

`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.github/workflows/release.yml`, `scripts/{production,preview}-migrations.mjs`, `test/{production-migrations,preview-migrations,production-release-workflow,test-stack}.test.ts`, `.opencode/commands/release-preflight.md`, `docs/{production-release-runbook,release-preview-runbook}.md`, `docs/security/release-integrity.md`, `INITIAL_SETUP.md`, plan, findings ledger, this log.

## Key decisions

- `docs/security/release-integrity.md` is a dated operator log; it now says "2.x (the pin at the time)" instead of rewriting history.
- Token scope docs keep all four Read permissions; 3.x help lists only `project_admin_read` as required, but pooling read is still needed for the IPv4 pooler path (not proven live).
- `--local` deprecation (removed in v4) left out of scope.

## Validation performed

- typecheck, lint, affected tests (236), `db:types:check`; independent code review (no defects, 1 related finding fixed).
- `pnpm complete-check`: see PR / final report.

## Risks and follow-ups

- Not verified live: `link` JSON output, `SUPABASE_DB_PASSWORD` behavior with `--remote`, `.temp` files written by `link`, and the shape of a real linked `target`.
- Outstanding ACs: the read-only hosted preflight with a production token (operator), and shipping in a release with no pending production migration (post-merge). Consider proving 3.x on the preview environment first.
- `--local` removal in CLI v4 needs a follow-up before any v4 bump.
