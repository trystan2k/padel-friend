# Plan PAF-277: Redesign Notifications with a Needs you inbox, result scoreboard and push setup

One branch (`feature/PAF-277-redesign-notifications`), one PR, six commits in order: PAF-278 → 279 → 280 → 281 → 282 → 283. Each commit has its own tests and a green fast gate.

**Parallel work:** only units 1 (278) and 2 (279) can run at the same time: their files do not overlap, and only unit 2 uses the database. Units 3 to 6 run in order. They share the three locale files, `notifications.functions.ts` and the generated types, and 281 needs 280's icon table, 283 needs 282's settings page.

## Task analysis

- Objective: put notices that need an answer first and let organizers answer requests there; show results as a scoreboard and levels as a change; save settings at once; add a real push setup, blocked guide, per-kind push titles and a test push.
- Dependencies: PAF-272/273 are merged. `StatusBadge` (`highlight`, `warning`, icon), `Avatar`, `SectionHeader`, `ListRow` and `Icon` exist and are reused. `EmptyState`, `ListCard`, `LoadError`, `PageHeading` and `StatusIntro` do not exist and are built here, to the descriptions in PAF-285, 395, 301 and 340. Q1 must be answered before the install and failure screens in unit 6.
- System impact:
  - `BottomSheet` is already used by `SetPairsDialog`; `GlyphTile` and `Icon` are used widely. All three only grow.
  - Three migrations. They replace five existing functions and add two. Two columns are added to `notification_preferences`. No new table.
  - The service worker payload gains optional fields. Installed workers can be older or newer than the server.

## Approach

- Solution: build the shared components; let the database decide what is still actionable; rebuild each page on top; then add the preference, setup and test push.
- Create in `src/components/ui/`: `SwitchRow`, `NotificationRow`, `Scoreboard`, `LevelChange`, `ListCard` (with `RowDivider`), `EmptyState`, `LoadError`, `PageHeading`, `StatusIntro`.
- Create in `src/features/notifications/`: `NotificationHeading`, `PushSetupPage`, `PushBlockedGuide`, `notification-time.ts`, `use-notification-attention.ts`.
- Create in `src/features/matches/`: `DeclineRequestSheet`, shared later by PAF-313.

### Epic decisions, all six defaults adopted

| # | Decision | Pencil edit |
| --- | --- | --- |
| 1 | "Needs you" holds only notices the caller can still act on | None |
| 2 | One localized push title per kind, no private details | `nRn4M`: replace both examples. Titles become the real push titles, detail lines become the generic body. Remove "Saturday 10:30 · Padel Indoor Madrid" and "6–4, 4–6 from Pedro · due Sun 10:30" |
| 3 | "Leagues & standings" is its own row under "Good to know" | `y8ErQ`: add the row; remove "leagues" from the Community news description |
| 4 | Keep the admin's review note | `d0Qcrm`: add the note and the decision date; replace "agreed your level should go up" with text that is true for a decrease too |
| 5 | Community timezone, the same rule as Home | None |
| 6 | Each switch saves itself | None (`y8ErQ` has no Save button) |

Also correct sample text that has no source, so later work does not copy it: `cAqsQ` "Level updated to 3.82 · +0.06" and "Moved up 2 places · Now #4 in Northside"; `cAqsQ`, `Z0gRd` and `qNVpA` causes such as "A player left", "New court" and "by the organizer"; `dkFFb` "Thursday ranked padel", if still present. Load `design-system` before editing. Never edit a `.pen` file with Read or Grep.

### Technical decisions

| Topic | Decision |
| --- | --- |
| Timezone | Home's source: `get_match_creation_options`, for the selected community. It sets day groups and relative days. A failed read, or no community, gives UTC. A match's own time always uses that match's timezone |
| Attention read | A separate function and hook. The page removes attention ids from the feed at render, so feed state, cursor merge and tests in `useNotifications` stay as they are |
| Attention read missing or failed | The feed, plus "some items may be missing". This also covers a new Worker on the old database |
| Review rule | Actionable = `can_reject` **and** the caller has not approved this version. `can_reject` alone stays true after an approval, so an answered notice would never leave |
| `BottomSheet` | Keep the API; add drag, blocked closing, fallback focus and fixed actions. Base UI `~1.9.0` ships `drawer`, so move the internals to it |
| Scoreboard sides | Component takes both pairs in result order plus `viewerSide`; it puts the viewer's pair first itself. No order prop, as PAF-301 asks |
| Test-push limit | Column `push_test_sent_at timestamptz[]` on `notification_preferences`: one row per user, so a row lock makes the limit hold in parallel, and erasure already deletes the row. A column on `push_subscriptions` would lose the count when a device is reassigned |
| Test-push access | One service-role function. Browser roles never receive endpoint keys |
| Push payload | Stays `version: 1`. Old workers ignore extra fields; the new worker treats them as optional |

## Database

Start every replaced function from `pg_get_functiondef` on the current test database, not from its first migration. Several were patched by later text replacements. Set grants again after every drop and create: revoke from `public` and `anon`, then grant as today. Regenerate types with each migration.

### Migration A (unit 2): `20261227090000_notification_open_actions_and_contexts.sql`

**`get_my_notification_attention(p_category text default null, p_limit integer default 20)`**

- `stable security definer`, empty `search_path`; authenticated, not anonymous, not provisional. `p_category` is null or one of `matches`, `results`, `community`, `rankings`; anything else is `22023`. Limit 1 to 20.
- Returns the feed's row fields plus `deadline_at` and `total_count`. No rows means total 0.
- Reads only `recipient_user_id = auth.uid()`, through a partial index on `(recipient_user_id, sequence desc)` limited to the ten kinds. Use set-based joins with cheap status checks first; no per-row call to a heavy function.
- One item per subject (partition key below), newest `sequence` wins. Then order by `deadline_at` nulls last, `sequence` desc.

| Kind | Still actionable when | Subject | Deadline |
| --- | --- | --- | --- |
| `result_review_needed`, `result_deadline_reminder` | Via `notification_result_links`: proposal pending, `active_version` = linked version, before the version's `review_deadline_at`, caller in a team and not the submitter, no `approve` review by the caller for this version | proposal | `review_deadline_at` |
| `match_registration_requested` | Attempt from `event_key`, same event; is `current_attempt_id`, outcome and lifecycle pending, not ended; caller is `created_by` and not the requester; event manageable (below) | attempt | `registration_cutoff_at` |
| `match_reconfirmation_required` | Caller's registration accepted and not cancelled, `confirmed_generation < required_generation`, `required_generation` = event generation; event manageable | event | `registration_cutoff_at` |
| `match_event_invitation` | `match_event_invites` row from `event_key`, invitee is the caller, status pending; event manageable | invite | `registration_cutoff_at` |
| `community_invitation` | `community_invitations` row is the caller's, not redeemed, not revoked, `expires_at` in the future | invitation | `expires_at` |
| `result_entry_ready` | Caller is organizer or community admin, event not cancelled, and at least one full playing group has no proposal | event | none |
| `result_amendment_requested` | Lifecycle `requested`; caller is organizer or community admin, and not the requester | amendment | none |
| `level_review_requested` | Status `pending` or `under_review`; caller is a platform admin | request | none |
| `result_disputed` | Linked version is the disputed one, either on the proposal or as candidate of an amendment in `disputed`; no row in `result_dispute_resolutions` for it; caller is a community admin | proposal | none |

"Event manageable" repeats `assert_match_management_action_locked`: not cancelled, results not protected, before start and cutoff, `cutoff_processed_at` null. Match kinds also require `can_read_match_event`; result kinds require the read rule of the result context.

**Replaced functions**

- `get_my_match_notification_contexts` (drop/create): add `registration_attempt_id`, `registration_status` and `can_decide`, only for `match_registration_requested` and only for the current organizer; null for everyone else. Status: pending, accepted, rejected, otherwise `closed`, including pending past the cutoff. `can_decide` uses the attention rule. The attempt is already matched to the event; keep that join.
- `get_my_result_notification_contexts` (drop/create): add `sets`, `team_a`, `team_b`, `caller_side`, `level_before`, `level_after`.
  - Teams hold only `display_name` and `is_self`, in stored order. No user id or participant reference.
  - Levels: only `result_confirmed`, only the caller's own fact row, only when `rating_calc_revision` is set and the official confirmation in `match_event_result_official_state` is for the linked version. Friendly, unrated or not calculated gives null.
  - Facts store unrounded numbers; history shows two decimals (`before_display_level`). Return two decimals equal to history. The integration test compares them with `get_my_rating_history`.
  - Add `rating_pending boolean`, which PAF-279 does not list. PAF-281 needs it to show "Your level updates soon", and nothing returned today separates a friendly match from a rating not ready. True only when confirmed, competitive, not incomplete, the caller played, the linked version is official, and no calculation exists.
  - Keep `score`.
- `get_my_notification_target_v3` (create or replace): add `previous_level` to the level review JSON from `player_rating_admin_adjustments.before_display_level` through `adjustment_id`; null when rejected. v3 passes result fields on through `to_jsonb`, and v4, the one the app calls, passes both contexts on unchanged. Neither needs another edit.

### Migration B (unit 5): `20261227100000_notification_request_preference.sql`

- Add `push_requests boolean not null default true`, then `update … set push_requests = push_matches`, in one transaction. Extend the column select grant.
- `set_my_notification_preferences`: drop the six-argument version and create one with a seventh, `p_push_requests boolean default null`. Do not keep both: named RPC calls would be ambiguous.
  - Null on update keeps the stored value. Null on insert uses `p_push_matches`, so an old Worker never turns requests on for someone who opts out.
- `prepare_notification_push`: for `match_registration_requested` check `push_requests`; otherwise as today. Category stays `matches`.

### Migration C (unit 6): `20261227110000_notification_push_titles_and_test.sql`

- `prepare_notification_push`: return `kind` and `subject`. `subject` is the proposal id for `result_review_needed` and `result_deadline_reminder`, otherwise null. Start from migration B's version.
- Add `push_test_sent_at timestamptz[] not null default '{}'` to `notification_preferences`. Do not grant select on it.
- `reserve_test_push(p_user_id uuid, p_endpoint text) returns jsonb`: `service_role` only.
  - Locks the preferences row `for update`. No row, `push_enabled` false or `privacy_internal.producer_paused` gives `unavailable`.
  - Finds the subscription by endpoint **and** user. Foreign or unknown gives `not_found`; retired or past `expires_at` gives `expired`. The caller cannot tell a foreign endpoint from an unknown one.
  - Drops timestamps older than 24 hours. One within 60 seconds, or ten left, gives `too_many`. Otherwise appends now and returns `ready` with the subscription. A failed send still counts.

### Compatibility

| Pair | Behaviour |
| --- | --- |
| Old Worker, new database | Extra context columns are ignored; prove it by running the current decoders on new rows. Six-argument preference calls keep `push_requests` |
| New Worker, old database | New decoder fields read as null; attention shows its partial notice; `prepare_notification_push` without `kind` gives the generic text |
| Exception | Reading or saving `push_requests` and the test push need migrations B and C. Deploy migrations first, as for PAF-272. Rolling back the app alone is safe |
| Old service worker, new payload | Same required fields, so it shows the new title. It opens `/notifications/<id>` on tap |
| New service worker, old payload | Missing `subject` and `test` mean today's behaviour |

### Privacy and erasure

- No new table and no new user reference, so no new entry in `erasure_dispositions` or the foreign-key registry.
- `account_erasure_execute` deletes the whole preferences and subscription rows; both new columns go with them. The erasure and restore code found names only the table or `user_id`. Search again for column lists when writing B and C, and extend any found.
- Erased players in a result return a null name. The UI shows the existing "former player" text.
- Logs and diagnostics never contain an endpoint, key, name or payload.

## Design map

Frames were read live on 2026-12-27. Preview dark on `AIJGB`. No new token is needed; `hero-muted` on `green-deep` is about 6.7:1 in both themes.

| Screen / state | Pencil frame | Components (Pencil → code) | New tokens |
| --- | --- | --- | --- |
| Switch row on / off | `NzW2A` / `qAGwf` | create `SwitchRow` (`Ib8eu`) | none |
| Notification row unread / read | `C7wg0X` / `Rr2FY` | create `NotificationRow` (`nRDvo`); `GlyphTile`, `Avatar`, `Button` sm | none |
| Scoreboard | `Gq9hw` | create `Scoreboard`; `Avatar`, `StatusBadge` | none |
| Level change | `kRqAz` | create `LevelChange`; `StatusBadge` | none |
| Sheet | `DTXlk` | extend `BottomSheet` | none |
| List card, divider | `sq1zf`, `tXXtl` | create `ListCard`, `RowDivider` on `Card` | none |
| Empty / load error | `e05Nm` / `koEMK` | create `EmptyState`, `LoadError` | none |
| Page intro | `kiJQa` | create `PageHeading` | none |
| Status intro, tile `xl` | `HrGs7`, `awzcc` | create `StatusIntro`; extend `GlyphTile` (`F2EBnx`) with `xl` and `red` | none |
| Inbox | `cAqsQ` | `TopBar`, `Chip`, `SectionHeader`, `ListCard`, `NotificationRow` | none |
| Inbox, registration and cutoff | `Z0gRd` | same | none |
| Inbox, quartet and playing | `qNVpA` | same | none |
| Inbox, all caught up | `VsIDE` | `EmptyState`, `SectionHeader`, `ListRow` | none |
| Inbox: loading, feed error, stale, offline, partial, other category empty | no frame; stated in PAF-280 | skeleton rows, `LoadError`, `Notice`, `EmptyState` | none |
| Decline sheet | `wB4gm` | `DeclineRequestSheet` on `BottomSheet`, `Notice` | none |
| Match result, unread; read = "Read" pill | `dkFFb` | create `NotificationHeading` (`BjCo2`); `Scoreboard`, `LevelChange`, `StickyActions` | none |
| Level review approved | `d0Qcrm` + note (decision 4) | `NotificationHeading`, `LevelChange`, `SectionHeader`, `ListRow` | none |
| Level review denied | `QbAhO` (built by PAF-381) | shared layout only; current content stays | none |
| Correction not applied | `a6NRq` (PAF-390) | shared layout and red tile only | none |
| Settings | `y8ErQ` + leagues row (decision 3) | `SwitchRow`, `ListRow`, `SectionHeader`, `Card` | none |
| Push setup | `nRn4M`, corrected (decision 2) | `NotificationRow`, `PageHeading`, `Notice`, `StickyActions` | none |
| Push blocked | `g6Jo2` | `StatusIntro`, `ListCard` as `ol`, `GlyphTile`, `Notice`, `StickyActions` | none |
| Install first; could not turn on; unsupported or unavailable | **none live, see Q1** | proposed: `StatusIntro` as in `g6Jo2` | none expected |

## Steps

### Unit 1: PAF-278 shared components

1. `Icon`: no lucide package is installed, so add the lucide path data by hand in `Icon.tsx`, in its existing format. Add the icons listed in PAF-278, plus `wifi-off` (`LoadError`), `pencil` ("Not sent" pill) and those missing for the kind table in unit 3 (`log-out`, `user-minus`, `git-compare-arrows`).
2. `GlyphTile`: `red` tone; size `xl` (56px, radius 16, icon 26px, letter 22px). `md` and `lg` unchanged.
3. `ListCard` / `RowDivider`: on `Card`, `ul` with `li`, name or heading id, `render` for other elements, focus ring visible inside the clipped corners. The card draws the lines.
4. `EmptyState`, `PageHeading` (`h1`, focusable by ref), `StatusIntro` (uses `PageHeading`), `LoadError` (uses `EmptyState`; async retry, a second press does nothing, repeated failure announced, focus kept).
5. `BottomSheet`: Base UI Drawer internals; optional context line, `pending` blocks every way of closing, fallback focus element, scrolling content above visible actions, safe area, reduced motion. `SetPairsDialog` keeps working without API changes. Result screens move over in PAF-301, not here.
6. `SwitchRow`: Base UI Switch; the label covers the row; title names it, meta describes it; `saving` uses `aria-busy`, keeps focus and layout.
7. `NotificationRow`: the title link covers the row through a pseudo-element; buttons sit above it and are never inside the link. Unread text comes from the caller. A static variant without a link serves the push preview.
8. `Scoreboard`: the PAF-301 table. A visual grid hidden from assistive technology plus a visually hidden `table`, or one real table if it matches the frame. Three set columns always.
9. `LevelChange`: pure `levelRuler(before, after)` returns range and marker percentages. Range is floor and ceiling to 0.5, at least 0.5 wide, clamped to 0–7. On an exact step with no change, widen upwards, or downwards at 7.
10. Update `.opencode/skills/design-system/components.md`.
11. Tests: new `test/ui.*.test.tsx` per component; update `ui.glyph-tile`; add `BottomSheet` tests and keep the pairs dialog tests green. Cover every case in the PAF-278 test plan, plus the ruler at 0, 7, 3.76→3.82, 3.48→3.76, equal and lower.

Commit: `feat: add shared components for the new notifications screens`

### Unit 2: PAF-279 notification data

1. Migration A and `pnpm db:types`.
2. `notification-target.ts`: extend `decodeResultNotificationContext`, `decodeLevelReviewNotificationContext` and the match context type. A missing field reads as null; a present but malformed one fails, as today.
3. `notifications.functions.ts` and `notifications.validators.ts`: `listMyNotificationAttention({ category, limit })`, with contexts merged as in `listMyNotifications` (at most 20 ids).
4. Tests:
   - New `test/notifications.attention.integration.test.ts`: every kind open, answered, expired, without permission, another member, outsider; old item missing from the first feed page; review plus reminder is one item; caller approved but the result is still pending; organizer transfer; order and total; invalid category and limit; 5,000 notices with an `EXPLAIN` check for the index.
   - Parity: attention for review kinds against `can_approve` / `can_reject` from `get_match_event_result_proposals`, for submitter, partner, opponent and organizer.
   - `notifications.targets`, `matches.results.notifications` and `level-reviews.notifications` integration tests: new fields, null levels (friendly, unrated, not calculated), corrected result, auto-confirmed result, organizer who did not play, removed player, erased player, levels equal to history, no foreign user id in the serialized payload.
   - Unit: decoders with and without the new fields in `notifications.model` and `notifications.d1`.

Commit: `feat: return open actions, teams, sets and levels with notifications`

### Unit 3: PAF-280 inbox

1. `notification-presentation.ts`: replace `notificationGlyph` with one typed table for every key in `notifications.kinds`: icon, tone, action. Fallback `bell`, neutral. PAF-280's table applies; it is completed as follows.

   | Kind | Icon | Tone |
   | --- | --- | --- |
   | `match_event_invitation`, `community_invitation` | `mail` | amber while in Needs you, else neutral |
   | `match_event_published` | `calendar-plus` | green |
   | `match_invitation_accepted`, `community_membership_approved`, `result_amendment_accepted`, `result_repair_applied` | `check` | green |
   | `match_invitation_declined` | `x` | neutral |
   | `match_invitation_expired`, `match_reconfirmation_expired` | `lock` | neutral |
   | `match_registration_withdrawn` | `log-out` | neutral |
   | `match_registration_removed`, `community_membership_removed` | `user-minus` | red |
   | `match_registration_group_changed`, `match_event_ownership_transferred`, `community_role_changed` | `users` | neutral |
   | `result_added`, `result_corrected`, `result_amendment_resolved` | `clipboard-check` | neutral |
   | `result_disputed`, `result_amendment_requested` | `git-compare-arrows` | amber |
   | `result_amendment_rejected`, `result_repair_failed` | `x` | red |
   | `result_repair_queued` | `history` | neutral |
   | `level_review_requested` | `scale` | amber |

2. Row text: one title and one detail line from real fields only: requester, venue and match time, score and submitter, deadline, reserve position. No cause ("a player left"), change ("new court") or author without a field. `rating_changed` says "See your new level".
3. `notification-time.ts`: pure functions of `asOf`, locale and timezone, reusing helpers from `home-format.ts`. Full date and time in a `<time>` element and accessible text. Replaces the UTC keys.
4. `use-notification-attention.ts`: loads per category and refreshes with `useAuthoritativeRefresh`. The page applies both reads in one state update after an answer. `useNotifications` gains only: `markRead` accepts an attention item that is not in the loaded rows, and an awaitable refresh. Its merge, burst, trailing and offline rules do not change.
5. The route loader reads the timezone and, only when the inbox is empty in category All, the next match through the Home read. A failed or empty read hides "Next up".
6. Rebuild `NotificationsPage.tsx` and its styles: chips scroll to the edge and bring the selected one into view; groups Needs you, Today, Earlier; empty groups hidden; "Mark all read" on the first group after Needs you; "N more waiting" when `total_count` exceeds the rows. Category `leagues` has no chip and appears under All only, as today.
7. `DeclineRequestSheet` in `src/features/matches/`: `wB4gm` text with requester name, the cutoff in the match timezone, and a nameless variant. "Can ask again" is true: a rejected player may submit again until the cutoff.
8. Answers: "Approve" at once, "Decline" through the sheet, both through `decideMatchRegistration`. Map codes with `match-registration-model.ts` and the PAF-280 table. An already-answered error refreshes and never announces an approval. On success: announce the returned outcome (playing or reserve), mark read, refresh both reads and Home's unread count, then focus the next item or the group heading. All other kinds show one link button.
9. Locales: add, change and remove `notifications.*` keys in en, es and pt-BR, with plurals.
10. Tests: update `notifications.center`, `notifications.model`, `notifications.freshness` and `notifications.clubhouse`. Cover grouping, no duplicates after Load more and refresh, every error code, sheet focus, focus after answers and category change, midnight and daylight saving, hydration in three locales and two timezones, and a presentation for each `notifications.kinds` key. In `e2e/notifications.spec.ts`, extend the existing journey with one approval, pin the clock, and refresh `notifications-center-populated.png`.

Commit: `feat: rebuild the notifications inbox with answers in the list`

### Unit 4: PAF-281 detail pages

1. `NotificationHeading`: meta line, `h1`, body. The pill has a fixed minimum width, so "Unread" to "Read" does not move anything. Icon from unit 3's table; the tile is green or the kind's own tone while unread, neutral when read.
2. `NotificationDetailChrome`: 20px spacing and `StickyActions` with a primary and an optional ghost action. Scroll padding keeps a focused control clear of it.
3. `NotificationResultOutcome`: `Scoreboard` when teams and sets exist. Pill from `caller_side` and `classification`; neutral text when the caller did not play. Without a submitter name, or when auto-confirmed, use the text without a name. A superseded version keeps the text that points to the current proposal and shows its own linked facts.
4. Level part: both levels show `LevelChange`. `rating_pending` from migration A shows "Your level updates soon" and refreshes through the existing route refresh. Otherwise show nothing.
5. `NotificationLevelReviewOutcome`: approved with `previous_level` shows `LevelChange`, otherwise the new level alone; "What this changes" rows; note and decision date kept. Text is neutral about direction. Rejected keeps its content, and the copy changes from "declined" to "denied" in all three languages.
6. Remaining kinds: shared layout only. Invitation acceptance and its error codes are not touched.
7. `docs/design/clubhouse-approval-matrix.md`: notification rows, data sources, frame-only notes removed, `tzBrY` references resolved after Q1.
8. Tests: update `notifications.d1`, `notifications.detail`, `notifications.level-reviews` and `level-reviews.player-ui`: won, lost, draw, incomplete, three sets, not playing, erased player, pending rating, friendly, lowered level, missing previous level, denied, superseded version, unavailable target without names, read confirmation, and existing invitation tests unchanged. No new E2E.

Commit: `feat: rebuild notification details with scoreboard and level change`

### Unit 5: PAF-282 settings

1. Migration B and types. Add `push_requests` to the select, validator and `saveMyNotificationPreferences`.
2. A small save queue in the page's hook: each change updates the desired values; one request runs at a time and sends the latest full set. On failure, unsaved switches return to the last stored values, with a message and "Try again". "Saved" is announced once, when the queue is empty.
3. `NotificationPreferencesPage.tsx`: groups and rows from PAF-282. Remove the Save bar (`notification-preferences-bar.styles.ts`) and the critical block; the stored value stays true.
4. Device switch: on only when `push_enabled` and the device status is `enabled`. A pure `deviceRow(status, pushEnabled)` covers every `PushStatus`, exhaustively typed: checked, disabled, reason text, retry or setup.
   - Turning on: permission granted enables the device, then sets `push_enabled`. All other cases go to `/notifications/push`. Until unit 6 adds that route, keep the current enable panel behind the switch so this commit works alone.
   - Turning off retires this device only. Read the permission again on focus and visibility change.
5. Locales `notificationPreferences.*` and `push.*`; remove unused keys.
6. Tests: `notifications.preferences` and `push.preferences` (order, two quick changes, rollback, offline, every status, two tabs: the last save wins); integration in `notifications.preferences`, `notifications.store` and `push.outbox` (copied value, six-argument call keeps it, no row, each switch affects only its own pushes). Update the preferences part of `e2e/notifications.spec.ts` (seven switches, no Save) and `e2e/push-preferences.spec.ts`.

Commit: `feat: group notification settings, save at once and add place requests`

### Unit 6: PAF-283 push setup, titles and test

1. Migration C and types.
2. `push-delivery.ts`: `pushPayload` takes `kind` and `subject`. Title from `push.titles.<kind>` in the device's language; unknown or missing kind uses the current generic title. The body stays the generic one. `decodePrepared` accepts both shapes.
3. `sw-push.ts`: optional `subject` (UUID) and `test: true`. With `subject`, the tag is `subject:<id>` and `renotify` is true, so a reminder replaces the earlier push and still alerts. Without it, tag and `renotify` as today. A test tap opens `/notifications`.
4. Route `src/routes/_protected.notifications.push.tsx` with `PushSetupPage`. A static segment wins over `$notificationId`; assert it in a route test.
   - The preview uses the same `push.titles` keys for `match_registration_promoted` and `result_review_needed`, and the generic body. Clock and date are fixed text, hidden from assistive technology.
   - Only "Turn on" calls `requestPermission`. A dismissed question stays on the screen and explains. Success sets `push_enabled` and returns to settings with an announcement.
5. `PushBlockedGuide`: ordered steps by platform (installed iPhone, Android, desktop, general). "Check again" and return to the page read the permission only; when granted, continue setup without a reload.
6. Other statuses as in PAF-283's table. Install steps reuse `PwaInstallPanel`'s logic and copy. Frames per Q1.
7. `sendMyTestPush({ endpoint })` in `push.functions.ts`: verify claims, call `reserve_test_push` with the admin client and the verified user id, and send with the existing transport and keyring. The payload uses a random UUID, because old workers drop payloads without one, plus `test: true`. On 404 or 410 retire the device through `retire_my_push_subscription(endpoint, 'expired')` and offer setup. Results: `sent`, `tooMany`, `expired`, `unavailable`, `failed`.
8. "Send a test" row in settings, only while the device switch is on. Remove `PushDevicePanel` when nothing uses it.
9. Tests: `push.delivery` (title per kind and language; the function takes no private field; both prepared shapes), `push.service-worker` and `push.service-worker-events` (old and new payload, a copy of the old decoder on the new payload, replacement, test tap), `push.controller`, `push.dispatch`, `push.functions` (all results, expired retire, no endpoint in logs), `push.subscriptions` integration (foreign endpoint, retired, minute and day limit, ten parallel calls, no notification row, browser roles denied). Component tests per status. Update `e2e/push-preferences.spec.ts` and `e2e/push-deep-links.spec.ts` only where the journey changed.

Commit: `feat: add push setup, clearer push titles and a test push`

### Closing

Visual check of all frames at 390px in light and dark, then 320px and 360px in es and pt-BR and 200% text. Keyboard and screen-reader pass. Development log, findings ledger, then `pnpm complete-check` on the final code. Record the bundle gate result, since the Drawer and icons add weight. The PR states: deploy migrations before the app. Real-device push checks (installed iPhone app, Android Chrome) belong to the user; list them in the PR.

**Test lanes while iterating:** units 1 and 4 use unit tests only. Units 2, 3, 5 and 6 add their named integration and E2E files once per code state, never two DB commands on one stack.

## Acceptance criteria → evidence

| AC | Step | Proven by |
| --- | --- | --- |
| **277** All six sub-issues | 1–6 | Six commits and the rows below |
| Every screen matches its frame, both themes | Closing | Visual check table |
| Nothing shown without a source | 3.2, 4.3, 4.4 | `notifications.center`, `notifications.d1` null cases |
| Every kind has icon, title, detail, destination | 3.1 | Table test over `notifications.kinds` |
| Loading, empty, offline, error, unavailable states | 3.6, 4.6, 5.4, 6.6 | Component state tests |
| Copy in three languages | 3.9, 4.5, 5.5, 6.2 | `i18n.test.ts` |
| Approval matrix updated | 4.7 | Diff review |
| Decision frames updated in Pencil | Decisions table | Frame IDs in the visual check table |
| `complete-check` green | Closing | Gate output on the final SHA |
| **278** Components match frames | 1 | Visual check, both themes |
| No hardcoded copy or literal values | 1 | `pnpm lint`, baselines not raised |
| 44px targets, AA contrast | 1 | Axe run and measured sizes |
| No overflow, 272–640px, double-length text | 1 | Visual check at 272, 390 and 640px |
| No nested interactive elements | 1.7 | `ui.notification-row` |
| Scoreboard reads as a table | 1.8 | `ui.scoreboard` for win, draw, unfinished, not played |
| `StatusIntro` one heading, focusable; tile sizes unchanged | 1.2, 1.4 | `ui.status-intro`, `ui.glyph-tile` |
| `BottomSheet`: keyboard only, returns focus, blocked while running | 1.5 | `ui.bottom-sheet`; pairs dialog tests |
| `ListCard` lines for one, two, many, changed rows | 1.3 | `ui.list-card` |
| `LoadError` never retries twice at once | 1.4 | `ui.load-error` |
| Names linked | 1.10 | Diff of `components.md` |
| **279** Old unanswered notice returned | A | `notifications.attention` |
| Answered, expired, closed, forbidden not returned | A | Same, per kind |
| Review plus reminder is one item | A | Same |
| No foreign notice, user id or level | A | Same; payload assertion |
| Levels null without a calculation for that result | A | `matches.results.notifications` |
| Corrected result: old notice keeps its own facts | A | Same |
| Workers compatible both ways | Compatibility | Decoder tests, old and new rows; missing-function test |
| Indexed and bounded with 5,000 notices | A | `EXPLAIN` assertion |
| `db:types:check` green | 2.1 | Gate output |
| **280** Matches four frames | 3.6 | Visual check table |
| Approve or decline without leaving | 3.8 | `notifications.center`; E2E approval |
| Approve one tap, decline two | 3.7, 3.8 | `notifications.center` |
| Answered elsewhere never shows as approved | 3.8 | `ALREADY_RESOLVED` test |
| No duplicates | 3.4, 3.6 | `notifications.freshness` |
| Icon and readable text for every kind, no raw key | 3.1, 3.9 | Table test, three locales |
| Unread count equal in bell, inbox, Home | 3.4, 3.8 | `notifications.freshness`, `notifications.badge` |
| Unread clear without colour | 1.7 | `ui.notification-row` |
| Focus never lost | 3.8 | `notifications.center` |
| No hydration warning; no scroll at 320px | 3.3 | Hydration test; visual check |
| One `h1`, labelled regions with lists | 3.6 | `notifications.center` |
| **281** Both frames, read and unread | 4 | Visual check table |
| Lost, draw, incomplete, three sets correct | 4.3 | `notifications.d1` |
| No level change without data | 4.4 | Same |
| Lowered level correct | 1.9, 4.5 | `ui.level-change`, `notifications.level-reviews` |
| Admin's note visible | 4.5 | `notifications.level-reviews` |
| Older version never shows newer data | 4.3 | `notifications.d1`; integration |
| Invitation acceptance unchanged | 4.6 | Existing `notifications.detail` tests |
| Sticky action never covers content | 4.2 | Visual check at 200% text; keyboard pass |
| Unavailable target shows no details | 4.6 | `notifications.detail` |
| Matrix no longer lists frame-only parts | 4.7 | Diff review |
| **282** Matches `y8ErQ` with leagues | 5.3 | Visual check table |
| Place requests off stops only those pushes | B | `push.outbox` integration |
| Match updates off keeps request pushes | B | Same |
| Opted-out users stay opted out | B | Migration test on the copied value |
| Two quick changes persist | 5.2 | `notifications.preferences`; E2E reload |
| Failed save never shows an unstored value | 5.2 | Same |
| Old Worker keeps `push_requests` | B | Six-argument integration call |
| Device switch never falsely on | 5.4 | Exhaustive `deviceRow` test |
| Name, description, state, keyboard | 1.6 | `ui.switch-row` |
| **283** Matches `nRn4M` (corrected) and `g6Jo2` | 6.4, 6.5 | Visual check table |
| Permission only after "Turn on" | 6.4 | Component test, `requestPermission` spy; E2E |
| Title per kind and language, nothing private | 6.2 | `push.delivery` |
| Old and new workers readable both ways | 6.3 | `push.service-worker` |
| Every `PushStatus` has a next step | 6.6 | Exhaustive component test |
| "Check again" completes setup without reload | 6.5 | Component test |
| Test reaches only this device | C, 6.7 | Integration: foreign endpoint; two devices |
| Limit holds in parallel | C | Integration, ten parallel calls |
| Test creates no row or unread count | C | Integration |
| Keyboard, screen reader, "notices stay in the app" | 6.4–6.6 | Component tests; manual pass |

## Risks

- **Wrong "Needs you" item or leaked names.** Definer functions bypass row access. Each kind has allowed, other-member and outsider tests, and the write functions still check everything.
- **Text-patched functions.** Copying an old migration would undo later fixes. Start from the live definition and review the diff against it.
- **Opted-out users get pushes.** The value is copied in the same transaction, and null never turns it on.
- **Preference function replaced.** The one-signature rule and the six-argument test prevent ambiguous calls. PostgREST must reload its schema after the migration.
- **Installed service workers update late.** The payload version stays 1. A test push tapped in an old worker opens an unavailable notice page with a way back, until the worker updates.
- **`BottomSheet` internals change under the pairs sheet.** Its tests and a visual check run in unit 1.
- **Two reads on one page.** Removal is by id at render, and both reads are applied together after an answer.

## Open questions

- **Q1 (blocks step 6.6 only).** No live frame covers "install first", "could not turn on", or "unsupported / unavailable". `tzBrY` was removed on 2026-12-26; an archived copy remains in `docs/design/Padel-friend App Redesign/`, with only the first two. Recommendation: draft three variants of `g6Jo2` (`StatusIntro`, notice, action) from that text and the existing `PwaInstallPanel` copy, for owner approval.
- **Q2.** The settings frame edit (leagues row), the review note in `d0Qcrm` and the corrected `nRn4M` change approved frames. Recommendation: draft them at the start and approve them together with Q1.
- **Q3.** A player in several communities gets day groups in the timezone of the selected community, as on Home. Recommendation: accept; match times always use their own timezone.

## Observations (not in scope)

- PAF-279 points to `20261105090000_result_amendment_requests.sql` for `can_approve` / `can_reject`. That file holds the amendment rule; the proposal rule is in `20261101190000_ranked_result_eligibility.sql` and the live `get_match_event_result_proposals`.
- `result_disputed` reaches community admins only when PAF-302 ships. Until then an admin sees it in Needs you only if they already receive it as organizer or player.
- `getMyNotificationTargetV3` in the app calls `get_my_notification_target_v4`.
- `VsIDE` shows "Court 3"; use the match's court note only when it exists.
- Hand-built switches in Create match and Community admin, and the result sheets, move to the new components in later issues.
