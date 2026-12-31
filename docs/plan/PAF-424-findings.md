# PAF-424 findings ledger

Reviews of `bc24c901`.

| # | Source | Severity | Scope | Finding | Status |
| --- | --- | --- | --- | --- | --- |
| C1 | code | minor | related | Platform admin guard drops the page on a failed re-read | open |
| C2 | code | minor | required | Successful retry leaves a false stale notice | open |
| C3 | code | nit | required | Signed-out answer arriving during `getSession` shows the error screen | open |
| C4 | code | nit | optional | Server preference read duplicates the locale/theme functions | observed |
| C5 | code | nit | optional | `reread_failed` also logged for navigations and preloads | observed |
| U1 | ux | major | required | Retry remounts `LoadError`: busy state and announcement lost | open |
| U2 | ux | minor | required | Tab bar shows on child route failure, frame `AkVpC` says none | open, user decision |
| U3 | ux | minor | required | Needless scroll and off-centre card above the tab bar | open |
