# Plan PAF-423: Reduce database load and stop statement timeouts

One branch (`feature/PAF-423-remove-polling-and-stop-statement-timeouts`), one PR. Approved 31 Dec 2026.

## Decisions (owner)

- No periodic re-read. Re-read on: page open, own action, foreground return, reconnect, pull-to-refresh.
- Also removed: polls waiting on background jobs (correction being applied, repair diagnostics, pending level in a notification).
- Deadline or cutoff passing on an open page: one read, no follow-up.
- Web push unchanged. It runs every 5 minutes and does not message open pages, so it is not a live signal.
- Pull-to-refresh and the retry action need Pencil frames approved before code.
- Moving statistics out of the approval transaction needs separate approval.
- Error-code logging is done (PAF-422).

## Design map (approved 31 Dec 2026)

Pull gesture only in the installed app; browser tabs keep their native one. The retry notice shows in both. Same placement, below the header, on every page. No new tokens.

| Screen / state | Frame | Components |
| -- | -- | -- |
| Match detail, pull | `LubIq` | `Pull indicator` `state=pull` (`F7wWn`) |
| Match detail, release | `F7Tevn` | `Pull indicator` `state=release` (`QOknr`) |
| Match detail, refreshing | `IrQwH` | `Pull indicator` `state=refreshing` (`l5c96`) |
| Match detail, refresh failed | `t0OTw` | `Notice` warning (`msRTg`) with its `Notice action` button |

## Units

| Unit | Work |
| -- | -- |
| U1 | Baseline: repeatable count of server functions and Supabase requests per page read and per idle minute; approval p50/p95 and query plans at 150 and 1 000 confirmed groups |
| U2 | Remove timer-driven reads; merge the duplicate foreground wake; rewrite stale copy and tests |
| U3 | Pull-to-refresh and stale notice retry, from approved frames |
| U4 | Reduce approval and read cost, ordered by U1 evidence |
| U5 | Written result on hypotheses H1–H5 |

## Acceptance criteria → evidence

| Criterion | Implementation | Test evidence |
| -- | -- | -- |
| Idle and hidden pages send nothing | U2: no default interval; every `intervalMs` caller removed | `realtime.refresh`: advancing fake time reads nothing; per-surface tests; U1 counter |
| Re-read on open, action, foreground, reconnect, pull; one per return | U2, U3 | loop unit tests (focus + visibility = one read); gesture tests |
| One read at cutoff or deadline | U2 keeps the one-shot timers | hook tests |
| Failed read shows notice with retry, no auto retry | U2, U3; includes a failed re-read after a command | provider and command tests |
| Others' changes appear on next event | U2 | E2E `realtime-convergence` rewritten around a foreground return |
| H1–H5 written result | U5 | the document |
| Repeatable measurement and baseline | U1 | script or test plus recorded numbers |
| Approval targets and bounded growth | U4 | U1 harness re-run; preview runs |
| No `57014` in three preview runs | U4 | preview Postgres logs |
| Values, RLS and authorization unchanged | U4 | existing statistics, rating, standings, notification and RLS integration tests; rebuild equals incremental |

## Needs the owner

- Preview evidence (compute graphs, `pg_stat_statements`, logs) for U5.
- Frame approval for U3.
