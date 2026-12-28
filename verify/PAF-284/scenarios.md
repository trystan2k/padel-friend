# PAF-284 verification scenarios (approved)

PR #130, `4de1b6f6`. Mobile only, 390×844 (360 and 414 for layout), light and dark.
Accounts are `verify.*@example.com` with invented names. Each scenario owns its data, in its own
private community unless it needs a public one, so one scenario's matches stay out of another's lists.

| # | Proves (issue) | Actors | Seed | Steps and expected result | Screens (frame) |
| --- | --- | --- | --- | --- | --- |
| 01 | Available cards, day groups and community switcher (285, 288) | member | own community: matches today, tomorrow and later with 1, 3 and 4 of 4 players, one with a reserve queue, one ranked, one that needs approval, one already joined; a public community the player has not joined, with one open match | Day headings in order. Each card shows time, venue, level and price, seats and a label that agree, and the right pills. First visit has no filter on. "All communities" includes the public match; choosing the own community hides it. Create match is reachable | `ENn8Q`, switcher `cJhKE` |
| 02 | Filters run in the database; URL, paging, empty state (286, 288) | member with a level | 25 competitive matches in and out of the level range, 1 friendly out of range, 1 match today | Each chip, and all combined, lists only matching matches, also after "Load more". Competitive and Friendly exclude each other. Reload and back keep the choice. A combination with no result shows the empty state with suggestions inside the level; "Clear filters" restores the list and focuses the first day | `ENn8Q`, `kYI9H` |
| 03 | A dropped connection keeps the list (288, F2) | member | 2 matches in 2 communities | Offline: tap a chip on Available and switch community on My matches. The old list stays with an explanation, no error page. Back online, "Retry" loads the choice | Layout only (no frame for the notice) |
| 04 | My matches order and card states (289) | player, organizer | 1 pending invitation, 1 match to reconfirm, 2 confirmed matches, 1 where the player is reserve, 1 cancelled, 1 organized and played by the player | "Needs your reply" first, then "Next match" (dark), then days. No match appears twice. Reserve place and group equal Match detail. Organizer who plays has both pills. Reconfirmation has only "Check changes"; a cancelled match is never next | `uePpj`, `Q0rIeZ`, `NjTnA` |
| 05 | Answering invitations in the list (289, 286) | invitee in two sessions, organizer | 5 invitations: free place, group filling to reserve, needs approval, to decline, to answer elsewhere | Each answer shows its real outcome message, the card moves or leaves, and focus is not lost. The approval one stays with "Approval" and no buttons. Declined leaves the list. One answered in session B gives a clear message in session A | `uePpj` |
| 06 | Past: results to review, and agreement with Home (287, 290) | two sides of one match | 4 results waiting for the player | Past shows 3, earliest deadline first, and says there is 1 more. Sets read from the player's side. "Review result" opens the match; after approving, the item leaves. Home shows the same waiting results. The submitter is not asked | `w25dY` |
| 07 | Past: one history (287, 290) | player, teammate | matches won, lost, draw, incomplete, disputed, pending, awaiting result, cancelled, reserve who did not play, across two months, one ranked | Grouped by month. Title, sign and meta per status; partner named; team B sees own games first; no score or level change for unconfirmed results. Each row opens its page; the ranked result page links the League, with no URL shown as text. A future cancelled match is absent from Past and present in My matches | `w25dY` |
| 08 | "Organized by you" (287, 290) | organizer who did not play | 2 past events, one with a result, one without | Both are listed with their state and open their page. Neither is in history | `w25dY` section `u0L1Bf` |
| 09 | Empty states (289, 290) | new player with a community | none | My matches offers "Find a match" and "Create match"; Past offers "Find a match". Both buttons lead there | `ylbEe`, `iMrfM` |
| 10 | Copy in es and pt-BR; no overflow (284) | es player, pt-BR player | long venue and player names, an invitation, a past result | All three tabs and the empty state: no raw key, dates capitalized, no horizontal overflow at 360, 390, 414 | Layout only |

## Not covered

| Criterion | Reason | Covered elsewhere |
| --- | --- | --- |
| Screen reader, 200% text, 320px | The fixture does not do these | UX review at 320px and simulated 200%; screen reader never checked |
| Timezones and daylight saving for "Today" and day headings | Needs a controlled clock and zone | Integration and unit tests |
| Access rules, no other player's id, old function against new, old Worker compatibility | Not observable in the browser | Integration tests; `docs/plan/PAF-286-notes.md` |
| Read timings | Not a screen | `docs/plan/PAF-286-notes.md` |
| Reserve player missing from Past before the cutoff is processed | Depends on a scheduled job; accepted by the owner | none |
| Loading state and a failed "Load more" on each tab | Cannot be held reliably | Unit tests |

The "Today" match in 02 is seeded a few hours ahead, in a venue timezone where that is still the same
day, so the run does not depend on the hour. No scenario is preview only.

## Log

- Fix rounds: 0 of 3.

### Local round, 2026-12-28 (head `4de1b6f6`, uncommitted verify inputs, so `dirty: true`)

| Run | Result | Cause and fix (scenario or seed errors only) |
| --- | --- | --- |
| local-1 | setup error | Seed: `create_league` refuses a past start date. The helper now backdates the League |
| local-2 | 8 of 11 passed | 01: Create match is the tab bar link "Create a match". 03: "All communities" also lists other scenarios' public matches. 05: the notice icon is inside the status |
| local-3 | 10 of 11 passed | 01: the Ranked pill also names the League for screen readers |
| local-4 | 10 of 11 passed | 01: on Available, "You're in" comes before the type |
| local-5 | 11 of 11 passed | |

How the scenarios were carried out, for the owner to confirm:

- 03: offline, a chip on Available does not navigate (plan: keep the chip, explain), so there is no
  "Retry" there; on My matches "Retry" shows, but reconnecting re-reads on its own. So "Retry" is
  proven with a dropped request while the browser stays online, on both tabs. Allowed browser
  errors: `net::ERR_FAILED` and `net::ERR_INTERNET_DISCONNECTED`.
- 05: the second session is a second browser context with a copy of the first one's session.
- 07: only the player signs in; the player is on team B, so the teammate account is seeded only.

Design comparison at 390 (`local-5`): no difference that needs a fix in `ENn8Q`, `kYI9H`, `uePpj`,
`Q0rIeZ`, `NjTnA`, `w25dY` (with `u0L1Bf`), `ylbEe`, `iMrfM`, `cJhKE`. Frames were rendered light
only (Pencil read only); dark was judged against the Pencil dark variables. 360 and 414: no overflow.

Sign-off, 2026-12-28 (`2ec89d91`): `local-6` (clean) and `preview-1` passed 11 of 11; no sub-issues,
fix rounds 0. Result **Not OK**: 04's "equal Match detail" check passed on the list before the detail
page opened, so preview did not exercise it (local screenshots do show it). Spec fixed, not yet run.

Sign-off, 2026-12-28 (`40e1c8c3`): `local-7` (clean) and `preview-2` passed 11 of 11; no
sub-issues, fix rounds 0. Result **OK with gaps** (open switcher not compared). 04 now checks the
detail page (owner approved); 02, 03, 07 and 08 got stricter waits or asserts for the same criteria.
- 2026-12-28: owner validated and approved the report (preview-2, local-7).
