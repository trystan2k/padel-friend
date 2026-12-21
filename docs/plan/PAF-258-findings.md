# PAF-258 findings ledger

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | nit | optional | scripts/record-approved-pending.sh:44 | Re-recording adds a blank line | observed | - | 1 | Cosmetic; marker stays single |
| F2 | nit | related | scripts/production-release-preflight.mjs:264 | "never edits the release" misleading | fixed | orchestrator | 1 | Reworded to "records the marker" |
| F3 | nit | related | test/production-release-notice.test.ts:27 | Marker check weaker than deploy parser | fixed | orchestrator | 1 | Uses `^Approved-pending:` |
| E1 | minor | required | scripts/production-release-result.mjs:8 | publish fails for suffixed tags | fixed | implementer | 2 | Guard tag shape accepted, no record command; tests |
| E2 | nit | related | scripts/production-release-notice.mjs:51 | Run summary shows old steps | fixed | implementer | 2 | Summary aligned with notice; tests |
| E3 | nit | related | docs/production-release-runbook.md:31 | Suffixed-tag block without command undocumented | fixed | orchestrator | 3 | Sentence added to §2 |
| E4 | nit | optional | .github/workflows/release-preflight.yml:38 | Workflow tag shape admits non-semver tags the guard rejects | observed | - | 3 | Pre-existing shape; fails safe, Release Please never emits such tags |
