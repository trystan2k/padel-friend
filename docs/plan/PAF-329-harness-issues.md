# PAF-329 harness issues

- PAF-331: `pnpm test:stack:reset` without `--stack=a` also resets stack B when it is up, although `AGENTS.md` describes B as usable by another session at the same time. It wiped B's data once while PAF-332 may have been using it. Use `--stack=a` when two sessions split the stacks.
- PAF-331: `psql` is not installed on this machine; ad-hoc SQL needs `docker exec -i supabase_db_padel-friend-test psql -U postgres`.
- PAF-330: shared components have no gallery route, so the visual check before any screen uses them needs a throwaway Vite harness at the repo root (deleted afterwards).
- PAF-330: `vitest related` on shared UI files also selects DB integration suites (`matches.management.notifications.integration.test.ts` fails without a stack), which a session told not to touch the DB cannot tell apart up front.
- PAF-331: `push.outbox.integration.test.ts` "overlapping claimants skip locked jobs" failed once in the full suite (claimed a second, leftover job) and passed in the rerun; it does not isolate itself from queued jobs of earlier files.
- PAF-332: full `pnpm test:integration` failed 30 tests in 6 result-correction/replay/dispute files on stack B only: a repair job left retryable by an earlier file was claimed by the stack's cron scheduler (15:20) and held the single running slot until 15:27, so every claim answered `busy`. The 6 files passed 52/52 when rerun.
- PAF-332: `pnpm exec vitest run <integration file>` skips every test without saying why (no test env); integration files need `pnpm test:integration <files>`.
- PAF-333: a player without a level cannot be produced with data for the `Q65VP` visual check (deleting the rating row makes the protected app fail with `INCOMPLETE_PLAYER_STATE`); it took a temporary SQL wrapper around `get_community_skill_ranking` that nulls `self`.
- PAF-333: there is no fixture for levels, rank movement or League records, so the visual check needs ad-hoc SQL against several check constraints (`highest_not_below_current`, `global_player_ratings_v1_state`).
- PAF-334: plan step 5 did not mention `app-shell.ts`, which hid the bottom bar on the Leagues index; only a screenshot showed it.
- PAF-334: seeding a closed League for the visual check needs `create_request_id`, `create_input` and a `league_standings_snapshots` row (no row, no finishing place), and `sql()` takes one statement per call.
- PAF-335: a League only becomes `period_locked` in the fixtures when `publish` gets `competition: 'ranked'`; with `leagueId` alone it silently publishes an unranked Match without the League.
- PAF-335: `src/styles.css` and the tokens set no `color-scheme`, so native controls (date picker glyph and popup) stay light in the dark theme; the date fields draw their own glyph, the popup is unchanged.
- PAF-336: no League state without the viewer's row can be produced with data for the F9 visual check (every active member is in the live table); it took a temporary SQL wrapper around `league_standings_entries`.
- PAF-336: the Read tool can show a stale image when a screenshot is overwritten at the same path; list file times or clear the folder before reading.
- PAF-336: the design map does not settle d6ANDN (heading "Laura leads by 2 wins", hero "8 weeks so far") against the PAF-332 heading rule and F9; the implementer had to choose.
- PAF-337: the check constraint `league_standings_snapshots_correction_provenance` and real match confirmations make a corrected or former-participant League impractical to seed for screenshots; the visual check used a throwaway spec that dropped the constraint and stubbed `league_actor_has_participation` (stack A reset afterwards).
