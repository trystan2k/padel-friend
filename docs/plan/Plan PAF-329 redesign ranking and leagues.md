# Plan PAF-329 Redesign Ranking and Leagues with the full member ranking and new shared components

Epic PAF-329, sub-issues PAF-330 to PAF-338. One branch (`feature/PAF-329-redesign-ranking-leagues`), one PR, one commit per sub-issue.

## Task analysis

- Objective: show every ranked member by level, make Ranking and Leagues tabs of one Community page, and rebuild the create, active, final and former-member league pages.
- Dependencies: PAF-273, 275, 276, 278, 285, 286, 288, 292 and 301 are Done. PAF-319 is not delivered: `FieldLabel` and the dark-card shell are built here (say so in PAF-319). PAF-260 and PAF-346 are out of scope.
- System impact: three migrations, no new table, four new reader functions, one corrected rank rule. The rule changes places on Home, profile and statistics. No new route, npm package or design token.
- The Pencil frames and the approval matrix are already committed (last in `d7875163`). Nothing is left uncommitted.

### What already exists (reuse it)

| Need | In code |
| -- | -- |
| Page head | `TabPageHead`, `page` variant only, used by Matches |
| Community picker | `CommunitySwitcher`: a Base UI **Select**, not a dialog as the issue says |
| Sheet | `BottomSheet` (Drawer) with `busy`, `returnFocus`, `fallbackFocus`. It has no `alertdialog` role and no first-focus option |
| Other UI | `SegmentedNav`, `RadioChip`, `ChipRow`, `EmptyState`, `LoadError`, `Notice`, `Disclosure`, `ListCard`, `ListRow`, `SectionHeader`, `FactList`, `FactRows`, `PageHeading`, `StickyActions`, `OptionCard`, `TextAreaField`, `SegmentedControl`, `Avatar` md 36 and lg 44 |
| Solid red button | `destructiveSolid`, sizes lg, md, sm |
| Paging, focus, announcements | `LeagueListPage.showMore`. Move the logic to a hook and share it with the ranking |
| Version in the address | `?version=` on the league route. An unknown version is an error today |
| Version paging and retries | `LeagueStandingsHistory` |
| Missing icons | `chart-column`, `gauge`, `arrow-up-down`, `circle-dot`, `calendar-days`, `medal` |

### Where the issues, the frames and the code disagree

| Topic | Fact | Plan |
| -- | -- | -- |
| **Level corrected by an admin** | `statistics_rank_compute` never reads `player_rating_adjustment_states`. On stack B the one adjusted player ranks at 4.14 while the real level is 5.00 | Fix in PAF-331. Without it the list and Home show different places |
| Level source | `global_player_ratings` equals `rating_summary_at` for 766 of 767 players on stack B. The other row has no matches behind its values, so it looks like a fixture written directly | Use `global_player_ratings`, with a test for both |
| `Q65VP` "Play one competitive match … you join the ranking" | Onboarding always sets a level, so a player has a place before the first match | Q1 |
| Equal levels | `ahead` and `behind` skip shared places, but the hero must say "Level with Miguel" | The function also returns `tied`, one row or null |
| `WF3uW`, `ywfn7` neighbours | Same wins can still be a different place | Say "Level with" on equal wins; never a distance |
| `xbIxj` "moved you up to 3rd", `zy3BE` "You were 4th" | No reader gives the place per version, but `statistics_league_positions` has it | Return it from the new viewer function |
| `zy3BE` has a "Show first final table" button | PAF-337 says that choosing shows the table | Follow the frame: choose, then confirm |
| `DGxOS` heading "Everyone starts at zero", two actions | PAF-336 says one action | Follow the frame. "Play your first league match" is for a player without matches in a table that has results |
| `d6ANDN` hero "8 weeks so far", "No end date" | PAF-330 says "Started 1 Sep" | Follow the frame |
| `r9r34` heading "You finished 5th" | Not in PAF-337 | Follow the frame. Active league: the league name |
| `ywfn7` row "1 corrected result" | No source for live tables | Left out, as PAF-336 says |
| `MYsDp` "Choose a date after 1 Dec." | PAF-335 has other words | Follow the frame |
| `ik5JC` sample: 6 Jan to 28 Mar is 82 days | The rule gives "82 days", not "12 weeks" | Keep the rule. Correct the sample dates |
| PAF-335 edge case "minimum of 0" | Valid range is 1 to 100 | 0 shows the error |

## Decisions

The six parent defaults apply: level only; rank members who have a level; arrows compare with the previous recorded place; edit and activate under "Manage"; audit list closed at the end; name `TabPageHead`.

**1. One rule for the rank.** Patch the live `statistics_rank_compute` in one place:

- order by `level desc` only;
- take the adjustment checkpoint when its boundary is later than the last match, as `rating_summary_at` does. Adjustment revisions also become boundaries;
- `complete` is always true, because only members with a level are ranked.

Changing `complete` in SQL fixes Home, activity, profile and best rank together, and the live app reads it without a change. `skillRankOf` keeps its code; its comment and tests change.

**2. The list.** Places come from `rank()` over current levels. Movement comes from the history: live place against the previous ranked row. An integration test compares the list with the history for every member.

**3. Names of new functions.** None starts with `statistics_`: the schema tests check that prefix.

**4. Winner and podium.** One pure function, `finalResult(standings)`: the winner is the best place among `award_eligible` rows. Podium places count only qualified players (Q2). The table never changes.

**5. Headline "Beat Carlos and you lead".** Simulate the win with the real order, and give the loss to the opponents too. In `ywfn7` a 2–0 win leads only because Carlos also gets a loss. Return whether any win is enough or only 2–0, so the text can say it. Both pairs must be set.

**6. Edit league** stays inside the league page, opened from "Manage". It replaces the page content while open. No new route.

**7. Changing community with `?by=league`.** Keep the parameter. When the new community has no active league, the chips are hidden and the level view shows.

## Design map

Pencil is reachable. All 15 frames and all new components exist, and they use known tokens only. **New tokens: none.**

| Screen / state | Frame | Components (Pencil → code) |
| -- | -- | -- |
| Ranking by level | `y4Zeg` | `v2Zqhp` `AppHeader`, `X6LfW5` `TabPageHead` (**extend**), `wtM71` `RadioChip`, `LF907` `RankHero` (**create**), `J0aEXm` `SectionHeader`, `texFj` `RankRow` (**create**) in `ListCard`, `Button`, `ListRow` |
| Ranking by league | `WF3uW` | As above, without the member list |
| How it works | `SHsUD` | `DTXlk` `BottomSheet`, `FactList` |
| Not ranked yet | `Q65VP` | `e05Nm` `EmptyState`, then the list |
| Could not load | `kMkqi` | `koEMK` `LoadError` |
| Leagues | `Fj5bc` | `TabPageHead`, `cvn5j` `SeasonHero` (**create**), `SectionHeader`, `ListRow`, secondary `Button` |
| No leagues | `ACbEE` | `EmptyState` |
| Create league | `ik5JC` | `G7mZoE` `TopBar`, `fCuqO` `TextField`, `HbnBU` `FieldLabel` (**create**), `I2ZDyV` `SegmentedControl`, `Notice`, `tsb3z` `StickyActions` |
| Dates to fix | `MYsDp` | As above, plus one `ListRow` for the active league |
| Active league | `ywfn7` | `TopBar`, `kiJQa` `PageHeading`, `SeasonHero`, `ListRow`, `iIFHk` `StandingsTable` (**create**) |
| No results yet | `DGxOS` | `PageHeading`, `SeasonHero`, `EmptyState` |
| End league | `d6ANDN` | `BottomSheet` (**extend**), `FactList`, `yMx1A` `destructiveSolid` |
| Final standings | `xbIxj` | `PageHeading`, `DqWxH` `Podium` (**create**), `ListRow`, `StandingsTable` |
| Versions | `zy3BE` | `BottomSheet`, `EEFcX` `OptionCard` |
| Former member | `r9r34` | `PageHeading`, `pScvz` `Notice` neutral, `StandingsTable` |

### Frames to add to Pencil (need approval)

| ID | State | Needed by |
| -- | -- | -- |
| F1 | "Manage" sheet: edit, activate with its hint, end | 336 |
| F2 | Edit league: free, start locked, period locked, each with its reason | 335, 336 |
| F3 | Upcoming league: normal, blocked by an active league, must be started by hand | 336 |
| F4 | "About this league", closed and open, for an active and a finished league | 336, 337 |
| F5 | Audit list: closed, open, failed | 337 |
| F6 | Description field in `ik5JC` | 335 |
| F7 | Older version on screen, with the way back to the current one | 337 |
| F8 | Finished without a winner, and without results | 337 |
| F9 | League viewed by someone without a place in it | 334, 336 |

F1 to F6 are the PAF-338 list. F7 to F9 are states the issues describe but no frame shows. Loading, one ranked member, failed parts and ties reuse existing pieces and get no frame.

## Units

| Order | Unit | DB commands | Can run beside |
| -- | -- | -- | -- |
| 0 | Frames F1–F9 drawn, answers to Q1 and Q2 | No | 330, 331, 332 |
| 1 | PAF-330 components | No | 331, 332 |
| 2 | PAF-331 ranking data | **Yes** | 330; 332 with the rule below |
| 3 | PAF-332 league data | **Yes** | 330; 331 with the rule below |
| 4 | PAF-333 Ranking tab | E2E | 335 |
| 5 | PAF-334 Leagues tab | E2E | 335 |
| 6 | PAF-335 create league | E2E | 333, 334 |
| 7 | PAF-336 active league | E2E | None |
| 8 | PAF-337 final standings | E2E | None (same files as 336) |
| 9 | PAF-338 cleanup | `complete-check` | None |

**Approval gate:** the user approves F1–F9 before units 335, 336 and 337 start. Units 333 and 334 need only F9 and Q1. The frames are drawn in unit 0 and committed with PAF-338; the code commits before it do not touch the `.pen` file.

**Running 331 and 332 together**

- One session per stack at a time: 331 on A, 332 on B. Stack A was not running when this was written: `pnpm test:stack:up`.
- Both share one working tree, so each stack would apply the other's unfinished migration. Write in parallel, but run 332's database tests after the 331 migration files are final.
- 331 owns `home-model.ts`. 332 owns `home.server.ts` and `home-contracts.ts`.
- 332 runs `pnpm db:types` last and updates the version pin.
- E2E runs on A only.
- One session at a time edits `src/locales/*`. Commit a parallel pair only when both are green, because the hooks check the whole tree.

## Migrations

| Order | File | Content |
| -- | -- | -- |
| 1 | `20270104090000_community_skill_ranking.sql` | Rank rule (decision 1), `get_community_skill_ranking` |
| 2 | `20270104100000_skill_rank_history_rebuild.sql` | Only the rebuild, so it can be left out |
| 3 | `20270105090000_league_viewer_context.sql` | `get_my_league_positions`, `get_league_viewer_context` |

- The newest file today is `20270103090000`. If `main` gets a later one, rename these before the PR.
- Patch `statistics_rank_compute` from `pg_get_functiondef` and stop when the expected text is not found exactly once. Migration `20261106090000` does it this way.
- `test/release-rehearsal.scripts.test.ts:417` pins the last version: update it.

### Cost of the rebuild

`statistics_rank_rebuild(null)` holds the global statistics lock until it commits. Result confirmations wait for that lock, and calls by signed-in users stop after 8 seconds.

1. **Known:** 18 ms to compute the largest community on stack B (26 players, 467 rows). Cost grows with members × rating changes, so this says little about 1,000 members.
2. **Measure in PAF-331:** on a stack, inside a transaction that is rolled back: 1,000 members with 2,000 rating changes, and a copy with the size of production. Note time, rows written and locks in the PR.
3. **Production size:** the user runs a read-only count of communities, active members and `player_rating_event_calculations` (Q3).
4. **Rule:** keep file 2 when the production-size run takes at most 5 seconds. Set `lock_timeout` and `statement_timeout` locally in the file.
5. **If slower:** leave file 2 out and run `statistics_rank_rebuild('<community>')` once per community after the release, each in its own transaction. Until then a community corrects itself with its next result or membership change, and Home can show an old place. Say so in the PR and the runbook.

### Release order

- New data comes only from new functions. `list_leagues`, `get_league_standings`, `close_league` and the rank history answer keep their shape.
- The live app works after the migrations: it only sees corrected places and `complete = true`.
- The new Worker needs the new functions, and migrations run first. A rollback of the Worker is safe.
- Check before the PR: run the unchanged league, home and statistics tests from `main` against the new schema.

## Steps

### 0. Frames

Draw F1–F9 in the `Ranking Section` from existing components. Correct the sample dates in `ik5JC` and, after Q1, the text in `Q65VP`. Screenshot both themes and ask for approval.

### 1. PAF-330 shared components

1. `src/components/ui/`: `HeroCard` (shell: `green-deep`, `hero-*` text, radius 20, padding 20, 52px figure, label, detail), `FieldLabel` (shares the `TextField` label style), `RankRow`, `RankHero`. Existing dark cards stay as they are.
2. `TabPageHead`: `community` variant with an optional end action. The `h1` holds the `CommunitySwitcher` trigger in a new `heading` look; plain text when there is one community.
3. `src/features/leagues/`: `SeasonHero`, `Podium`, `StandingsTable`. Positions on the lines are pure functions: `gapPositions` (52px minimum between centres) and `seasonProgress` (league timezone, `now` passed in from the server).
4. `BottomSheet`: `role="alertdialog"` and `initialFocus`. Add the six icons after checking the other open issues.
5. Add rows to `components.md`, and note the early `FieldLabel` and shell in PAF-319.
6. Tests: new `test/ui.rank-row`, `ui.rank-hero`, `ui.field-label`, `ui.hero-card`, `ui.tab-page-head`, `leagues.season-hero`, `leagues.podium`, `leagues.standings-table`; extend `ui.bottom-sheet`, `ui.option-card` and `ui.community-switcher`. Cover places of 100 and more, near-equal values, a one-day season, shared podiums, long, missing and emoji names.

### 2. PAF-331 ranking data

1. Migrations 1 and 2. The list function follows `list_leagues`: session, then `assert_actor_not_provisional()`, then membership, with one 42501 error for unknown and forbidden communities.
2. Members are `active`, inside their validity dates and not withdrawn. Ids go through `participant_ref`. Return `provisional`, never the exact reliability.
3. Keyset on (level, player id), 1 to 100 rows, default 50. Movement reads each player's rows through the primary key. Add an index only if `explain analyze` with 1,000 members needs it.
4. `src/features/community/community-ranking.ts` (contract and strict decoder) and `community-ranking.functions.ts` (`getClaims()`, no shared cache).
5. Tests: new `test/community.ranking.integration.test.ts` and `community.ranking.functions.test.ts`; update `statistics.player.ranks.integration`, `level-reviews.adjustment.integration`, `home.model`.

### 3. PAF-332 league data

1. Migration 3:
   - `get_my_league_positions(community)`: league id and the place of the latest version, closed leagues only.
   - `get_league_viewer_context(league)`: `next_match`, `awaiting_results`, and `own_positions` per version. Access as `get_league`, so former participants can read it.
2. `next_match`: accepted, not reserve, open, in the future, `can_read_match_event`; order by start, then id. Players carry the pair from `match_event_valid_planned_pairs` and the same scoped id as the standings. The PAF-286 filters have no league filter, so they do not fit.
3. `awaiting_results`: proposals `pending` or `disputed` in matches of the league that are not cancelled; null unless the caller can manage it.
4. `home-contracts.ts`, `readLeagueRank`: add draws, matches, sets, neighbours, participant count, dates and end mode. No player ids reach the browser.
5. `league-headline.ts`: kind and values for each row of the PAF-332 table (decision 5).
6. Tests: new `test/leagues.viewer-context.integration.test.ts` and `leagues.headline.test.ts`; extend `home.server`, `leagues.functions` and `leagues.schema.integration`. The existing `home.ui` tests stay unchanged and green.

### 4. PAF-333 Ranking tab

1. `CommunityHead.tsx`: one header with the three tabs and the picker, used by all three pages. The gear shows on Overview only.
2. `loadCommunitySurface`: first ranking page next to the current reads; viewer context after the active league is known. Each part fails alone.
3. Rebuild `CommunityRanking.tsx` with the states of the issue. Move the paging logic to `use-load-more.ts`, and remove doubled players by id.
4. `HowRankingWorks.tsx`. "All 86 members" becomes "All 86 ranked members".
5. New keys in three languages, with plural and ordinal forms. Remove `skillListUnavailable`, `skill`, `league`, `rankingKind`.
6. Tests: `community.overview.ui`, `community-surface`, new `community.ranking.ui.test.tsx`. E2E: "open the ranking and see my place" in `community-overview.spec.ts`, with one `ranking-light` smoke and a refreshed `overview-light`.

### 5. PAF-334 Leagues tab

1. Route loader: `listLeagues`, `listMyLeagueCommunities` for the picker, `getMyLeaguePositions`, and for the active league its standings and viewer context. Only the league list may fail the page.
2. Rebuild `LeagueListPage.tsx` with `CommunityHead`, hero, "Up next", "Finished" and the create button at the end. Members who cannot create keep today's explanation in that place.
3. The statistics link of this page goes. It stays on the Ranking tab.
4. Loading and error keep the header when the community is known.
5. Tests: `leagues.pages`, `leagues.clubhouse`; E2E `leagues.spec.ts` selectors only.

### 6. PAF-335 create league

1. `season-length.ts`: both days count, calendar days only, so a clock change has no effect.
2. Rebuild `LeagueForm.tsx` in the order of the issue, with description after the name (F6). Update `LEAGUE_FORM_FIELD_ORDER`.
3. Announce the season length after a pause in typing. Keep values, request id and the double-tap guard.
4. `CreateLeaguePage.tsx`: `StickyActions`, and a row that opens the active league.
5. Tests: new `leagues.season-length.test.ts`; `leagues.create`, edit cases in `leagues.pages`. E2E: the existing create journey.

### 7. PAF-336 active league

1. Split `LeagueDetailPage.tsx`: `LeagueActivePage`, `LeagueUpcomingPage`, `ManageLeague`, `EndLeagueSheet`, `AboutLeague`. Commands stay in one hook, `use-league-commands.ts`.
2. The heading is the `h1`; the league name in the bar is not. Nobody has played: the `DGxOS` state.
3. "All stats" opens today's full table in its focusable scroll area. The "Provisional" mark of a player moves next to the name.
4. End sheet: outcome from `finalResult` on the live table, waiting results, first focus on "Keep it going". On success, focus goes to the new heading.
5. Tests: `leagues.pages`, `leagues.standings-ui`, `leagues.clubhouse`. E2E: `league-standings.spec.ts` keeps "end a league and see the final table" and drops the dialog measurements; one `league-light` smoke.

### 8. PAF-337 final standings

1. `LeagueFinalPage.tsx` from `finalResult`: heading, podium and table read the same version.
2. Rebuild `LeagueStandingsHistory.tsx` as a row and `VersionsSheet`. An unknown version loads the current one and says so.
3. `AuditList` in a `Disclosure` at the end, with its own retry.
4. Former member: `Notice`, no links into the community, back to `/matches/past`.
5. Tests: new `leagues.final-result.test.ts`; `leagues.standings-ui`, `leagues.pages`, `leagues.standings.functions`, `leagues.detail-route`. E2E: selectors in `league-standings.spec.ts` and `leagues-former-participant.spec.ts`.

### 9. PAF-338 cleanup

1. Commit the approved frames. Add the outlined `destructive` variant and the name mapping in Pencil and in the `design-system` skill. Replace the recoloured Deny buttons and use `Page head` in the four Matches frames.
2. Remove unused styles, components and keys. Check keys built from variables, such as `leagues.blocked.*`, by hand. Lower the lint baselines.
3. Update the approval matrix (rows, D4, data table), PRD §39.1, old frame names in `league-index.styles.ts`, and the E2E weights in `scripts/e2e-shards.mjs`.
4. Comment on PAF-325 about `RankRow`.
5. Visual check of all frames in both themes at 390, 360 and 414px, plus 320px in es and pt-BR. Then `pnpm complete-check` and the development log.

## Acceptance criteria → evidence

"Visual" is the comparison table of the `design-system` skill. "Int" is an integration test.

| AC | Step | Proven by |
| -- | -- | -- |
| **329** Nine sub-issues, every frame matches | All | This table; visual |
| 329 Ordered members, own place, load all | 2, 4 | Ranking int; ranking UI test; E2E |
| 329 Non-members read nothing | 2, 3 | Ranking and viewer-context int |
| 329 Same place everywhere | 2 | Int: list against history, Home and statistics readers |
| 329 One header that does not move | 1, 4, 5 | `community.overview.ui`, `leagues.pages`; visual |
| 329 No action or fact is lost | 5, 7, 8 | `leagues.pages` per role and status |
| 329 Live app works after the migrations | 2, 3 | `main` tests on the new schema |
| 329 Three languages, plurals, no unused keys | 4–9 | `i18n.test.ts`; key search |
| 329 320px, 44px, contrast | 1, 4–9 | Visual; component style tests |
| **330** Matches Pencil in both themes | 1 | Visual |
| 330 No own copy, no calculated place or level | 1 | Component tests; review |
| 330 Percentages correct at every width | 1 | `ui.rank-hero`, `leagues.season-hero` |
| 330 Same facts for assistive technology | 1 | Role and text tests of the three cards |
| 330 Real table with full names | 1 | `leagues.standings-table` |
| 330 Clear without colour | 1 | Text tests for movement, place, qualification |
| 330 272 to 640px, 200% text, long text | 1 | Visual |
| 330 44px and focus ring | 1 | Style tests; visual |
| 330 No nested controls | 1 | `ui.tab-page-head`, `ui.rank-row` |
| **331** Every ranked member once, in order | 2 | Ranking int with several pages |
| 331 Shared places across pages | 2 | Ranking int |
| 331 Level equals the profile | 2 | Int: level change without a new place; admin adjustment |
| 331 Own place the same everywhere | 2 | As for 329 |
| 331 `self`, `ahead`, `behind` | 2 | Int: first, last, alone, other page, no level |
| 331 No data for outsiders, same error | 2 | Ranking int, five roles and an unknown id |
| 331 No erased account by name | 2 | Ranking int; `account-erasure` int |
| 331 One member without a level hides nobody | 2 | `statistics.player.ranks` int; `home.model` |
| 331 Live app keeps working | 2 | As for 329 |
| 331, 332 Types are current | 3 | `pnpm db:types:check` |
| **332** Three existing answers unchanged | 3 | `leagues.standings.functions`, `leagues.functions`, unedited |
| 332 Latest place, nothing for others | 3 | Viewer-context int with a corrected version |
| 332 Next match: this league, future, readable | 3 | Int: cancelled, reserve, past, private |
| 332 `awaiting_results` only for managers | 3 | Viewer-context int by role |
| 332 Each sentence, never a false "you lead" | 3 | `leagues.headline`, every tie rule |
| 332 Home unchanged | 3 | `home.ui` unedited; `home.server` |
| 332 Session, membership, grants | 3 | `leagues.schema` and viewer-context int |
| **333** Five frames match | 4 | Visual |
| 333 Load everyone, nobody twice | 4 | Ranking UI test |
| 333 Own row says "(you)" | 4 | Ranking UI test; E2E |
| 333 Hero, list, Home, profile agree | 2, 4 | 331 int; UI test with one source |
| 333 One row of tabs, steady header | 4 | `community.overview.ui`; visual |
| 333 Admins reach settings | 4 | `community.overview.ui` |
| 333 `?by=` known and unknown | 4 | `community-surface` |
| 333 Movement announced as places | 1, 4 | `ui.rank-row` |
| 333 Keyboard | 4 | Ranking UI test; manual |
| 333 No hydration warning | 4 | E2E browser error gate; render test in three languages |
| **334** Two frames match | 5 | Visual |
| 334 Steady header, Back works | 5 | `leagues.pages`; manual |
| 334 Active league once | 5 | `leagues.pages` with a second page |
| 334 Every league reachable | 5 | `leagues.pages` |
| 334 Blocked league says why | 5 | `leagues.pages`, both reasons |
| 334 No create button for others | 5 | `leagues.pages`, all states |
| 334 No stored place, no place | 3, 5 | Viewer-context int; `leagues.pages` |
| 334 "Show more" as before | 5 | Existing paging tests, kept |
| **335** Two frames match | 6 | Visual |
| 335 Season length | 6 | `leagues.season-length` |
| 335 "When I end it" sends no end date | 6 | `leagues.create` |
| 335 Focus on the first wrong field | 6 | `leagues.create` |
| 335 No value lost, one league per double tap | 6 | `leagues.create` |
| 335 Button covers nothing | 6 | Visual at 390 × 560 |
| 335 Edit works, locked dates | 6, 7 | `leagues.pages` |
| 335 Lands on the new league | 6 | E2E create journey |
| **336** Three frames match | 7 | Visual |
| 336 Heading always true | 3, 7 | `leagues.headline`; `leagues.standings-ui` |
| 336 Facts and actions kept | 7 | `leagues.pages` by role |
| 336 Fixed end date never offers "End" | 7 | `leagues.pages` |
| 336 Sheet stays while running, ends once | 7 | `leagues.pages` |
| 336 Full statistics on phone and keyboard | 7 | `leagues.standings-ui`; manual |
| 336 Shared places and records read out | 1, 7 | `leagues.standings-table` |
| 336 Exactly one `h1` | 7, 8 | `leagues.pages`, every state |
| **337** Three frames match | 8 | Visual |
| 337 Heading, podium, table: same version | 8 | `leagues.standings-ui` |
| 337 Below the minimum is never the winner | 8 | `leagues.final-result` |
| 337 Shared places | 1, 8 | `leagues.podium`, `leagues.final-result` |
| 337 A text for every cause | 8 | Loop over causes and languages |
| 337 Correction row only with several versions | 8 | `leagues.standings-ui` |
| 337 Older version marked, one way back | 8 | `leagues.standings-ui` |
| 337 Audit for managers only | 8 | `leagues.pages`; existing permissions int |
| 337 Former member sees nothing from inside | 8 | `leagues.pages`; E2E former participant |
| **338** Every function has a frame | 0, 9 | F1–F9 approved; visual |
| 338 One header component | 1, 4, 9 | Import search |
| 338 Nothing unused is left | 9 | Lint, type check, key search |
| 338 No deleted frame is named | 9 | `rg` for the three ids in living files |
| 338 No recoloured button | 9 | Pencil audit |
| 338 Matrix and PRD are true | 9 | Review |
| 338 Gate passes, same thresholds | 9 | `pnpm complete-check` |

## Risks

- **Places change for everybody at once**, and best rank and activity on Home can change with them. Say so in the release note.
- **The rebuild blocks result confirmations.** Measured first, with the 5 second rule above.
- **Names and levels become visible to members.** Access tests for each role; no exact reliability in the answer.
- **A false promise or a wrong winner.** One pure function for each, tested with every tie rule.
- **Ending a league is final.** One hook runs the command, the sheet is locked while it runs, and the existing version check stays.
- **Large change in shared league files.** 336 and 337 run one after the other.
- Rollback: the Worker can go back alone. The old order returns only with a new migration and a rebuild.

## Open questions

1. **`Q65VP` text.** It says that one match gives you a place, but onboarding already does. Proposal: "Your level isn't ready yet" with "Try again", because no player who finished onboarding should see this state.
2. **Podium when a player above the winner did not qualify.** The PRD does not say. Default: blocks count 1, 2, 3 among qualified players, and the table keeps its own places with "Didn't qualify".
3. **Production size** for the rebuild: three read-only counts, run by the user.
4. **Approval of F1–F9.**

## Observations (not in scope)

- Every confirmed result recomputes the whole rank history of each affected community inside an 8 second limit. The PAF-331 measurement will show from which size this is a problem.
- `RecordHero` and the other dark cards of PAF-319 should use `HeroCard`.
- `CommunityOverview` keeps its links to leagues and statistics of every community until PAF-346.
