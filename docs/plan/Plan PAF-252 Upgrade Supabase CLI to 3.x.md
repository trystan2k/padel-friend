# Plan PAF-252 — Upgrade Supabase CLI 2.121.0 → 3.7.0

## Approach

Tooling-only bump of `supabase` to the current stable (3.7.0, `latest` dist-tag), then re-verify every CLI-output parser and CLI-behavior assumption against the 3.x CLI (installed `--help` and, where needed, source/changelog).

## Acceptance criteria → evidence

| AC | Implementation | Evidence |
| --- | --- | --- |
| No `2.121.0` in code, workflows, tests, current docs (history docs excepted) | Bump `package.json` (`~3.7.0`), lockfile, `pnpm-workspace.yaml` `minimumReleaseAgeExclude` (supabase + 8 `@supabase/cli-*` platform pkgs), `release.yml` assert, both migration scripts, 4 tests, `release-preflight.md`, 3 docs, `INITIAL_SETUP.md` | `grep -rn 2.121.0` leaves only `docs/plan/*`, `docs/development-logs/*` (history) |
| Parsers verified vs 3.x output; tests updated | Check `migration list` exact-prefix parsing, `db push --dry-run` parsing, `link` behavior/token scopes, `supabase start` container keys, config.toml compat, `db:types` | Updated fixtures/tests in `test/production-migrations.test.ts`, `test/preview-migrations.test.ts`, `test/test-stack.test.ts`; `pnpm db:types:check` |
| `pnpm complete-check` passes | — | Final gate |
| Read-only hosted preflight green with production token | Needs production secrets — **user action** | Operator run (not possible by agent without tokens); scope changes documented in runbooks |
| Shipped in a release with no pending prod migration; deploy gate passes | Post-merge release | **Post-merge, user-driven** |

## Also check
- `.github/actions/supabase-start/action.yml` image cache key (derived from CLI version/images?).
- `supabase/config.toml` compatibility with 3.x (new/removed keys).
