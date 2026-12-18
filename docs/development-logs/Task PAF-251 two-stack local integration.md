# Task PAF-251: Run local integration tests in parallel on two test stacks

## Metadata

- Issue: PAF-251 · Date: 2026-12-18 · Project: PadelFriend
- Branch: `feature/PAF-251-two-stack-local-integration`
- Commits: plan; stack identity index + stack B lifecycle; per-stack locks + two-shard launcher + complete-check plan; isolation proof for B; docs; review-fix round; fixture-pollution fix; this log.

## Objective

Run local integration (`pnpm test:integration`, `pnpm test`, `pnpm complete-check`) as two concurrent Vitest shards, one per local test stack (A: today's, B: new lean). E2E stays on A. Single-stack mode keeps working; CI unchanged.

## Implementation summary

- `scripts/test-stacks.mjs`: indexed single source for stack identity (project id, ports, containers, controlled OAuth port, public-build descriptor). A values unchanged; old constants remain A aliases. `TEST_STACK=a|b` picks only an indexed stack. `validateTestEnv` requires the tuple to match exactly one stack.
- Stack B workdir `test/stack-b/` is generated (gitignored) from A's tracked config; fails closed on missing/duplicate keys; always `ci-lean`.
- `pnpm test:stack:up|down|reset [--stack=a|b|all]`; default reset = A + B best-effort, concurrently, silent if B was never set up.
- Per-stack locks (`~/.cache/padel-friend/locks`, fail fast exit 2, stale-pid cleanup, owner-token reuse by child commands) replace the "one run at a time" rule.
- `run-integration.mjs` plans single vs two-stack mode; two-stack runs `--shard=1/2` on A and `--shard=2/2` on B, prefixed output, both always finish, exact-once file coverage proof. Args, `CI`, `INTEGRATION_PHASE`, `TEST_STACK` keep a single-stack run; `INTEGRATION_STACKS=1|2` forces.
- `complete-check` picks two-stack or falls back to A with a notice; E2E and db:types pinned to A.
- Isolation proof covers B (three distinct clusters, no cross-stack users/mail, config drift refused).
- Docs: INITIAL_SETUP.md, docs/ci.md, AGENTS.md.

## Key decisions

- Hash sharding kept (same as CI) instead of duration balancing; observed skew 6-10%.
- Steps 1+2 and 3+4+5 landed as combined commits (shared files made per-step splits impractical).
- Review fixes: lock races, signal handling, TMPDIR-independent lock dir, owner token, probe/lock race degrades to single stack.
- Root cause of a B-shard failure in `matches.results.auto-confirm`: two test files left a due pending result proposal in the DB (the suite asserts an empty due queue); fixed by parking those groups. Not B-specific.

## Validation performed

- Unit suite 320 files / 5328 tests; typecheck, lint, knip, format green.
- `pnpm complete-check` PASS on the final code state (two-stack): integration 270s (A shard 269s, B 251s); db:reset ~30s; e2e 275s.
- Fallback proof: B stopped, `pnpm complete-check --only=test` PASS, notice printed, single-stack integration 536s. Two-stack vs single: ~1.99x faster integration (270s vs 536s).
- RAM (docker stats): dev 1994 MiB, A 2195 MiB, B (ci-lean) 716 MiB, ≈4.9 GB in an ~8 GB VM.
- Independent code review: no critical/major; findings F1-F4, F6 fixed; ledger in `docs/plan/PAF-251-findings.md`.

## Risks and follow-ups

- Observation: `verify-test-stack-isolation.mjs` live run fails `browser-and-ssr-target-test-api` (`ssrSessionCookieSet` false); identical on clean origin/main, not part of complete-check.
- Test files can still leave due pending proposals; a general post-run guard was offered, not built.
- Hash skew may grow as files are added.
