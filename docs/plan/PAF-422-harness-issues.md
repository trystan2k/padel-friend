# PAF-422 harness issues

- Integration tests reusing a test stack database from a previous run failed 15 repair/release-integrity tests (stale jobs: "busy", duplicate key); clean after `pnpm test:stack:reset --stack=a`.
