# PAF-422 findings

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | major | required | src/lib/diagnostics.server.ts:229 | noteFailure masks recorded 4xx database code with wrapper name | fixed | implementer | 1 | Reviewer reproduced with PGRST202; AC1 |
| F2 | minor | required | src/features/notifications/push-test.server.ts:81 | Push 401/403 logged as UNREADABLE_RESPONSE | fixed | implementer | 1 | Reproduced; AC1 |
| F3 | minor | required | src/features/result-repairs/repair.functions.ts:87 | Unreadable replay receipt logged as UNKNOWN | fixed | implementer | 1 | Reproduced; AC2 |
| F4 | minor | required | src/features/home/home.server.ts:118 | Line-up unavailable writes no line on 4xx or inconsistent reads | fixed | implementer | 1 | Code reading; AC1 |
