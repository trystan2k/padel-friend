# PAF-265 findings ledger

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | minor | required | scripts/preview-database.mjs:255 | Credentials not probed before reset marker and wipe | fixed | implementer | 1 | e9fb62a9; test/preview-database.test.ts |
| F2 | minor | required | scripts/preview-database.mjs:213 | CLI failure detail discarded while guide says to open the run | fixed | implementer | 1 | e9fb62a9; test/preview-database.test.ts |
| F3 | minor | required | docs/preview-runbook.md | Bad service key documented under wrong stage | fixed | implementer | 1 | e9fb62a9; test/preview-runbook.test.ts |
| F4 | minor | related | .github/workflows/preview.yml | Older command can deploy last or cancel newer | fixed | implementer | 1 | e9fb62a9; test/preview-order.test.ts, test/preview-workflow.test.ts |
| D1 | nit | related | docs/preview-runbook.md | Generic database probe failure undocumented | fixed | orchestrator | 2 | troubleshooting row and permission note added |
| D2 | nit | related | docs/plan/PAF-265-findings.md | Ledger missing columns | fixed | orchestrator | 2 | this table |
