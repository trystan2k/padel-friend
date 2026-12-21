# PAF-258 findings ledger

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | nit | optional | scripts/record-approved-pending.sh:44 | Re-recording adds a blank line | observed | - | 1 | Cosmetic; marker stays single |
| F2 | nit | related | scripts/production-release-preflight.mjs:264 | "never edits the release" misleading | fixed | orchestrator | 1 | Reworded to "records the marker" |
| F3 | nit | related | test/production-release-notice.test.ts:27 | Marker check weaker than deploy parser | fixed | orchestrator | 1 | Uses `^Approved-pending:` |
