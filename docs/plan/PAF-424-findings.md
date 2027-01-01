# PAF-424 findings ledger

Reviews of `bc24c901`, then of the fix round `311d9530`.

| # | Source | Severity | Scope | Finding | Status |
| --- | --- | --- | --- | --- | --- |
| C1 | code | minor | related | Platform admin guard drops the page on a failed re-read | fixed |
| C2 | code | minor | required | Successful retry leaves a false stale notice | fixed |
| C3 | code | nit | required | Signed-out answer arriving during `getSession` shows the error screen | fixed |
| C4 | code | nit | optional | Server preference read duplicates the locale/theme functions | observed |
| C5 | code | nit | optional | `reread_failed` also logged for navigations and preloads | observed |
| U1 | ux | major | required | Retry remounts `LoadError`: busy state and announcement lost | fixed |
| U2 | ux | minor | required | Tab bar, floating chips and landscape scroll differ from `AkVpC` | accepted: user approved, frame note and matrix updated |
| U3 | ux | minor | required | Needless scroll and off-centre card above the tab bar | fixed |
| U4 | ux | major | required | Card collapses on short, narrow screens | fixed |
| C6 | code | nit | required | Retry that reads fine but crashes again announces nothing | fixed |
| I1 | implementer | minor | related | Platform admin error screen retry leaves the stale notice | fixed |
| O1 | oc-review | minor | required | Standalone document differs from the root one | claim not reproduced (head links present, inset not needed); duplicate charset, viewport and title found and fixed |
| O2 | oc-review | nit | optional | A synchronous throw from a caller-owned retry is uncaught | dismissed: the only caller starts a tracked read |
| O3 | oc-review | nit | optional | Raw breakpoint values in StyleX | dismissed: repo writes media queries literally, no breakpoint tokens |
| O4 | oc-review | nit | optional | `markRereadFailed` uses a module-level latest re-read | observed: the app has one router |
| V1 | owner (verify) | major | required | Error screen did not use the shared header component | fixed: `AppHeader`, frames `AkVpC` and `uU6ej` |
| C7 | code | minor | required | Raw selects moved outside the `no-raw-control` lint scope | fixed: moved to `ui/`, rule extended to `src/components` |
| C8 | code | nit | optional | Standalone controls test did not check the saved choices | fixed |
| U5 | ux | nit | required | New shared component missing from `components.md` | fixed |
| V2 | verify (preview-3) | major | related | `/login` 500 on Workers after an aborted request; also on `main` | fixed (PAF-425), user decided to fix here; preview run pending |
| C9 | code | nit | required | Test comment above the wrong constant | fixed |
| C10 | code | nit | optional | No test that the task is handed to `waitUntil` | observed |
| O5 | oc-review | minor | optional | Raw selects in `ui/` are outside `no-raw-control` | dismissed: `ui/` is where the rule puts native controls |
| O6 | oc-review | minor | required | PR description cites an older `complete-check` commit | fixed: description updated |
| O7 | oc-review | minor | optional | Commit list typo and unnamed follow-ups in the dev log | no typo (8-character hash); commits now named |
| O8 | oc-review | minor | required | Admin extraction test regex could match another endpoint's ID | fixed: match stays inside the call's object |
| O9 | oc-review | nit | optional | Artifact test walks the whole bundle AST | observed |
| O10 | oc-review | nit | optional | `cloudflare:workers` alias is exact-match only | dismissed: the only such import, and failing loudly is safer |
| I2 | CI | minor | unrelated | `matches-visual` Available listing failed once just after 00:00 UTC on 1 January, passed on rerun | observed |
