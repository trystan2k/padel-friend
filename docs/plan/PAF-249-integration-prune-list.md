# PAF-249 integration prune list (approved low-risk set)

Source: five read-only reviews of all 161 integration files (groups A matches registration/management/ranked, B results/corrections, C statistics/leagues/player/level-reviews, D community/notifications/push/auth/security, E erasure/privacy/release). Durations from CI run 49925093646. Approved by the user: apply the LOW-risk items only. Skip everything not listed here (lock-margin cuts, scheduler K/M merges, erasure/privacy, rating races, RLS/security, migration-safety, concurrency cores).

Rules for every item: drop/merge only where the named covering test exists and asserts the rule (verify by reading it before deleting); where the review says "add an assertion", add it. No deleted test may be the only proof of a rule. Keep test counts/time evidence per item. Local gate (`pnpm test`, `complete-check`) keeps running everything except what is explicitly moved to the heavy/nightly list.

## DROP / MERGE

| # | File (test/…integration.test.ts) | Test / action | Covering test | Est. s |
|---|---|---|---|---|
| 1 | statistics.history | DROP `Statistics history readers walks interleaved confirmed and pending entries without gaps` (30 real confirmations) | same file `keeps one deterministic newest-first order and pages without gaps or repeats`; statistics.history.bounded `walks deep pages with bounded per-page projection reads`; statistics.history.functions `reads member history in merge order and repeats a cursor deterministically` | 22.5 |
| 2 | statistics.performance | DROP `bulk fixtures roll back atomically and cleanup removes only the owning kit rows` (tests fixture helper), `captures the actual matchup lookup plan…` (asserts nothing), `keeps community, player, relationship and history entry points independent of rebuilds` (regexp check repeated in statistics.history/player.reads/relationships) | the covering tests named in the previous column of the review: statistics.history `reads only projections…`, statistics.player.reads `reads projections without replaying…`, statistics.relationships `reads projections only…`; the main perf test keeps the matchup index assertion | 1.3 |
| 3 | statistics.performance | MOVE to nightly (heavy list): `uses indexed paths for scoped statistics readers under confirmed history` (11.7s scale benchmark) and with it `bulk-prepared groups project the same statistics facts as real confirmations` (1.7s). Needs their own file (e.g. `statistics.performance.integration.test.ts` entirely if all remaining tests go with it, else split) added to `HEAVY_INTEGRATION_FILES`; update the heavy-list tests/docs counts | statistics.projection `backfills existing confirmed history from nothing…`, statistics.rebuild golden | 13.4 (PR only) |
| 4 | community | DROP `seeds expired invitation from database clock and waits for stored expiry` (5.5s real wait). ADD a post-expiry assertion (nothing redeemed, no membership) to the notifications.targets test below | notifications.targets `returns exactly one unavailable row for revoked, expired, dangling and unknown-kind alerts` and `matches token rejection codes for expired, revoked and already-redeemed…` (both seed an invitation born expired) | 5.5 |
| 5 | community.admin | DROP `bounds teardown and leaves no tagged backend or child when holder release fails` (10.1s) and `LocalSqlCommand process-group cleanup stops a stalled cleanup command within its deadline slice` (2.4s) — tests of test infrastructure. Move `LocalSqlCommand process-group cleanup reaps descendants…` to a plain `*.test.ts` unit test only if it is DB-free and trivial, else drop | none needed (infrastructure); product proof stays in `orders reactivation queued behind a removal at microsecond precision` | 12.5 |
| 6 | push.dispatch | DROP provider cases 429, 400, 401, 403, 503 (keep 404, 410, timeout + staggered retries) | the kept cases cover both retire and retry branches; classification in push.dispatch.test.ts | 1.1 |
| 7 | push.outbox | MERGE the 75-case `policy $category global=… preserves read history` matrix to: all of `community` × {global,cat}×{0,1,2 devices} (12) + `results global=true category=true devices=2` | the 5 `category X off suppresses Push…` tests + `missing/global/category preferences suppress terminally` | 0.9 |
| 8 | helpers/trigger-state-sql | DROP rollback cases for A, D, R (keep O) and restore cases for R, D, A (keep O + multi-trigger) | `…O state when the work fails`, `restores a O trigger exactly…`, `restores each trigger of a multi-trigger call…` | 0.1 |
| 9 | auth.invitation-email / auth.provisional-email | DROP the `es` locale cases (keep en, pt-BR) | en and pt-BR cases; i18n parity unit tests | 0.2 |
| 10 | matches.ranked.results | DROP `leaves an overdue eligible Ranked proposal on the existing auto-confirm path`; MERGE `it.each([0,1,2,3]) rejects a Ranked submission when player %i was removed before play` to indexes 0 and 3; MERGE `accepts play exactly at the start and at the end instant` into `is inclusive at both Fixed ends to the microsecond` | `scopes auto-confirm evidence to its own proposal despite unrelated due proposals` (same file); the merged tests | 3.6 |
| 11 | matches.registration.model | Reduce the N loop to {0,1,3,4,5,8,9,13} (boundaries) in `splits the roster across N=0..13…` and the capacities loop | same tests, oracle proof | 0.9 |
| 12 | matches.results.correction | Reduce `matches PAF-7 scoring classifications for every valid scoring decision-table row` to one row per classification (~3 rows) | matches.results.scoring.integration `matches every shared decision, normalized row, and structured rejection`; same file `uses submission-identical validation errors for corrected facts` | 3.5 |
| 13 | matches.fixture-sql | DROP the two tests of the test-fixture helper (`queues a parallel fixture before its relation locks…`, `releases the fixture transaction lock after an SQL error`) | none (infrastructure) | 0 |
| 14 | result-replay.projection | DROP `measures one representative multi-community replay including bounded lock contention` (benchmark) | `replaces the earliest group across communities; every downstream rating equals an independent clean replay` | 0.8 |
| 15 | result-disputes.transitions | MERGE the two `queues one job…` amendment tests; MERGE `lets a new command with a contradictory decision conflict…` into `returns the original receipt for the same command and conflicts on changed payloads`; MERGE `conflicts when no candidate exists yet…` with `rejects replace without a prior fact…` | `exactly-once… does not create a second job…`, `lets two concurrent opposite resolutions succeed at most once`, `rejects stale candidate versions…` | 2.2 |
| 16 | matches.results.notifications | MOVE `benchmarks bounded roster fingerprinting against a 5,000-row ledger` (3s, inserts ~5,000 auth users) to the heavy/nightly list (own file if needed) | `pre-filters an ineligible backlog before claims and reactivates changed rosters` | 3.0 (PR only) |
| 17 | statistics.extrema | MERGE into statistics.projection (one shared kit; add the two wins to `counts sets, games, outcomes and Incomplete exactly for a team A player` or equivalent) | the merged test | 1.0 |
| 18 | level-reviews.forward-only | MERGE `the boundary is the match watermark key itself…` into the one-microsecond before/after pair | the pair | 0.2 |

## SPEEDUP (no test removed; keep isolation)

| # | File | Change | Est. s |
|---|---|---|---|
| S1 | matches.registration.visibility | Create the ~25-30 actors with bounded `Promise.all` batches (6-8 at a time) instead of one by one; keep the single matrix test | 4-5 |
| S2 | matches.ranked.results | Batch the per-test `afterEach` `setMembershipHistory` SQL into one statement | 1-2 |
| S3 | leagues.lifecycle | Move `leagueWorld()` (6 signups) from `beforeEach` to `beforeAll`; keep a fresh community per test (verify no test mutates shared actors) | 3 |
| S4 | leagues.hardening | Share one 201-League community between F5 and E2 (E2 mutates the oldest row: run last or restore) | 1 |
| S5 | statistics.relationship-pagination | Build the 21 friendly groups with `insertBulkConfirmedGroups` (test/helpers/statistics-bulk-history-fixtures.ts) instead of 21 real submit+approve; keep the pagination assertions | 6 (med risk: keep only if the walk still crosses a page boundary and totals match) |
| S6 | community.admin | Create the 5 role actors in `beforeAll` (verify no test mutates actor profile/membership) | 2-3 |

## NOT in scope (reviewed and kept)

Invitations/management.edits/reconfirmation lock-wait margin cuts (flake risk), matches.results.notifications K/M scheduler merges and the K1′ backlog shrink, result-corrections.leagues merges, player.rating.races merges, leagues.counters/hardening trims with plan-shape benchmarks, all account-erasure/privacy/release-integrity pruning, RLS/security/schema suites, concurrency one-proof-per-lock-order tests.

## Status after implementation (review round 2)

| Item | Status |
| --- | --- |
| 1, 2, 4, 5, 7, 9, 10, 12, 13, 14, 15, 16, 18 | DONE |
| 3 | SKIPPED: statistics.performance is already a whole heavy file |
| 6 | PARTIAL: 429, 503, 401, 403 dropped; 400 kept (only DB-level proof of terminal failed). Mixed-device 401/403 proof re-added as a unit test after review |
| 8 | PARTIAL: restore case D kept (only coverage of an originally-disabled trigger) |
| 11 | DONE; capacities also reduced to {1,4,5,9} |
| 17 | SKIPPED: shared kit totals asserted by ~10 tests, ~1s at stake |
| S2, S4, S5 | DONE (S2/S4 no measurable saving; S5 accepted: pagination rule only, real lifecycle not exercised) |
| S1 | SKIPPED: actors already created with one Promise.all |
| S3, S6 | SKIPPED: sharing actors broke create_league/create_community (P0001) |
| Item 14 follow-up | Repair attempt counters re-asserted in the kept replay test after review |
