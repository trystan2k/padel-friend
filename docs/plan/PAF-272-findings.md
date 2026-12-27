# PAF-272 findings ledger

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| U1 | major | required | src/features/home/HomeSections.tsx:117 | Open-match count capped at 2 | fixed | implementer | 1 | PAF-275: real number of open places |
| U2 | minor | required | src/features/home/level-card.styles.ts:68 | Wrapped ranking row loses padding | fixed | implementer | 1 | zIw09 |
| U3 | minor | required | src/components/ui/CourtLineup/court-lineup.styles.ts:59 | Avatars touch court lines | fixed | implementer | 1 | oJdvY |
| U4 | minor | required | src/features/home/level-card.styles.ts:10 | Level chart not end-aligned | fixed | implementer | 1 | zIw09 |
| U5 | minor | required | src/components/ui/CommunitySwitcher/community-switcher.styles.ts:22 | Switcher compact rules differ on Home | fixed | implementer | 1 | EzerL |
| U6 | minor | related | src/features/home/home-format.ts:75 | Deadline omits differing timezone | fixed | implementer | 1 | Consistent with other Home dates |
| U7 | minor | related | src/features/matches/MatchRosterCard.tsx:86 | Own initials from "You" | fixed | implementer | 1 | Conflicts with court on same page |
| U8 | nit | required | src/features/home/HomeSections.tsx:240 | Score breaks inside a set | fixed | implementer | 1 | New screen |
| U9 | nit | optional | src/features/home/NextMatchCard.tsx:150 | Wrapped line starts with separator | observed | - | 1 | Preference |
| U10 | nit | related | src/features/home/LevelCard.tsx:98 | Accessible rank name omits visible text | fixed | implementer | 1 | Voice control |
| U11 | nit | related | src/features/matches/match-pairs.styles.ts:51 | Pairs status line lacks type tokens | fixed | implementer | 1 | New UI |
| U12 | nit | optional | src/features/home/home-format.ts:97 | Card date capitalisation in es, pt-BR | observed | - | 1 | Locale formatting |
| C1 | minor | required | src/features/matches/MatchPairsSection.tsx:44 | Refresh swaps players under open sheet | fixed | implementer | 1 | Unchosen split can be stored |
| C2 | minor | related | src/features/home/home.server.ts:358 | Failed open-matches read hides next match | fixed | implementer | 1 | PAF-274: sections settle alone |
| C3 | minor | required | src/features/home/home-model.ts:108 | Reserve shown as queued after cutoff | fixed | implementer | 1 | Contradicts Match detail |
| C4 | minor | required | test/release-integrity.performance.integration.test.ts:262 | Calls per Home read not recorded | fixed | orchestrator | 1 | Measured 10.35 -> 12.75; goes in development log |
| C5 | minor | required | test/matches.planned-pairs.integration.test.ts:316 | Reconfirmation test never reconfirms | fixed | implementer | 1 | Coverage gap |
| C6 | nit | required | test/home.reads.integration.test.ts:302 | Fixture cleanup not in finally | fixed | implementer | 1 | Leak on failure |
| C7 | nit | required | src/features/matches/MatchDetailPage.tsx:183 | Comments run together | fixed | implementer | 1 | Introduced |
| O1 | nit | optional | src/components/ui/Avatar | Initials overflow when only font tokens doubled | observed | - | 1 | Browser zoom scales circles; initials decorative |
| C8 | nit | required | src/features/matches/MatchPairsSection.tsx:53 | Failed roster refresh reported as players changed | fixed | orchestrator | 2 | Null roster skips the comparison; section test added |
| O2 | nit | optional | src/components/ui/CourtLineup/court-lineup.styles.ts:60 | Court players 2px lower than oJdvY | observed | - | 2 | Keeps narrow courts clear of lines |
| OC1 | minor | related | src/features/home/home.server.ts:204 | Reserve-only matches can hide joinable ones | fixed | orchestrator | 3 | Ranked after matches with a place; kept per PAF-274 "show only the date"; server test |
| OC2 | minor | optional | src/features/home/home.server.ts:208 | Timezone read uses match creation options | dismissed | - | 3 | PAF-274 step 5 names this reader; settings has no browser grant; +1 call measured |
| OC3 | minor | related | src/features/home/home.server.ts:196 | Failed later page can hide joinable matches | fixed | orchestrator | 4 | Check counts only matches with a free place; server test |
| OC4 | minor | optional | src/features/home/HomeSections.tsx:119 | "No match planned yet" shown when the places read failed | dismissed | - | 5 | Card concerns the next match, which was read; places section shows its own error; planned behaviour; wording accepted by the user |
| H1 | minor | unrelated | .github/workflows/opencode-review.yml:175 | Installer download failure hidden by pipe | fixed | orchestrator | 5 | Added to this PR at the user's request; pipefail and curl retry |
