# Plan PAF-272: Redesign Home with shared components, line-up data and planned pairs

One branch (`feature/PAF-272-redesign-home`), one PR, four commits in order: PAF-273 → PAF-274 → PAF-275 → PAF-276. Each commit has its own tests and a green fast gate.

## Task analysis

- Objective: put the next match first on Home, with real players, result details, open places and level trend; let organizers store the pairs of a full group and show them.
- Dependencies: no other issue. Unit 4 UI, and the no-pairs row in unit 3, need the frames listed in **Frames to draft** approved first. The `.pen` changes named in the epic are already committed (the tree was clean at the start).
- System impact:
  - `StatusBadge`, `AppHeader`, `IconButton` and `ListRow` are used on many screens.
  - `readHome` also feeds `CommunitySurface` (`matches.next`, `matches.available`, `activity`, `ranking`). Those fields keep their meaning.
  - One migration: a table, a write function, two changed read functions, the audit and command vocabularies, and the erasure registries.

## Approach

- Solution: extend the shared components; add fields to the Home contract without changing existing ones; rebuild the Home view on top; then add planned pairs as a table that is validated on every read.
- Components to create in `src/components/ui/`: `SectionHeader`, `Avatar`, `ProgressMeter`, `CourtLineup`.
- Components to create in `src/features/home/`: `HomeGreeting`, `NextMatchCard`, `LevelCard`.
- Components to create in `src/features/matches/`: `MatchPairsSection`, `SetPairsDialog`.

### Decisions

| Topic | Decision |
| --- | --- |
| Epic defaults | All four apply: community timezone, "even" up to 0.10, avatar row without pairs, open matches only without a next match. |
| Seat rule | One pure function, `fillingGroup`, in `match-model.ts` (below). PAF-285 and PAF-294 build their labels and seats on it. No `CourtSeats`, labels or forecast here. |
| Existing `available` rows | Unchanged, because `CommunitySurface` uses them. Places at your level is a new top-level section, `places`. |
| Timezone source | `get_match_creation_options(p_community_id)`. `communities.settings` has no browser grant. A failed read gives `null`: UTC date with its zone name, and "Hello", as today. |
| Member count | `public_community_discovery` filtered by id, read only when there is no next match and no open place. It returns public communities only, so a private community omits the sentence about people. |
| Greeting | Morning 05:00–11:59, afternoon 12:00–18:59, evening otherwise, from `asOf` in the community timezone. |
| Players confirmed | "4/4 playing" when the caller is in a full group; otherwise `playing_count + reserve_count` confirmed. Never `more_needed` or the maximum. |
| Initials | Move `playerInitials` to `src/lib/player-initials.ts`, make it grapheme-safe with a fixed-locale `Intl.Segmenter`, and use it in `MatchRosterCard` too. |
| Pair identity | Each saved split has its own `pair_set_id`. Without it, players from two old groups who land in one group could form a false 2/2 split. |
| Pair choice | Four players have only three possible splits, so the sheet is a Base UI `RadioGroup` of three `OptionCard`s. Uneven splits cannot be built, and keyboard use needs no extra work. |
| Pairs on Match detail | A separate section fed by the roster, so `MatchRosterCard` stays as it is. |

### Seat rule contract (`match-model.ts`)

```ts
/** The group still filling, or null when nobody can complete another group. */
export function fillingGroup(input: {
  playing: number;
  reserve: number;
  maximum: number | null;
  registrationOpen: boolean;
}): { group: number; taken: number; placesLeft: number } | null;
```

- Null when registration is closed, or when `maximum !== null && playing + 4 > maximum`.
- Null when `reserve === 0 && playing > 0`: every group is full (PAF-274).
- Otherwise `group = playing / 4 + 1`, `taken = reserve`, `placesLeft = 4 - reserve`. With nobody registered: 4 places.
- PAF-294 also needs "an empty next group can start". It can derive that from the same inputs; it is not added here.

### Home contract additions (`home-contracts.ts`)

```ts
type HomeLineUpPlayer = {
  display_name: string | null; level: number | null;
  is_provisional: boolean; is_self: boolean; pair: 'team_a' | 'team_b' | null;
};
type HomeLineUp =
  | { status: 'playing'; group: number; players: HomeLineUpPlayer[] } // exactly four
  | { status: 'reserve'; position: number }
  | { status: 'not_registered' }
  | { status: 'unavailable' };
type HomeNextMatch = HomeMatchCard & {
  duration_minutes; court_notes; maps_url; group_count; maximum_registrations;
  accepted_count; reserve_count; event_type; line_up: HomeLineUp;
};
type HomeReviewDetail = { sets; submitter_name: string | null } | null; // only for exactly one result
type HomeAction = /* existing */ & { review: HomeReviewDetail; deadline_at: string | null };
type HomePlace = { event_id; venue_name; starts_at; timezone; places_left: number | null };
type HomeData = /* existing */ & {
  timezone: string | null;
  places: HomeSection<HomePlace[]>; // `unavailable` when there is a next match
  member_count: number | null;
};
```

- A caller who must reconfirm maps to `not_registered`: the card shows no line-up and the attention row carries the action.
- `HomeLeagueRow.user_id` is removed. It sends other players' ids to the browser today, which breaks a PAF-274 criterion. `CommunityRanking` uses it only as a React key.

### Planned pairs (`supabase/migrations/20261226090000_match_planned_pairs.sql`)

**Table `match_event_planned_pairs`**

| Column | Notes |
| --- | --- |
| `registration_id` | Primary key; FK to registrations, `on delete cascade` |
| `match_event_id` | FK to events, `on delete cascade`; indexed |
| `attempt_id` | FK to registration attempts, `on delete cascade` |
| `pair_set_id` | One value for the four rows of a saved split |
| `team` | `team_a` or `team_b` |
| `set_by`, `set_at` | `set_by` is an FK to `participant_identities` |

Row security on, no policy, all grants revoked from `public`, `anon` and `authenticated`.

**Write: `set_match_event_planned_pairs(p_match_event_id, p_group_number, p_team_a uuid[], p_team_b uuid[], p_request_id)`**

- The arrays hold attempt ids. Both null clears the group.
- Follows `depart_match_registration_locked`: auth and anonymous check, `lock_match_event_registration`, row locks, organizer check, receipt in `match_event_management_commands`, audit row, `ManagementSuccess` result.
- Checks the receipt after authorization and before the state checks, so a repeated request returns the stored result.
- Errors reuse existing codes: `42501` not the organizer; `MATCH_MANAGEMENT_CANCELLED`, `_STARTED`, `_IDEMPOTENCY_CONFLICT`; `_STALE_ATTEMPT` when the ids are not the group's current four; `22023` for wrong mode, group or split. The registration cutoff does not block it.
- Command action `set_pairs`; audit actions `pairs_set` and `pairs_cleared`. Payloads hold attempt ids only. Extend both CHECK lists from their latest versions (`20261105100000`, `20261106100000`) and `MATCH_AUDIT_ACTIONS`.

**Read**

- Internal helper `match_event_valid_planned_pairs(event)`, revoked from browser roles. It returns a team only if the event uses `PREDEFINED_TEAMS`, the group has four current players, all four rows match the current attempts and share one `pair_set_id`, and the split is 2/2.
- `list_match_event_registrations` gains `planned_team`.
- `list_match_event_management_participants` (organizer only) gains `has_planned_pair`: a row exists for the current attempt. A full group with at least one such row but no valid split "needs new pairs".

**Privacy**

- Trigger on `match_event_registrations`: delete the row when the registration stops being accepted or its `user_id` changes. The erasure seam does one or the other for every kept registration, so past matches are covered too.
- Register `set_by` in `erasure_dispositions` (`anchor_rekey`) and `erasure_fk_registry`, and attach `guard_live_participant_reference('set_by')`.

## Design map

All frames were read live. No new token is needed. Preview dark on the wrapper (`DT3HB`).

| Screen / state | Pencil frame | Components (Pencil → code) | New tokens |
| --- | --- | --- | --- |
| Status pill, five tones | `a1dSRh` | success → `positive`, highlight → new `highlight`, neutral → `neutral`, warning → new `warning`, error → `danger` | none |
| Signed-in header, top / scrolled | `OJdwY` / `K6zzqp` | `AppHeader` + new `actions`; `IconButtonLink` 44px | none |
| Guest header (no change) | `KVzjt`, `sL5U0` | `AppHeader` | none |
| Section header | `J0aEXm` | create `SectionHeader`; link = `TextLink` | none |
| Avatar, `md` and `lg` | `h5f0ON` | create `Avatar`. `claim` and `xl` are not in this issue | none |
| Progress meter | `DsnQe` | create `ProgressMeter` | none |
| Court line-up, full / open | `oJdvY` / `IJ3iT` | create `CourtLineup` | none |
| Home, next match | `hKncV` | `AppHeader`, `HomeGreeting` (`EzerL`), `NextMatchCard` planned (`XzhyB`), `ListRow` (`r31op3`), `LevelCard` (`zIw09`) | none |
| Home, no match, open places | `UESso` | `NextMatchCard` none (`ANDPY`), places rows (`q91fUO`) with `ListRow` | none |
| Home, no match, no open places | `tcgh1` | `NextMatchCard` none, `LevelCard` "Not ranked" | none |
| Next match without pairs; on reserve | **to draft: F1, F2** | `Avatar`, `NextMatchCard` | none expected |
| Match detail pairs states and sheet | **to draft: F3–F7** | `CourtLineup`, `SectionHeader`, `Button`, `Notice`, `OptionCard` | none expected |
| Record result, players step | none exists (see Q3) | no layout change | none |

### Approved frames (drawn and approved by the user during delivery; supersede "Frames to draft" below)

- Home without pairs / on reserve: `Ki9BG` variants `DwIVy` / `N7mMw`; full screens `hULFU` / `qM5uU` (Home Section).
- Match detail, Row 3 "Planned pairs" (`dOPTw`): pairs set `ZCoJN`; organizer set `iMmhW`, set already `w0NGot`, outdated `kLaMz`; sheet `aK81P`, sheet error `xz4Pe`.
- These are based on the redesigned Match detail (PAF-291). Unit 4 adds only the pairs parts (court panel, "Pairs" card, sheet) to today's page.
- Record result players step: `mychJ` (Review Result Section, Row 1). Q3 is resolved by this frame.

### Frames to draft

F3–F7 fit the **current** page: a 390px column, a white card per section, placed right after the roster for players and right before the organizer's roster. The green panel is `Match hero` (`o6etVb`) with its summary hidden, as the Create match frame `b5RR4` already does: group head, court, insight line.

| ID | Frame | Content | Reuses |
| --- | --- | --- | --- |
| F1 | Next match card, no pairs | New variant of `Ki9BG`: four avatars in a row, name and level under each, no court and no balance line | `Avatar` md (`self`, `court`) |
| F2 | Next match card, reserve | Same card with "You're on the reserve list, place 2" in place of the line-up. Without that line it is also the not-registered state | text only |
| F3 | Match detail: pairs set, player view | Section "Pairs"; one green panel per paired group with court and balance line | `Section header`, `Match hero`, `Court lineup` |
| F4 | Match detail: organizer, full group without pairs | Group title, short sentence, "Set pairs"; a second, paired group with "Change pairs" | F3 parts, `Button` secondary md |
| F5 | Match detail: organizer, group needs new pairs | Warning "The players changed. Set new pairs.", then "Set pairs" | `Notice` warning, `Button` |
| F6 | Set pairs sheet | Title, group, three options ("Ana & Pedro" / "Carlos & Laura", with averages), "Save pairs", "Cancel"; "Clear pairs" when already set | `Bottom sheet` (`DTXlk`), `Option card` (`EEFcX`), `Button` |
| F7 | Set pairs sheet, error | F6 with "The players changed. Check the group and try again." | `Notice` error |

## Steps

### Unit 1: PAF-273 shared components

1. `Icon`: add the eleven lucide icons.
2. `StatusBadge`: `highlight` and `warning` tones, optional 14px `icon`, full radius, bold, 4px gap. `danger` and `provisional` lose their border to match the frame (Q2). `MatchCompetitionBadge` uses `highlight`; delete `accentChip`.
3. `AppHeader`: optional `actions` slot. The brand reserves room for the floating controls only without `actions`. Sticky and shadow code is shared, so it does not change.
4. `IconButton` and `IconButtonLink`: `size` of `md` (48, default) or `sm` (44).
5. `ListRow`: `icon` passed to `GlyphTile`.
6. `src/lib/player-initials.ts`: move and harden the function; update its imports and `test/player.initials.test.ts`.
7. Create `SectionHeader`, `Avatar`, `ProgressMeter` (Base UI Meter) and `CourtLineup`.
   - `CourtLineup`: `aspect-ratio: 2 / 1` as a minimum, lines in percentages (15.25%, 50%, 84.75%), `aria-hidden` drawing, one visually hidden list per side. Labels and side names come from the caller.
8. Update `.opencode/skills/design-system/components.md`.
9. Tests: new `test/ui.section-header`, `ui.avatar`, `ui.progress-meter`, `ui.court-lineup` (`.test.tsx`); update `ui.status-badge`, `ui.app-header`, `ui.icon-button`, `ui.list-row`, `ui.sticky-header`, and the matches tests that assert `accentChip` or roster initials.

Commit: `feat: add shared components for the new home`

### Unit 2: PAF-274 Home data

1. `match-model.ts`: `fillingGroup`.
2. `home-contracts.ts` and `home-model.ts`: the types above, plus pure helpers.
   - `lineUpOf(roster, registration)`: finds the caller by `accepted_order`. Anything other than four players in the group, or no matching row, gives `unavailable`.
   - `openPlacesOf(rows)`: keeps `caller_eligibility === 'member'`, no `caller_requires_approval`, no `caller_badge`, and `registration_open`.
   - `levelTrendOf(rating)`: last ten points, `sampled`, and the newest `match` delta. Null when the rating read failed.
3. `home.server.ts`:
   - Next match: read `list_match_event_registrations` and `get_my_match_registration` in parallel. Their failure only marks the line-up `unavailable`; a lost session still rejects the view.
   - Results: keep the reviewable proposals. One gives score, submitter and deadline; several give the count and the earliest deadline.
   - Available: raise the first page from 3 to 20 rows; `available` stays its first three. Without a next match, continue to at most three pages or two matches.
   - Timezone: one read per Home load. Member count: only when `places` is empty.
   - Drop `user_id` from League rows, and change the key in `CommunityRanking`.
4. `_protected.dashboard.tsx`: pass `levelTrendOf(rating)` to `HomeDashboard`.
5. Tests:
   - `test/matches.model.test.ts`: `fillingGroup` for 0, 1, 3, 4, 5, 8 and 11 registrations, with no maximum and maximums 4, 7, 8, 10, 11 and 15, and closed registration.
   - `test/home.model.test.ts`, `test/home.server.test.ts`, `test/dashboard.loader.test.ts`: every state, isolated failures, page bound, more than one ineligible page, revision mismatch.
   - `test/home.reads.integration.test.ts`: organizer who plays, player, reserve, invited, member of another community, erased player without a name, and no foreign user id in the serialized payload.
6. Run `release-integrity.performance.integration.test.ts` before and after with `RELEASE_PERF_REPORT`; record `rpcPerHomeRead` in the development log. Expected: +3 calls with a next match (roster, registration, timezone); without one, +1 to +4.

Commit: `feat: extend home data with line-up, results and open places`

### Unit 3: PAF-275 Home screen (needs F1 and F2 approved)

1. `home-format.ts`: day part, date, relative time and zone name, all computed from `asOf`. Within 24 hours: "Today, in 9 hours" or minutes. Later: short date plus "in 21 days". Day difference uses the event timezone.
2. `src/features/matches/match-pairs.ts`: `pairBalance(teamA, teamB)`, in hundredths. Null if any level is missing.
3. `HomeGreeting`, `NextMatchCard` (`planned`, `none`) and `LevelCard`.
   - The court shows only when all four players have a pair. The caller's pair goes on the left, with the caller first.
   - Directions: `rel="noopener noreferrer"`, new tab, name with the venue. Focus rings use `on-hero`.
   - Chart: up to ten bars, `aria-hidden`, plus one translated summary sentence. Hidden below two points.
4. Rebuild `HomeDashboard`, `HomeSections` and `home.styles.ts`.
   - `data-route-chrome="navigation"` on `main`; `NotificationBadge` gets a `size` prop, and its default does not change.
   - Order: greeting, next match, attention, places, level.
   - Card without a match: "Your court is waiting" counts only listed matches with a known number of free places. With none, use the "No match planned yet" case, even if the list shows matches with room only in reserve.
   - If `places` fails, show its error notice and the "No match planned yet" card. If `matches` fails, show only the error notice.
   - Keep `ActivitySection` and the styles it uses.
5. Locales in en, es and pt-BR; remove unused `home.*` keys after a search, because `CommunitySurface` and `CommunityRanking` use some of them.
6. `docs/design/clubhouse-approval-matrix.md`: Home row, the new frames, and data sources (level change, court, places).
7. Tests: rewrite the surface order, level card and attention tests in `test/home.ui.test.tsx`; keep the tests for errors, partial lists, revoked community and switching; add greeting, card variants, hydration in three locales, and time edge cases. Update `e2e/home.spec.ts` with a fixed clock and refresh `home-mobile-light.png`.
8. Visual check of `hKncV`, `UESso`, `tcgh1`, F1 and F2 at 390px in light and dark; then 320px and 360px in es and pt-BR, and 200% text.

Commit: `feat: rebuild home to the new design`

### Unit 4: PAF-276 planned pairs (UI needs F3–F7 approved)

1. Migration as described; regenerate `database.types.ts`.
2. `match-registration-model.ts`: `planned_team`, null when missing. `match-management-model.ts`: optional `has_planned_pair`, new audit actions.
3. Validator and `setMatchEventPlannedPairs` in the `match-management` files; a `setPairs` command in `use-match-management.ts` with the existing retry key, offline and error handling.
4. `match-pairs.ts`: `pairGroups(roster, participants)` returns, for each full group, its players, split and `needsNewPairs`; `pairSplits(players)` returns the three options.
5. `MatchPairsSection` and `SetPairsDialog`, rendered first in `lowerPanels` of `MatchDetailPage`, only for `PREDEFINED_TEAMS`, and only when a pair is set or the caller is the organizer of an open match that has not started.
6. `resultGroupPlayers`: sort by `planned_team`, then `accepted_order`. The form already takes the first two players as team A, so this preselects the pairs. Step 1 shows "These are the planned pairs" instead of the accepted-order sentence. Submission is unchanged.
7. `lineUpOf` copies `planned_team` into `pair`; Home then shows the court and balance line.
8. Copy in en, es and pt-BR; approval matrix; `components.md`.
9. Tests:
   - New `test/matches.planned-pairs.integration.test.ts`: organizer sets, changes and clears; player, community admin, outsider and anonymous rejected; wrong size, foreign player, uneven split, wrong mode, started and cancelled rejected; replay and conflicting replay; a withdrawal racing the write; leave, rejoin, reserve promotion, reconfirmation, ownership transfer; two old groups merging into a 2/2 split; one of two groups paired; provisional player; visibility equal to the roster; no direct table access; ratings, statistics and standings unchanged.
   - Erasure of a paired player and of the organizer, for a future and a past match, next to `test/account-erasure.integration.test.ts`; existing schema and privilege tests stay green.
   - Unit: decoders with and without the new fields, `pairBalance` (equal, 0.10, 0.11, missing level, 3.695), `pairGroups`, `resultGroupPlayers`.
   - Component: section and dialog states with keyboard; result preselection and a swap.
   - E2E: one test in `e2e/matches-management.spec.ts`, organizer sets pairs and a player sees the court on Home. Add a team mode option to its fixture.

Commit: `feat: let organizers set pairs before the match`

### Closing

Visual check table, development log (calls per Home read, deploy order), findings ledger, then `pnpm complete-check` on the final code. The PR states: deploy the migration before the app.

## Acceptance criteria → evidence

| AC | Step | Proven by |
| --- | --- | --- |
| **272** All four sub-issues delivered | 1–4 | Four commits and the rows below |
| Matches `hKncV` and `UESso` at 390px, both themes | 3.8 | Visual check table |
| Nothing shown without a real source | 2.2, 3.3 | `home.model`, `home.ui` null and unavailable cases |
| Each section handles its states alone | 2.3, 3.4 | `home.server` isolation tests; `home.ui` state tests |
| Copy in three languages | 3.5, 4.8 | `i18n.test.ts` |
| Approval matrix updated | 3.6, 4.8 | Diff review |
| `complete-check` green | Closing | Gate output on the final SHA |
| **273** Components match their frames | 1.2–1.7 | Visual check, both themes |
| No second pill; five tones | 1.2 | `ui.status-badge` |
| Guest header unchanged | 1.3 | `ui.app-header`; login visual smoke |
| Signed-in header sticky with shadow | 1.3 | `ui.sticky-header` |
| `CourtLineup` readable from 272 to 640px | 1.7 | `ui.court-lineup` for reading order; visual check at 272, 302 and 640px |
| No hardcoded copy or literal values | 1 | `pnpm lint`, baselines not raised |
| Only Home adopts the components | 1 | Import search in review. Exceptions: `MatchCompetitionBadge` (requested) and Match detail in unit 4 |
| **274** Caller sees own group, also as organizer | 2.2 | `home.model`; `home.reads` integration |
| Reserve or unregistered never gets a group | 2.2 | Same |
| Failed roster keeps the card | 2.3 | `home.server` |
| One pending result has score, submitter, deadline | 2.3 | `home.server`, `home.model` |
| Places never lists a match the caller can't join or joined | 2.2 | `home.model`; `home.reads` |
| Places left never from `more_needed` | 2.1 | `matches.model`; the function has no such input |
| Level change and chart real, else null | 2.2 | `home.model`, `dashboard.loader` |
| No other player's user id | 2.3 | Payload assertion in `home.reads` |
| Calls per read measured | 2.6 | Development log |
| **275** Matches the three frames | 3.8 | Visual check table |
| Main action visible at 390 × 844 | 3.8 | Screenshot; the frame's card ends at 711px, above the tab bar |
| No floating controls; both remain in Me | 3.4 | `assertChipsStepAside` in `home.spec.ts`; manual check of Me |
| Court only with real pairs | 3.3, 4.7 | `home.ui` |
| Switching resets sections and hides rank | 3.4 | Existing `home.ui` tests, kept |
| 44px targets and AA contrast | 3.8 | Axe run and measured sizes in the visual check |
| No hydration warning | 3.1 | Hydration test, three locales; console check |
| No horizontal scroll at 320px, es and pt-BR | 3.8 | Visual check |
| One `h1`, labelled regions | 3.4 | `home.ui` |
| Single `HomeGreeting` matching `EzerL` | 3.3 | `home.ui`; visual check |
| No-pairs row in Pencil | F1 | Approved frame ID in the matrix |
| **276** Organizer sets, changes, clears | 4.1, 4.5 | Integration, component and E2E |
| Nobody else can | 4.1 | Integration |
| Invalid groups and splits rejected | 4.1 | Integration |
| Old pairs disappear after a player change | 4.1 | Integration, including race and merged groups |
| Visible only to those who see the player list | 4.1 | Integration |
| Result starts from the pairs; changes are safe | 4.6 | Component test; integration on the stored plan |
| Ratings, statistics, standings unaffected | 4.1 | Integration before/after comparison |
| Erasure leaves no planned pair data | 4.1 | Erasure integration, future and past |
| Court for paired `PREDEFINED_TEAMS`, else avatars | 4.7 | `home.ui`; E2E |
| Database types current | 4.1 | `pnpm db:types:check` |
| Pencil frames approved before UI | F3–F7 | Approved frame IDs in the matrix |

## Risks

- Restyled `StatusBadge` changes other screens. Check login, Matches and Match detail, and refresh a visual snapshot only for that intended change.
- A wrong pair is shown after players change. The read validates attempts and `pair_set_id` every time, and tests cover the race and the merge.
- Erasure stops because of an unregistered reference. The migration registers it, and the schema contract test fails otherwise.
- Home load grows. Reads are parallel and bounded, and the increase is measured.
- Rollback: the app accepts a missing `planned_team`, so the app can be reverted alone and the table can stay.

## Open questions

- **Q1.** Sheet with three options (recommended), or "tap two places to swap" as in `b5RR4`? Three options cannot be invalid and work with a keyboard as they are. PAF-357 can still store pairs through the same function.
- **Q2.** `danger` and `provisional` badges have a border in code and none in `a1dSRh`. Follow the frame (recommended)? It changes other screens slightly.
- **Q3.** Pencil has no frame for the "Confirm players" step of Record result; `lKv9B` starts at step 2. Accept a change of order and one sentence without a frame (recommended), or draft one?

## Observations (not in scope)

- `tcgh1` shows "3 people want to join · Review their requests". PAF-275 defines "3 players want a place" with date and time; the plan follows the issue.
- `UESso` still says "this weekend", which PAF-275 forbids. Correct the sample text when drafting.
- PAF-294 defines "fits" as playing + 4 ≤ maximum. Players who must reconfirm also hold places, so a group shown as filling may not be able to complete. Settle this in PAF-294.
- `CommunitySurface` calls `readHome`, so it pays for the new reads without using them.
