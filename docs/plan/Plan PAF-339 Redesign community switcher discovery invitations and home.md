# Plan PAF-339 Redesign the community switcher, discovery, invitations and community home

Epic PAF-339, sub-issues PAF-340 to PAF-347. One branch (`feature/PAF-339-redesign-community-switcher-discovery`), one PR, one commit per sub-issue, in numeric order.

## Task analysis

- Objective: a switcher sheet on Home, Matches and Community; a page to find a community outside onboarding; one screen per invitation state; a new community home.
- Dependencies: all Done except PAF-319 (`DuelCourt`, built here) and PAF-322 (statistics filters, left out of the reuse pass). PAF-390 is not delivered, but the route `/community/$communityId/repairs` exists, so its row can be built now.
- System impact: two migrations (functions only, no table, no index expected), two new routes (`/community/find`, `/community/$communityId/join`), one trigger fix. No npm package, no new token.
- The Pencil and approval-matrix changes that PAF-339 calls uncommitted are already in `main`. The tree is clean. `Card` (`RMese`) is already inside `Reusable Components`, so that step of PAF-340 and PAF-347 is done.

## Where issue, frame and code disagree

| # | Topic | Found | Plan |
| -- | -- | -- | -- |
| C1 | `aEFil` heading | Issue: `StatusIntro`. Frame: `EmptyState` (`e05Nm`) under the page title. `StatusIntro` has an `h1`, so the page would have two | Follow the frame |
| C2 | "Your place?" on the court (`iyZrO`) | The net tag is switched off in `iyZrO` and `yhbXD`. The open place shows a dashed avatar and "You" | Follow the frame: no tag |
| C3 | `ZkM7i` has no `StatStrip`, no description and no "Your place here"; members are a pill | Issue: same parts as the member view, plus admin parts | One rule for both roles: show the strip when `active_this_week` or `upcoming_count` is above 0, otherwise a members pill. "Your place here" shows for admins too, before "Run the community" |
| C4 | `upcoming_count` "not started and not cancelled" | "All matches" opens the Available tab, which also drops matches that are full or past the registration cutoff. The AC wants both numbers equal | Count by the Available rule |
| C5 | `tcgh1`: "24 people play here" in a private community | `readMemberCount` reads public communities only | Take the count from `list_my_communities` |
| C6 | Discovery can offer a community that refuses the join | Archived communities stay in `public_community_discovery()`, and a trigger refuses the insert with `55000` | Filter `archived_at is null` in that function; treat archived as not acceptable for invitations |
| C7 | `community-invitation.styles.ts` | Already gone | Nothing to do |
| C8 | 343 links to routes that 344 and 345 create | Typed links do not compile before the route exists | 343 adds both route files as redirects (`find` → `/onboarding/community`, `join` → `/notifications`). 344 and 345 replace them |
| C9 | Sheet text "Matches, rankings and leagues follow your pick" | The tab bar drops the chosen community on Home → Matches, and on a return to Home | Q1 |
| C10 | `CommunityRow` current tile is solid green | `GlyphTile` has soft tones only | Add tone `greenSolid` from `--color-green` and `--color-on-green` |
| C11 | `CommunityCard` always renders an `h2` | In the new pages it sits under an `h2` section | Add `headingLevel`, default 2 |

## Decisions

1. **Find**: `/community/find`. Creation is the same route with `view=create`; the search text `q` is the starting name.
2. **Entry**: `/community/$communityId/join`. The notification page renders the same component in place.
3. **Sheet closes at once.** A failed switch reopens it with the error and focus on the tapped row.
4. **Gear**: removed.
5. **Parts without a frame**:
   - `CommunityInbox` **stays**. It does not duplicate Notifications: it reads `community_notifications`, which holds one-way admin messages to a person whose request waits. Nothing copies them to the `notifications` feed. It shows at the end of Overview only when it has items or failed. It also shows on the "none yet" page, because its readers are often not members of anything.
   - Recent activity stays at the end. Leagues entries go. Repairs is the fifth admin row. Discoverability moves to Me (Q2).
6. **Active this week**: distinct current members in `statistics_participant_facts` with `played_at` in the last 168 hours. Facts exist only for confirmed results and follow corrections. An interval of hours avoids daylight-saving errors.
7. **Raw token**: removed from the screen and from the server function's answer. The database function stays.
8. **Withdraw**: not offered.
9. **Inactive membership**: rule unchanged. Discovery and suggestions leave those communities out.
10. **`StatusIntro`**: exists and already uses `PageHeading`. No work.
11. **Declined or withdrawn**: the audit log can tell them apart. `audit_community_change` stores `auth.uid()` as `actor_user_id` on each membership update. `declined` = latest membership is `inactive`, `activated_at` is null, and the audit row that set `inactive` has a non-null actor other than the player. Anything else is `unavailable`.
12. **`DuelCourt`**: the frames use the PAF-319 component `hylRj` itself. Its card is the `HeroCard` shell and its court is the `CourtLineup` drawing. Build it to the PAF-319 description with optional wins and draws, and comment on PAF-319 that it is delivered.
13. **How a switch works**: preload the target route, check its data, then navigate. Until the data is there the URL and history do not change, the trigger shows the new name, and the sections keep their size but hide their content. A failure therefore leaves nothing to undo. Prove this in a test first: the preloaded data must be reused by the navigation, without a second read.
14. **"Stay in X"**: no active community is stored, and plain `/dashboard` picks the first by name. The button goes to `/dashboard?community=<id>` of the first other membership.

## Design map

Pencil is reachable and all fifteen frames exist. **New tokens: none.** New icons: `chart-no-axes-column-increasing`, `search-x`, `wrench`.

| Screen / state | Frame | Components (reuse unless marked) | New tokens |
| -- | -- | -- | -- |
| Switcher | `OdU52` | `DTXlk` `BottomSheet`, `iYTtw` `CommunityRow` (**create**), `ListCard`, `ListRow`, `Button` | none |
| Invitation and request waiting | `A8FSXv` | The same, state `waiting`, `SectionHeader` | none |
| Couldn't switch | `KjqMC` | The same, `Notice` error; the description is hidden | none |
| Home after switching | `tcgh1` | `HomeGreeting`, `NextMatchCard` none, `LevelCard` | none |
| Find | `Qstxv` | `TopBar`, `TextField`, `ChipRow` + `RadioChip`, `CommunityRow` in `ListCard`, `SectionHeader`, `CommunityCard` (**extend**) | none |
| Joined and requested | `kmr4Y` | `CommunityCard` with `StatusBadge`, `StickyActions` | none |
| No matches | `HZxAl` | `EmptyState`, `TextField.trailingAction` | none |
| Invitation | `iyZrO` | `hylRj` `DuelCourt` (**create**), `PageHeading`, `StatusBadge`, `FactList`, `StickyActions` | none |
| Waiting | `MrHkt` | `StatusIntro`, static `ListRow`s in `ListCard render={<ol />}` | none |
| You're in | `yhbXD` | `DuelCourt`, `PageHeading`, `ListRow` | none |
| Not approved / expired | `ah9u1`, `OHUaT` | `StatusIntro`, `SectionHeader`, `CommunityCard` | none |
| Home, member | `Ex7RD` | `CommunityHead`, `StatusBadge`, `StatStrip`, `MatchCard`, `ListCard`, `ListRow` | none |
| Home, admin | `ZkM7i` | The same, `EmptyState` | none |
| None yet | `aEFil` | `TabPageHead` page, `EmptyState`, `CommunityCard`, `CommunityRow` | none |
| Onboarding rows | `dSEX3` | `CommunityCard` | none |

**States without a frame.** PAF-347 already asks to draw three afterwards: removed from the community, a failed part of Overview (`LoadError`), an instant invitation. Also without one: "All communities" row on Matches, request waiting without an invitation, filter with no result, failed search, card errors, inbox and activity on Overview, and the discoverability switch on Me. Each is built from the components above and drawn in PAF-347 (Q2).

## Database rules

- Production runs migrations before the Worker deploys. New data comes only from new functions. Body-only replacements keep signature, columns and error codes. `get_my_notification_target*` is not touched.
- Start each replaced body from `pg_get_functiondef` on the test stack: other migrations patched some of them by text.
- Every new public function: `security definer`, empty `search_path`, `28000` for anonymous, `assert_actor_not_provisional()`, revoke from all, grant execute to `authenticated`. Internal functions get no grant.
- Migration names come after `20270105090000`. Update the last version in `test/release-rehearsal.scripts.test.ts`.
- After each migration: `pnpm db:reset`, `pnpm db:types`, `pnpm db:types:check`.
- **These touch the test database, one at a time per stack**: `db:reset`, `db:types[:check]`, `test`, `test:changed`, `test:integration`, `test:e2e`, `complete-check`, and visual checks that use E2E fixtures. `test:unit` and `lint` do not.

## Steps

### 1. PAF-340 Shared components

- Create `src/components/ui/CommunityRow/` (states other, current, waiting; `render` for a link; `busy`; `aria-current`). It imports the row styles of `ListRow`.
- Create `src/components/ui/DuelCourt/` on `HeroCard`, with the drawing from `court-lineup.styles.ts`. Hidden from assistive technology unless the caller gives a sentence.
- Extend `CommunityCard` (`status`, `headingLevel`, stable height), `GlyphTile` (`greenSolid`), `Icon` (three icons).
- Update `.opencode/skills/design-system/components.md`.
- Tests: new `test/ui.community-row.test.tsx`, `test/ui.duel-court.test.tsx`; update `test/ui.community-card.test.tsx` and `test/ui.glyph-tile.test.tsx`. `test/ui.status-intro.test.tsx` exists; add only missing cases (one heading, focus).

### 2. PAF-341 My communities and overview numbers

- Migration `20270106090000_my_communities.sql`:
  - internal `community_inviter_name(issued_by)`: profile name, null for a withdrawn or missing account;
  - `list_my_communities()`: one row per community, fails above 500. `invited` only when accepting would work, so private, not archived, and no open or inactive membership;
  - `get_community_overview(p_community_id)`: empty for non-members. `pending_count` uses the same rows as `search_community_members`.
- Server: type and decoder `MyCommunity` in a new `src/features/community/my-communities.ts`; reader in `memberships.server.ts`; `listMyCommunities` and `getCommunityOverview` in `community.functions.ts`.
- `HomeData` and `MatchesChrome` get `my_communities`, null on failure. This covers Home, Matches, Leagues and Community with two reads. `HomeCommunity` does not change.
- `community-surface.ts` reads the overview function. Keep the old fields until PAF-346 replaces the view that uses them, so this commit stays green.
- Tests: new `test/community.my-communities.integration.test.ts` (admin, member, pending, invited, former, outsider, anonymous; 51 requests; deleted inviter; twice in a week; corrected result; `upcoming_count` against the Available list with full, cut-off, cancelled and invite-only matches). Extend the files named in the issue. Measure with 500 members and 20 communities.

### 3. PAF-342 One status

- Migration `20270106100000_community_entry.sql`:
  - internal function with the shared accept rules and the row lock; the two existing accept functions call it. The token function still answers `PJ003` for a used invitation, and the notification function still returns the membership;
  - `accept_my_community_invitation(p_community_id)`: a used invitation with a current membership is a success;
  - `get_my_community_entry(p_community_id)`: order active, waiting, invited, declined. An open invitation with an inactive membership is not `invited`, because accepting fails with `PJ008`. `via_invitation` = a redeemed invitation with `redeemed_at >= valid_from` of the membership;
  - `get_my_notification_community(p_notification_id)`: id only, recipient only, three kinds;
  - `notify_community_membership`: no "declined" notice when the actor is the player;
  - `public_community_discovery`: without archived communities.
- `listPublicCommunities`: optional `join_policy`, and `relation` (`none` or `requested`) per row. Drop members and inactive memberships **after** the page is read, and read on until the page is full. Filtering in the query would shift the offset after a join and skip a community.
- Server functions in new `src/features/community/community-entry.functions.ts` and `community-entry.ts` (decoder).
- Tests: new `test/community.entry.integration.test.ts` for each state and role, two parallel accepts, equal answers for unknown and not allowed. Extend the files named in the issue. Existing accept tests stay unchanged.

### 4. PAF-343 Switcher sheet

- `components/ui/CommunitySwitcher`: becomes the trigger only (pill and heading look), a button with `aria-haspopup="dialog"`.
- New `src/features/community/CommunitySwitcherSheet.tsx`, `use-community-switch.ts` (Decision 13; last tap wins) and styles.
- Use them in `CommunityHead.tsx`, `HomeDashboard.tsx`, `MatchesPage.tsx`; `TabPageHead` shows the trigger with one community too. Each screen gives one function that reads its loader data as `ok`, `failed` or `notMember`.
- Keep `by=league` only when the preloaded ranking has an active league.
- Redirect routes of C8. `AppShell.tsx` per Q1.
- Tests: rewrite `test/ui.community-switcher.test.tsx`; update `ui.tab-page-head`, `home.ui`, `community.overview.ui`, `matches.list`, `leagues.*` where they find a combobox. E2E: switcher steps in `home.spec.ts`, `release-integrity.spec.ts`, `community-overview.spec.ts`.

### 5. PAF-344 Find a community

- First move, without a behaviour change and with `test/community.onboarding.test.tsx` green: `CommunityOnboarding.tsx` → `use-community-discovery.ts` (search, paging, late answers), `use-community-join.ts` (one busy card, error map), `CommunityResults.tsx`, `CreateCommunityView.tsx` (starting name, `onCreated(id)`, no step outside onboarding).
- Then `src/routes/_protected.community.find.tsx`, `FindCommunityPage.tsx` and its styles. Put the `q` check in a shared module.
- `CommunitySuggestions.tsx`: two instant communities and "See all". PAF-345 and PAF-346 use it.
- Onboarding rows follow `dSEX3`. Links in `HomeDashboard.tsx`, `CreateMatchPage.tsx` and `CommunitySurface.tsx` go to the new page.
- `app-shell.ts`: no tab bar on `find` and `join`, as in the frames.
- Tests: new `test/community.find.ui.test.tsx` and a route test that `find` wins over `$communityId`. E2E: the one new journey, in `e2e/community-onboarding.spec.ts`.

### 6. PAF-345 Invitation screens

- `CommunityEntry.tsx` with one part per state, `use-community-entry.ts` (read again on return, accept, `PJ` map), styles, and `src/routes/_protected.community.$communityId.join.tsx`.
- `NotificationDetailPage.tsx`: remove the invitation part. For the three kinds, get the community id, then render `CommunityEntry`. No id gives the expired screen. Marking as read, offline and unconfirmed notices stay.
- "Places at your level": `listMatchEvents` with `my_level` and limit 2; skipped without a level. Move the place row out of `PlacesSection` to share it.
- `InviteeSearch.tsx` and `issueInvitation`: no token; the text says that the player got a notification and the invitation lasts seven days.
- Tests: new `test/community.entry.ui.test.tsx`; update `notifications.detail`, `community.admin-ui`, `community.admin.functions`, `community.admin.integration`. E2E: update `notifications.spec.ts` and `community-admin-expansion.spec.ts`.

### 7. PAF-346 Community home

- New `CommunityOverview.tsx` (member and admin), `CommunityNone.tsx`, `CommunityPlaces.tsx`. `CommunitySurface.tsx` keeps the frame, denied and error states.
- `community-surface.ts`: two Available matches from `listMatchEvents`, place from `getCommunitySkillRanking` (the source of the Ranking tab), league from `home.ranking`, busiest month from `getCommunityStatistics`. Each fails alone. Remove the old metadata, admin context and request count.
- `AppShell.tsx`: Create passes the community on screen.
- Discoverability: a `SwitchRow` in `PlayerProfile.tsx`.
- Tests: update `community.overview.ui`, `community-surface`, `community.surface.styles`, the app-shell and Me tests; members get no admin data in the loader answer. E2E: `community-overview.spec.ts` and its screenshot, fixed clock.

| Link on Overview today | After |
| -- | -- |
| Create match | Tab bar; also in the empty state |
| Invite (private, admin) | Members row; also in the empty state |
| Join-request notice | First row, above zero; otherwise through Members and the admin navigation |
| Gear → settings | Settings row |
| Admin pages of other communities | Switch first; the sheet shows "to review" |
| Leagues of every community | Leagues tab after a switch |
| Statistics of every community | Statistics row after a switch |
| Inbox, activity | End of the page |
| Discoverability | Me |
| `/onboarding/community` | `/community/find` |

### 8. PAF-347 Cleanup and final check

- Reuse pass: Create match, Me, `auth.confirm-invite`, `ConfirmEmail`, `ProvisionalClaimVerify`. Change only where the look is the same as in Pencil; list the rest. Statistics filters belong to PAF-322.
- Remove `acceptInvitation` and its validator. Its integration tests call the database function through a test helper, so coverage stays. Remove `LeagueEntries`, `CommunityAdminEntries`, old styles and unused keys; check keys built at runtime first.
- Update the approval matrix, PRD and `components.md`. Draw the missing frames. Comment on PAF-319, PAF-333 and PAF-390 (its Community row is done).
- Visual check of all frames, then `pnpm complete-check`.

## Parallel work

| Together | Why |
| -- | -- |
| 340 with 341 | No shared file. 340 needs no database |
| 341 then 342 | Both change `database.types.ts`, `community.functions.ts` and the rehearsal test; 342 uses the inviter function |
| 343 to 347 one after the other | They share the three locale files, `CommunitySurface.tsx`, `HomeDashboard.tsx`, `AppShell.tsx` and `routeTree.gen.ts` |

Inside 344, 345 and 346, one agent can write the database-free UI tests while another builds the page.

## Acceptance criteria → evidence

Numbers follow the order in each issue. "Visual" = visual check at 390px in light and dark.

| AC | Step | Proven by |
| -- | -- | -- |
| P1 all delivered, frames match | 1–8 | Visual table in the PR |
| P2 switch, find, join, request, start from each screen | 4, 5 | `ui.community-switcher`, `community.find.ui`, E2E journey |
| P3 invitation and request without the notification | 4, 6 | Sheet tests, `community.entry.ui` |
| P4 own screen per state, no name when unusable | 3, 6 | `community.entry.integration`, `community.entry.ui` |
| P5 private stays private | 2, 3 | Both new integration files, `column-isolation` |
| P6 no "unavailable" number | 6, 7 | `community.overview.ui`, unused keys removed |
| P7 nothing lost | 7 | Link table above, overview tests |
| P8 live app works after migrations | 2, 3 | Existing accept, target and discovery integration tests unchanged |
| P9 copy in three languages | 4–8 | `i18n.test.ts`, key cleanup |
| P10 320px, 44px, contrast | 1–8 | Visual check at 320px in es and pt-BR, `release-accessibility.spec.ts` |
| 340.1 frames · 340.5 old uses unchanged | 1 | Visual; `ui.community-card` |
| 340.2 button and link, one stop · 340.3 current announced | 1 | `ui.community-row` |
| 340.4 one heading, focus | 1 | `ui.status-intro` |
| 340.6 no copy or literals | 1 | `pnpm lint` |
| 340.7 targets, contrast · 340.8 272–640px | 1 | Visual, long-text samples |
| 341.1 own rows only · 341.2 pending private name · 341.3 dead invitations left out | 2 | `community.my-communities.integration` |
| 341.4 exact count · 341.5 nothing for non-members · 341.6 deleted inviter | 2 | The same file |
| 341.7 upcoming equals the list | 2 | Parity test against `list_match_events` |
| 341.8 live app | 2 | `home.reads.integration`, existing suites |
| 342.1 states · 342.2 equal answers · 342.3 waiting · 342.4 left is not declined | 3 | `community.entry.integration` |
| 342.5 no notice on withdrawal | 3 | `notifications.producers.integration` |
| 342.6 one membership · 342.7 old accepts same | 3 | Parallel accept test; `community.integration`, `notifications.targets.integration` |
| 342.8 no failing offer | 3 | `community.discovery.functions`, `community.integration` |
| 342.9 live app | 3 | Existing suites unchanged |
| 343.1 frames · 343.2 one component | 4 | Visual; imports in the three screens |
| 343.3 no mixed data · 343.5 failure | 4 | `home.ui`, `matches.list`, `community.overview.ui` with late and failed answers |
| 343.4 Back and reload | 4 | `home.spec.ts` |
| 343.6 to review · 343.7 links do not switch · 343.8 keyboard, focus, announcement | 4 | `ui.community-switcher`; count parity in step 2 |
| 343.9 no hydration warning | 4 | E2E browser error gate |
| 344.1 frames · 344.2 no stepper · 344.3 onboarding as before | 5 | Visual; `community.find.ui`; `community.onboarding` |
| 344.4 in place · 344.5 no switch by joining · 344.6 no failing action · 344.9 name carried | 5 | `community.find.ui` |
| 344.7 search, filter, paging · 344.8 private not found | 5 | `community.discovery.functions`, `community.integration` |
| 345.1 frames · 345.2 same screen from three places | 6 | Visual; `community.entry.ui`, `notifications.detail` |
| 345.3 reopened notice · 345.4 same expired screen · 345.5 left is not declined | 6 | `notifications.detail`; `community.entry.integration` |
| 345.6 "Not now" · 345.8 no gap · 345.9 one `h1`, focus | 6 | `community.entry.ui` |
| 345.7 accept twice | 3, 6 | Parallel accept test |
| 345.10 no token | 6 | `community.admin-ui`, `community.admin.functions` |
| 346.1 frames · 346.2 no "unavailable" · 346.4 links kept | 7 | Visual; `community.overview.ui` |
| 346.3 private facts for members | 2, 7 | `community.my-communities.integration` |
| 346.5 no admin trace | 7 | `community-surface` (loader answer), `community.overview.ui` |
| 346.6 same places | 7 | `community-surface`, `community.ranking.integration` |
| 346.7 upcoming equals "All matches" | 2, 7 | Parity test; link test |
| 346.8 empty page · 346.10 one `h1`, regions | 7 | `community.overview.ui` |
| 346.9 header in place | 7 | `community-overview.spec.ts` |
| 347.1 nothing unused · 347.2 same keys | 8 | Search for each key, `i18n.test.ts` |
| 347.3 no own copies · 347.4 matrix · 347.5 differences listed | 8 | Reuse list, matrix, visual table |
| 347.6 gate | 8 | `pnpm complete-check` |

**E2E policy**: happy paths only. One new journey: find, join, open, switch back. Everything else updates an existing spec. States, errors, roles and races stay in unit and integration tests. No width, locale or theme grids.

## Risks

- **Private data leaks through the new functions.** Each row is tied to `auth.uid()`; each role has an access test; unknown and not allowed give the same answer.
- **Accept rules change in three places.** One internal function, and the old tests are not edited in that commit.
- **`upcoming_count` repeats the Available rule.** The parity test fails when one changes without the other.
- **Preloaded data is not reused by the navigation.** The first test of step 4 covers it, before the three screens change.
- **Overview does more reads.** They run in parallel and fail alone. Compare load time before and after; drop the busiest-month note first if needed.
- **Rollback**: redeploying the earlier Worker is enough. The database changes work with both versions.

## Observations (not in scope)

- `JO4DC` offers three choices for who can join; the code has two. Community admin issues cover it.
- A player whose request waits sees an admin's message only in the community inbox, not on the waiting screen.
- `rR2kM` (Create match without a community) is not built. Only its link changes here.

## Resolved questions (user, 2027-01-02)

- **Q1**: the tab bar keeps the chosen community between Home, Matches and Community (step 4).
- **Q2**: states without a frame are built from existing components and drawn in PAF-347. Discoverability is a `SwitchRow` under the links on Me.
- **Q3 (C3)**: admins get the same parts as members, "Your place here" and the stat strip included. Approved difference from `ZkM7i`.
