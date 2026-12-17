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
