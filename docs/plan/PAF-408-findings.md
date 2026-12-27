# PAF-408 findings

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| -- | -------- | ----- | -------- | ----- | ------ | ----- | --------- | -------------------- |
| F1 | minor | required | scripts/verify-feature.mjs:326 | `test.fail()` and spec files without tests count as passed | fixed | implementer | 1 | Reviewer probe; false pass. Fixed, uncommitted: checkResults walks suites; tests red then green; checked on a real 1.64.1 report |
| F2 | minor | related | playwright.verify.config.ts:59 | Local service-role key serialized into results.json | fixed | implementer | 1 | Reviewer probe with canary. Fixed, uncommitted: array webServer; key gone from results.json on 1.64.1; config test |
| F3 | minor | required | scripts/verify-feature.mjs:302 | run.json sha hides uncommitted code in local runs | fixed | implementer | 1 | Introduced by this change. Fixed, uncommitted: dirty in run.json and output; test; command file requires clean final run |
| F4 | minor | required | scripts/verify-feature.mjs:280 | Stray file in runs/ blocks all preview runs | fixed | implementer | 1 | ENOTDIR confirmed by reviewer. Fixed, uncommitted: only preview-<n> entries read; test |
| F5 | nit | related | .opencode/commands/verify-feature.md:143 | No path to preview for preview-only issues | fixed | implementer | 1 | Script supports it, command does not. Fixed, uncommitted: command file skips the local round |
