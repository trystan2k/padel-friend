# PAF-251 handoff: run local integration tests in parallel on two test stacks

Written 2026-12-18 at the end of the PAF-240 session. Start a new session as the delivery orchestrator with: `Deliver PAF-251` (this file is context, not a plan; the plan must still be written and saved as `docs/plan/Plan PAF-251 <title>.md`).

## State of the world

- `main` is at `0ba2c1a` (PR #89 "slim down e2e suite and speed up CI", merged 2026-12-18). PAF-240 to PAF-250 are `Done` in Linear. Main's CI on the merge commit was still running when this was written: check `gh run list --workflow CI --branch main` first; if it is red, fix that before PAF-251.
- PAF-251 ("Run local integration tests in parallel on two test stacks") exists in Linear, status `In Progress` (move it back to `Ready`/keep as you see fit). There is NO branch and NO plan yet (an earlier branch/planner run was stopped and deleted). Create `feature/PAF-251-<slug>` from `origin/main`, one branch and one PR for the parent; sub-issues, if you create any, are commits on that branch (see `delivery-workflow` skill).
- Repo rules to re-read: `AGENTS.md` (Testing and gates, E2E policy), `docs/ci.md` (required before touching CI/scripts), `INITIAL_SETUP.md` (Local stacks reference), `docs/agents/completion-first.md`. Only one session/subagent may run DB-touching commands at a time. Never use `--no-verify`.
- Harness notes: the code-review subagent failed 4 times with an expired auth token earlier in the PAF-240 session (since fixed by switching the subagent models to `claude-agent/opus`, commit 204f504). If a subagent fails the same way again, log it in `docs/plan/PAF-251-harness-issues.md` and tell the user; do not review your own work.

## Goal (from the issue)

Local integration (`pnpm test:integration`, `pnpm test`, `pnpm complete-check`) runs as two Vitest shards concurrently, one per local test stack. Stack A = today's `padel-friend-test` (ports 55420-55427). Stack B = new. Integration only: E2E stays on stack A (it did NOT speed up on two stacks and went flaky). Single-stack mode must keep working (stack B optional; clear fallback message). CI must not change behavior (CI keeps one stack per runner and its own `--shard=n/4`).

Acceptance criteria (copy of the Linear issue): indexed single source for stack identity (project id, ports, container names, controlled OAuth port, public-build descriptor), stack A unchanged by default; `pnpm test:stack:up|down|reset` can target A or B (or both) and db:reset resets both concurrently; two local shards run concurrently with merged pass/fail and a per-stack lock replacing the "one run at a time" rule; `complete-check` uses both stacks for the integration stage when B is available and falls back to a single serial run otherwise; isolation proof/verification (scripts + tests) covers both stacks and still refuses non-pinned stacks and dev data; measured ~2x local integration wall time with no new failures, RAM documented; docs updated (INITIAL_SETUP.md, docs/ci.md, AGENTS.md testing rules); CI unchanged and green.

## Spike evidence (throwaway, worktree-only patch, already cleaned up)

Machine: Docker VM 7.75 GB RAM / 6 CPUs (host Mac 18 GB, 11 CPUs). Dev stack + stack A ≈ 2.2 GB each; stack B with `TEST_STACK_PROFILE=ci-lean` (no Studio, postgres-meta, logflare, vector) ≈ 0.8 GB; dev + A + B ≈ 5.3-5.5 GB total.

| | 1 stack | 2 stacks |
|---|---|---|
| `db:reset` | ~32s | ~32s (both reset concurrently) |
| Integration (serial launcher, all 153 files, heavy included) | 607s (the earlier full gate measured 536s) | A shard 1/2 292s, B shard 2/2 287s, wall 292s (633 + 684 tests, all green) = 2.08x; incl. reset 1.97x |
| E2E | 285s all 76 passed | ~406s wall, 2 contention failures (host load 14.9 on 6 CPUs): do not parallelize E2E |

Host load peaked at 8.8 for two-stack integration (5.6 for one stack). No deadlocks, timeouts, port or identity refusals in integration.

What the spike patched (all in a worktree, +100 on ports), i.e. what must become parameterized:
- `test/stack/supabase/config.toml`: `project_id` (`padel-friend-test-b`), api 55521, db 55522, shadow 55520, pooler 55529, studio 55523, local_smtp 55524, analytics 55527, inspector 55583, keycloak `url` host port 55599 and `redirect_uri` 55521, redirect URLs 4173 -> 4273. Changing redirect URLs required restarting stack B.
- `scripts/test-stack.mjs`: `TEST_PROJECT_ID`, `TEST_API_URL`, `TEST_CONFIG` ports (`scripts/test-stack-env.mjs` derives ports and the container name from these; `parseArgs` refuses anything but the fixed target today).
- `test/stack/public-build.json`: `supabaseUrl` (the publishable key was identical on B, so not per-project).
- `test/helpers/controlled-oauth-provider.ts`: `CONTROLLED_PROVIDER_PORT` (fixed port the tests serve a stub on).
- `scripts/release-rehearsal-lib.mjs`: only a comment; its container constant comes from `TEST_DB_CONTAINER`.
- E2E only (not needed for this issue): `playwright.config.ts`, `scripts/e2e-build-env.mjs`, every `4173` in `e2e/*.ts`, `package.json` `test:e2e` (`free-port 4173`).

Hard-coded to the A identity today (must read the one source instead): `test/test-stack-env.test.ts`, `test/test-stack.test.ts`, `test/test-stack-call-sites.test.ts`, `test/verify-test-stack-isolation.test.ts` (1,300+ lines), `test/verify-test-stack-live-probe.test.ts`, `test/complete-check.test.ts`, `test/e2e-shards.test.ts`, `scripts/verify-test-stack-isolation.mjs` (hard-codes `padel-friend-test` and 55421), `test/helpers/test-stack-status.ts`, `test/release-rehearsal.scripts.test.ts`, integration-execution tests, the CI build descriptor (`.github/workflows/ci.yml`, `scripts/ci-test-env.mjs`), `docs/ci.md`, `INITIAL_SETUP.md`.

## Risks and design questions to settle in the plan

1. **RAM**: dev + A + B is tight in a 7.75 GB Docker VM. B must use the lean profile; decide how `complete-check`/the launcher behaves when B cannot start (fallback to serial on A with a clear message, never silently).
2. **Shard balance**: Vitest `--shard` splits by file hash, not time; the spike split evenly (292 vs 287s) but that is luck. Decide whether to keep hash sharding (same scheme as CI: `scripts/ci-integration-shards.mjs`, `run-integration.mjs` phases parallel-then-serial per shard) or balance by recorded durations; keep it deterministic and keep the "every file runs exactly once" proof for the local run too.
3. **Locks**: the doc rule "one test run at a time" must become a per-stack lock; handle stale locks after interrupts, a concurrent `db:reset`, and a dev-stack that is running.
4. **Isolation proof**: it assumes a single fixed test stack. Extend it so A and B cannot cross-talk and dev data stays unreachable; keep refusing ambient overrides (the scripts deliberately ignore inherited VITE_*/DATABASE_URL).
5. **Reporting**: two shards run concurrently: one failing must fail the stage without hiding the other's output; merge JSON reports if `complete-check` or tools consume them.
6. **Heavy files**: `INTEGRATION_HEAVY` (skip/only) is CI-only today; the local gate runs everything (153 files). Keep that.
7. **CI**: must stay unchanged. Don't change `INTEGRATION_SHARDS`, the matrix or the nightly workflow.

Suggested unit order (the planner may improve it): (1) indexed stack identity single source + tests, (2) stack B lifecycle + CLI selector + resource docs, (3) isolation proof extension, (4) two-shard local integration launcher + per-stack locks, (5) complete-check integration stage + fallback, (6) docs/AGENTS.md/INITIAL_SETUP.md. The implementer may use both stacks (they are ours); only one implementer at a time runs DB commands.

## Process reminders (from the orchestrator flow)

Plan -> implement unit by unit (one commit per unit, fast gate green) -> one independent review on the final diff (`subagents/code-review-specialist`) -> fix round -> dev log (`docs/development-logs/Task PAF-251 <title>.md`) -> `pnpm complete-check` once on the final state (with both stacks, and once with stack B absent to prove the fallback) -> ask the user before pushing/opening the PR. Merging only when the user says so. Measure the real before/after local integration time and record it in the dev log and PR.
