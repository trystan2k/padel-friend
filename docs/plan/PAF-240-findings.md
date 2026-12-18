# PAF-240 findings ledger

Review 1 (code-review-specialist, session ses_d7aab4ba7ffeziHsohskyEnZRN; 3 earlier sessions died on an expired auth token, see PAF-240-harness-issues.md). No critical/major findings.

| # | Sev | Finding | Scope | Status |
| - | --- | ------- | ----- | ------ |
| 1 | minor | Heavy/per-PR partition test is tautological (`test/ci-integration-shards.test.ts`) | required | fix |
| 2 | minor | Main pushes/releases skip heavy integration files | related | fix: skip only on pull_request |
| 3 | minor | UX reviewer prompt contradicts new visual policy | related | fixed (orchestrator) |
| 4 | nit | Mark-all cutoff equality not covered as the e2e-shards comment claims | related | fix: add `created_at = before` row |
| 5 | nit | Nightly lists `release-integrity.performance` which always skips (needs RELEASE_PERF=1) | related | fix: drop from list |
| 6 | nit | Inherited `INTEGRATION_HEAVY` can shrink local gate; `only` without serial phase | optional | fix (cheap) |
| 7 | nit | Stale leftovers: ci.yml artifact path, .gitignore, docs/visual/community-admin-residuals.md, unused fixtures, orphan comment, playwright.config comment | related | fix |
| 8 | nit | Login smoke compares to a Pencil export at 0.0165 | optional | observed: no Linux Chromium baseline can be generated locally; revisit with a CI-captured baseline |
| - | nit | notifications smoke expects "Today" heading, can flake across midnight | observed | observed |

## Review round 2 (delta f6f43ef..HEAD, session ses_d7a108207ffe9gbO3XrKbPYmUG)

| # | Sev | Finding | Scope | Status |
| - | --- | ------- | ----- | ------ |
| 1 | minor | Mixed 401/403 + healthy device: sole proof deleted (push.dispatch) | required | fix: unit test added |
| 2 | minor | Replay attempt metrics no longer asserted (result-replay.projection) | required | fix: assertions added to kept test |
| 3 | nit | Stale shard comment in integration-partition.ts | related | fix |
| 4 | nit | Unused HolderTeardownResult in community.admin test | related | fix |
| 5 | nit | Prune list lacked status | related | fixed (status table appended) |
| 6 | nit | Login smoke 0.002 budget unproven on Linux CI | optional | observed: if CI exceeds it, recapture from the CI artifact, never raise the budget |
