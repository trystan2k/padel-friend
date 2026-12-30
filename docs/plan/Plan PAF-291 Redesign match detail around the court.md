# Plan PAF-291: Redesign match detail around the court

One branch (`feature/PAF-291-match-detail-redesign`), one PR, seven commits in order: PAF-292 → 293 → 294 → 295 → 296 → 297 → 298. Each commit has its own tests and a green fast gate.

Checked on 2026-12-29 against `7c34f46e` and the live Pencil file. Database facts come from the migration files; the live functions were not queried.

## Task analysis

- Objective: answer when, where, with whom and what to do next on one page, in every state, for every kind of caller.
- Dependencies: PAF-273, 274, 276, 278, 285 and 410 are merged. All are reused.
- System impact:
  - One migration (function `get_match_event` only). Production runs it before the Worker is deployed.
  - `Avatar`, `CourtLineup`, `Icon` and `CommunityCard` are shared with Home and other screens. They only grow.
  - Nine E2E files assert labels or regions that change (listed in Unit 7).
- The branch prerequisites are met: the Pencil changes, `docs/design/images/venue-court.png` and the approval matrix (with the 2026-12-25 D3 decision) are already on `main`. The epic text that calls them uncommitted is out of date.

### What already exists

| Need | Finding |
| --- | --- |
| Filling group or queue | `waitingFor`, `fillingGroup` and `seatSummary` in `match-model.ts`, shared by the list and Home. They also count players who must reconfirm as holding a place. Reuse, don't rewrite |
| Balance line, short names | `pairBalance`, `shortNames`, `pairGroups` in `match-pairs.ts`; `PairedCourt` draws them |
| Dates in the match zone | `dayNumber`, `startTime`, `zoneName` in `home-format.ts` |
| Join a community | `joinCommunity`, `getPublicCommunity`, `getMyMembershipTimeline` |
| Removal reason, approval time | `removal_reason`, `approved_at` in the registration DTO |
| Refresh | `useRouteRefresh`, called inside `useMatchRegistration` |
| Parent loader on child navigation | Router 1.170 does not re-run a parent that stays matched. `/players` therefore needs no second roster read |

## Approach

- Solution: put every rule in one pure view model (`match-detail-model.ts`), build the missing components, then replace the page one group of states at a time. Server commands, controllers and dialogs stay as they are.
- `MatchDetailPage` keeps the loader props and picks the state. `MatchRegistrationPanel` keeps `useMatchRegistration` and renders the status card and the sticky bar.
- Rejected alternative: one component per frame. The frames differ only in optional parts, and the copies would drift.

Create:

- `src/components/ui/`: `StatStrip`, `PlayerRow`
- `src/features/matches/`: `MatchHero`, `GroupRow`, `GroupCard`, `VenueCard`, `PlaceCard`, `MatchPlayersPage`, `MatchCommunityJoin`, `MatchDetailsCard`, `match-detail-model.ts`, `match-detail-format.ts`, `use-player-zone.ts`
- `src/routes/_protected.matches.$eventId.players.tsx`
- `supabase/migrations/20261230090000_match_detail_venue_address.sql`

Remove: `MatchRosterCard.tsx`, unused styles and unused locale keys.

### Epic decisions (defaults apply)

| # | Decision |
| --- | --- |
| 1 | The court is always shown, in joining order. Pairs are not mentioned to players until they are set. The organizer keeps the "Set pairs" card |
| 2 | Reserve players are a filling group when another four fits, otherwise a queue |
| 3 | Joining the community is a first, separate step |
| 4 | Limit reached uses the closed layout with a "Full" pill and "Find another match" |
| 5 | A "Details" card follows the venue |
| 6 | The address is hidden when the saved venue no longer matches the name and map link |

### Other decisions

| Topic | Decision |
| --- | --- |
| Page heading | The hero holds the only `h1` (start time and venue) with id `match-detail-heading`. `TopBar` uses `titleAs="p"`. Focus return after editing keeps working through the same id. `MatchResultDetail` keeps its `TopBar` heading |
| Insight line, two rows refined | `JLqMT` and `tYXlh` contradict the table in PAF-294. "Full. Two players are waiting." needs a caller who can act now. "close to your 3.82" needs registration to be open. Both frames then match without edits |
| Friendly match | Shows no average and no "Your 3.82 fits". Levels stay beside names, as in `eYIgj`. A set balance line stays, as PAF-276 shipped it |
| Empty next group | All groups complete and another fits: the hero shows the empty group with the player's place, as the match card does |
| "Places left" and "more to play" | The hero uses "places left" from the frames; the card keeps its PAF-410 wording. The number comes from the same function |
| Timezone name | The server does not know the player's zone. `use-player-zone.ts` returns null on the server and during hydration, then the browser zone. The zone name appears after hydration, only when it differs |
| Community data | The route loader reads it only for `ranked_members_only` with registration open, so the waiting state survives a reload. `getPublicCommunity` returning null means private |
| Moved up | Compare the last and the new registration of the same attempt in the panel. `group_count` grew: "Group 2 filled". Otherwise: "A player left" |
| Rejoin and Request again | They are the main button in the sticky bar. "Find another match" is the button in the card |
| Organizer who doesn't play | The row "You organize, you don't play" from `iMmhW`, without "Laura has your place", which has no source |
| Price after joining | `PNmYG` has no `StatStrip`. The price moves to the Details card so a joined player still sees it |
| Court of a paired group | The hero draws it with the existing pair order and balance line. Paired groups other than the one in the hero show their pairs in their `GroupCard` on Players |
| Approved into a filling group | One card, "Your group is filling", with the approval time and "Leave match" (`Za6r4`). "Change of plans?" is then not shown. See Q1 |

## Current branches to keep

### `MatchDetailPage`

| # | Today | New place | Unit |
| --- | --- | --- | --- |
| D1 | No event: load error with Retry | `LoadError` | 4 |
| D2 | No event: not available | Same text and back link | 4 |
| D3 | Edit page open, focus returns to its trigger or the heading | Unchanged | 4 |
| D4 | Proposals, or past with expected groups: result page | Only with proposals or a failed read | 7 |
| D5 | `proposalsForbidden`: stays on detail | Unchanged | 7 |
| D6 | Past and may record: link to `/record` | Sticky bar | 7 |
| D7 | `proposalsError` alert with reload | Unchanged | 7 |
| D8 | Cancelled: badge and banner, no registration, no counts | Hero with "Cancelled" pill and no court, banner, "Find another match" | 4 |
| D9 | Closed, started, protected, forbidden or unavailable management | `MatchStatusBanner` / `MatchManagementUnavailable` where the hero doesn't already say it | 4 |
| D10 | Invitation panel, with Accept and Decline in the sticky bar | Unchanged, below the hero | 4 |
| D11 | Reconfirmation panel for the player and the organizer | Unchanged, below the hero | 4 |
| D12 | Pairs: court, Set, Change, Clear, outdated notice, live message | Court in the hero; organizer card and dialog unchanged | 4 |
| D13 | Reserve or filling row | Hero, or the reserve queue list | 4 |
| D14 | Organizer roster with remove | Players page | 6 |
| D15 | Transfer, cancel, add player | `MatchOrganizerActions` unchanged, after Details | 4 |
| D16 | Edit button | Unchanged, after the organizer actions | 4 |
| D17 | Join request queue with its error and Retry | Unchanged, after the edit button | 4 |
| D18 | Participation counts, "Creator accepted", invitation sentence | Hero, `StatStrip`, status card and invitation panel | 4, 5 |
| D19 | Eligibility text | Approval rows and level fact | 4 |
| D20 | Notes, court notes, payment note | Details card, plus court booked and organizer | 4 |
| D21 | Share: native sheet, clipboard, failure | Top bar; selectable link only after both fail | 4 |
| D22 | Registration read failed: alert with Retry, other panels stay | Unchanged | 4 |

Not carried over, because the design leaves them out and no issue asks for them: visibility label, team mode, maximum, group count, duration as a number ("Until 12:00" replaces it).

### `MatchRegistrationPanel`

| # | State | New form | Unit |
| --- | --- | --- | --- |
| R1 | Can join | `fo8Zn` or `SYMLa` | 4 |
| R2 | Needs approval: guest or level | `eYIgj`, `nNzWb` | 4 |
| R3 | `ranked_members_only` | `JLqMT` | 4 |
| R4 | Limit reached, disabled button | Closed layout, "Full" | 4 |
| R5 | Closed, no registration | `tYXlh` | 4 |
| R6 | Invite-only: invited, no row yet | Invitation panel only | 4 |
| R7 | Pending invitation: no join button | Unchanged | 4 |
| R8 | Eligibility `none` (invite-only, not invited) | Hero and "Find another match", no join button | 4 |
| R9 | Blocked by a refused command (cancelled, started, protected, forbidden) | Explanation stays, no main button | 4 |
| R10 | Accepted and playing: direct, approved, organizer | Status card, "Change of plans?" | 5 |
| R11 | Accepted, group filling | `PNmYG` | 5 |
| R12 | Accepted, reserve queue | "You're reserve 2" | 5 |
| R13 | Accepted, not playing after the cutoff | "You didn't get to play" | 5 |
| R14 | Must reconfirm: badge, deadline, Leave | Unchanged content in a `PlaceCard` | 5 |
| R15 | Reconfirmation missed or excluded | Unchanged text and "Find another match" | 5 |
| R16 | Organizer who left: return, closed, limit | Organizer row and "Rejoin" | 5 |
| R17 | Left the match: rejoin, closed, limit | "You left this match" | 5 |
| R18 | Removed: reason, rejoin, closed, limit | "The organizer removed you" and the reason | 5 |
| R19 | Pending | "Waiting for the organizer" | 5 |
| R20 | Declined: request again, join, closed, limit | "The organizer declined". Today the `join` case hides the decline; fixed here | 5 |
| R21 | Expired request | Current generic text; self-link replaced by "Find another match" | 5 |
| R22 | Accepted, pending, offline and error feedback; busy button; one request for two presses | Unchanged controller, one live region | 4, 5 |
| R23 | Cutoff reached while the page is open | Unchanged timer | 4, 5 |
| R24 | Roster empty or unavailable: own row only | "Players can't be shown right now" with Retry | 4 |

## Design map

All 11 frames, the components in the epic and the components owned by other issues exist in Pencil. Every fill, size, gap and radius in the 11 frames is a variable, and each one has a token. No new token is needed.

| Screen / state | Pencil frame | Components (Pencil → code) | New tokens |
| --- | --- | --- | --- |
| Not a member | `JLqMT` | `o6etVb` → `MatchHero` (new), `Ryxgx` → `CommunityCard` (optional action), `OJlhR` → `StatStrip` (new), `sq1zf` → `ListCard`, `uP7tg` → `PlayerRow` (new), `D94nY` → `GroupRow` (new), `h4lZoj` → `VenueCard` (new), `tsb3z` → `StickyActions` | None |
| Friendly, approval | `eYIgj` | Hero, `StatStrip`, `ListCard` with `r31op3` → `ListRow`, `VenueCard`, `StickyActions` | None |
| Unranked, approval | `nNzWb` | Same; `Icon` `circle-off` (new) | None |
| Direct join | `fo8Zn` | Hero with `L7u5K` → `Avatar` `claim` (new), `J0aEXm` → `SectionHeader`, `GroupRow` | None |
| Only reserve open | `SYMLa` | As `JLqMT`, without the community card | None |
| Closed | `tYXlh` | Hero, `StatStrip` starting with players, `GroupRow`, secondary button | None |
| Limit reached | **Missing** | From `tYXlh` | None |
| Details card | **Missing** | `Card`, `SectionHeader`, `ListRow` | None |
| Joined, filling | `PNmYG` | Hero, `GroupRow`, `VenueCard`, `EzZsJ` → `PlaceCard` (new) | None |
| Joined, pairs set | `ZCoJN` | Hero with paired court, `PlaceCard`, `StickyActions` | None |
| Organizer, set pairs | `iMmhW` | Hero, pairs card, `StatStrip`, `ListRow`. "Manage" belongs to PAF-358 | None |
| Place statuses | `t1ywa` | `PlaceCard` with `vz3pj` → `CourtSeats` or `F2EBnx` → `GlyphTile` `lg`; `Icon` `user-x` (new) | None |
| Request statuses | `Za6r4` | `PlaceCard` | None |
| Players | `xC04T` | `L40TsO` → `GroupCard` (new), `PlayerRow`, `ListCard` | None |
| Started | `iXRPp` | Hero, `GroupRow`, `VenueCard`, `StickyActions` | None |
| Cancelled | `c8dcjv8` (not built here) | Existing banner inside the new layout | None |
| Invitation | `Fyhbv` (not built here) | Existing panel inside the new layout | None |

`h9eeK` (`claim`, `lg`) is built with `L7u5K`. `docs/design` rows and `components.md` are updated in Unit 1: `o6etVb` → `MatchHero`, `EzZsJ` → `PlaceCard`, `claim` built, and new rows for the other five.

### Frames to add or correct first

The owner approves these before the unit that uses them. This planner made no Pencil edits.

| # | Frame | Proposal | Before unit |
| --- | --- | --- | --- |
| P1 | New "Match detail — limit reached" | Copy `tYXlh`. Pill "Full" with the same tone and `users` icon; facts are players, level, price; helper "This match has reached its limit."; secondary "Find another match" | 4 |
| P2 | New "Details" card, shown in `fo8Zn` after the venue | `Card` with the title "Details" and rows: Organizer, Court booked, Court notes, Payment, Notes. Label in `muted` `font-size-14`, value in `text` `font-size-16`, `Row divider` between rows. Only rows with a value | 4 |
| P3 | `t1ywa`, removed | Body becomes the reason. Add a variant with "Rejoin" in a sticky bar | 5 |
| P4 | `Za6r4`, declined | Add "Request again" as the main sticky button; the card keeps "Find another match" | 5 |
| P5 | `t1ywa`, new "You left this match" card | Title only, `user-minus` neutral tile, "Find another match" when rejoining isn't possible | 5 |
| P6 | `xC04T`, "Group 3 · filling" | Use `Group card`: end text "Needs 2 more" and two "Free" rows. It is drawn today as a `List card` without free places | 6 |
| P7 | `t1ywa`, "Your group is filling" | Remove the card if Q1 is confirmed | 5 |

The expired card `IbxTX` is not edited; it belongs to PAF-316.

## Steps

### Unit 1: PAF-292 shared components

Database: no. Depends on: nothing.

1. `Avatar`: tone `claim` (dashed `lime` ring, plus), sizes `md` and `lg`.
2. `CourtLineup`:
   - A free place accepts `claim: true`. Its label comes from the caller.
   - New `list` prop: one label for one list of four, in joining order (left top, left bottom, right top, right bottom). Without it, the two side lists stay, so Home does not change.
3. `Icon`: `circle-off`, `user-x`.
4. `StatStrip`: a `dl` with one to three facts of equal width. Stacks when the text is too large to fit.
5. `PlayerRow`: position, `Avatar`, name, note, badge, level, end action, `highlighted`. Null level draws nothing. `RosterRow` is not touched.
6. `MatchHero`: date, pill, heading, detail line, group title, places, court, insight. Takes either a `CourtLineup` or the existing `PairedCourt`, so there is one court. `PairedCourt` keeps its use on Home.
7. `GroupRow`, `GroupCard`, `VenueCard` (hides the photo on error), `PlaceCard`.
8. `CommunityCard`: `action` becomes optional.
9. `components.md`: rows above.

Tests:

- New `ui.stat-strip`, `ui.player-row`, `matches.detail.components`: variants, missing parts, accessible names, broken photo, no nested interactive elements.
- Extend `ui.avatar`, `ui.court-lineup` (reading order with a claim place, Home output unchanged), `ui.community-card`.
- `ui.roster-row` and `matches.registration.queue` pass unchanged.

Commit: `feat: add match detail components`

### Unit 2: PAF-293 venue address

Database: **yes**. `pnpm db:reset`, `pnpm db:types`, one integration file. Can run before or in parallel with Unit 1, but only one session may use the test stack.

1. Migration `20261230090000_match_detail_venue_address.sql`:
   - Read the live text with `pg_get_functiondef`. Expect exactly one ` || public.match_event_competition(e.id)` and raise an error otherwise, as `20261205090000` does.
   - Append `|| pg_catalog.jsonb_build_object('venue_address', (select v.address from public.community_venues v where v.id = e.saved_venue_id and v.name = e.venue_name and v.maps_url = e.maps_url))`.
   - Appending avoids the limit of 100 arguments in the long `jsonb_build_object` call.
   - No other function, grant or signature changes. Archived venues are not filtered out.
2. `match-contracts.ts`: `venue_address: string | null` on `MatchEventDetail` and `MatchEventRpcDetail` only.
3. `match-decoders.ts`, `decodeMatchRpcDetail`: a missing key reads as null. The current decoder ignores unknown keys, so the old Worker accepts the new field; a test pins that.
4. Add the field to the detail fixtures.

Tests:

- `matches.visibility.integration`: each table row, archived venue, match edited to a one-off venue, line breaks and 300 characters. For organizer, member, non-member, invited player and community admin, the output without `venue_address` equals the output of the old definition, run inside a transaction that is rolled back. Unreadable match and anonymous session get nothing. No other venue field appears.
- `matches.decoders`, `matches.contracts`: present, null, missing.
- `test/fixtures/matches-upgrade-assertions.sql` checks grants, not keys, for this function. Confirm when running it.

Commit: `feat: return the venue address with match details`

### Unit 3: PAF-294 rules

Database: one integration test. Depends on: Unit 2 for the event type only.

1. `match-detail-model.ts`, pure functions on top of `match-model.ts` and `match-pairs.ts`:
   - `rosterGroups`: complete groups from `group_number`, the filling group, the queue, not playing, awaiting reconfirmation. It takes over the merge of organizer participants from `MatchRosterCard`.
   - `forecastPlace`: group N, reserve N (`reserve_count + 1`) or none.
   - `heroGroup`: own group, filling group (also when empty), Group 1. Null when no four can exist.
   - `averageLevel` in hundredths; null when a level is missing.
   - `insight` with the seven rows and the two refinements above.
   - `matchFacts`: level or "Any", price, closing time or players.
2. Roster status `ok` or `unavailable`:
   - `loadMatchRoster` returns `rosterUnavailable`. A failed read is no longer the same as an empty list.
   - An empty list with accepted players who don't all have to reconfirm also counts as unavailable.
3. `match-detail-format.ts`: "Tomorrow, Sat 28 Sep", "Sat 5 Oct", "Started today", "Until 12:00", "closes tonight". Reuses `dayNumber`, `startTime` and `zoneName`; every "now" is `as_of`.
4. `use-player-zone.ts`: `useSyncExternalStore` with a null server value.

Tests:

- `matches.model`, new `matches.detail-model` and `matches.detail-format`: every table row; 0 to 12 registrations with no maximum and 4, 8, 10, 11, 12; the 3.695 → 3.70 case; daylight saving; different calendar days; three locales. For the same counts, the hero and `seatSummary` give the same seats and number.
- `matches.registration.route`: the case that expects `{ roster: null }` for both empty and unavailable changes on purpose.
- New `matches.forecast.integration`: forecast equals the place after joining, for a group, a new group and the queue.

Commit: `feat: add group, queue and average rules for match detail`

### Unit 4: PAF-295 before joining

Database: one integration test extended. Depends on: Units 1–3, and P1 and P2 approved.

1. `MatchDetailPage`: page order from the issue, states D1–D22 as mapped. The organizer block follows Details.
2. `MatchRegistrationPanel`, "not joined" branches R1–R9 and R24: one `StickyActions` with one helper and one main button.
3. Roster visible before joining: remove the check in `rosterBlock` and the empty array in `MatchDetailPage`.
4. `MatchCommunityJoin` and a conditional loader read:

   | Result | Page |
   | --- | --- |
   | `instant` | Invalidate the route, focus the new match button, announce the change |
   | `admin_approval`, or already pending | "Northside is checking your request", no match button |
   | `ALREADY_MEMBER_OR_PENDING` | Invalidate, then show the real state |
   | `COMMUNITY_NOT_ELIGIBLE`, `MEMBERSHIP_INACTIVE` | Explanation and "Find another match" |
   | Private community | "Only members can play" and "Find another match" |
   | Community read failed | Message and Retry; no join button |

   The button is guarded against a second press and refuses offline, as `useMatchRegistration` does.
5. Approval rows by `caller_requires_approval`, reason by `caller_eligibility`. The "inside the range" row for PAF-350 is built and tested, but no live caller reaches it yet.
6. `MatchDetailsCard`, share fallback, `en`, `es` and `pt-BR` copy with plural forms, unused keys removed.
7. `/players` does not exist until Unit 6. Until then group rows and "All players" link to the player list on this page, so no commit has a broken link. The old roster card stays as that target.

Tests: `matches.detail`, `matches.detail.clubhouse`, `matches.registration.panel`, `matches.registration.roster`, `matches.pairs.section`, new `matches.community-join`. One case per state row and per join result, double press, offline, unavailable roster, single `h1`, no disabled dead end. `matches.registration.visibility.integration`: a non-member who can read the match gets names; an unreadable match gives nothing.

Commit: `feat: rebuild match detail before joining`

### Unit 5: PAF-296 joined, reserve and request

Database: no. Depends on: Unit 4, and P3–P5 and P7 approved.

1. A pure `placeStatus` in `match-detail-model.ts` returns exactly one status from registration, event and previous place. `PlaceCard` draws it.
2. States R10–R21. "or a new group fills" is added to the reserve text only when the PAF-294 rule allows it. By that rule a queue has no such group, so it appears only if a refresh changes the maximum.
3. `MatchParticipantActions`: new optional trigger label ("Leave reserve") and secondary variant. Dialog, errors and focus return are unchanged. After the cutoff the button is hidden and the card says why.
4. "You moved up": compare on refresh, clear on a new visit. Announce once with a polite live region and do not move focus.
5. Joined players get "Share match" in the sticky bar. The top bar then has no Share, as in `PNmYG`.
6. Remove "View match" and "View match history" self-links.

Tests: `matches.registration.panel` (one table-driven case per status), `matches.registration.controller`, `matches.management.departures`, `matches.reconfirmation.panel`, `matches.route-refresh` (both ways of moving up; nothing on the first view).

Commit: `feat: rebuild joined, reserve and request states`

### Unit 6: PAF-297 Players page

Database: no. Depends on: Units 1, 3 and 5, and P6 approved.

1. Child route with no loader. It reads the parent data with `getRouteApi`. Unavailable, error, pending and offline states match detail.
2. `MatchPlayersPage`: summary line, complete groups, filling group, queue, not playing, awaiting reconfirmation. Own `useRouteRefresh` with scope `registration:<event>`.
3. `#group-2` scrolls to the group and focuses its title. An unknown group leaves the page at the top.
4. Organizer: `MatchParticipantActions` as the row's end action, with the same dialog, rules and cutoff check. The existing `managementParticipants` data already reaches only the organizer. No user id is added to the roster.
5. `lJHUZ` and `q2TCnQ` were checked. `q2TCnQ` draws removal as a sheet with the next reserve; that redesign is PAF-358. This unit moves today's dialog only.
6. Point `GroupRow`, "All players" and "See your group" at the page. Delete `MatchRosterCard` and its styles and keys.

Tests: replace `matches.roster.card` with `matches.players.page` and keep its cases; add hash focus, 40 players, equal names, empty list, and one roster read when opened from detail. Update `matches.routes`, `matches.management.organizer`.

Commit: `feat: add a players page for each match`

### Unit 7: PAF-298 started match, E2E and docs

Database: **yes**, E2E and `complete-check`. Depends on: Units 4 and 6.

1. `MatchDetailPage` opens `MatchResultDetail` when there are proposals, or when a past match with expected groups has `proposalsError`. A past match without proposals shows `iXRPp`.
2. Started page: "Started today" or the date, own group, "Also playing", venue. Sticky "Record result" only with `management.correction.available`; otherwise no bar. It calls `useRouteRefresh`, so a new result appears without a reload.
3. `MatchResultPending` and `MatchResultReview`: replace their score tables with `Scoreboard`. Provisional labels, outcome text, approve, reject and versions stay.
4. E2E, existing files only:

   | File | Change |
   | --- | --- |
   | `matches-registration` | Heading, place, request and community labels; roster checks move to `/players` |
   | `matches-management` | Place labels, roster region |
   | `matches`, `auth-return` | Heading, visibility text, directions name. The share field is gone, so `auth-return` uses the page address |
   | `realtime-convergence` | Counts and roster region |
   | `offline-mutations`, `release-integrity` | Feedback and button labels |
   | `matches-results`, `matches-results-review` | Start from the started page; score table |
   | `matches-visual` | One match detail capture. See Q2 |

5. `clubhouse-approval-matrix.md`: `$eventId` row, new `/players` row, D3 note as built, data sources in section 6, and P1–P7.
6. Full visual check, light and dark, at 390px; 320px and 360px in `es` and `pt-BR`; 200% text; keyboard and screen reader.
7. `pnpm complete-check` once on the final code.

Tests: `matches.detail`, `matches.results.page`, `matches.results.review-ui`, `matches.results.copy`: with and without permission, failed read, no proposal, two groups with one result.

Commit: `feat: rebuild the started match page`

## Acceptance criteria → evidence

### PAF-291

| AC | Unit | Proven by |
| --- | --- | --- |
| All sub-issues delivered | 1–7 | The tables below |
| Screens match frames | 4–7 | Visual check per frame, light and dark |
| Date, place, players and action clear on one page | 4 | `matches.detail`, visual check |
| Nobody told they play before four | 3, 5 | `matches.detail-model`, `matches.registration.panel` |
| Nothing shown without a source | 2, 3 | Null cases in `matches.detail-model` and `matches.detail` |
| Every action today still works | 4–6 | D1–D22 and R1–R24, existing management tests |
| No dead end | 4, 5 | State table test: a way forward in each state |
| No more access than before | 2, 4, 6 | Both visibility integration tests |
| Loading, offline, error, unavailable | 4, 6 | `matches.detail`, `matches.players.page` |
| Copy in three locales | 4–7 | `i18n.test`, copy tests |
| Frames added or corrected | Before 4–6 | P1–P7, owner approval |
| Matrix updated | 7 | Diff review |
| `complete-check` green | 7 | Its output |

### PAF-292 (Unit 1)

| AC | Proven by |
| --- | --- |
| Matches Pencil, light and dark | Visual check of the component boards |
| New lists use `PlayerRow`; request queue unchanged | `ui.player-row`; `ui.roster-row` and `matches.registration.queue` unchanged |
| `claim` and `open` differ by text | `ui.court-lineup` |
| No hardcoded copy or values | `pnpm lint` |
| 44px targets, AA contrast | Component style tests, visual check |
| Focus ring on the dark card | Visual check with the keyboard |
| No overflow, 272px to 640px | Visual check with doubled text |
| No nested interactive elements | `matches.detail.components` |
| Home unchanged | `ui.court-lineup`, existing Home tests |

### PAF-293 (Unit 2)

| AC | Proven by |
| --- | --- |
| Each table row tested | `matches.visibility.integration` |
| Output otherwise the same | Same file, old and new definition compared |
| No access, no data | Same file |
| No other venue field | Same file |
| Present, null, missing | `matches.decoders`, `matches.contracts` |
| Types | `pnpm db:types:check` |

### PAF-294 (Unit 3)

| AC | Proven by |
| --- | --- |
| Every table row | `matches.detail-model` |
| 0 to 12 registrations by maximum | Same file, generated table |
| Card and page agree | Same file, compared with `seatSummary` |
| Forecast equals the real place | `matches.forecast.integration` |
| No average with a missing level | `matches.detail-model` |
| Broken roster is not an empty court | `matches.registration.route`, `matches.detail` |
| Same on server and browser | `matches.detail-format` |

### PAF-295 (Unit 4)

| AC | Proven by |
| --- | --- |
| Six frames match | Visual check |
| Names before joining; nothing for anonymous | `matches.registration.visibility.integration`, `matches.detail` |
| One main button, no disabled end | `matches.registration.panel` |
| No promised place | `matches.registration.panel`, copy review |
| Both community results, also after reload | `matches.community-join`, route loader test |
| Friendly and unranked texts | `matches.detail` |
| Kept actions work | D and R tables, existing tests |
| Two presses, one request | `matches.registration.controller`, `matches.community-join` |
| Sticky bar never covers focus | `ui.sticky-actions`, visual check at 200% |
| One `h1`, labelled sections | `matches.detail` |
| No hydration warning, no scroll at 320px | Visual check, console in E2E |

### PAF-296 (Unit 5)

| AC | Proven by |
| --- | --- |
| Frames match | Visual check. The filling and expired cards follow Q1 and PAF-316 |
| One status at a time | `matches.detail-model`, `matches.registration.panel` |
| Never "playing" under four | `matches.registration.panel` |
| Numbers equal the server's | `matches.registration.panel`, `realtime-convergence` |
| Moved up only after a change | `matches.route-refresh` |
| Removal reason visible | `matches.registration.panel` |
| Leave, rejoin, request again | `matches.management.departures`, `matches.registration.controller` |
| No self-link | `matches.registration.panel` |
| Reconfirmation states | `matches.reconfirmation.panel` |

### PAF-297 (Unit 6)

| AC | Proven by |
| --- | --- |
| Matches `xC04T` | Visual check after P6 |
| Same access as detail | `matches.routes`, `matches.players.page` |
| Same groups and averages | Shared model, `matches.players.page` |
| No second roster read | `matches.routes`, call count |
| Group link and focus | `matches.players.page` |
| Only the organizer removes | `matches.management.organizer` |
| No other user id | `matches.registration.visibility.integration` |
| Loading, empty, error, offline | `matches.players.page` |
| One `h1`, labelled lists | `matches.players.page` |

### PAF-298 (Unit 7)

| AC | Proven by |
| --- | --- |
| `iXRPp` matches | Visual check |
| Started or result by proposals | `matches.detail`, `matches.results.page` |
| Record only with permission | `matches.detail` |
| Reviewer can approve and reject | `matches.results.review-ui`, `matches-results-review` |
| Each group's state | `matches.results.page` |
| Scoreboard without colour | `ui.scoreboard`, `matches.results.review-ui` |

## Out of this delivery

| Issue | State | What stays there |
| --- | --- | --- |
| PAF-305 | Backlog, blocked by PAF-298 | The sent-result pages `alZmm` and `JXjNs`, the approve page `sLXK7` and the confirmed screen `DsXAh`. The old result page stays in use, with `Scoreboard` only |
| PAF-316 | Backlog, blocked by PAF-312 | The request-sent page `dq6Hz` and the expired card `IbxTX`, with the rules that separate it from a declined request and a missed reconfirmation |

Also left out: PAF-350 (organizer approves everyone), PAF-313 and 315 (request page and removal of the queue panel), PAF-317 (invitation), PAF-358, 360 and 361 (Manage sheet, reconfirmation, add player).

## Conflicts between the issues, the frames and the code

| # | Conflict | Resolution |
| --- | --- | --- |
| C1 | PAF-291 and 294 say there are no pairs before the match | PAF-276 is live. The hero absorbs its court; the organizer card stays |
| C2 | PAF-294 asks for a filling rule | It exists and also counts players who must reconfirm. Reuse |
| C3 | PAF-296 lists the expired card, then gives it to PAF-316 | Keep today's text, fix the dead link only |
| C4 | PAF-296: a filling group has no card. `t1ywa` and `Za6r4` have one, added by PAF-410 | Q1 |
| C5 | PAF-297: filling group is a `GroupCard` with free places. `xC04T` draws a `List card` | Follow the issue, correct the frame (P6) |
| C6 | The insight table contradicts `JLqMT` and `tYXlh` | Two rows refined, frames unchanged |
| C7 | PAF-295 updates "the one screenshot" in `matches-visual` | That file has captures of the wizard and the list, none of match detail. Q2 |
| C8 | `iXRPp` shows a player with "Record result" | The server allows only the organizer and community admins. The frame is right for an organizer who plays |
| C9 | "Show the timezone when it differs from the player's" and "same on server and browser" | Zone name added after hydration |
| C10 | The loader treats an empty and a failed roster the same, and a test pins it | Changed in Unit 3 |
| C11 | Players who must reconfirm are not in the public roster | Only the organizer sees their names, as today |

## Risks

- **An organizer tool or state is lost.** Mitigation: D1–D22 and R1–R24 are the checklist for Units 4 to 6, and their tests change only where a row says so.
- **The database patch hits the wrong text.** Mitigation: exact count, an error on mismatch, and an old-against-new comparison. Rollback: a new migration that removes the appended part; the app reads a missing field as null.
- **A result is hidden by the new condition.** Mitigation: only "no proposals and no read error" changes, with a test for each side.
- **Refresh and "moved up".** The route refreshes every few seconds. The comparison uses the attempt id, so leaving and rejoining does not count as moving up.
- **Shared test stack.** Units 2, 3, 4 and 7 use it. Never run them beside another session on the same stack.

## Open questions

- **Q1. Card for a filling group.** Default: no card after a direct join, because the hero says it (`PNmYG`). After an approval, the `Za6r4` card with the time. The matching card in `t1ywa` is removed.
- **Q2. Screenshot.** Default: add one capture of match detail to the existing `matches-visual.spec.ts`, because the policy allows one per key screen.
- **Q3. Pencil changes P1–P7.** They need the owner's approval before Units 4, 5 and 6. Units 1 to 3 can start now.

## Observations (not in scope)

- `matches.management.unavailable.correctionUnavailable` says that result correction is not available yet, although it is.
- `AGENTS.md` suggests `vitest related --run`, which also picks integration tests. Add `--exclude '**/*.integration.test.ts'`.
