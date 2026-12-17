# CI and local gate internals

Read this before changing `.github/workflows/**`, `scripts/ci-*.mjs`, `scripts/run-integration.mjs`, `scripts/e2e-shards.mjs`, `playwright.config.ts` webServer settings or `pnpm complete-check`. Day-to-day test commands live in `AGENTS.md` → Testing and gates.

## CI topology

- A service-free `changes` job classifies the diff through `scripts/ci-changes.mjs`. Unknown paths stay code, so a new directory runs full CI until classified.
- Service-free `static` blocks the parallel `unit`, `integration` and `e2e` jobs.
- `integration` runs as four shards (`--shard=n/4`), each on its own runner and test stack. The populated upgrade and `db:types:check` run only on shard 2; `db:types:check` runs early and needs the live **test** stack.
- Service-free `integration-coverage` proves via `scripts/ci-integration-shards.mjs` that the shards ran every discovered file exactly once.
- Pull-request `integration` shards set `INTEGRATION_HEAVY=skip` (`github.event_name == 'pull_request'`; main pushes, which gate releases, leave it empty and run every file), which leaves `HEAVY_INTEGRATION_FILES` (`integration-partition.ts`, the single source) out of `vitest.integration.config.ts`. Discovery loads the same config, so `integration-coverage` proves every file the config selects (non-heavy on PRs, all on main) ran exactly once. The scheduled/manual `nightly-integration.yml` runs only the heavy files (`INTEGRATION_HEAVY=only`, `INTEGRATION_PHASE=serial`; heavy files are all serial-phase) on its own stack. It is not in `checks` and not a required check: a red scheduled run is the signal. Local `pnpm test` leaves the variable unset and runs everything; `complete-check` clears any inherited value. `test/ci-integration-shards.test.ts` loads the real config for unset/skip/only and proves skip ∪ only = unset, disjoint.
- Final `CI / checks` aggregates all results, rejects failed, cancelled or skipped phases, and keeps branch-protection continuity.
- Documentation-only change sets (`docs/**` except the test-pinned `docs/design/**` and `docs/rating/**`, `.agents/**`, `.opencode/**`, `.serena/**`, root markdown, inert root metadata) run only `static-docs` (`pnpm format:check`) and `checks` — no build, database or browser job.
- Same-repository release-please PRs (`release-please--branches--main*`) that touch only `package.json`, `release-please-manifest.json` and `CHANGELOG.md` run only `static`: the main push that produced the release already ran full CI, and `release.yml` waits for it.
- Don't add an `on.*.paths-ignore` filter: a workflow skipped by a path filter reports no check run, so the required `CI / checks` would block every documentation-only PR.

## Local stacks

Dev and test use separate databases: dev = `supabase/` (ports 5532x, `pnpm db:start`), test = `test/stack/supabase/` (ports 5542x, `pnpm test:stack:up`/`down`). Bare `pnpm db:reset` (~25s), `pnpm test`, `pnpm test:e2e`, `pnpm test:integration`, `pnpm test:changed`, `db:types[:check]` and `complete-check` (both of its resets) target the test stack only, never dev or root `.env*`; only `pnpm db:reset:dev` wipes dev data. A missing test stack fails with a `pnpm test:stack:up` instruction. Commands never run concurrently (fixed identity and ports; no parallel worktrees). CI starts the test stack only. Setup, port table and RAM budget: `INITIAL_SETUP.md` (Local stacks reference).

## Integration phases

`scripts/run-integration.mjs` runs the audited parallel-safe partition first, then everything else serially. `pnpm test` wraps both. `INTEGRATION_PHASE=parallel|serial` selects one phase for targeted runs; `INTEGRATION_SERIAL=1` is the rollback switch that restores fully-serial execution. `INTEGRATION_HEAVY=skip|only` (CI per-PR / nightly only) filters the heavy list in the serial/unphased config only: the parallel phase's audited files are never heavy and run in either mode, so `only` without `INTEGRATION_PHASE=serial` also runs the parallel phase (nightly always sets `serial`).

## `pnpm complete-check`

- Runs all local stages and reports every failure in one pass (no `&&` short-circuit).
- Runs ONE build, reused for the E2E webServer via the internal `E2E_GATE_PREBUILT=1`, set only when a working-tree + build-env-file hash matches the build (mismatch → fresh rebuild).
- Each test phase runs its own fresh test-stack `db:reset` (integration, then E2E): integration residue is not prunable by E2E `global-setup` (2026-11-07: 10/450 E2E failures on the integration-dirtied DB, 450/450 from a fresh reset).
- Standalone `pnpm test` / `pnpm test:e2e` each keep their own reset and always build fresh.

## E2E

- CI runs three E2E lanes, each on its own runner and test stack (`scripts/e2e-shards.mjs <lane>` prints the Playwright args): `serial` runs `SERIAL_SPECS` whole (level-reviews, statistics, result-repairs: global rating/statistics/repair state; pwa, push-*: service-worker stalls under worker saturation) and `functional-1`/`functional-2` split every other spec file whole, visual smoke tests included, with no `--grep`/`--shard`. The split is a deterministic longest-processing-time plan (`planFunctionalLanes`) over the measured `SPEC_WEIGHTS` table (test seconds from CI run 50175515905; unknown specs get `DEFAULT_SPEC_WEIGHT`, so a new spec still lands in a lane; refresh the table when lanes drift apart). Current estimate: functional-1 383s, functional-2 382s of test time over 2 workers each (matches-management, 157s, is one worker's unit). Each test is selected by exactly one lane; `test/e2e-shards.test.ts` proves it, plus the 10% balance bound. The rating-suite advisory lock (`e2e/rating-suite-lock.ts`, 120s wait) serializes player-ratings, result-amendments and release-integrity. Three holders cannot be in separate functional lanes, so the planner keeps the heaviest (release-integrity, 85s) alone in functional-2 and puts the two light ones (22s + 16s) together in functional-1: worst lock wait is 22s, not 85s. The local gate still runs the union of both lanes as one sweep. `checks` aggregates the `e2e` matrix result and `e2e-report` requires exactly 3 blob reports.
- `pnpm test:e2e` frees port 4173 before Playwright starts and `playwright.config.ts` sets `reuseExistingServer: false`. The port-free step must not live in `playwright.config.ts`: Playwright re-imports the config in every worker, which would kill the server it just started.
- `pnpm test:e2e:fast` uses the same fresh reset + preview but excludes visual specs via the `VISUAL_GREP` constant from `scripts/e2e-shards.mjs`; caller `--grep`/`--grep-invert` flags are rejected so the filter can't be cancelled. Full `pnpm test:e2e` remains the delivery gate.

## Formatting

`docs/plan/**` are mid-task workflow artifacts and are excluded from `oxfmt`, so an unformatted plan or findings file never fails the format gate.
