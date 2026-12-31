# PAF-422 harness issues

- Integration tests reusing a test stack database from a previous run failed 15 repair/release-integrity tests (stale jobs: "busy", duplicate key); clean after `pnpm test:stack:reset --stack=a`.
- `complete-check` on c0e1a187: one failure in `test/leagues.hardening.integration.test.ts` F4 (attempt budget, expected 2 got 1); SQL-only behaviour untouched by this delivery, suite rerun once.
- `pnpm test:integration` run directly right after `complete-check` does not reset the databases: 30 stale-data failures on stack B. Rerun through `complete-check`, which resets.
