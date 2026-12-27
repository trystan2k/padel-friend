# PAF-277 verification scenarios (approved)

PR #128, `5aad381c`. Mobile only, 390×844 (360 and 414 for layout), light and dark.
Accounts are `verify.*@example.com` with invented names; each scenario owns its data.

| # | Proves (issue) | Actors | Seed | Steps and expected result | Screens (frame) |
| --- | --- | --- | --- | --- | --- |
| 01 | An organizer answers requests in the list (279, 280) | organizer, 2 requesters | match with approval, 2 pending requests, 25+ newer notices so the requests are beyond page one | Both requests are under "Needs you". Approve in one tap: announced, row leaves, player is on the roster. Decline opens the sheet; "Keep request" returns focus; "Decline request" removes the row. No notice appears twice after "Load more". Bell count matches inbox and Home | Inbox (`cAqsQ`, `Z0gRd`), sheet (`wB4gm`) |
| 02 | A request answered elsewhere never shows as approved; other open items (279, 280) | organizer in two sessions, requester | match, 1 pending request, 1 result to review, 1 community invitation | Answer in session B, then tap Approve in session A: "Already answered", row refreshes. Result row has only "Review result"; invitation links to its page. Accepting the invitation works and the item leaves "Needs you" | Inbox (`qNVpA`) |
| 03 | Result scoreboard and level change (279, 281) | 4 players, organizer who does not play | competitive matches: won in 3 sets, lost, draw, incomplete; 1 friendly | After confirmation each detail shows the right teams, sets, pill and level change. Friendly shows no level. The non-playing organizer sees "Confirmed", no "you". "View match result" opens the group | Result detail (`dkFFb`) |
| 04 | An older notice never shows newer data (279, 281) | 4 players | confirmed result, then a correction | The old notice shows "Replaced", no new score or level, and points to the current version | Result detail (`dkFFb`) |
| 05 | Level review details (279, 281) | 2 players, platform admin | one review approved with a lower level and note, one denied | Approved: previous and new level, lowered wording and icon, note, "What this changes". Denied: "denied", no level change. Unread turns to Read without moving the layout | Level review (`d0Qcrm`, `QbAhO`) |
| 06 | Settings save at once (282) | 1 player | stored preferences | Seven switches in two groups, no Save. Two quick changes persist after reload. A blocked save returns the switch with a message and "Try again". Offline disables switches. The install offer shows the panel | Settings (`y8ErQ`, `nFLou`) |
| 07 | Every push status has a next step (283) | 1 player | none | Settings switch opens setup. With **stubbed browser APIs**: never asked (no prompt until "Turn on"), blocked (then allowed + "Check again"), install first, could not turn on, not available. "Not now" asks nothing | Push (`nRn4M`, `g6Jo2`, `i4Ozo`, `HLoZj`, `hHbAl`) |
| 08 | Empty inbox and remaining kinds (280, 281) | new player, member | player with only a next match; member with cancelled, changed, rejected and unavailable notices | "You're all caught up" with "Next up". Each kind has icon, title, detail and a working destination. An unavailable target shows no old details | Empty (`VsIDE`), inbox (`qNVpA`) |
| 09 | All copy in es and pt-BR; no overflow (277) | es player, pt-BR player | long venue and player names | Inbox, a result detail, settings and push setup: no raw key, no horizontal overflow at 360, 390, 414 | Layout only |

## Not covered

| Criterion | Reason | Covered elsewhere |
| --- | --- | --- |
| Real push delivery, push titles on a lock screen, "Send a test" success and its limit | No Web Push on the local stack or preview | Unit and integration tests; manual device check still needed |
| "Place requests" off stops only request pushes | Nothing visible in the app | Integration tests |
| Old and new service worker and Worker/database compatibility | Needs two builds | Unit tests |
| Access rules, no other player's id or level, 5,000-notice bound | Not observable in the browser | Integration tests |
| Screen reader, 200% text, 320px | The fixture does not do these | UX review at 195px and 320px; screen reader never checked |
| Deadline reminders and automatic confirmation | Depend on a scheduled job | Integration tests |

Scenario 07 replaces browser APIs with stubs, so it proves the screens, not real permission handling.
Scenarios 07 and 09 also stub the server's push config response as "enabled" with the test key
(approved by the owner), so the same screens and assertions run on local and on the preview, which
has Web Push turned off. In 07 only, a device registration the server refuses as "unavailable" is
answered as accepted, and the device check for that endpoint as "active" (approved by the owner). A
registration the server accepts, as on local, passes through untouched, so on the preview "turned
on" proves the screens and not the registration.

## Log

- Fix rounds: 1 of 3.
- local-1: 6/10 tests passed. Scenario errors (1st time): 01 expected "is playing" but a half-full
  match puts an approved player on the reserve list; 02 session B approved, and approving again in A
  is accepted as a repeat, so B now declines; 03 the older notice was past page one; 08 wrong name
  for the "Next up" link.
- local-2: 8/10. Scenario error (1st time): 02 the "already answered" alert stands twice for a
  moment. App defect found by 01: unread match and result rows have no "Unread" text for screen
  readers.
- local-3: 9/10, dirty tree. Only 01 fails, on that defect (soft assertion, the rest of it passes).
- Test techniques: 02 holds session A's reads and 05 holds the mark-as-read write, so the earlier
  state can be seen; 06 raises the install offer with a synthetic event; 09 uses the stubs of 07 for
  the push setup screen; 04 runs the repair job's two functions in the seed.
- Fix round 1 of 3 (PAF-409, `8ecf068d`): unread label kept on every inbox row; "already answered"
  stands once. 02 now asserts the single message.
- Preview, Web Push off: 07 and 09 now stub the server's push config response, and 07 also the
  refused registration and its device check.
- local-5: 10/10, dirty tree (inputs not yet committed).

- Preview run 1 (`b127fecd`): 06 failed once on a scenario error. With push off the device row also shows "Try again"; the locator is now scoped to the "Needs you" group. Assertion unchanged.
- Final: local-7 and preview-2 (`43f3ffc2`) 10/10. Pencil check on both: one nit already on main ("cancelled" vs "canceled" in `qNVpA`). For a next run: in 06 wait for the device row before the install-offer shot, and take one unread detail shot.
