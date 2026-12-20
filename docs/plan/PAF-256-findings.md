# PAF-256 findings ledger

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | major | required | .github/workflows/release-preflight.yml:46 | Preflight secrets as repo secrets, not bound to protected refs | fixed | implementer | 1 | Introduced here; AC "protected refs/triggers". Dedicated `release-preflight` environment (main + v* only), tag-shape step, static test updated, docs corrected |
| F2 | nit | optional | docs/production-release-runbook.md:89 | Failure line format omits unprefixed preflight stage | fixed | implementer | 1 | Reworded to `preflight: [<stage>: ]<reason>` |
| F3 | nit | optional | test/release-preflight-workflow.test.ts:71 | Name exec-allowlist test as no-mutation proof | fixed | implementer | 1 | docs/ci.md and test comment updated |
