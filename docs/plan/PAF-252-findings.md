# PAF-252 findings ledger

| # | Severity | Finding | Scope | Status |
| - | -------- | ------- | ----- | ------ |
| 1 | minor | Migration helpers ignore CLI 3.x `target`; assert `kind=linked` and expected `project_ref` (production + preview) | related | fixed (`009c3353`, 12 tests fail before / pass after) |
| 2 | nit | `--local` deprecated, removed in CLI v4 (`test-stack.mjs`, `db-types.mjs`, `test-populated-migration-up.mjs`, `package.json`) | unrelated | observed (follow-up issue only with user approval) |
