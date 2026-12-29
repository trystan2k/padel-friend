# Plan PAF-410: Follow up on the Matches redesign: large text, flaky tests, reserve wording and small fixes

One branch (`feature/PAF-410-matches-follow-ups`), one PR, seven commits. Checked on 2026-12-28 against `4e84423d` and the live Pencil file. No database command was run: database facts below come from the migrations.

## Task analysis

- Objective: say "group filling" when a group can still be completed and "reserve" only for a true queue, on every screen and notification; fix large text, the court note, the double offline message and two flaky suites.
- Dependencies: none. PAF-284 and PAF-285 are merged.
- System impact:
  - The seat rule is shared by Matches and Home. Match detail and notifications start to use it.
  - One migration, functions only. Production runs it before the Worker is deployed.
  - `TabBar` and `IconButton` are shared by every signed-in screen.
  - Pausing one more cron job affects every integration and E2E run.

### Owner decisions (final)

| # | Decision |
| --- | --- |
| D1 | A waiting player whose group can still be completed reads "Group filling" and "We'll notify you when your group is complete." "Reserve #N" stays only for a queue where no further group fits under the maximum |
| D2 | 4 players with maximum 8 show group 2 open: empty court, "4 places left" ("4 more to play" with no maximum). "Reserve open" only when no further group fits. Home may promote these matches |
| D3 | The rule applies to all screens and to in-app and push notification texts, in en, es and pt-BR. "Did not play" texts after the cutoff do not change |
| D4 | Browser checks are enough for accessibility and text scaling. The PR states that no real device or screen reader was used |

### Facts confirmed in code

**The D1 note is true.** `reconcile_match_registration_participation` (`20261021201100_match_registration_departures.sql:233`) runs when a registration is accepted. When the fourth player joins, the three waiting players change from `reserve` to `playing`. Each gets `match_registration_promoted` and `match_registration_quartet_complete`. `persist_notification` always stores the in-app notice; push also needs push and match updates turned on. If the group never fills, the player gets `match_registration_not_playing` after the cutoff.

**Flaky test 1, "blocks a tampered pending group visibly".** An empty blocked list has two possible causes in the code. The CI log does not say which one happened, so fix both:

1. **Cron takes the proposal first.** `padel-friend-match-result-auto-confirm` runs `process_due_match_event_results(25)` every minute where the job exists (`supabase/seed.sql` removes it from a freshly seeded local stack, so this cause is unlikely locally). `result-repair-scheduler-setup.ts` pauses three jobs, but not this one. If cron runs between `setResultReviewDeadlineOffset` and the test's own call, it records the failure and sets a retry one second later. The test's call then skips the proposal.
2. **Leftovers fill the batch.** The processor takes 25 rows by attempt count, then oldest deadline. Leftover proposals with an older deadline than 60 seconds go first.

Raising the limit to 100 would fix only the second cause.

**Flaky test 2, `sql-transport.ts:642`.** `pool.end()` closes the client sockets, but PostgreSQL removes the backend from `pg_stat_activity` a moment later. The helper reads the count once, straight after closing.

**Offline messages.** After a lost read, `MatchesPage` draws the stale notice (`data !== read`) and `MatchListStatus` draws "You are offline." from its own listener. The global "Live updates are delayed" message is not part of this: the refresh loop pauses while offline, and a lost read does not reject.

**Court note.** `where` and `courtNote` in `match-card.styles.ts` keep one line with an ellipsis unless the card is under 15em. Home's next-match card cuts its note the same way (`next-match-card.styles.ts:70`).

## Approach

- Solution: one helper in `match-model.ts` decides whether another group fits. The seat label, pills, Home, match detail and notifications all use it. The database only adds the raw numbers that notifications lack.
- Why this is the simplest fit: the stored participation stays `reserve`, so no enum, roster function or registration payload changes. Rejected: a new participation value or notification kind in the database. It would need a backfill and would freeze a state that changes with each registration.
- Create: `test/helpers/wait-for-baseline.ts` and one migration. Everything else changes existing files.

### The shared rule (`match-model.ts`)

```ts
/** Places in groups that can be completed: a maximum of 7 has four. */
const playableSeats = (maximum: number | null) =>
  maximum === null ? Infinity : Math.floor(maximum / 4) * 4;

/** What a player with participation `reserve` waits for. */
export function waitingFor(input: { playing: number; maximum: number | null }): 'group' | 'queue' {
  return input.playing < playableSeats(input.maximum) ? 'group' : 'queue';
}
```

`fillingGroup` gets an `accepted` input and returns null only when registration is closed or `accepted >= playableSeats(maximum)`. The line `if (reserve === 0 && playing > 0) return null` goes away.

- Newcomers use `accepted`, because players who must reconfirm hold a place without being drawn. With 4 playing, 4 to reconfirm and maximum 11, a newcomer would be ninth, so "Reserve open" is right.
- Waiting players use `playing`, because they already hold their place.

`seatSummary` keeps its order of cases. Its reserve case uses `waitingFor`. New rows of the PAF-285 test table (columns: no maximum, 4, 7, 8, 10, 11, 15):

| Registrations | Expected |
| --- | --- |
| 4 | 4 more to play · Full · Reserve open · 4 places left · 4 places left · 4 places left · 4 more to play |
| 8 | 4 more to play · Full · Full · Full · Reserve open · Reserve open · 4 places left |

Other rows stay the same. With 6 accepted, 2 of them to reconfirm, and maximum 8, the result changes from "Reserve open" to "4 more to play".

### Copy

| Use | en | es | pt-BR |
| --- | --- | --- | --- |
| Pill and short place label | Group filling | Grupo en formación | Grupo em formação |
| Note | We'll notify you when your group is complete. | Te avisaremos cuando tu grupo esté completo. | Avisaremos você quando seu grupo estiver completo. |
| Sentence title (Home, reply, inbox, push) | Your group is filling | Tu grupo se está formando | Seu grupo está se formando |
| Roster section, detail row | Group {{group}} · filling | Grupo {{group}} · en formación | Grupo {{group}} · em formação |
| Organizer's answer | Request approved. {{name}}'s group is filling. | Solicitud aprobada. El grupo de {{name}} se está formando. | Pedido aprovado. O grupo de {{name}} está se formando. |

The first two English texts are the owner's words. The rest is proposed here and goes in the PR for review. Existing "reserve" keys stay for the true queue.

### Inventory of "reserve" wording

**Changes with the rule**

| Surface | Today | Data for the rule |
| --- | --- | --- |
| Match card pill, note, seat label (`match-card-model.ts`, `MatchCard.tsx`) | "Reserve #2", "…if a place opens", "Reserve open" | In the list row |
| Reply message in My matches (`MyMatches.tsx:124`) | "You're on the reserve list, place 2" | In the refreshed row. Without a row, say "Invitation accepted" |
| Home next match (`NextMatchCard.tsx:73`) | "You're on the reserve list, place 2" | `HomeNextMatch` has the counts and maximum |
| Home attention row (`home-model.ts:279`) | "You're on the reserve list" | In the row; add both fields to `ActionRow` |
| Home places (`openPlacesOf`, `HomeSections.tsx:195`) | "N places left" always | In the row |
| Detail, place panel (`MatchRegistrationPanel.tsx:321-339`) | "Joined · Reserve #2", "Creator · Reserve #1", "Reserve #2. Your accepted order…" | In the event |
| Detail, roster (`MatchRosterCard.tsx`) | "Reserve queue", "Reserve #1", "#1", hidden "Reserve", order note | Not in the component: pass `waiting` from the event |
| Detail, reserve row and count line (`MatchDetailPage.tsx:200, 282`) | "Reserve queue", "1 reserve" | In the event |
| Inbox row and notification detail (`notification-row-text.ts`, `NotificationDetailPage.tsx`) | "You joined the reserve list", "Reserve #2", "You're #2 in the reserve queue", "You're Reserve · #2" | **Missing:** the context has no maximum |
| Push title for `match_registration_reserve` | "You're on the reserve list" | **Missing:** `prepare_notification_push` returns only the kind |
| Organizer's answer (`use-answer-place-request.ts:55`) | "{{name}} is on the reserve list" | The item's context, once it has the maximum |
| Organizer's queue help (`matchRegistration.queue.fifoCopy`) | "…they join the Playing / Reserve queue" | None needed. Neutral text: "When you approve a guest, they take the next place in order." |

**Past tense, historical:** `registrationReservePromotedBody` and `registrationReservePastBody` say the player "was in the reserve queue", which may be false. The context has only today's numbers. Use neutral text for both: "You joined {{event}} and waited for a place; you are now in Group {{group}}." and "You joined {{event}}. Your current place is shown on the match."

**After the cutoff, unchanged:** the `reserve_not_playing` pill and roster texts, `registrationReserveNotPlayingBody`, `place.closedCopy`, `closed.*`, `statistics.history.*`, `rating.changes.description`, `ResultRow`.

**Not about the queue, unchanged:** "no place was reserved" and court booking texts.

### Getting the missing data

One migration, `20261229090000_notification_group_filling.sql`:

- `get_my_match_notification_contexts`: start from the body in `20261227090000`, drop and create it with a last column `maximum_registrations integer`, and repeat its grants.
- `prepare_notification_push`: start from the body in `20261227110000`. For `match_registration_reserve` only, add `playing_count` and `maximum_registrations`. The dispatcher calls `waitingFor` and picks the title. The numbers never enter the push payload.

The rule stays in TypeScript. A context without the field (`undefined`) keeps today's wording; `null` means no maximum.

`match_registration_filling` is a text key only, never a stored kind. Add it to `notifications.kinds`, `push.titles` and the presentation map (`hourglass`, neutral). `push.delivery.test.ts` requires the first two to have equal keys.

Texts use the numbers at the time of reading or sending. A notice stored as "reserve" therefore reads "Your group is filling" while that is true.

### Offline message

Keep the stale notice and hide "You are offline." while it shows. The stale notice says what is wrong with the content and offers Retry. "You are offline." still shows alone when the list is current, for example after tapping a filter offline.

`useMatchListing` already receives `latest`, so it returns `stale: latest.lost === true`, and `MatchListStatus` draws the offline line only when `offline && !stale`. No new props. "Load more" stays disabled offline.

### Large text

- **Tab bar:** items keep equal widths at normal size, but never get narrower than their label (`minWidth: 'max-content'` on the item, 44px on the tab). When the row no longer fits, it scrolls, as it already can, and the active tab is scrolled into view. The clearance under the content grows with the label by laying out one hidden label with the same tab style.
- **Badge:** minimum height instead of fixed height, `--radius-full`, and the same end anchor, so it grows over the button and not off the screen.
- Do not rely on `em` container queries for these two. Browser text scaling may enlarge text without changing `em`.

The tab bar no longer scrolls: it wraps to two rows when labels do not fit (owner decision after verification, finding F25). This replaces the scrolling described above, in Unit 2 and in the risks.

## Design map

All frames below exist. **No new token is needed.**

| Screen / state | Pencil frame | Components (Pencil → code) | New tokens |
| --- | --- | --- | --- |
| My matches, group filling | `uePpj`, card `Ov8Xh` (edit) | `vkFDr` → `MatchCard`; `a1dSRh` → `StatusBadge`; `vz3pj` → `CourtSeats` | None |
| My matches, true queue | Match card examples `P2kjhv` (add) | Same | None |
| My matches, next card with a long note | `uePpj`, card `V5gZav`; component `d1Otbz` | `MatchCard` next | None |
| Available, group 2 open | `ENn8Q` (`TVo9T` shows places left, `XEknq` shows "Reserve open") | `MatchCard` | None |
| Home, next match, waiting | `N7mMw` is the queue; add the filling example in `AHhf2` | `Ki9BG` → `NextMatchCard` | None |
| Home, places and attention rows | `UESso` / `hKncV` | `r31op3` → `ListRow` | None |
| Match detail, your place | `t1ywa`, `Za6r4` | `MatchRegistrationPanel` (current layout, text only) | None |
| Match detail, roster | `xC04T` | `MatchRosterCard` (current layout, text only) | None |
| Notifications, group filling | `qNVpA` (add a row) | `nRDvo` → `NotificationRow` | None |
| Tab bar | `g76UL` in `hLFcm` | `TabBar` | None |
| Notification badge | `dPSXe`, badge `uEZVf` | `IconButton` | None |
| Stale or offline | No own frame; drawn by `pScvz` | `Notice` | None |
| 200% text | No frame. Checked for readability, not against Pencil | – | None |

### Pencil edits

| ID | Frame | Edit |
| --- | --- | --- |
| P1 | `Ov8Xh` in `uePpj` | Pill "Reserve #3" → "Group filling"; note → "We'll notify you when your group is complete." |
| P2 | `P2kjhv` | Add "Match card · reserve queue": four seats, "Reserve open", "Reserve #2", "We'll notify you if a place opens." |
| P3 | `AHhf2` | Add a filling example of `N7mMw` with "Your group is filling" |
| P4 | `A8brzO` in `t1ywa`, `FPB5M` in `Za6r4` | "You play if someone leaves or a new group fills." → "You play if someone leaves." Add a "Your group is filling" card to each frame |
| P5 | `xC04T` | Keep the queue example. Add a "Group 3 · filling" section example beside it |
| P6 | `GCRLz` in `qNVpA` | Add a row "Your group is filling" |

`XEknq` and `s2xZ5` ("Reserve open") stay: they are correct for a match where no further group fits.

These frames show later work that is not built, so they are only listed for the owner: `qbPkf`, `JLqMT`, `SYMLa`, `cb5peff`, `cr29n0n` and the "second in reserve" action bars (`lVBeu`, `kYOms`, `KvRD4`, `y9GKN9`, `w08x4Z`, `WTX7g`). Each is right only if no further group fits.

## Steps

### Unit 1: flaky suites

1. `test/helpers/result-repair-scheduler-setup.ts`: add `padel-friend-match-result-auto-confirm` to the paused jobs. Update the comment there and in `e2e/global-setup.ts`. No E2E test waits for this job; `matches-results-review.spec.ts:357` calls the processor itself.
2. `test/matches.ranked.results.integration.test.ts:300`: set the deadline offset to −2,592,000 seconds (the helper's limit), so this proposal sorts before any leftover. Keep the default batch size.
3. New `test/helpers/wait-for-baseline.ts`: read the count every 50ms until it equals the baseline, for at most 5 seconds, then throw today's message with the last count. Use it in `assertSqlTransportBackendsReturnedToBaseline`.
4. Tests: `result-repair-scheduler-setup.test.ts` expects four jobs. New `test/wait-for-baseline.test.ts` with fake timers: equal at once, 1 then 0, and a real leak that still fails.

Commit: `test: make result scheduler and connection checks independent of timing`

### Unit 2: tab bar and badge

1. `tab-bar.styles.ts` and `TabBar.tsx` as described above. Add `--space-12` to the root scroll padding, so focused fields stay clear of a taller bar.
2. `icon-button.styles.ts`: the badge.
3. Tests: `ui.tab-bar.test.tsx` (the hidden clearance label adds no accessible name; the active tab is scrolled into view), `ui.icon-button.test.tsx` ("99+"), and `matches.large-text.styles.test.ts` for the declarations.
4. Check in the browser at 320, 360 and 390px, at 100% and 200%, in three languages. At 100% the bar must look the same as `g76UL`.

Commit: `fix: keep tab labels and the unread badge readable with large text`

### Unit 3: court note and offline message

1. `match-card.styles.ts` and `MatchCard.tsx`: the note wraps at every width, with the group after it as normal text. Remove the ellipsis and the container query of `where` and `courtNote`.
2. `next-match-card.styles.ts`: the same for Home's note.
3. `use-match-listing.ts` and `MatchListStatus.tsx`: `stale`, as above.
4. Tests: `matches.list.test.tsx`, `matches.my.ui.test.tsx` and `matches.past.ui.test.tsx`: offline with a lost read shows only the stale notice; offline with a current list shows only "You are offline."; back online shows neither. Update the court note check in `matches.large-text.styles.test.ts`.

Commit: `fix: show the whole court note and one offline message`

### Unit 4: shared rule, Matches and Home

1. Pencil P1, P2 and P3.
2. `match-model.ts`: `waitingFor`, `fillingGroup`, `seatSummary`.
3. `match-card-model.ts`: a `filling` pill (neutral, `hourglass`) in the place of `reserve`, and a `fillingNotice` note. `MatchCard.tsx` and `MyMatches.tsx` use them.
4. Home:
   - `NextMatchCard` picks the sentence with `waitingFor`.
   - `deriveActions` gives `group_filling` or `reserve_standby`, at the same priority.
   - `HomePlace.places_left` becomes `seats: { kind, count } | null` from `seatSummary`, so "4 more to play" also shows here. `readPlaces` promotes matches with a count.
5. Locales in three languages. PRD 7.6 and 15.10: a waiting player is shown as "group filling" while another group fits.
6. Tests:
   - `matches.model.test.ts`: the new table rows; `waitingFor` for no maximum and for 4, 7, 8, 10, 11 and 15; reconfirming players; seats always agree with the label.
   - `matches.list.test.tsx` and `matches.my.ui.test.tsx`: pill, note and reply for both states, and a reply without a row.
   - `home.model`, `home.server`, `home.ui`, and the expected value in `home.reads.integration`.
   - E2E: replace the reply and note assertions in `matches.spec.ts:686-690` (two players, no complete group). Refresh the Home smoke image and, if it changes, the Matches one.
7. Visual check of `uePpj`, `ENn8Q` and the Home card, light and dark.

Commit: `feat: tell waiting players when their group is still filling`

### Unit 5: match detail

1. Pencil P4 and P5.
2. `MatchRegistrationPanel`: badges "Joined · Group filling" and "Creator · Group filling", and the D1 note as the sentence.
3. `MatchRosterCard`: required prop `waiting: 'group' | 'queue'`, passed from the panel and `MatchDetailPage`. For `group`: title "Group N · filling", place "Group filling", and the level at the end of the row, as for playing members. The FIFO note shows only for a queue.
4. `MatchDetailPage`:
   - Reserve row: while a group can fill, "Group N · filling" with "2 more to play" and the count as "2/4". For a queue, as today.
   - Count line: leave out the reserve part when it is zero, and say "1 waiting" while a group can fill.
5. `matchRegistration.queue.fifoCopy`: the neutral text.
6. Tests: `matches.registration.panel`, `matches.roster.card`, `matches.detail`, `matches.detail.clubhouse` and `matches.registration.queue`, each for both states where it applies. After the cutoff the texts stay the same. E2E: update the existing assertions in `matches-registration.spec.ts` (lines 666, 712, 816-824, 884, 978) and `realtime-convergence.spec.ts:58, 78`. Each follows the maximum of its own fixture. No new E2E test.
7. Visual check of the changed parts, light and dark.

Commit: `feat: show a filling group on match detail`

### Unit 6: notifications and push

1. Pencil P6.
2. The migration above; regenerate `database.types.ts`.
3. `notification-target.ts`: optional `maximum_registrations`. `notification-row-text.ts`, `notification-presentation.ts` and `NotificationDetailPage.tsx`: title, icon, place label and body for a filling group, also for `match_registration_approved`.
4. `use-answer-place-request.ts`: use the item's context. The approved player is waiting, so `playing_count` has not changed with this approval.
5. `push-dispatch.server.ts`: decode the two numbers, defaulting to today's title when they are absent. Unit tests check that the payload has no numbers.
6. Tests:
   - Unit: `notifications.inbox-loader`, `notifications.detail`, `notifications.center`, `push.delivery`, `push.dispatch`.
   - Integration: `matches.registration.notifications` (maximum in the context; the three waiting players get both completion notices, which proves the D1 note), `push.outbox` (numbers only for the reserve kind), `matches.management.notifications` (the function definition and grants).
   - E2E: `notifications.spec.ts:337`, following its fixture.
7. Visual check of the inbox row, light and dark.

Commit: `feat: use the filling group wording in notifications`

### Unit 7: accessibility and text-scaling pass

Browser only, on Available, My matches and Past, with data for each card state. It needs a session on test stack A, so ask for clearance first.

1. Accessibility tree: one `h1`, heading order, landmarks, names of tabs, chips, cards, pills and actions, and the live regions for loading, stale and answers.
2. Keyboard: order, visible focus, nothing hidden under the tab bar, focus after an answer and after "Clear filters".
3. 200% text at 320, 360 and 390px in three languages. Use mobile emulation with `-webkit-text-size-adjust: 200%` and measure one label to prove that it took effect. If it did not, double the `--font-size-*` tokens and say so. Also check 200% page zoom.
4. Offline: drop the connection on each tab and count the messages.
5. Fix each finding or record it in `docs/plan/PAF-410-findings.md`. A fix gets a unit test where one can prove it.
6. Development log, then `pnpm complete-check`.

Commit: `fix: address accessibility findings on matches` (documents only if there is nothing to fix)

### Order

Units 1, 2 and 3 are independent. Then 4 → 5 → 6, because 5 and 6 use the rule from 4. Unit 7 is last. Units 4 to 6 edit the same locale files, so do them one after the other.

## Acceptance criteria → evidence

| AC | Implemented in step | Proven by |
| --- | --- | --- |
| Tab labels and badge readable at 200% text | 2.1, 2.2 | `ui.tab-bar`, `ui.icon-button`, `matches.large-text.styles`; screenshots from 2.4 and 7.3 |
| Labels at 320px in es and pt-BR | 2.1 | Screenshots from 2.4 |
| Ranked results test independent of leftovers and timing | 1.1, 1.2 | `result-repair-scheduler-setup` unit test; full integration run |
| Connection check independent of timing | 1.3 | `wait-for-baseline` unit test; full integration run |
| Reserve wording decided and applied in three languages | 4–6 | Owner decisions above; `i18n.test.ts`; the suites of Units 4 to 6 |
| D1: "Reserve #N" only in a true queue | 4.2, 5.2–5.4, 6.3–6.5 | `matches.model`, `matches.list`, `matches.registration.panel`, `matches.roster.card`, `notifications.detail`, `push.dispatch` |
| D1: the promised notification is sent | None needed | `matches.registration.notifications` integration |
| D2: next group shown as open | 4.2 | `matches.model` table |
| D2: Home promotes these matches | 4.4 | `home.model`, `home.server` |
| After-cutoff texts unchanged | – | Existing tests in `statistics.history.ui`, `matches.registration.panel` and `notifications.detail` |
| Court note readable in full at 360 and 390px | 3.1, 3.2 | `matches.large-text.styles`; screenshots with a long note |
| Only one offline message at a time | 3.3 | `matches.list`, `matches.my.ui`, `matches.past.ui`; 7.4 |
| Screen reader and text-scaling pass (D4) | 7 | Findings ledger; PR states no real device or screen reader was used |
| Screens match their frames in light and dark | 4.7, 5.7, 6.7 | Visual check table in the PR |
| Gate | 7.6 | `pnpm complete-check` on the final commit |

## Risks

- **Old and new code during deployment.** The old Worker ignores the new column and fields, and the new Worker keeps today's wording when they are missing. Rollback: a new migration with the previous function bodies.
- **A rebuilt function loses a grant or check.** Start from the bodies named above and compare grants before and after.
- **The organizer's answer uses numbers read with the list.** If another place was taken in the meantime, the message can name the wrong state until the list refreshes. The match page is always right.
- **At 200% text the tab bar can scroll sideways on narrow phones.** The alternative is overlapping labels. The active tab is always in view, and a cut label shows that there is more.
- **Pausing the cron job changes shared test state.** The setup restores the exact previous setting, as it does for the other three jobs.

## Owner answers (2026-12-28)

| ID | Question | Answer |
| --- | --- | --- |
| Q1 | When a group fills, its waiting players get the push "A place opened for you". That is right for a queue, but not for a filled group. Change it? | Yes. Use the in-app title "You moved up to playing" for both cases, also in the preview on the push setup page and in frame `nRn4M`. Part of Unit 6 |
| Q2 | Are Pencil edits P1 to P6 approved, including the added states? | Approved, all |

The D1 note needs no question: the notification exists.

## Observations (not in scope)

- Five integration files remove and recreate the auto-confirm job themselves. After Unit 1 that code no longer runs and could be deleted.
- Some keys under `matchRegistration.request` (`approvedReserveCopy`, `joinedReserveCopy`, `createdReserveCopy`) have no use in `src/`.
- `GCRLz` shows a "Queue position changed" notification that does not exist in code.
