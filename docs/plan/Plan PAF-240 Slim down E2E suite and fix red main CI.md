# Plan PAF-240 Slim down E2E suite and fix red main CI

One branch and one PR for the whole epic; each sub-issue is a unit with its own commit, in order:

1. PAF-241 Fix date-dependent visual E2E tests (this section, in progress)
2. PAF-242 Cut visual E2E to smoke tests and update Pencil rule
3. PAF-243 Cut functional E2E to happy paths and smoke tests
4. PAF-244 Reduce E2E CI lanes from 6 to 2
5. PAF-245 Trim per-PR integration run and add E2E policy

Units 2-5 get their own plan sections when started.

## Unit 1: PAF-241 Fix date-dependent visual E2E tests

This unit only makes main green.

## Problem

- `e2e/matches-visual.spec.ts:1946` fails on main: `wHaAb:details/dateChips: live height vs frame` (52px, tolerance 1). The "Suggested days" chips (`MatchDetailsForm`, `matchDatePresets(now, …)`, `now = Date.now()` on the client) wrap to a second row when the three weekend labels are wide (December: `Sat, Dec 19 | Sun, Dec 20 | Sat, Dec 26`). The snapshot then differs by 25,675 px. A failure here skips the 11 later tests of the serial block.
- `e2e/matches-management-visual.spec.ts:678` (`started-unavailable`, ccicygl) failed once on PR run 49909520095 (1,719 px). Cause unknown; its fixture sets `starts_at = clock_timestamp() - 1 minute` in SQL.

## Approach

1. Make chip labels deterministic in the create-wizard test: pin the page clock (`page.clock.setFixedTime`, as `auth-visual.spec.ts:238` does) to a date whose weekend labels are narrow, set after `signIn` and before `goto('/matches/create')`. Check SSR/hydration does not log a mismatch (browser error gate) and the date field/community cutoff logic still passes; if pinning breaks the flow, instead mask/skip only the chip geometry key, keeping the row count assertion out of scope.
2. Verify with at least two different pinned dates (one wide-label, one narrow-label) that the test passes.
3. Reproduce `started-unavailable` by running its spec repeatedly (and under a different clock); find the time-dependent element (probably a relative-time label) and mask it or pin the clock. If not reproducible, document in the dev log and leave unchanged.

## Acceptance → evidence

| Criterion | Evidence |
| --- | --- |
| Create wizard test passes for any date | `pnpm test:e2e e2e/matches-visual.spec.ts` green, plus a run with a different pinned date |
| started-unavailable cause identified | run output / dev log |
| Main CI green | CI on the PR |

## Unit 2: PAF-242 Cut visual E2E to smoke tests and update Pencil rule

Goal: keep ~12 visual smoke tests (one per key screen: mobile 390, light, English, fixed clock) and delete everything else visual.

Keep candidates (one per screen; pick the cheapest stable test already covering it, keep its Linux baseline): login Welcome (`auth-visual`), Home (`home.spec` en light 390), public homepage, create wizard Details (`matches-visual`), matches list, match detail (direct join), result recording, notifications center, community statistics, League standings, level-review request, community overview, Me/profile rating. Visual tests inside non-visual specs (`@visual`) count.

Delete: all other `*-visual.spec.ts` tests and `@visual` tests (locale/theme/width grids, Pencil frame-region/geometry/budget probes, hash-pinned reference provenance tests, comparator/self-check tests), then anything left unused: `e2e/references/**` not used by kept tests, orphaned snapshots, `frame-regions.ts`, `png-mask.ts`, `*-visual.ts` helpers, matching `test/*visual-references*.test.ts`, `test/e2e-png-mask.test.ts` and `docs/design` exports only if nothing else uses them (leave design exports otherwise).

Kept smoke tests use the plain `toHaveScreenshot` (reasonable `maxDiffPixelRatio`, mask clock-derived text, pin the page clock) and drop frame-region assertions. Keep structural a11y/overflow checks only where already cheap.

Config follow-ups in this unit: `VISUAL_GREP`/`VISUAL_SHARDS` stay working (lane reduction is PAF-244); `test/e2e-shards.test.ts` and `SPEC_WEIGHTS`/`SERIAL_SPECS` must stay consistent (remove deleted specs, e.g. result-corrections-visual from SERIAL_SPECS). `AGENTS.md`: rewrite the "Pencil visual truth" bullet: Pencil still defines look and feel; fidelity is checked at review time (ux-ui-reviewer, design-vision-loop), CI keeps only visual smoke screenshots; remove "Visual gates: exact structural/layout probes plus ... tolerances".

Evidence: knip, typecheck, lint, format, `pnpm test:unit`, `pnpm test:e2e` on the touched/kept specs, count of remaining visual tests (~12).

## Unit 3: PAF-243 Cut functional E2E to happy paths and smoke tests

Goal: ~67 functional tests remain (about 700s of test time, down from 2,071s). Keep-list below was chosen from CI timings (run 49925093646) and test titles; line numbers shifted after unit 2, so match by title. Files not listed keep nothing (delete the spec if empty, plus orphaned fixtures/helpers; `pnpm knip` must be green).

Rules:
- Keep the listed tests; delete every other functional test, including locale/theme/width grids, rule-level cases (FIFO, cutoff, stale versions, permissions, validation, auto-confirm, push states) and the tests added to auth-return in unit 2 that are not on the list.
- Before deleting a behavior, confirm a lower-level (integration/unit) test covers it. List per spec in the report: deleted behavior -> covering test. Where nothing covers a meaningful rule, add a cheap unit/integration test, or report it as consciously dropped. Check closely: Ranked guest rules (matches-ranked), League cutoff/community-day timezone (release-integrity:534 area), auth return/hostile `next` (auth-return), private-community data leak checks (community-admin unauthorized routes, matches private event).
- Do not change the kept tests' behavior beyond what deletion of neighbors needs (shared `describe`/`beforeAll` setup may need trimming; keep serial blocks working).
- Keep `scripts/e2e-shards.mjs` consistent: remove deleted specs from `SPEC_WEIGHTS`/`SERIAL_SPECS`/`RATING_LOCK_SPECS`; don't re-plan lanes (PAF-244), but test/e2e-shards.test.ts must pass. Delete unit tests that only pinned deleted e2e behavior.

Keep list (spec: titles):
- `e2e/auth-password-reset.spec.ts`:
  - local Mailpit recovery updates a real password and preserves the authenticated session
- `e2e/auth-return.spec.ts`:
  - an active account is named before an invitation can replace its session
  - password sign-in and the OAuth callback path both land on the exact shared event
  - a fresh signup returns through onboarding to the shared event; no next reaches the dashboard
- `e2e/auth-visual.spec.ts`:
  - SSR login and signup forms cannot put credentials in a native GET without JavaScript
- `e2e/community-admin-expansion.spec.ts`:
  - admin uploads a real venue photo to local Storage and sees it after refresh
  - private Admin invites an opted-in player; withdrawal removes directory result and unauthorized HTML stays private
- `e2e/community-admin.spec.ts`:
  - real admin requests, membership, settings, venues and audit stay protected and responsive
  - unauthorized community admin routes never disclose confidential fixture payloads
- `e2e/community-lifecycle.spec.ts`:
  - real lifecycle journey: UI membership controls, RPC-only leave/redemption, and protected routes
- `e2e/community-onboarding.spec.ts`:
  - create path validates then creates real public and private communities
  - city search finds real public community; join follows instant vs approval policy
- `e2e/community-overview.spec.ts`:
  - admins see the real join-request count and a link to Requests; members never read it
- `e2e/home.spec.ts`:
  - serves localized SSR HTML without redirect for every locale cookie
  - a guest reaches every real destination from the homepage
  - OAuth start targets Google PKCE authorization and stays disabled while navigation is held
  - defaults to the first membership, shows its next match and switches by keyboard
- `e2e/league-standings.spec.ts`:
  - Win group confirmed in a Manual League shows exact live counters and shared places
  - only the owner or an Admin closes; closing shows the archived final table
- `e2e/leagues-former-participant.spec.ts`:
  - former participant: history League link opens the read-only League, back returns to history
- `e2e/leagues.spec.ts`:
  - member creates an Upcoming Fixed End Date League and sees it in list and detail
  - one Active League: conflict guidance, rejection and blocked-conflict resolution
- `e2e/level-reviews.spec.ts`:
  - request, admin decision, player notification and corrected profile, then the next game starts corrected
  - a rejection notifies the player with the visible note and leaves the rating unchanged
- `e2e/matches-management.spec.ts`:
  - invite acceptance joins ordinary FIFO as Reserve
  - creator removal promotes earliest Reserve with audited reason
  - major change requires consent and excludes unreconfirmed at cutoff
  - cancellation notification opens safe cancelled match
  - organizer can leave without transferring then transfer to Reserve
- `e2e/matches-provisional.spec.ts`:
  - owner adds an unregistered player, success copy is uniform and the roster shows the badge
  - added player opens the invitation, claims the prefilled profile and gains history access
  - a reload before password setup cannot bypass the password step on any protected route (F23)
- `e2e/matches-ranked.spec.ts`:
  - Competitive event defaults to Ranked in the one eligible Upcoming League (AC2)
  - provisional player joins a Ranked event, is carried on League change and keeps counters across claim (AC10, AC13, AC15)
- `e2e/matches-registration.spec.ts`:
  - in-range member joins directly through the CTA and the quartet completes around them
  - out-of-range member requests, creator approves, placement starts at approval
  - public-community guest is approved, stays a non-member, and approve replays keep original anchors
  - two-quartet progression: the eighth acceptance completes Group 2 with promotion alerts
- `e2e/matches-results-review.spec.ts`:
  - opposing team approval confirms submitted group
  - result alerts lead through review, correction, fresh deadline and scheduled confirmation
- `e2e/matches-results.spec.ts`:
  - assign two groups and submit only one pending result
- `e2e/matches.spec.ts`:
  - publishing accepts the creator first, shows the event and broadcasts exactly once
  - an authenticated nonmember discovers the public event and image but receives no broadcast
  - invite_only stays invisible until an explicit invitation and never auto-registers
- `e2e/notifications.spec.ts`:
  - invitation journey with Push permission denied: badge, center, detail, acceptance and read persistence
  - anonymous notification deep link redirects to login with normalized next and returns to the same detail
  - offline center disables mutations and recovers; preferences round-trip all six push booleans
- `e2e/offline-mutations.spec.ts`:
  - offline join and approval show unsent state and reconnect never replays either command
- `e2e/onboarding.spec.ts`:
  - a new signup is blocked by onboarding, rejects invalid input, then lands on the dashboard
  - the dashboard allows profile edits but exposes no level control, and avatar uploads enforce MIME and size
  - an optional onboarding photo sits before the primary action and survives the profile reload
  - signing out navigates directly to login and protected routes stay gated
- `e2e/player-ratings.spec.ts`:
  - manual confirmation changes the level; Me, history and explanation show the stored numbers
- `e2e/privacy-requests.spec.ts`:
  - happy path: request, operator verification, armed worker erasure, history survives for another viewer
- `e2e/push-deep-links.spec.ts`:
  - signed-out tap preserves safe detail through login; foreign account receives no private target
- `e2e/push-preferences.spec.ts`:
  - keyboard activation prompts once, registers the device, and reload reconciles from the registry
  - reads the real PushManager through the registered worker without prompting
- `e2e/pwa.spec.ts`:
  - installs the worker without prompting or showing an update, and precaches only public assets
  - never stores authenticated navigations, SSR HTML, server functions or Supabase auth traffic
  - offline launches of a private URL show only the public document and recover on reconnect
  - account A then B in one browser: private responses stay uncacheable and no prior identity survives offline or back navigation
- `e2e/realtime-convergence.spec.ts`:
  - a join in one client reaches the organizer view without a reload
  - a withdrawal promotes the Reserve into the second quartet and the cutoff forms the groups in every mounted client
- `e2e/release-accessibility.spec.ts`:
  - Home, discovery, registration/Reserve, creation, rating, preferences and authorized diagnostics
- `e2e/release-integrity.spec.ts`:
  - membership to selected Home to Ranked League event, two quartets and a Reserve, reviewed results, rating, standings and recipient notification
- `e2e/result-amendments.spec.ts`:
  - Friendly correction publishes with no rating events and the Incomplete original gains them once corrected
- `e2e/result-repairs.spec.ts`:
  - failed publication survives reload, admin retries, original facts remain auditable and retry is idempotent
- `e2e/statistics.spec.ts`:
  - dashboard to player, partner pair, opponent head-to-head and group detail keep the scope
  - community filters apply through the form, write the URL and replay on back/forward

Also keep: the 7 visual smoke tests from unit 2 (they are not part of this cut), and the 3 functional auth tests moved into `auth-return.spec.ts` in unit 2 only if they are in the list above (otherwise delete).
Evidence: knip, typecheck, lint, format, `pnpm test:unit`, `pnpm test:e2e` on all remaining specs (use full `pnpm test:e2e` once at the end), count of remaining E2E tests (target ~67 functional + 7 visual), covering-test table.

## Unit 4: PAF-244 Reduce E2E CI lanes from 6 to 2

After units 2-3 only 76 E2E tests remain (~69 functional, 7 visual). Target topology: two lanes, `functional` (every non-serial spec, visual smoke tests included, no `--grep`/`--grep-invert`) and `serial` (SERIAL_SPECS whole, as today). Drop `visual-N` lanes, `VISUAL_SHARDS`, `FUNCTIONAL_LANES`/`planGroups` weight balancing and `SPEC_WEIGHTS` if nothing needs them; keep `VISUAL_GREP` only for `pnpm test:e2e:fast`. Keep the rating-lock rule satisfied: `RATING_LOCK_SPECS` members must not contend inside one worker pool (player-ratings, result-amendments in the functional lane run on 2 workers; check the lock behavior with the implementer, keep serial specs in the serial lane). Re-check which specs still need SERIAL_SPECS now that the tests that required it are gone (e.g. `notifications.spec.ts` mark-all cutoff test was deleted): move a spec out of serial only with evidence it does not read global rating/statistics/repair state.

Update: `scripts/e2e-shards.mjs`, `.github/workflows/ci.yml` (matrix `lane: [functional, serial]`, the "Require all six lane reports" check -> two, comments), `scripts/complete-check.mjs` if it mirrors lanes, `docs/ci.md`, `test/e2e-shards.test.ts`, `test/ci-workflow.test.ts`, `test/complete-check.test.ts`. Keep job names `checks`, `e2e-report`; `checks` must still require every phase.
Evidence: unit tests for those files, typecheck/lint/format/knip, `node scripts/e2e-shards.mjs functional|serial` output lists every spec exactly once, `pnpm test:e2e:fast` args still exclude visual.

## Unit 5: PAF-245 Trim per-PR integration run and add E2E policy

- E2E policy: added to `AGENTS.md` (done by the orchestrator, uncommitted until this unit's commit).
- Decision (user): implement the nightly. Saving is small (~70s of test time over two shards: privacy-restore-rehearsal 13s, privacy-restore-isolation 9s, release-integrity 18s, release-integrity.performance, statistics.performance 15s, statistics.migration-up 5s, statistics.relationship-pagination 7s, account-erasure.migration-up 3s), so keep the mechanism minimal.
- Mechanism: a list of "heavy" integration files in `integration-partition.ts` (or similar single source). Per-PR/push CI and the default local `pnpm test:integration` exclude... NO: local `pnpm test`/`complete-check` must still run everything (the local gate is the delivery gate). Only CI per-PR shards exclude them (env switch, e.g. `INTEGRATION_SKIP_HEAVY=1` set in ci.yml for the integration job). A scheduled workflow (`.github/workflows/nightly-integration.yml`, cron + workflow_dispatch) starts the test stack the same way (reuse `.github/actions/supabase-start`), runs only the heavy files, and uploads the report. `scripts/ci-integration-shards.mjs` discovery/verify must account for the excluded files so `integration-coverage` still proves each non-heavy file ran exactly once, and a test must prove heavy ∪ per-PR = all files with no overlap.
- Read `docs/ci.md` first; update it. Keep `checks` aggregate unchanged. The nightly must not be required by branch protection and must fail visibly (a failing scheduled run).
