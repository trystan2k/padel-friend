# PAF-309 verification scenarios (proposed)

Branch `feature/PAF-309-place-requests-invitations` (PR #141). Mobile only, 390×844 (360 and 414 for layout), light and dark.
Accounts are `verify.*@example.com` with invented names. Each scenario owns its data, in its own community.
Closed and expired states are seeded: the seed moves the closing time into the past and runs the expiry itself, so no scenario waits for a scheduled job.

| # | Proves (criterion) | Actors | Seed | Steps and expected result | Screens (frame) |
| --- | --- | --- | --- | --- | --- |
| 01 | Answer every request, see the effect first; answers stay (309, 312, 313) | organizer, second device of the organizer | group with 2 playing; 3 requests (guest, above range, provisional) | Enter through the Match detail row. "3 requests for 2 places". Approve the first: card turns compact, title changes, focus moves. Decline the second: sheet; "Keep request" and Escape return focus; then confirm. Approve the third. "Everyone has an answer", "See the players". Reload and second device show the same answers. Back on Match detail: "All answered" | `fRHJZ`, `CLn9x`, `e5UXQ`, `wB4gm`, `Z6Kzho`, `YpxUC` |
| 02 | Full group means reserve; limit reached; flags (312, 313, 314) | organizer | (a) 4 playing, maximum 6, 1 request; (b) maximum 4 reached, 1 request; (c) requests below range and with no level | (a) "Add to reserve", then "reserve 1". (b) no Approve, Decline works, notice says full. (c) each flag shows | `qbPkf`, `XtMcX`, `kjW3V` |
| 03 | A request that changed (314) | organizer, requester | pending guest request in a public community | Page open; requester stops qualifying (community turned private); organizer taps Approve: "request changed", "can't be added", Decline still offered | `lscRN`, `f8w2vu` |
| 04 | Registration closed (314, 309) | organizer, requester | 1 answered, 1 unanswered, closing time past and expired | Closed title, "got no answer", "They have been told", no answer buttons. Requester reads "No answer in time" | `bpomw`, `Za6r4` (`IbxTX`) |
| 05 | Offline, save failed, load failed (314) | organizer | 2 requests | Blocked request: "Could not save", request stays. Offline: notice, buttons disabled, cards readable. Failed first load: "Requests didn't load", "Try again" recovers | `oq6t1`, `a3fWM`, `L7OZtx` |
| 06 | Only the organizer (309, 311, 313, 315); empty page | organizer, member, requester, visitor | one match with a request; one with none | Others get "not available" on the URL and see no row and no count. Organizer of the second match sees the empty state and no row | `GASRL` |
| 07 | Waiting player; no place held (316) | requester, organizer | open group; full group | Ask for a place: "Waiting", "You?", "No place is held", deadline. Organizer approves in the second context; the requester's page shows the result after a refresh | `dq6Hz`, `sWeCA`, `Za6r4` |
| 08 | Invitation and accept (317) | invitee, organizer | invitation completing a group; one into a filling group; one needing approval | "X invited you", average, Accept. Then "You're in" / "Needs N more" / waiting. Never "confirmed" for the last two | `Fyhbv`, `c27ucrt`, `CUYgo` |
| 09 | Decline, expired, full, invite only (317) | 2 invitees | open match; invite-only match; full match; expired invitation | Decline then "Join match" in the open one; invite only: warning first, no Join after; full: Decline only; expired: "Find another match" | `c37x0cg`, `TbvKp`, `UyDkz`, `c4aviyi` |
| 10 | Notifications lead to the page (315, 312) | organizer | 2 requests with notifications | Inbox row and notification page ("Place requests") open the page; Back returns. Approve from the inbox, decline with the same sheet | `wB4gm` |
| 11 | es and pt-BR, long names, 320px (309, 310) | es organizer, pt-BR invitee | long names, 2 flags | Translated texts, no raw key, no horizontal scroll at 320, buttons at least 44px, button names start with the visible label | Layout only |

Extra frames reached only in passing (`MNJjn` saving, `jmwa5` loading) are captured if the screen can be held long enough, otherwise listed as not covered.

## Not covered

| Criterion | Reason | Covered elsewhere |
| --- | --- | --- |
| Screen reader pass (310, 313) | No screen reader in the run | Accessible names and focus asserted in 01 and 11; unit tests |
| Push notification target (315) | Neither target sends Web Push | Notification link unit tests |
| Prediction equals the database for every count (312) | Table of cases, not a user journey | Rules unit tests, integration test |
| Database field rules: deleted account, ordering, limit of 50 (311) | Not observable as a journey | Integration and decoder tests |
| Closing time passing while the page is open; skewed device clock (314) | Needs a wait on real time | Unit tests with fake time |
| Lost answer after sending (314) | Cannot be reproduced reliably | Unit test |
| Missed reconfirmation told apart from expiry (316) | Separate flow, unchanged | Unit tests |
| Old panel, styles and texts removed (309, 315) | Code property | Lint, typecheck, review |

No scenario is preview only.

## Log

- Fix rounds: 1 of 3.
- local-1: seed error (11). A player who was not invited joined an invite-only match (`MATCH_REGISTRATION_INVITE_ONLY`). Exit 2, no scenario ran. Seed corrected.
- local-2: 5 passed, 6 failed, all scenario errors. 03 built the settings URL from the slug, not the community id; 05 did not allow for the alert's "!" icon text; 07 matched "Not your place yet"; 08 and 09 matched the screen-reader copy of a sentence; 11 matched "Convite" twice. Specs corrected.
- local-3: 9 passed, 2 failed. 03 used the wrong button name ("Save changes"); 07 needed `maximum_registrations: 6` so the full group takes a reserve request. Spec and seed corrected.
- local-4: 10 passed, 1 failed. 03 matched the screen-reader copy of the "request changed" sentence. Spec corrected.
- local-5: 10 passed, 1 failed. 03 lost the `text` import in the previous correction. Spec corrected.
- local-6: 10 passed, 1 failed. 03: app defect. After the refused approval, focus ends on the page heading, not on the changed card.
- local-7: 10 passed, 1 failed (same app defect). The focus check in 03 is now soft, so the remaining steps run and pass; the scenario still fails. Not fixed.
- Fix round 1 (owner's decision): the focus defect of 03 and three design differences (accepted leave text, disabled Decline on request cards, organizer's match detail). The "Decline" button on the changed card stays.
- local-8: 11 passed, 0 failed, after fix round 1. `run.json` records dirty only because `docs/design/padel-friend-clubhouse.pen` was being edited at the same time.
- preview-1: 11 passed, 0 failed, on the deployed c87ec0d6.
- local-9: 11 passed, 0 failed, clean tree, c87ec0d6. Design compared on the preview-1 screenshots at 390px, light and dark, against re-exported frames. Result: OK with gaps (`jmwa5` loading and some `Za6r4` cards not covered). Owner accepted: "Decline" on the changed card, "Needs 2 more" for the organizer, and the organizer's "You're in Group 1" card and "All players" row.
