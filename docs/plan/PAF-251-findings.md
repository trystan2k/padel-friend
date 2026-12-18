# PAF-251 findings ledger
| ID | Finding | Scope | Status |
| -- | ------- | ----- | ------ |
| F1 | Lock acquire races (empty-file window, stale-cleaner) | related | fixed |
| F2 | Signal handler released locks while other listeners kept process alive | related | fixed |
| F3 | Lock dir followed TMPDIR | related | fixed |
| F4 | Mixed reuse/fresh lock owner token | related | fixed |
| F5 | `browser-and-ssr-target-test-api` fails in isolation proof (ssrSessionCookieSet false) | unrelated | observed: identical failure on clean origin/main; script not in complete-check |
| F6 | complete-check B probe/lock not atomic | optional | fixed (degrades to single-stack) |
| F7 | Step 8 validation (complete-check B up / B down, timings) | required | see dev log |
