# PAF-424 verification scenarios (proposed)

Code on `feature/PAF-424-keep-page-when-background-read-fails` (PR #140). Mobile only, 390×844 (360 and 414
for layout), light and dark.

**How a read is made to fail:** neither target lets a scenario break the database mid-run, so the spec
answers the browser's server-function requests (`/_serverFn/`) with HTTP 500. The app sees a server error,
not a lost connection. This proves what the browser does with a failed read, not the database timeout
itself. Server-rendered first loads cannot be intercepted (see Not covered).

| # | Proves (criterion) | Actors | Seed | Steps and expected result | Screens (frame) |
| --- | --- | --- | --- | --- | --- |
| 01 | Failed background re-read keeps the page and typed input; it recovers (AC1, AC2) | player1 (organizer) | one open match of its own | Open the match, open Cancel, type a reason without sending. Make reads fail, leave and return to the page. Expected: same page, dialog and text intact, no error screen; after closing the dialog the "may be out of date" notice shows. Allow reads, return again: notice gone | Match page with notice (existing `Notice`) |
| 02 | Failed load shows the translated screen with retry (AC3) | player2 in en, player3 in es, player4 in pt-BR | none | Signed in, on the public home page. Make reads fail, follow the link into the app. Expected: "This didn't load" in the actor's language, never "Something went wrong!". Retry while still failing: button busy, then stays on the screen. Allow reads, retry: the dashboard opens with no stale notice | `AkVpC` |
| 03 | A session ended in another tab is still removed, also while reads fail (AC4, AC6) | player3, two tabs | none | Both tabs on the dashboard. Sign out in the second, then make reads fail in the first and return to it. Expected: the first tab goes to login and shows nothing of the account | Layout only |

Every scenario allows the browser errors of its own intercepted requests, and no others.

## Not covered

| Criterion | Reason | Covered elsewhere |
| --- | --- | --- |
| A real statement timeout in the database | Scenarios cannot break the database on the preview | Manual run on the local stack during delivery (function renamed) |
| Failed server-rendered first load, root route failure | The read happens on the server | Real-router tests; manual run during delivery |
| Erased, frozen or expired account with the read failing right after (AC4) | Needs a state change between two reads in one request sequence | Real-router tests |
| Player who owes a password still goes to onboarding (AC5) | Needs a claimed account and real email | Real-router tests |
| Another account signing in on the same browser (AC6, second half) | 03 covers sign-out only | Real-router tests |
| Error screen above the tab bar | Every tab page handles its own failed reads or has its own error screen, so no browser path reaches it | Real-router tests; visual check during delivery |
| Platform admin pages | No platform admin sample account | Real-router tests |
| Command in flight during a failure | Narrow timing | Unit tests |

No scenario is preview only.

## Log

- Approved 01, 02, 04. 03 (tab bar) is not reachable and moved to "Not covered", as the proposal allowed; 04 is now 03.
- 03 fails the reads of the first tab before the sign-out, not after: the tab leaves as soon as it hears of it.
- local-1: 01 and 03 passed; 02 failed only on the router logging "Error: OPERATION_FAILED". Owner approved allowing that console error in 02.
- preview-1: 01 failed on a helper error ("Route is already handled": recovery removed the route under a delayed reply); 02 and 03 passed. Helper fixed, no assertion changed (scenario error, no fix round).
- Sign-off, code `5fbc7eba`: `local-3` 5/5 on a clean tree; `preview-2` 5/5 (deployment 8994279477). 390 light and dark: `AkVpC` matches apart from the approved chips. Report: `report.html`, "OK with gaps", waiting for the owner to validate.
- preview-3, code `999e2bf5`: 4/5; 03 failed with `/login` answering 500 (app defect, also on `main`). Sub-issue PAF-425, fix round 1.
- Sign-off, code `fceee68a`: `local-5` 5/5; `preview-4` 5/5. 390 light and dark match `AkVpC` with the app header. This replaces the `5fbc7eba` sign-off.
