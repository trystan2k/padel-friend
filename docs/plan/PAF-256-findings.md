# PAF-256 findings ledger

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | major | required | .github/workflows/release-preflight.yml:46 | Preflight secrets as repo secrets, not bound to protected refs | fixed | implementer | 1 | Introduced here; AC "protected refs/triggers". Dedicated `release-preflight` environment (main + v* only), tag-shape step, static test updated, docs corrected |
| F2 | nit | optional | docs/production-release-runbook.md:89 | Failure line format omits unprefixed preflight stage | fixed | implementer | 1 | Reworded to `preflight: [<stage>: ]<reason>` |
| F3 | nit | optional | test/release-preflight-workflow.test.ts:71 | Name exec-allowlist test as no-mutation proof | fixed | implementer | 1 | docs/ci.md and test comment updated |
| C1 | minor | related | .github/workflows/release-preflight.yml | Secrets reach tag code before freshness check | fixed | implementer | 2 | Secretless gate step + tests; covers dispatch path only, release path relies on `v*` ruleset (documented) |
| C2 | nit | required | docs/plan/Plan PAF-256 Release preflight report.md | Plan stale: repo secrets / no environment | fixed | implementer | 2 | Plan aligned with `release-preflight` environment |
| C3 | minor | required | commit 23ce43b9 subject | Issue ID in commit subject | fixed | orchestrator | 2 | User approved rewrite; subject now `docs: add release preflight development log` (55e10bf7), tree unchanged |
