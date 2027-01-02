# PAF-329 findings ledger

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| U1 | major | required | src/locales/es/translation.json:3486 | es and pt-BR say "competitive" where only ranked matches count (also :3256, :3505; pt-BR same) | fixed | implementer | 1 | UX review |
| U2 | minor | required | src/locales/es/translation.json:3471 | Missing singular forms in toQualify and record | fixed | implementer | 1 | UX review |
| U3 | minor | required | src/features/community/community-surface.styles.ts:19 | Overview content inset 20px under a 24px head | fixed | implementer | 1 | UX review |
| U4 | minor | related | src/features/leagues/LeagueStandings.tsx:120 | Hand-drawn load error (also LeagueStandingsHistory.tsx:197) | fixed | implementer | 1 | UX review |
| U5 | minor | required | src/features/leagues/standings-table.styles.ts:38 | Names break mid-word at 320px | fixed | implementer | 1 | UX review |
| U6 | nit | required | src/features/leagues/season-hero.styles.ts:31 | Season end date wraps out of place at 320px | fixed | implementer | 1 | UX review |
| U7 | nit | required | src/features/leagues/league-hero-text.ts:51 | "06:38 PM" beside "7:00 PM" | fixed | implementer | 1 | UX review |
| U8 | minor | unrelated | src/features/community/CommunitySurface.tsx:99 | "Unavailable" metric breaks mid-word at 320px | observed | PAF-346 | 1 | Pre-existing metric block |
| C1 | minor | required | src/features/leagues/LeagueDetailPage.tsx:86 | Edit form vanishes silently when the league closes while editing | fixed | implementer | 1 | Code review |
| C2 | minor | required | src/routes/_protected.community.$communityId.leagues.$leagueId.tsx:16 | Out-of-range ?version= shows an error | fixed | implementer | 1 | Code review |
| C3 | nit | required | src/locales/en/translation.json | Unused key leagues.standings.unavailable | fixed | implementer | 1 | Code review |
| O1 | minor | unrelated | design tokens (--border-width-md) | 1.5px border computes as 1px in Chromium, app-wide | observed | - | 1 | Pre-existing; found in PAF-338 |
| U9 | minor | required | src/features/leagues/podium.styles.ts | Podium names break mid-word at 320px | fixed | implementer | 1 | Found during fix round; tests in leagues.podium |
| D1 | major | required | src/features/leagues/season-hero.styles.ts:43 | Time left no longer centred when the season row fits | fixed | implementer | 2 | Delta UX review; tests in leagues.season-hero |
| D2 | minor | required | src/features/leagues/LeagueStandings.tsx:128 | Standings load error does not name what failed | fixed | implementer | 2 | Delta UX review |
| D3 | nit | required | src/features/leagues/LeagueDetailPage.tsx:63 | Closed-while-editing message wrong | fixed | implementer | 2 | Delta UX review |
| CI1 | major | required | e2e/league-standings.spec.ts | league-light snapshot differs by 286px on Linux | fixed | implementer | 3 | maxDiffPixelRatio 0.002, tightest budget already in repo |
| CI2 | minor | related | e2e/privacy-requests.spec.ts:324 | One sweep can answer wait while an older transaction is open | fixed | implementer | 3 | Test sweeps until closed; pre-existing |
| CI3 | major | related | test/helpers/result-replay-fixtures.ts | Leaked stale statistics projection fails ranks test | fixed | implementer | 3 | Suites realign projection |
| S1 | major | related | src/features/leagues/league-standings-decoders.ts | Standings rejected after account erasure (tie order on former refs) | fixed | implementer | 3 | Pre-existing on main; failing test first |
| OC1 | minor | required | supabase/migrations/20270104100000_skill_rank_history_rebuild.sql:10 | Half-applied state if rebuild times out | fixed | orchestrator | 3 | Manual recovery step added to PR release notes; production under 100 members |
| OC2 | nit | required | src/routes/_protected.community.$communityId.leagues.$leagueId.tsx:23 | Non-string ?version coerced to a number | fixed | orchestrator | 3 | Test in leagues.detail-route |
| OC3 | minor | required | test/release-integrity.integration.test.ts:87 | Unguarded realignment can skip suite cleanup | fixed | orchestrator | 4 | try/finally |
| OC4 | minor | required | test/helpers/result-replay-fixtures.ts:199 | Realignment does not refresh rank history | fixed | orchestrator | 4 | statistics_rank_refresh added; statistics_publish takes the lock itself, so no lock issue |
| OC5 | minor | required | test/release-integrity.integration.test.ts:90 | A failing delete can still skip cleanup | fixed | orchestrator | 5 | nested try/finally |
| V1 | major | required | src/components/ui/RankHero, src/features/leagues/standings-table.styles.ts | Names break mid-word (PAF-430) | fixed | implementer | 6 | Verify scenario 12 |
| V2 | major | related | src/routes (league pages) | Refused league page answers HTTP 500 (PAF-431, also on main) | fixed | implementer | 6 | Verify scenario 02; loader test |
| V3 | minor | required | src/features/leagues | Information the frames do not have (PAF-432) | fixed | implementer | 6 | Owner: follow the frames |
| OC6 | minor | optional | src/features/leagues/leagues-tab.ts:27 | Refused league pages answer 200, not 404 | dismissed | orchestrator | 7 | Same convention as the ranking and other community pages; pages are behind sign-in |
| OC7 | minor | required | src/components/ui/RankHero/gap-positions.ts:27 | Middle stop could overlap below a 220px line | dismissed | orchestrator | 7 | At the 272px minimum container the line is 232px (20px card padding each side) |
| OC8 | minor | optional | src/features/leagues/LeagueFinalPage.tsx:210 | Statistics row shows when the standings read failed | dismissed | orchestrator | 7 | Intended: parts fail alone; the row is hidden only when the table is known to have no results |
