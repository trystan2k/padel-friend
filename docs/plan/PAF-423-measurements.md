# PAF-423 measurements

Local, test stack A, idle machine. Numbers are the **baseline** (before U2 and U4) unless a section says otherwise.

## How to repeat

| Command | Measures |
| -- | -- |
| `pnpm measure:requests` (about 7 min, resets stack A) | Server function calls (browser) and Supabase requests (API gateway log), per page: one load, one return to foreground, one idle visible minute |
| `pnpm measure:approval` (about 3 min) | Approval p50/p95 through the API, plus nested statement plans (`auto_explain`) and per-function time (`track_functions`) for one approval and the two match readers. `MEASURE_VOLUMES=150,1000`, `MEASURE_APPROVALS=20`, `MEASURE_COMMUNITIES=1` and `MEASURE_QUARTETS` (see below). Writes `test-results/measure/summary-<volume>.json` |

Both are outside every gate. Sources are in `perf/`.

## Requests per page (observed, baseline)

`SF` = server function HTTP calls, `SB` = Supabase requests (database, Auth and Storage). A page load is server-rendered, so its server functions do not show as HTTP calls.

| Page | Load SB | One re-read SF / SB | Idle minute SF / SB |
| -- | -- | -- | -- |
| Match, open result (player) | 20 | 14 / 20 | 280 / 400 |
| Match, open result (organizer) | 23 | 16 / 23 | 320 / 460 |
| Match, confirmed result (player) | 21 | 14 / 21 | 280 / 420 |
| Dashboard | 21 | 9 / 22 | 180 / 440 |
| Notifications | 19 | 2 / 7 | 40 / 140 |
| Community | 22 | 8 / 21 | 160 / 420 |

* Idle = 20 re-reads per minute, on finished (confirmed) pages too.
* One re-read was taken from the visibility event alone. A real return also raises `focus`, which queued a second read (read from the code, not observed).
* No Auth request appears: `getClaims()` verifies locally with the local signing keys. Preview's key type is still unchecked.

## Requests after U2 (no periodic re-read)

Same command.

| Page | Load SB | One re-read SF / SB | Idle minute SF / SB |
| -- | -- | -- | -- |
| Match, open result (player) | 20 | 14 / 20 | 0 / 0 |
| Match, open result (organizer) | 23 | 16 / 23 | 0 / 0 |
| Match, confirmed result (player) | 21 | 14 / 21 | 0 / 0 |
| Dashboard | 21 | 9 / 22 | 0 / 0 |
| Notifications | 19 | 2 / 7 | 0 / 0 |
| Community | 22 | 8 / 21 | 0 / 0 |

One return reads once. The cost of that one read is unchanged; reducing it is U4. The dashboard still reads the unread count twice (route loader and badge).

## Approval (baseline)

History is spread over 4 communities (about a quarter each), half Competitive. 20 tail approvals (no rating replay) per volume, as the signed-in user under the 8 s limit, no failures.

| Confirmed groups | p50 | p95 | max |
| -- | -- | -- | -- |
| 171 | 693 ms | 913 ms | 914 ms |
| 1 042 | 3 616 ms | 3 794 ms | 4 005 ms |

About 5 times slower for 6 times the history. The target (p95 at most 1 s at 1 000 groups) is not met.

## Top costs, ranked

One profiled approval. Profiling inflates times about 5 to 7 times (every one of about 600 000 function calls is timed), so read them as shares, not as latency.

| # | Cost | 171 groups | 1 042 groups |
| -- | -- | -- | -- |
| 1 | `statistics_publish` → `statistics_apply_summaries`: the two inserts into `statistics_expected_summaries` and `statistics_expected_days` | 3 182 of 3 294 ms (97 %) | 25 629 of 25 942 ms (99 %) |
| 1a | of which the `statistics_json_add` fold (own time; calls) | 2 202 ms; 64 942 | 19 371 ms; 508 606 |
| 1b | of which `statistics_cand` with `statistics_utc_text` (own time) | 768 ms | 5 100 ms |
| 2 | `project_confirmed_rating_group` (all of the rating work) | 43 ms | 157 ms |
| 3 | `rating_projection_lock_covered` (part of 2) | 17 ms | 87 ms |
| 4 | `statistics_rank_refresh` | 12 ms | 53 ms |

So the cost, and its growth with history, is the JSON folding that rebuilds summaries and daily buckets from all facts, twice. Temp-table creation, locks and notifications do not appear among the costs. A late or out-of-order result adds a rating replay (about 1 s profiled for 523 groups), not part of the numbers above.

## Approval after U4 (single-pass statistics)

Same command and data (`20270102090000_statistics_summary_single_pass`). No failures.

| Confirmed groups | p50 before → after | p95 before → after | max before → after |
| -- | -- | -- | -- |
| 171 | 693 → 192 ms | 913 → 310 ms | 914 → 311 ms |
| 1 042 | 3 616 → 666 ms | 3 794 → 719 ms | 4 005 → 728 ms |

The local target (p95 at most 1 s at 1 000 groups) is met. p50 grows 3.5 times for 6 times the history.

One profiled approval at 1 042 groups: 904 ms, of which `statistics_publish` about 650 ms (almost all the one summary aggregate), `rating_group_ledgered_at` 109 ms (1 568 calls), `statistics_recent` 62 ms. `statistics_json_add`, `statistics_cand` and `statistics_utc_text` are no longer called. Profiling now inflates far less than in the baseline, because few functions run per approval.

Still growing with history, not changed because the target is met: the summary rebuild reads all groups of the affected community and players, and the rating checks read all eligible groups in the app.

## Approval with all history in one community

The runs above spread the history over 4 communities. Here about 1 000 confirmed groups are all in the approving community (`MEASURE_VOLUMES=1000 MEASURE_COMMUNITIES=1`, `MEASURE_QUARTETS=4` or `1`). 20 approvals each, no failures. "Before" is the same data without `20270102090000`.

| Who played the groups | p50 before → after | p95 before → after | max before → after |
| -- | -- | -- | -- |
| 4 quartets: the 4 approving players have about a quarter (1 021 groups) | 3 770 → 685 ms | 4 004 → 732 ms | 4 147 → 733 ms |
| 1 quartet: the 4 approving players are in every group (1 001 to 1 021 groups) | 8 017 → 2 245 ms | 8 095 → 2 476 ms | 8 127 → 2 698 ms |

A large community alone stays within the 1 s target. **Players who each have about 1 000 confirmed groups do not (p95 2.5 s).** So the cost follows the history of the approving players more than the size of their community. The second shape is a deliberate worst case: 4 people playing each other 1 000 times.

One profiled approval in the worst case: 2 541 ms, of which the summary aggregate 2 319 ms, rating checks about 140 ms. Its plan (one instrumented run, so read as shares):

* The ordered per-subject aggregate (sequence, recent, extrema) is the largest node, about 1.5 s for 62 000 rows.
* Sorting the 252 000 relation and activity counter rows is about 1.3 s and spills to disk (30 MB, default `work_mem`).
* Producing those rows is about 0.7 s: 16 candidates per row, most of them discarded.

What a further fix would need (not implemented):

1. Smaller steps, same design: a function-level `work_mem` to stop the spills, counter rows generated per subject kind, and extremum values built only for the winner. These lower the constant only. Their gain is not measured, and reaching 1 s from 2.5 s with them alone is doubtful.
2. To stop the growth: update lifetime rows from the new group alone (add counters and relations, extend sequence, recent and extrema) and rebuild only the changed day. This holds only when the group is the latest of its subjects; late results, corrections, voids and rating replays still need the full recompute, and equivalence between the two paths must be proven.
3. Deferring the summaries to a job needs the owner's separate approval.

## Match readers (profiled, baseline)

| Function | 171 groups | 1 042 groups |
| -- | -- | -- |
| `get_match_event` | 14 ms | 25 ms |
| `get_match_event_result_proposals` | 7 ms | 20 ms |

Neither is expensive or grows much at this volume, and neither plan shows a full scan of official confirmations that matters. The preview read timeouts are therefore not explained by these plans; load or compute remains the candidate.

## Not measured

Preview compute, `pg_stat_statements`, cron history and JWT key type (need the owner). Concurrent approvals.
