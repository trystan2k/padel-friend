# PAF-339 verification scenarios (proposed)

Branch `feature/PAF-339-redesign-community-switcher-discovery` (PR #144). Mobile only, 390×844 (360 and 414 for layout), light and dark.
Accounts are `verify.*@example.com` with invented names. Each scenario owns its data, under unique names.
Data is seeded through the app's RPCs. Direct table writes only for what an RPC cannot do: an expired invitation, a match result in the past, an archived community.

| # | Proves (sub-issue) | Actors | Seed | Steps and expected result | Screens (frame) |
| --- | --- | --- | --- | --- | --- |
| 01 | Switcher content (340, 341, 343) | player | admin of one community with 3 requests, member of another, one invitation, one request | Sheet from Home: current first, sizes, "Admin", "3 to review", "Not in yet" with "Invited" and "Requested". Invitation and request rows open their page and do not switch. Same sheet on Matches (with "All communities") and Community. Keyboard: Enter opens, Escape returns focus | `OdU52`, `A8FSXv`, `Cf8qE` |
| 02 | Switching (343, 347) | player | two communities with different matches and rankings | Switch on Home, Community and Matches: new name at once, never old data under it, announcement; tab bar keeps the community; Back returns; reload keeps it | `tcgh1`, `DDFuf` |
| 03 | Failed switch (343) | player | two communities | Block the next server read: old name and data stay, sheet reopens with the error and focus on the row; retry succeeds. Offline: says so. **Allows the console and network errors of the blocked reads** | `KjqMC`, `PHVO3` |
| 04 | Find, join, request (342, 344) | new player | public instant, public approval, private, archived, one left earlier, one invitation | Private, archived and left ones absent, also by exact name; invitation card on top; chips and search survive reload; Join gives "Joined", count +1, card stays, "Go to …" switches; Request gives "Requested". "Show more" with 25 or more communities | `Qstxv`, `kmr4Y` |
| 05 | No matches and start one (344) | player, second player for the chip | none for the player; the second one asked to join each public approval community of the other scenarios and left, so Find hides them (seeded last) | Unknown name: empty state; "Clear search" focuses the field; chip with nothing offers "Show all"; "Start one" carries the text into the name, no "3 of 3"; Back returns; saving opens the new community | `HZxAl`, `Hv6rb` |
| 06 | Invite, wait, approve (342, 345) | admin, player | private community, approval policy, matches at the player's level | Admin invites and sees no token. Player opens the notification: invitation; "Not now" changes nothing; Accept gives "You're almost in"; reopening never shows Accept. Admin approves; the page becomes "You're in" with places; "Go to …" switches, "Stay in …" does not | `iyZrO`, `MrHkt`, `yhbXD` |
| 07 | Declined, withdrawn, instant (342, 345) | admin, two players | approval community with a request; instant private community with an invitation | Decline: "wasn't approved" with suggestions; join in place. A player who left never reads it. Instant invitation has no admin step and lands on "You're in" | `ah9u1`, `rdczF`, `CvUHz` |
| 08 | Unusable invitations look alike (341, 342, 345) | outsider | expired, revoked and used invitations, one unknown id | All four show the same expired screen and no community name, also in the page source; none appears in the sheet | `OHUaT` |
| 09 | Community home, member (341, 346) | member | private community with description, city, results this week, matches, a league | Description, pills, strip; "upcoming" equals the list behind "All matches"; place equals Ranking and Home; league and statistics rows open; no admin row, number or `/admin` link | `Ex7RD` |
| 10 | Community home, admin (341, 346) | admin | private community, 3 requests, no match | Request row and count on Community and Home; "Run the community" five rows, each opens; no gear; empty state with "Invite players" and "Create match"; discoverability switch on Me | `ZkM7i`, `tcgh1`, `my4FP` |
| 11 | No community and removal (343, 346) | new player, removed member | public instant community; a member then removed | "Find your people", suggestions, join opens the community. Removed player: switching there says they are no longer a member and removes the row | `aEFil`, `cd6KO` |
| 12 | es and pt-BR, long names, 320px (parent, 340, 347) | es and pt-BR players | 80-character names, one and many members | Sheet, Find, invitation, waiting, community home: translated, plurals, no raw key, no horizontal scroll at 320, targets at least 44px | Layout only |

## Not covered

| Criterion | Reason | Covered elsewhere |
| --- | --- | --- |
| Screen reader pass | No screen reader in the run | Accessible names and focus asserted in 01, 06; component tests |
| Old app keeps working after the migrations (341, 342) | Needs the previous build against the new database | Existing tests run on the new schema |
| Invitation expires while its page is open (345) | Would need a wait or a mid-run database write | Component and integration tests |
| Accept twice or on two devices (342, 345) | A race, not a journey | Integration test with parallel accepts |
| Failed part of Overview, failed search, card errors, inbox and activity (`b0DBeG`, `Z3fsT`, `ZeGoo`, `cFaza`) | Server reads on first load cannot be failed from the browser | Component tests |
| Invitation without inviter name (`UnYEN`) | Needs an erased inviter, which also revokes the invitation | Component tests |
| Pending count above 50, member reading limits | Table of cases | Integration tests |
| Removed code, unused keys, documents (347) | Not a journey | knip, lint, review |

No scenario is preview only.

## Log

- Fix rounds: 0 of 3.
- 2027-01-02, `local-1`, sha `7ebd4783`, dirty (only `verify/PAF-339/` untracked): 8 of 13 tests passed (05 is two tests). Spec errors in 02 and 03 (held reads were settled twice) and in 06 and 07 (the step rows also hold their state for screen readers, such as "(done)"). Fixed in `helpers.ts` and the specs; nothing that a scenario proves changed.
- 2027-01-02, `local-2`, same sha, dirty: 12 of 13 passed. 05 "a filter with nothing under it offers Show all" failed in both runs: "By request" lists the public approval communities of 01, 04, 07 and 12. Not an app defect. Its seed is "none", so a fix changes approved data: waiting for a decision. `Hv6rb` is not compared.
- 2027-01-02, owner approved new actors and seed for 05: a second player, `seed/13-empty-filter.sql`. `local-3`, same sha, dirty: 13 of 13 passed. `Hv6rb` compared from this run.
- No app defect found. The other frames: 390 light and dark compared with the frames from `local-2`.
