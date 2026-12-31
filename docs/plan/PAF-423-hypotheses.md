# PAF-423: what the data says about the 30 Dec preview timeouts

The cause on preview is **not confirmed**. No preview dashboard data was available: all evidence below is local or from the ticket.

| Hypothesis | Verdict | Evidence |
| -- | -- | -- |
| H1: Free-plan compute runs out of CPU, memory or connections | Open | Needs compute, memory, IO and connection graphs for the two windows |
| H2: approval starves other statements | Plausible, not proven | Locally the statistics summary rebuild was 99% of an approval (p95 3.8 s at 1 042 groups). Two preview stalls began after an approval; others had none |
| H3: polling keeps a slow database slow | Contributing load, causality open | An idle page made 140–460 Supabase requests per minute; now 0. Higher preview rates did not always stall |
| H4: freshly seeded database | Open | Needs preview autovacuum and `pg_stat_statements` data |
| H5: temp-table churn | Not supported locally | Temp tables did not show up in the approval profile |

Readers (`get_match_event`, `get_match_event_result_proposals`) took 25 ms or less locally, so their cancellation on preview is not explained by their own cost.

Measurements: `PAF-423-measurements.md`.

## To close H1 and H4 (owner)

Preview dashboard: compute size and CPU, memory, disk IO, connections; `pg_stat_statements`; `cron.job_run_details`. Then three verification runs with no `57014` in Postgres logs.
