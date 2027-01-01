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
