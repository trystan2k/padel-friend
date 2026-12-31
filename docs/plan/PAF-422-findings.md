# PAF-422 findings

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | major | required | src/lib/diagnostics.server.ts:229 | noteFailure masks recorded 4xx database code with wrapper name | fixed | implementer | 1 | Reviewer reproduced with PGRST202; AC1 |
| F2 | minor | required | src/features/notifications/push-test.server.ts:81 | Push 401/403 logged as UNREADABLE_RESPONSE | fixed | implementer | 1 | Reproduced; AC1 |
| F3 | minor | required | src/features/result-repairs/repair.functions.ts:87 | Unreadable replay receipt logged as UNKNOWN | fixed | implementer | 1 | Reproduced; AC2 |
| F4 | minor | required | src/features/home/home.server.ts:118 | Line-up unavailable writes no line on 4xx or inconsistent reads | fixed | implementer | 1 | Code reading; AC1 |
| F5 | minor | required | src/lib/diagnostics.server.ts:175 | Swallowed domain rejection claims the operation's only line | fixed | implementer | 2 | OpenCode review; test added |
| F6 | minor | related | src/lib/observe-server-functions.ts:15 | Unguarded Reflect.get on chain result | fixed | implementer | 2 | OpenCode review; test added |
| F7 | minor | related | test/observed-fetch.test.ts:114 | Fake JWT literal flagged by GitGuardian | fixed | implementer | 2 | Dummy value, now built at runtime; old literal remains in b94802b3 |
| F8 | minor | unrelated | docs/security/release-integrity.md:120 | Log retention claim of seven days | dismissed | orchestrator | 2 | Cloudflare observability pricing page: seven days by default on Free and Paid |
