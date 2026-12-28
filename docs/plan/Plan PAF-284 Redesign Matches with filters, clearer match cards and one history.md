# Plan PAF-284: Redesign Matches with filters, clearer match cards and one history

One branch (`feature/PAF-284-redesign-matches`), one PR, six commits in order: PAF-285 → 286 → 287 → 288 → 289 → 290. Each commit has its own tests and a green fast gate.

Checked on 2026-12-27 against `f364a52b`, the live Pencil file and the live functions on test stack A (last migration `20261227110000`).

## Task analysis

- Objective: show at a glance whether a match has a free place, let players filter Available in the database, answer invitations from My matches, and turn Past into one history.
- Dependencies: PAF-273, 274, 275, 278, 279 and 280 are merged. PAF-294, 330 and 354 are not: this delivery takes only the reserve-queue rule of 294 and the page variant of `TabPageHead` from 330.
- System impact:
  - `list_match_events` serves Matches and Home. `list_statistics_history` serves Past, statistics and player pages.
  - Two migrations, functions only. Production runs them before the Worker is deployed.
  - `CommunitySwitcher`, `NotificationRow`, `Icon` and the Notifications chip row are shared with other screens.
- Q1–Q4 are answered; see "Decisions from the owner" at the end.

### What already exists

| Need | Finding |
| --- | --- |
| `EmptyState`, `NotificationRow`, `SectionHeader`, `ListRow`, `ListCard`, `AppHeader` with `actions`, `StatusBadge` tones and icon, red `GlyphTile` | Exist. Reuse |
| Scrolling chip row | Exists only as local styles in `NotificationsPage`. Extract it once and use it in both places |
| `fillingGroup` | Exists in `match-model.ts` and already has the PAF-294 "fits" rule. The seat rule builds on it |
| Date and relative time helpers | `src/features/home/home-format.ts`, already imported by Notifications |
| `get_my_notification_attention` for PAF-287 item 2 | **Does not fit.** It returns notice ids and a deadline, without score, submitter, venue or start. It has no community argument, and its total mixes other kinds of result notices. Share the Home reader instead |
| Route refresh on Matches | **Does not exist.** `useRouteRefresh` re-reads every 3 seconds and would drop pages loaded with "Load more". See Decisions |
| Uncommitted Pencil changes named in the epic | Already committed; the tree is clean |

## Approach

- Solution: put the seat and pill rules in tested pure functions; rebuild `list_match_events` once with filters, caller fields and `organized_past`; then rebuild the page frame and one tab at a time.
- Rejected alternative: a separate database function for My matches. Reading `my` in bounded pages on the server, as Home does, needs no new SQL.
- Create in `src/components/ui/`: `CourtSeats`, `ResultRow`, `ChipRow`, `TabPageHead`.
- Create in `src/features/matches/`:
  - `match-card-model.ts`, `matches-search.ts`, `matches-chrome.server.ts` and `.functions.ts`
  - `my-matches.server.ts` and `.functions.ts`, `result-review-queue.server.ts` and `.functions.ts`
  - `AvailableMatches.tsx`, `MyMatches.tsx`, `PastMatches.tsx`, `use-match-listing.ts`, `use-invitation-response.ts`
- Rewrite: `MatchCard`, `MatchesPage` (page frame only), `match-list.styles.ts`, `MatchHistory`, the three tab routes.

### Epic decisions (defaults apply)

| # | Decision |
| --- | --- |
| 1 | No filter is on at the first visit. The choice lives in the URL |
| 2 | "All communities" is added to the switcher and is the start value |
| 3 | "Today" replaces "This week" |
| 4 | Organizer, groups, team mode, maximum and map link leave the card. PRD 16.1 is updated |
| 5 | Past is one history, plus "Organized by you" for organizers who did not play |
| 6 | A disputed result shows no score. Frame `w25dY` is corrected |
| 7 | A reserve player sees the filling group with their own seat. Frame `uePpj` is corrected |

### Other decisions

| Topic | Decision |
| --- | --- |
| "Reserve 3" or "Reserve #3" | The issue and the frame differ. Use "Reserve #3", as in the frame and in Notifications |
| Pill display order | The issue puts Ranked before the type; `ENn8Q` draws the type first. Choose which pills fit by the issue's priority, then draw the type before Ranked on Available |
| Type pill on My matches | Left out when Ranked is shown, because ranked is always competitive. This gives the reserve card of `uePpj` |
| Approval pill that does not fit | Its existing sentence becomes the card note, so the state never disappears |
| "Registration closed" pill | Only when the cutoff has passed. `registration_open` is also false for a full match, which already says "Full" |
| Relative time refresh | Add an optional `intervalMs` to `useRouteRefresh`. Matches uses 30 seconds, and pauses while more than one page is loaded or an answer is being saved |
| Timezone on a card | Raw id, only when the loaded matches have more than one timezone |
| Notification row without time | `time` and `unreadLabel` become optional together. Notifications does not change |
| Several timezones and "Today" | Each match is compared with `as_of` in its own timezone, in SQL and in the headings |

### Seat rule (`match-model.ts`)

```ts
export type SeatSummary = {
  taken: 0 | 1 | 2 | 3 | 4;
  you: boolean;
  label:
    | { kind: 'playing' | 'full' | 'reserve_open' }
    | { kind: 'places_left' | 'more_to_play'; count: number };
};
/** Null when there is no court to draw. */
export function seatSummary(input: {
  cancelled: boolean;
  playing: number;
  reserve: number;
  accepted: number;
  maximum: number | null;
  registrationOpen: boolean;
  participation: MatchCallerParticipation | null;
}): SeatSummary | null;
```

First match wins:

1. Cancelled: null. Its counts are zero in the database and would draw a free court.
2. Caller `playing`: 4 with own seat, `playing`.
3. Caller `reserve`, and `playing + 4` fits the maximum: `reserve` with own seat, `more_to_play` (4 − reserve).
4. `accepted >= maximum`: 4, `full`.
5. Open, at least one complete group and `fillingGroup` is null: 4, `reserve_open`. This covers the PAF-294 queue.
6. Open and `fillingGroup` is not null: `reserve` seats. Places left = `floor(maximum / 4) * 4 − accepted`. If it equals the free seats, `places_left`; otherwise `more_to_play` with the free seats.
7. Closed with a complete group: 4, `playing`.
8. Anything else (closed without a group, or a maximum under 4): null.

Step 6 compares for equality, not "≤": players who must reconfirm count as accepted but have no seat, so "1 place left" could stand next to two rings.

### Caller fields and list contract

```ts
export type MatchCallerParticipation =
  | 'playing' | 'reserve' | 'reserve_not_playing' | 'reconfirmation_required';
type CallerDetails = {
  caller_participation: MatchCallerParticipation | null;
  caller_group_number: number | null;
  caller_reserve_position: number | null;
  caller_invitation: {
    id: string;
    effective_status: MatchInvitationStatus;
    expires_at: string;
    inviter_name: string | null;
  } | null;
};
```

Unit 1 adds the types and the decoder, where a missing key reads as null. Units 1 and 2 can then run in parallel, and the new Worker also works on the old function.

### `list_match_events` (`20261228090000_match_list_filters.sql`)

- Start from `pg_get_functiondef` and write the full body. Drop the old signature and create the new one in the same transaction.
- New last arguments: `p_my_level boolean default false`, `p_today boolean default false`, `p_event_type match_event_type default null`.
- The function becomes `plpgsql` with `return query`, because a SQL function cannot raise `22023` when a filter comes with another entry. An unknown entry still returns no rows.
- Filters go in `candidates`:
  - Level: no restriction, or `display_level between min_level and max_level`.
  - Today: `(starts_at at time zone e.timezone)::date = (as_of at time zone e.timezone)::date`.
- Read the caller's roster row once with a lateral join on `match_registration_roster(e.id, as_of)`. It replaces the three roster lookups of `caller_badge` and gives `caller_participation`, group `(position − 1) / 4 + 1` and reserve place `position − playing_total`.
- `reconfirmation_required` comes from the registration, as the badge does today.
- Invitation rule, in `candidates`, in `eligible` and in the badge:
  - Open match in `my`: the invitation is pending and the cutoff is after `as_of`. See Q2 for accepted invitations that wait for approval.
  - Cancelled match in `my`: any invitation, as today.
  - `past`: an invitation alone never counts.
- `organized_past`: `created_by` is the caller, `starts_at <= as_of`, and no row for this event and caller in `statistics_participant_facts` (through `statistics_group_facts`) or `statistics_participant_lifecycle`. Order and cursor equal `past`.
- Unchanged: `privacy_internal.participant_ref`, `match_event_competition`, `result_summary`, both `can_read_match_event` checks, `security definer`, `stable`, empty `search_path`.
- Grants: revoke from `public` and `anon`, grant to `authenticated`. Compare `proacl` before and after.
- `inviter_name` comes from `player_profiles`, null when missing. No id is returned.

### `list_statistics_history` (`20261228100000_statistics_history_partner.sql`)

- Start from the live body. Add `p_include_partner boolean default false` last; drop and create in one transaction.
- When true, add `partner`: the other id on the subject's own side, for `played` and `incomplete` with a known side. No other id gives `null`; an id without a profile name gives `{"display_name": null}`.
- When false, the key is absent.
- The current grants are `authenticated` only, without `service_role`. Revoke from `service_role` too, so the access list stays the same.

### Page data

- `matches-search.ts`: `parseMatchesSearch` keeps `community` (uuid), `level`, `today` (true only) and `type`. All three tab routes use it, and the tab links carry it, so filters survive a visit to another tab.
- `getMatchesChrome({ community })`: memberships, the resolved selection and the unread count. Move `readMemberships` and `readUnread` out of `home.server.ts` into `src/features/community/memberships.server.ts`. An unavailable community falls back to all communities with the same kind of notice as Home.
- Each loader reads chrome and list in parallel. Only when the community turns out to be unavailable does it read the list again for all communities.
- The loader returns the filters and community it used. "Load more" uses those, never the URL.
- No `pendingComponent` on these routes: the router would replace the list during a filter change. The page shows `aria-busy` and a status text from the router's pending state instead.
- The chips read the pending location, so they react at once. The router drops the answer of an older navigation.

## Design map

All frames and components exist. **No new token is needed**: `hero-avatar`, `hero-copy`, `hero-muted`, `on-hero`, `lime`, `green-deep` and `radius-20` are in `tokens.css`. Preview dark on `x4qY5`.

| Screen / state | Pencil frame | Components (Pencil → code) | New tokens |
| --- | --- | --- | --- |
| Court seats, 0–4 and 1–4 with "you" | `vz3pj` | create `CourtSeats`; share the drawing styles with `CourtLineup` (`uYBtd`) | none |
| Match card, default / next | `UGKiQ` / `d1Otbz` | rewrite `MatchCard`; `StatusBadge` (`a1dSRh`), `Button` (`ideKA`) | none |
| Result row | `NFoIh`: `MokCh` won, `SarxT` lost, `cga7Z` disputed, `d05D6` void | create `ResultRow`; `GlyphTile` (`F2EBnx`). `M1BXRa` (level review) belongs to a later issue | none |
| Empty state | `e05Nm` | reuse `EmptyState` | none |
| Page head, page | `l1IGuG` | create `TabPageHead`; `CommunitySwitcher` (`Q5yEwz`), `SegmentedNav` (`I2ZDyV`) | none |
| Available | `ENn8Q` | `AppHeader` (`v2Zqhp`), `TabPageHead`, `ChipRow` + `CheckboxChip` (`wtM71`), `SectionHeader` (`J0aEXm`), `MatchCard` | none |
| Available, empty | `kYI9H` | `EmptyState`, `ListCard` (`sq1zf`), `ListRow` (`r31op3`) | none |
| My matches | `uePpj`, corrected by P1 | `SectionHeader`, `MatchCard` with actions, next variant | none |
| Past | `w25dY`, corrected by P2 | `NotificationRow` (`nRDvo`), `ListCard`, `ResultRow` | none |
| My matches, empty | **to draw: P3** | `EmptyState` | none |
| Past, empty | **to draw: P4** | `EmptyState` | none |
| Organized by you | **to draw: P5** | `SectionHeader`, `ListCard`, `ListRow` | none |
| Switcher on "All communities" | **to draw: P6** | `CommunitySwitcher` with a `users` icon | none |
| Reconfirmation card; cancelled card | **to draw: P7** | `MatchCard` | none |
| Load error, offline, load more | no own frame; drawn by `Notice` (`pScvz`) and `Button`, as today | reuse | none |

### Pencil edits (pre-approved, Q3)

| ID | Frame | Edit |
| --- | --- | --- |
| P1 | `uePpj` | Reserve card: seats to `3 · you`, label "1 more to play" |
| P2 | `w25dY` | Remove the score of the disputed row; "Canceled by organizer" becomes "Canceled" |
| P3 | new, next to `uePpj` | My matches, empty: "Find a match" and "Create match" |
| P4 | new, next to `w25dY` | Past, empty: "Find a match" |
| P5 | `w25dY` | Section "Organized by you" with two rows |
| P6 | component section of `Q5yEwz` | An example with the `users` icon and "All communities" |
| P7 | component section of `vkFDr` | Examples: reconfirmation with "Check changes", and cancelled |

Draw with component instances, run the literal audit from `pencil-reference.md`, take screenshots in both themes, then save. The `.pen` changes go in the commit of the unit that needs them.

## Steps

### Unit 1: PAF-285 shared components

1. `Icon`: `swords`, `smile`, `user-check`, `shield`, `flag`, `ban`, `calendar-search`.
2. `match-contracts.ts` and `match-decoders.ts`: the caller fields above. Update `test/helpers/match-fixtures`.
3. `match-model.ts`: `seatSummary`. `match-card-model.ts`: `matchPills` (at most three, with tone, icon and key) and `matchNote`.
4. `CourtSeats`, `ResultRow` and `ChipRow`. `ChipRow` scrolls the focused chip into view and takes the gutter as a layout style. Move the Notifications filter row to it, with no visual change.
5. `CommunitySwitcher`: optional `allItem={{ label }}`; its value is reported as null. Default output stays the same.
6. `MatchCard`: props `asOf`, `variant`, `context` (`available` or `my`), `dateInTime`, `showZone`, `actions`. The venue link covers the card with `::after`; buttons sit above it. The court moves under the text when the content is too narrow. Focus rings on the dark card use `on-hero`.
7. Use the new card in today's `MatchesPage`, so the branch keeps working between units.
8. Card copy in three languages. New rows in `.opencode/skills/design-system/components.md`.
9. Tests:
   - `test/matches.model.test.ts`: every seat row; 0, 1, 3, 4, 5, 8 and 11 registrations with no maximum and with 4, 7, 8, 10, 11 and 15; reconfirming players; a check that label and drawn seats agree.
   - `test/matches.list.test.tsx`: pill order, limit and note; every card state; no nested interactive elements.
   - New `test/ui.court-seats`, `ui.result-row`, `ui.chip-row` and `ui.empty-state`; extend `ui.community-switcher`.

Commit: `feat: add shared components for the new matches screens`

### Unit 2: PAF-286 filters and caller details

1. Before the change, save the live definition and the performance numbers from `release-integrity.performance.integration.test.ts` with `RELEASE_PERF_REPORT`.
2. Write the migration above, including `organized_past`. Regenerate `database.types.ts`.
3. `validateMatchList`: accept `my_level`, `today` and `event_type`, and reject them unless the entry is `available`. `listMatchEvents` sends only the filters that are set.
4. `test/fixtures/matches-upgrade-assertions.sql`: name the new signature.
5. Compare old and new once. In one rolled-back transaction, create the saved body under another name and compare rows for organizer, player, reserve, invited, member, outsider, community admin and provisional callers, on `available`, `my` and `past`. Only the new fields and the invitation rule may differ. Record the output in the development log.
6. Measure Available without filters, with each one and with all. Add an index only if the numbers show a need.
7. Tests:
   - `matches.discovery.integration`: each filter and all together over several pages; exact level bounds; no level; a timezone on another day and a daylight saving change; more than 20 non-matching rows first; a place taken between pages; filter on another entry; anonymous and outside callers; exactly one function version; no foreign id in the payload.
   - `matches.invitations.integration`: pending, declined, expired, cancelled by the organizer; cancelled match; past.
   - `matches.registration.visibility.integration`: group and reserve place equal `list_match_event_registrations`, also after a player leaves; an organizer who plays.
   - Unit: `matches.validators`, `matches.decoders`, `matches.functions`, `home.server` fixtures.

Commit: `feat: add match list filters and caller details`

### Unit 3: PAF-287 past data

1. History migration above; regenerate the types.
2. `statistics-decoders.ts`: optional `partner`. Add `includePartner` to the history input, validator and server reader. Only Past sends it.
3. `result-review-queue.server.ts`: move the candidate filter and the `get_match_event_result_proposals` loop out of `home.server.ts`. It reads the newest 50 past events (Home reads 20 today, in the same single call) and returns reviewable results and a `partial` flag. Home and Past both use it.
4. `getResultsToReview({ community_id })`: up to three items, earliest deadline first, with the total and `partial`, or `unavailable`. Turn the sets around when the caller is on team B; do the same on Home, so both show the same score.
5. `validateMatchList`: accept `organized_past`.
6. Tests:
   - `statistics.history.functions.integration`: the partner for all four players; exact old fields without the argument; deleted and provisional partner; another player's history.
   - `statistics.history.contracts`, `statistics.history-subject`, `home.server`; new `test/matches.review-queue.test.ts`.
   - `matches.discovery.integration`: `past` equals history plus `organized_past`, with no event in both, apart from the exceptions of Q1; an organizer who plays in one of several groups; a changed organizer.

Commit: `feat: extend past match data`

### Unit 4: PAF-288 page frame and Available

1. `memberships.server.ts`, `matches-search.ts`, `matches-chrome.*`, `TabPageHead`.
2. `use-match-listing.ts`: move the snapshot, generation, "Load more", retry and reconnect logic out of `MatchesPage` unchanged.
3. `MatchesPage` becomes the frame: `data-route-chrome="navigation"`, `AppHeader` with `NotificationBadge`, `TabPageHead`, content. Remove "+ New" and `rootStyles.pageHeader`. Gutter 24, groups 24, heading to card 12, chip row 12/0/4/24.
4. `AvailableMatches`:
   - Chips in a labelled group; the change replaces the history entry. "My level" is hidden only when the profile was read and has no level.
   - Offline: do not navigate, explain, and keep the chip as it was.
   - After a change, announce the number of loaded matches. "Clear filters" moves focus to the first day heading.
   - Day headings from `dayNumber` and `as_of`. Each day is a labelled region.
5. Empty state:
   - Title: "today" alone or with level; "friendly" or "competitive" alone or with level; otherwise the general text.
   - Second read, limit 2: drop Today, then the type; keep level and community. Hide the section when nothing is left to drop, nothing is found or the read fails.
6. Locales; remove `matches.new`, `matches.group.count` and other unused keys after a search. Match detail still uses `matches.counts.*` and parts of `matches.card.*`.
7. PRD 16.1: new list of card facts, with the removed ones moved to Match detail. Matrix: the `/matches` row, D6 item 3 (built, with "Today" instead of "This week") and the data source row for the filters.
8. Tests:
   - `matches.list`, `matches.routes` and `matches.styles`: replace the assertions the issue lists. Keep the paging, snapshot and retry tests.
   - New cases: an answer for an older filter, "Load more" with the loaded filters, offline change, each empty state, an unavailable community, hydration in three locales and two timezones.
   - `e2e/matches.spec.ts`: one filter step in the member journey. Refresh `ENn8Q-light.png` with a fixed clock.
9. Visual check of `ENn8Q` and `kYI9H`.

Commit: `feat: rebuild available matches with filters`

### Unit 5: PAF-289 My matches (UI needs P1, P3 and P7 approved)

1. `getMyMatches({ community_id })`: read `my` in pages of 50, at most four, from one `as_of`. Return `reply` (pending invitation or reconfirmation), `next` (first open match with `caller_participation = playing`), the first 20 rows, their cursor and `as_of`. "Load more" uses `listMatchEvents`. Rows already shown in the first two sections are removed by id at render.
2. `use-invitation-response.ts`: the request, busy, offline and error mapping from `MatchInvitationPanel`; the panel uses it too. Keep `useUpdateGuard`.
3. `MyMatches`: the sections, invitation, reconfirmation, next and reserve cards.
   - The reserve place in the message comes from the refreshed row. If that row has none, the message leaves the number out.
   - After an answer: announce, refresh, then focus the next reply card or the section heading, or the `h1` when the section is gone.
   - Buttons say "Accept" and "Decline", with the venue in the accessible name.
4. Locales; matrix row for `/matches/my`.
5. Tests:
   - `matches.list`: order, no repeats after "Load more" and refresh, both pills for an organizer who plays, empty state.
   - `matches.invitations.panel`: every outcome row, focus, answered on another device.
   - New `test/matches.my.server.test.ts`: an invitation and a next match on a later page, the page limit, a failed later page.
   - `e2e/matches.spec.ts`: accept from the list in the invitation journey.
6. Visual check of `uePpj` and P3.

Commit: `feat: rebuild my matches with invitations first`

### Unit 6: PAF-290 Past (UI needs P2, P4 and P5 approved)

1. The loader reads history (with partner), reviews and `organized_past` separately. Each failure has its own notice.
2. Review section: `ListCard` with `NotificationRow`, one "Review result" button to `/matches/$eventId`, where results are reviewed today, and the number of further results.
3. `MatchHistory`: month groups in the match timezone, `ResultRow` in a `ListCard` per month, "My statistics" on the first group. Keep the revision rule. Score and level change only for `played` and `incomplete`. Add the community name when all communities are shown.
4. "Organized by you" with its own "Load more". The empty state shows only when all three are empty and all reads worked.
5. League access for former participants (Q4): link the League name in `ConfirmedGroupDetail`.
6. Remove unused `statistics.history.*` keys and styles. `ConfirmedGroupDetail`, `PlayerRecentMatches` and `MatchResultDetail` still use some of them.
7. Matrix row for `/matches/past`.
8. Tests:
   - `statistics.history.ui`: every status, both sides, one to three sets with a tie-break, missing partner, months across years and timezones, one failed read.
   - `statistics.history.i18n`, `matches.list`; replace the two tests about flat Past cards.
   - `e2e/leagues-former-participant.spec.ts`: the first leg becomes Past → result → League.
9. Visual check of `w25dY`, P4 and P5.

Commit: `feat: rebuild past matches as one history`

### Closing

Visual checks at 360 and 414px; then 320px, es and pt-BR, and 200% text. Development log with the function comparison and timings, findings ledger, then `pnpm complete-check` on the final code. The PR says: run the migrations before the Worker.

### What can run in parallel

- Units 1 and 2: different files, once the caller types of step 1.2 are in place.
- Pencil edits P1–P7: during Units 1 to 3.
- The code of Units 3 and 4, after Units 1 and 2. Unit 3 owns `home.server.ts` first; Unit 4 moves the membership readers after that.
- Units 5 and 6 use separate tab files, but both edit the locale files and the matrix, so do those edits one after the other.
- Only one session at a time runs commands that touch the database. Commits stay in issue order.

## Acceptance criteria → evidence

| AC | Step | Proven by |
| --- | --- | --- |
| **284** All six sub-issues delivered | 1–6 | Six commits and the rows below |
| Screens match their frames, both themes | 4.9, 5.6, 6.9 | Visual check table |
| Filters run in the database; list, pages and empty state follow them | 2.2, 4.2–4.5 | `matches.discovery` integration; `matches.list` |
| Nothing shown without a real source | 1.3, 2.2, 6.3 | `matches.model`, `matches.list`, `statistics.history.ui` |
| Every reachable match stays reachable | 2.2, 3.5, 6.4 | Comparison test of `past`; subject to Q1, Q2 and Q4 |
| Loading, empty, offline, error and "load more" on every tab | 4–6 | `matches.list`, `statistics.history.ui` |
| Copy in three languages | 1.8, 4.6, 5.4, 6.6 | `i18n.test.ts`, `statistics.history.i18n` |
| Approval matrix updated | 4.7, 5.4, 6.7 | Diff review |
| Changed frames updated in Pencil | P1–P7 | Screenshots, `.pen` diff |
| `complete-check` green | Closing | Gate output on the final SHA |
| **285** Components match their frames | 1.4–1.6 | Visual check, both themes |
| Every seat row tested; label agrees with seats | 1.3 | `matches.model` |
| Every card state keeps a visible sign | 1.3, 1.6 | `matches.list`, one case per state |
| No hardcoded copy or literal values | 1 | `pnpm lint`, baselines not raised |
| 44px targets and AA contrast, also on `green-deep` | 1.6 | `release-accessibility.contrast`; visual check |
| No overflow from 272 to 640px with double text | 1.4–1.6 | Visual check at 272, 342 and 640px |
| No nested interactive elements | 1.6 | `matches.list` |
| Focus rings visible on the dark card | 1.6 | Visual check with keyboard |
| **286** Filters exact over pages | 2.2 | `matches.discovery` integration |
| Level bounds included | 2.2 | Same |
| Today correct across timezones and clock changes | 2.2 | Same |
| Unfiltered results unchanged | 2.5 | Recorded comparison; existing integration suites |
| Organizer who plays gets badge and participation | 2.2 | `matches.registration.visibility` integration |
| Group and reserve place equal Match detail | 2.2 | Same |
| Declined or expired leaves My matches; pending stays | 2.2 | `matches.invitations` integration |
| No other player's id | 2.2 | Payload scan in `matches.discovery` |
| Anonymous, provisional and outside callers get no more | 2.2 | `matches.discovery`, `provisional.authorization` integration |
| Old calls work; one version exists | 2.2 | `matches.discovery`; `home.reads` integration |
| Read time recorded | 2.1, 2.6 | Development log |
| `db:types:check` green (286 and 287) | 2.2, 3.1 | Gate output |
| **287** Correct partner for all four players | 3.1 | `statistics.history.functions` integration |
| Same fields without the new argument | 3.1 | Exact key test |
| Deleted partner has a null name; no id | 3.1 | Same suite |
| Partner follows the access rules of opponents | 3.1 | Another player's history, member and outsider |
| Home and Past agree on reviews | 3.3 | One reader; `home.server` and `matches.review-queue` |
| Only results the caller may decide | 3.3 | `matches.review-queue` |
| `past` = history + `organized_past`, no overlap | 2.2, 3.5 | `matches.discovery` integration; subject to Q1 |
| **288** Matches `ENn8Q` and `kYI9H` | 4.3–4.5 | Visual check |
| No match breaks an active filter | 4.2, 4.4 | `matches.list`: "Load more", refresh, reconnect, late answer |
| Reload, back and shared link keep the choice | 4.1 | `matches.routes`; E2E filter step with reload |
| First visit shows all matches | 4.1 | `matches.routes` |
| Public matches of other communities are found | 4.1 | Existing nonmember E2E journey |
| "Clear filters" shows all and moves focus | 4.4 | `matches.list` |
| Suggestions respect "My level" | 4.5 | `matches.list` |
| Filters usable and announced | 4.4 | `matches.list` by role and state; manual screen reader pass |
| No hydration warning; no scroll at 320px | 4.8 | Hydration test; visual check |
| One `h1`; days are labelled regions | 4.3, 4.4 | `matches.list` |
| Create match reachable at every width | 4.3 | `app-shell.ui`; visual check at 320px |
| **289** Looks like `uePpj` with the correction | 5.3, P1 | Visual check |
| Answer without leaving the page | 5.2, 5.3 | `matches.list`; E2E step |
| "You're in" only with a confirmed place | 1.3 | `matches.model`, `matches.list` |
| Later invitation appears first | 5.1 | `matches.my.server` |
| No match twice | 5.1 | `matches.list` |
| Organizer who plays sees both pills | 1.3 | `matches.list` |
| Reserve place and group equal Match detail | 2.2 | `matches.registration.visibility` integration |
| Answered elsewhere gives a clear message | 5.2 | `matches.invitations.panel` |
| Focus never lost | 5.3 | `matches.invitations.panel`, `matches.list` |
| No hydration warning | 5.5 | Hydration test |
| **290** Looks like `w25dY` with the corrections | 6.2–6.4, P2, P5 | Visual check |
| Each match once in history | 6.3 | `statistics.history.ui`; existing paging tests |
| Every status has title, sign and link | 6.3 | `statistics.history.ui`, `statistics.history.i18n` |
| Team B sees own games first | 3.4, 6.3 | `statistics.history.ui` |
| No score or level change for unconfirmed results | 6.3 | `statistics.history.ui` |
| Organizer without a place can open past events | 6.4 | `matches.discovery` integration; `matches.list` |
| League detail → Past still works | 6.5 | `leagues-former-participant` E2E |
| One failed read does not hide the others | 6.1 | `statistics.history.ui` |
| Win and loss clear without colour | 1.4 | `ui.result-row`: letter and words |
| No hydration warning | 6.8 | Hydration test |

## Risks

- A rebuilt `list_match_events` loses a security rule. Mitigation: start from the live body, compare for eight kinds of caller, keep the existing suites green. Rollback: a new migration that restores the saved definition with the old signature; the old Worker never sends the new arguments.
- The change to `plpgsql` makes the read slower. Mitigation: measure before and after in Unit 2, before any UI depends on it.
- A new history field breaks the strict decoder of the old Worker. Mitigation: it is returned only on request.
- My matches reads up to 200 rows for one page. Mitigation: 50 are enough for most players; the numbers go in the development log.
- A result to review older than the newest 50 past events is not listed on Home or Past. It can still be opened from history, and results confirm themselves after their deadline.

## Decisions from the owner (2026-12-27)

These answer Q1–Q4; nothing is blocked. Where this plan says "subject to Q…" or "needs … approved", these apply.

| ID | Decision |
| --- | --- |
| Q1 | A cancelled match where the player withdrew, was refused or still waited for approval may leave Past. It is the second exception of `organized_past` + history. |
| Q2 | An accepted invitation that waits for organizer approval stays in My matches, with the "Approval" pill. |
| Q3 | Pencil edits P1–P7 are pre-approved, including the type pill on the invitation card. Standards: tokens only, reusable components, complete screens (never partial), each frame in its correct section block. |
| Q4 | Link the League name on the result page. No screen, in code or in Pencil, may show a link URL as visible text; remove any found. Internal navigation links stay. |

## Observations (not in scope)

- `listMatchEvents` signs venue photos that no match list draws.
- Status, visibility and start time of `available` are checked after the roster functions run. Moving them into `candidates` would be a cheap gain if the timings need one.
- Home says "2 places left" for a match without a maximum, where the new card says "2 more to play". The numbers agree.
