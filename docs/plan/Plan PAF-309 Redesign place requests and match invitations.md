# Plan PAF-309 Redesign place requests and match invitations around what a yes does

Epic PAF-309, sub-issues PAF-310 to PAF-317. One branch (`feature/PAF-309-place-requests-invitations`), one PR, one commit per sub-issue.

## Task analysis

- Objective: give the organizer a page at `/matches/$eventId/requests` that says what each yes does and keeps the answers. Rebuild the waiting and invited states on Match detail. Remove the old request panel.
- Dependencies: PAF-273, 278, 280, 285, 286, 289, 292, 294, 295, 296, 297 and 301 are Done, so nothing blocks. PAF-358 (Manage sheet) is not built and is not needed.
- System impact: one migration (two readers extended, one condition extracted from `decide_match_registration`), one new route, Match detail, the request links in notifications, and the inbox error texts. No new dependency. No new design token.

### What already exists (reuse it)

| Need | In code | Use |
| -- | -- | -- |
| Decline sheet `wB4gm` | `DeclineRequestSheet.tsx`: busy, error, `canDecline`, `returnFocus`, `fallbackFocus` | As is, for both page and inbox |
| Inbox answers | `use-answer-place-request.ts` | Keep. Share the outcome rule and the error texts |
| Group, place and average rules | `fillingGroup`, `waitingFor` (`match-model.ts`); `forecastPlace`, `rosterGroups`, `heroGroup`, `averageLevel`, `signUpClosed` (`match-detail-model.ts`) | The new rules call these |
| Request states | `placeStatus`, `MatchPlaceStatus.tsx`, `PlaceCard.tsx` | Extend |
| Invitation answers | `use-invitation-response.ts`, already shared by Match detail and My matches | Already meets that AC. Extend, don't replace |
| `inviter_name` rule | `list_match_events` (`20261228090000`): left join to `player_profiles`, name or null | Same rule |
| Players page | `/matches/$eventId/players`, without a loader: it reads the parent's data | Same pattern for the new page |
| UI | `Avatar`, `StatusBadge`, `BottomSheet`, `PageHeading`, `EmptyState`, `LoadError`, `Notice`, `FactList`, `StatStrip`, `ListRow`, `StickyActions`, `CourtLineup` (the claim place takes any label) | As is |
| Missing | `RequestCard`; a `MatchHero` variant without an `h1` and start time; icons `clock-alert` and `mail-x` | PAF-310 |

### Where the issue text is out of date

| Issue says | Fact | Plan |
| -- | -- | -- |
| `eligible`: a member needs a membership, anyone else a public community | The live `decide_match_registration` also refuses a **league match** when the requester is not an active member | The shared condition has all three branches |
| A level range can have one limit | Constraint `match_event_level_range` needs both limits or none | No one-sided text |
| Expired pill is neutral | `bpomw` draws it amber | Warning tone |
| Declined invitation has no pill | `c37x0cg` has "Declined" (`x`, neutral) | Follow the frame |
| `Za6r4` has five cards | It has six | Check six |
| `c5xzgnc` says "Join requests" | It already says "Place requests", and it is the unbuilt Manage sheet. Match detail has **no frame** for the entry row | New frame P8 |
| No helper for first names | `shortNames` (`match-pairs.ts`) exists, and the delivered decline sheet already cuts to the first name | Q2 |
| The notification link is decided in `notification-target.ts` | Match links are hardcoded in `NotificationInboxRow.tsx` and `NotificationDetailPage.tsx`. Push opens `/notifications/<id>` | Add one helper there. Push needs no change |
| The fit line says "Takes one of 2 places" | All open cards for a place show "With Mariana, the group averages 3.73" | Q1 |

## Decisions

**1. Place or reserve.** Use `fillingGroup`. A yes fills a group when one can still be completed, otherwise it means the reserve queue. Without pending reconfirmations this equals the PAF-312 table. With them it is stricter, because those players hold their places: it can say "reserve" where the server seats the player, never the opposite. The DB allows a maximum of 1 to 3, where nobody can play: use the existing `noGroup` sentence, never "The group is full".

**2. `qbPkf`.** Show it only when no further group fits. Otherwise the card says that the player starts the next group, with "Approve".

**3. Limit reached.** Requests stay visible, Decline only, with a notice. The live SQL allows a reject at the limit: capacity is checked only on approve. Frame P1.

**4. Decline in the inbox.** Already shares the sheet. What is left is one set of error texts (PAF-314).

**5. Missing frames.** See the list below. They need approval before the screens that use them.

**6. Who invited.** Add `inviter_name` to `get_my_match_invitation`, never the id. The current parser ignores unknown fields, so the database can go first.

**PAF-315, loader or count.** Keep the queue read in the parent loader. The organizer's reads already run there, the new page needs the same data, and a separate count would be a second source. The child route has no loader, so nothing loads twice. `MatchDetailPage` receives `{ open, answered }` instead of the queue.

**PAF-316, a second match while waiting.** Allowed. `submit_match_registration_locked` checks rows of the same match only, and no trigger or constraint on registrations compares matches. "Find another match" is safe.

**PAF-317, decline in an invite-only match.** It is final: the server needs an invitation that is `pending` or `accepted`. Say so in the helper next to the buttons, without a second sheet. `registrationChoice` already returns `invited` there, so no Join is offered.

**Back.** The top bar goes to the match. Browser and system back return to the notification. This satisfies both PAF-313 and PAF-315.

## Database findings (live definitions)

Read with `pg_get_functiondef` from test stack B (`supabase_db_padel-friend-test-b`, port 55522), at migration `20270102090000`, with read-only transactions. Nothing was reset. To repeat:

`docker exec -i supabase_db_padel-friend-test-b psql -U postgres -At -c "set default_transaction_read_only=on" -c "select pg_get_functiondef('public.list_match_event_registration_requests(uuid)'::regprocedure)"`

- **`approved_at` is confirmed.** Only the approve branch of `decide_match_registration` sets it. Submitting always leaves it null. The backfill copied it from the registration, and registrations older than that column have null, which is right because they were direct joins. On the stack, all 5 approved attempts have another person as actor, and no self-accepted attempt has it.
- **Latest attempt** is `match_event_registrations.current_attempt_id`, one row per player and match. No search by date is needed.
- **`a.ended_at is null` covers most exclusions.** Leaving, removal, a missed reconfirmation, a cancelled match and account deletion all set `ended_at`. Expiry at the cutoff does not.

Row filter for `answered`:

```sql
r.current_attempt_id = a.id and a.ended_at is null
and (a.outcome in ('rejected','expired') or (a.outcome = 'accepted' and a.approved_at is not null))
and r.user_id <> v_event.created_by   -- the match may have moved to a player who was approved
```

- Group and reserve place come from `match_registration_roster` and `match_registration_counts`, with the expressions of `list_match_event_registrations`. An approved player who must reconfirm has null `participation`: show "Approved" with a note that they must confirm.
- In a group still filling the server returns `participation = 'reserve'` and a `reserve_position`. The client must check `waitingFor` before it shows a reserve number.
- **Parser trap:** `participant_ref` returns `former-…` for a deleted account, and `parseRequest` needs a UUID, so one such row would make the whole queue unavailable. Answered rows must accept opaque text. Use `attempt_id` as the React key.
- Limit 50, newest first. The unique index on `(match_event_id, user_id)` serves the read, so no index is planned. Check with `explain` on a match with many rows.
- No table or column is added, so the privacy coverage checks need no entry. The new internal function gets no grants.

## Approach

- Solution: extend the two readers, put all effects and texts in one pure module, and draw a child page from the parent's data. Match detail stays one page: its hero, facts and sticky bar change with the state.
- Why this is the simplest fit: it copies the Players page pattern and adds one shared component.
- Create: `RequestCard/`, `place-request-rules.ts`, `PlaceRequestsPage.tsx` with styles, the route, and one migration.
- Modify: `match-registration-model.ts`, `match-invitation-model.ts`, `use-match-registration.ts`, `MatchHero`, `MatchOverview`, `MatchPlaceStatus`, `MatchRegistrationPanel`, `MatchInvitationPanel`, `MatchStatusBanner`, `MatchDetailPage`, notification links and texts, and the three locale files.

## Design map

Pencil is reachable. All 14 frames and the four `F77Yo` states exist. **No new tokens.**

| Screen / state | Frame | Components (Pencil → code) |
| -- | -- | -- |
| Request card: open, approved, declined, unavailable | `PwbYQ`, `ry8EH`, `T2V00`, `RkWo3` | `F77Yo` → **create** `RequestCard`, from `Avatar` lg, `StatusBadge`, `Icon`, `Button` md |
| Queue | `CLn9x` | `G7mZoE` `TopBar`, `kiJQa` `PageHeading`, `o6etVb` `MatchHero` (**extend**), `J0aEXm` `SectionHeader` "Oldest first", `RequestCard` |
| One approved | `e5UXQ` | Same |
| Decline | `wB4gm` | `DTXlk` `BottomSheet` through `DeclineRequestSheet` |
| Full, reserve next | `qbPkf` | As `CLn9x`; fit icon `list-ordered` |
| All answered | `Z6Kzho` | As `CLn9x`, "Your answers", `tsb3z` `StickyActions` |
| Request changed | `lscRN` | As `CLn9x`; the page text carries the message |
| Registration closed | `bpomw` | As `CLn9x`, "Requests", `StickyActions` with helper |
| Couldn't load | `L7OZtx` | `koEMK` `LoadError`, `headingLevel={1}`, own title and body |
| Request sent | `dq6Hz` | `MatchHero`, `OJlhR` `StatStrip`, `sq1zf` `FactList`, `h4lZoj` `VenueCard`, `StickyActions` |
| Request states | `Za6r4` (new card `IbxTX`) | `EzZsJ` `PlaceCard`; new icon `clock-alert` |
| Invited | `Fyhbv` | As `dq6Hz`; pill tone `highlight`, icon `mail` |
| Accepted | `c27ucrt` | As `dq6Hz`, plus `PlaceCard` "Change of plans?" |
| Declined | `c37x0cg` | As `dq6Hz`; new icon `mail-x` |
| Invitation expired | `c4aviyi` | As `dq6Hz`; pill `lock` |

### Frames to add to Pencil (need approval)

| ID | State | Proposed composition |
| -- | -- | -- |
| P1 | Limit reached | `CLn9x` with title "The match is full", a neutral `Notice`, and open cards with Decline only, full width. The fit line says why Approve is missing |
| P2 | Offline | `CLn9x` with a warning `Notice` under the heading. Cards readable, buttons disabled |
| P3 | Saving | `PwbYQ`: both buttons disabled, the pressed one shows progress. Same size |
| P4 | Flags: below range, no level, provisional | `PwbYQ`: `StatusBadge` warning "Below your 3.0–4.0" and "No level yet", existing `ProvisionalBadge`. One card with two flags. No level: a text in place of the number |
| P5 | Ineligible, with Decline | `RkWo3` with a small secondary "Decline" under the text, 44px |
| P6 | Never had a request | `EmptyState`, icon `user-check`, in place of heading and list |
| P7 | Loading | Three skeleton cards in the shape of `PwbYQ`, with a text status |
| P8 | Entry row on Match detail | `ListCard` with one `ListRow`, icon `user-check`: "3 place requests". Below the hero while requests are open. Lower, with "All answered", when none are |
| P9 | Request sent, group full | `dq6Hz` with a full court and "A yes means the reserve queue" |
| P10 | Invitation variants | `Fyhbv` for a full match (Decline only) and for an invite-only match (helper says a decline is final). `c27ucrt` for a group still filling |

Corrections to existing frames, also for approval: the sample in `T2V00` says "They get a notification", while the rule is "They have been told"; `Fyhbv` and `c27ucrt` need a change if Q3 is accepted.

## Units

| Order | Unit | DB commands | Can run beside |
| -- | -- | -- | -- |
| 0 | Pencil frames P1–P10 and answers to the questions | No | 310, 311 |
| 1 | PAF-310 card | No | 311 |
| 2 | PAF-311 database | **Yes** | 310 |
| 3 | PAF-312 rules and all new copy | **Yes**, one integration test | None |
| 4 | PAF-313 page | **Yes**, E2E at the end | 316, until its E2E run |
| 5 | PAF-316 waiting player | No; E2E is covered by 313 and the gate | 313, 314 |
| 6 | PAF-314 other states | **Yes**, cutoff integration | 316 |
| 7 | PAF-315 entry points, cleanup | **Yes**, E2E | None (`MatchDetailPage`) |
| 8 | PAF-317 invitation | **Yes**, integration and E2E | None (`MatchDetailPage`) |

- PAF-312 adds **all** new locale keys, so units 4 to 6 never edit the same JSON. If one needs another key, one session at a time edits the locale files.
- Hooks check the whole working tree: commit a parallel pair only when both are green.
- Stack A was not running when this was written, and E2E runs only there: `pnpm test:stack:up`.

## Steps

### 1. PAF-310 shared card

1. `src/components/ui/RequestCard/RequestCard.tsx` and styles. `state: 'open' | 'approved' | 'declined' | 'unavailable' | 'expired'`. All copy, flags, accessible names, heading level and heading ref are props. The compact card takes an optional `action` (P5). Same list item in every state, so the place is kept. Actions stack when labels do not fit. Transition off with reduced motion.
2. `Icon.tsx`: `clock-alert`, `mail-x`.
3. `MatchHero.tsx`: variant without the start time and `h1`, with the venue as text. Current callers stay unchanged.
4. Add the row to the `design-system` skill's `components.md`.
5. Tests: new `test/ui.request-card.test.tsx` (each state, accessible names, saving keeps focus, no level, no name, levels 0.00 and 7.00, no flags, no fit line); `MatchHero` heading test in `matches.detail.components.test.tsx`.

### 2. PAF-311 database

1. `supabase/migrations/20270103090000_match_place_requests.sql`, later than the newest (`20270102090000`):
   - `match_registration_requester_eligible(event, user, source)`: internal, stable, empty `search_path`, no grants, with the three branches.
   - Full bodies of `decide_match_registration` (only the condition replaced), `list_match_event_registration_requests` (`answered`, `eligible`) and `get_my_match_invitation` (`inviter_name`), from the live definitions. Repeat the grants.
2. `match-registration-model.ts`: `answered` (missing reads as `[]`) and `eligible` (missing reads as true). `match-invitation-model.ts`: `inviter_name` (missing reads as null).
3. `pnpm db:types`.
4. Tests: extend `matches.registration.actions`, `.fifo` and `.cutoff`, `matches.provisional.visibility`, `matches.ranked.admission` (league branch), `matches.invitations` integration, and the decoders in `matches.registration.functions.test.ts` and `matches.invitations.model.test.ts`.

### 3. PAF-312 rules and texts

1. `place-request-rules.ts`, pure: `answerEffect`, `requestsSummary` (title and text codes), `requestFlags`, `averageWith`, `answerOutcome` (from the server result and `waitingFor`). Places left is the smaller of free places in the group and free places under the maximum.
2. Move `sentAgo` from `MatchPlaceStatus.tsx` to `match-detail-format.ts`. "Now" is always the server's `as_of`.
3. All new keys in en, es and pt-BR. The title joins two plural phrases through a translated pattern. Use neutral nouns in es and pt-BR.
4. Tests: new `test/matches.place-request-rules.test.ts` (0 to 12 accepted × maximum none, 4, 6, 8, 12, plus maximum under 4 and pending reconfirmations); rendered copy for 0, 1 and many in three languages; key parity in `i18n.test.ts`; one integration test in `matches.registration.fifo` that compares each effect with the real approval.

### 4. PAF-313 page

1. Route `_protected.matches.$eventId.requests.tsx`, without a loader, and `PlaceRequestsPage.tsx`. Show the page only when the server's `is_organizer` is true; everyone else gets `MatchUnavailable`.
2. One list, sorted by `requested_at` then id, open and answered together. This keeps each card in place, also after a refresh, and matches every frame.
3. `use-match-registration.ts`: take the cutoff timer out of `useMatchRegistration` into a shared hook; `useMatchRequestQueue` uses it with `useRouteRefresh` and returns the server result.
4. Hold refreshes with `useHoldPageReread` while the sheet is open or an answer is saving.
5. After an answer: announce once, then focus the next open card's heading, or the page heading after the last. The sheet gets the same target through `fallbackFocus`.
6. Claim place: the oldest eligible request whose effect is a group place.
7. Tests: rewrite `matches.registration.queue.test.tsx` for the page; extend `.controller` and `.route`. E2E: move the two organizer approvals in `e2e/matches-registration.spec.ts` to the page; one visual smoke with a fixed clock.

### 5. PAF-316 waiting player

1. `MatchOverview` and `MatchDetailPage`: pill "Waiting", claim "You?", insight "No place is held while you wait", two `FactList` rows, sticky "Find another match". Full group: no claim, and the reserve text.
2. `MatchPlaceStatus`: `expired` becomes "No answer in time" with `clock-alert`. Keep today's text when registration is open again. A missed reconfirmation already has its own status.
3. Focus and announce the new status after sending.
4. Tests: `matches.registration.panel.test.tsx`, `matches.detail.clubhouse.test.tsx`, `matches.detail-model.test.ts`.

### 6. PAF-314 other states

1. Changed, closed, limit, offline, never requested, loading, unavailable, and failed first load. A failed background read keeps the cards and uses the existing stale notice.
2. After the cutoff a request still `pending` shows as ended, without "They have been told" until it is `expired`.
3. At the cutoff, close an open sheet and say why.
4. Add organizer texts to `match-registration-error-copy.ts`. Today's `full` text ("Your request was not created") is written for the player. Use the new ones in `use-answer-place-request.ts` and delete the duplicates in `notifications.answer`.
5. After an answer with no response, refresh before allowing another try.
6. Tests: one case for each row of both PAF-314 tables; `notifications.center.test.tsx`; an answer at the closing time in `.cutoff.integration`.

### 7. PAF-315 entry points and cleanup

1. Entry row (P8) on Match detail, for the organizer only, when a request is open or answered.
2. `notificationMatchHref(kind, eventId)` in `notification-target.ts`, used by the inbox row and the detail page.
3. Delete `MatchRequestQueue.tsx`, `RosterRow/` and its tests, `registrationActionTone`, unused `match-registration.styles.ts` entries and unused `matchRegistration.queue` keys. Fix comments, `components.md` and the approval matrix.
4. Tests: `matches.detail.clubhouse`, `player.provisional-badge`, `matches.contracts`, `ui.clubhouse-primitives.styles`, notification model and detail. E2E: enter through the row; move the organizer part of `offline-mutations.spec.ts` to the page.

### 8. PAF-317 invitation

1. `MatchInvitationPanel` becomes the facts and the bar, without the portal. States and texts as in PAF-317.
2. An accepted invitation is told only for the registration it created. The server writes one timestamp to both, so `responded_at` equals `accepted_at` (or `requested_at` while pending). Someone who left and rejoined gets the normal page.
3. Reserve, pending, approved and reconfirm use their own status, never "You're in".
4. After a decline, offer Join only when `registrationChoice` allows it. "Still free" only with a group place in `forecastPlace`.
5. Remove the invitation variants of `MatchStatusBanner`, `match-invitation.styles.ts` if unused, and unused `matches.invitations` keys.
6. Tests: `matches.invitations.panel`, `matches.detail.clubhouse`, `matches.status-banner`, `matches.my.ui`; integration for joining after a decline, open and invite-only. E2E: update the existing journey in `matches-management.spec.ts` and the region check in `matches.spec.ts`.

### Before the PR

Visual check (light and dark; 390, 360 and 414px, plus 320px for overflow), `pnpm complete-check`, dev log.

## Acceptance criteria → evidence

"Visual" is the comparison table in the `design-system` skill.

| AC | Step | Proven by |
| -- | -- | -- |
| **309** 14 frames match at 390px, light and dark | 1, 4–8 | Visual |
| 309 Answer every request and see the effect first | 3, 4 | Rules test, page test, E2E journey |
| 309 Never promise a place the server did not give | 3, 4, 8 | Prediction integration test; outcome tests |
| 309 Answers survive a refresh and show on another device | 2, 4 | `.actions` integration; page test from fresh data |
| 309 Only the organizer reads requests | 2, 4 | Access integration; route test |
| 309 Old panel, styles and texts gone | 7 | `grep`, `pnpm lint`, type check |
| 309 All text in three languages | 3 | `i18n.test.ts` |
| 309 No scroll at 320px, targets at least 44px | 1, 4–8 | Visual at 320px; card style test |
| **310** Matches four states | 1 | Visual |
| 310 No match text or hardcoded copy | 1 | Card test; lint; review |
| 310 Works at 320px with long content | 1 | Visual with long names and es/pt-BR labels |
| 310 44px buttons, name in the accessible name | 1 | Card test |
| 310 Saving keeps focus and layout | 1 | Card test; visual |
| 310 Nothing built twice, no unapproved token | 1 | Review; token inventory test |
| **311** Outcome and time for approved, declined, expired | 2 | `.actions`, `.cutoff` |
| 311 No direct joins, organizer's place, left or removed | 2 | `.actions` |
| 311 Asked again appears once, pending | 2 | `.actions` |
| 311 Group and reserve equal the roster | 2 | `.fifo`, comparing both readers |
| 311 `eligible` false exactly when Approve fails | 2 | `.actions`, `ranked.admission`: read, then approve |
| 311 Others get nothing | 2 | `.actions` with member, admin, requester, visitor |
| 311 Deleted account: no name, no real id | 2 | `provisional.visibility`; decoder test with `former-…` |
| 311 `inviter_name` for the invited player only, never an id | 2 | `invitations.integration` |
| 311 Current Match detail works on the new database | 2 | Existing tests, run before UI changes |
| **312** Effect matches the table | 3 | Rules test |
| 312 Approval gives the predicted result | 3 | `.fifo` integration |
| 312 Never "playing" for an incomplete group | 3 | Rules and copy tests |
| 312 Missing level never becomes a number | 3 | Rules test |
| 312 Natural for 0, 1 and many | 3 | Copy test; reader review |
| 312 Rules exist once | 3, 6 | Review; inbox and page import them |
| **313** Matches five frames | 4 | Visual |
| 313 Only the organizer opens it | 4 | Route test |
| 313 Every card says what a yes does, and it happens | 3, 4 | Page test; prediction integration |
| 313 Two taps to decline, one to approve | 4 | Page test |
| 313 Answers remain after a refresh | 4 | Page test |
| 313 A double tap sends one answer | 4 | Controller test |
| 313 Focus kept, one announcement | 4 | Page test; manual screen reader |
| 313 Sheet closes three ways and returns focus | 4 | Page test; `ui.bottom-sheet` |
| 313 No hydration warning | 3, 4 | Server render test with `as_of`; E2E console gate |
| 313 No scroll at 320px | 4 | Visual |
| **314** Three frames match | 6 | Visual |
| 314 Each error has its text and next step | 6 | Table-driven page test |
| 314 No request disappears without an explanation | 6 | Page test |
| 314 Nothing looks answerable after closing | 6 | Page test with fake time; cutoff integration |
| 314 Readable offline | 6 | Page test; `offline-mutations.spec.ts` |
| 314 States without a frame added and approved | 0 | Approval matrix |
| **315** One tap from each entry point | 7 | Detail, inbox and notification tests; E2E |
| 315 Count right after going back | 7 | Detail test with refreshed data |
| 315 Others see no entry | 7 | Detail test |
| 315 No answering inside Match detail | 7 | Detail test |
| 315 Nothing unused remains | 7 | `grep`, lint |
| 315 Old notifications open the page | 7 | Link test: kind and match id only |
| **316** `dq6Hz` and `Za6r4` match | 5 | Visual |
| 316 Who decides and until when, in the match's timezone | 5 | Panel test in another timezone |
| 316 Nothing says a place is held | 5 | Panel test; copy review |
| 316 Expired, declined and missed reconfirmation differ | 5 | `placeStatus` and panel tests |
| 316 No action the server refuses | 5 | Panel test per state |
| 316 Only the player sees their state | 5 | Existing visibility integration |
| **317** Four frames match | 8 | Visual |
| 317 Who invited, what the place means, until when | 8 | Panel test. The "closes" fact is the deadline: `expires_at` is the cutoff |
| 317 Every outcome has its text | 8 | Table-driven panel test |
| 317 Never "You're in" while waiting or on reserve | 8 | Same test, negative cases |
| 317 After a decline or expiry, only accepted actions | 8 | Panel test; integration, open and invite-only |
| 317 Others never see the invitation | 8 | Existing invitation privacy integration; detail test |
| 317 Same code as My matches | 8 | Both import `useInvitationResponse`; both test files |
| 317 Three languages, no gender | 3, 8 | Key parity; reader review |

## Risks

- **A privacy patch is lost** when a function is rewritten. Start from the live body, compare old and new with a diff, and test the protected id, the provisional flag and the grants.
- **`decide_match_registration` changes behaviour.** Only the condition moves. The existing action, league and cutoff tests must pass unchanged.
- **Text and server disagree.** Text after an answer uses only the server result and fresh data.
- **Both invitation and waiting work change `MatchDetailPage`.** Units 5, 7 and 8 run one after another there.
- **Rollback:** the signatures stay the same and the new fields are additive, so the old Worker runs on the new database.

## User decisions (these override anything above that differs)

1. **Fit line:** group average as in the frames when an average exists; the effect sentence when it does not, or when the player starts a new group.
2. **Names:** full name on open card titles and in button names; first name (`shortNames`, full name when two share one) in sentences.
3. **Friendly average:** show the group average on the invitation states, also for friendly matches (only when every player has a level). The delivered rule stays elsewhere. No frame sample change needed for this.
4. **Invitation layout:** follow `Fyhbv`, `c27ucrt`, `c37x0cg` and `c4aviyi` exactly, including what they leave out (venue card, details), the facts strip and Share position.
5. **Waiting card:** `dq6Hz` replaces the first pending card of `Za6r4` on Match detail.
6. **Frames:** P1–P10 and the `T2V00` text correction are approved. Add them to Pencil as full screens, to the same standard as the existing ones (tokens, shared components, all details).

## Observations (not in scope)

- Community access requests (`RgqPq`) can adopt `RequestCard` later.
- The Manage sheet (PAF-358) will need the same open count.
- `get_my_match_invitation` returns `ranked_members_only`, which the parser ignores. Match detail uses `caller_eligibility` instead.
