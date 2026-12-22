# PAF-262 findings ledger

C = code review, U = UX/UI review.

| id  | severity | scope     | location | title | status | owner | iteration | disposition evidence |
| --- | -------- | --------- | -------- | ----- | ------ | ----- | --------- | -------------------- |
| C1  | major | required | src/features/matches/MatchResultReview.tsx:361 | Approve/Reject 160px tall in sticky bar | fixed | implementer | 1 | Introduced; AC7 |
| C2  | minor | related | src/features/matches/MatchResultRankedBlocked.tsx:45 | Correct-result link 160px flex-basis in column card | fixed | implementer | 1 | Line rewritten by delivery |
| C3  | minor | required | test/ui.clubhouse-primitives.styles.test.ts:28 | No unit touch-target coverage for Chip, IconButton, ListRow, OptionCard, CommunitySwitcher | fixed | implementer | 1 | AC6 |
| C4  | minor | required | test/auth.reset-password.styles.test.ts:4 | Test asserts unrelated file after warning moved to Notice | fixed | implementer | 1 | Introduced |
| C5  | nit | optional | src/components/ui/SegmentedControl/SegmentedControl.tsx:50 | Enter on radios/checkboxes no longer submits | observed | - | 1 | Standard Base UI behavior |
| U1  | major | required | src/features/matches/MatchResultRejectDialog.tsx:192 | Dispute/correction submit outlined, design solid red | fixed | implementer | 1 | Introduced; frame H6VcqC |
| U2  | major | required | src/components/ui/CommunitySwitcher/community-switcher.styles.ts:59 | Community name truncates at 390px and below | fixed | implementer | 1 | Introduced |
| U3  | minor | required | src/features/community/community-admin.styles.ts:569 | Community administration indented 20px | fixed | implementer | 1 | Introduced |
| U4  | minor | related | src/features/community/CommunitySurface.tsx:76 | Summary actions differ from Ex7RD pair | fixed | implementer | 1 | AC6 |
| U5  | minor | related | src/features/community/CommunitySurface.tsx:87 | Join requests should use warning Notice | fixed | implementer | 1 | AC5 |
| U6  | minor | related | src/features/community/CommunitySurface.tsx:114 | Upcoming matches card per row, text chevron | fixed | implementer | 1 | AC5, AC6 |
| U7  | nit | related | src/features/matches/MatchesPage.tsx:169 | Notice Retry should be size sm | fixed | implementer | 1 | |
| U8  | nit | required | src/components/ui/TextField/text-field.styles.ts:50 | Leading icon 20px/10px gap, design 16px/8px | fixed | implementer | 1 | AC6 |
| U9  | minor | unrelated | src/features/community/community-surface.styles.ts:5 | Legacy green focus ring beside --focus-* ring | observed | - | 1 | Pre-existing |
| U10 | nit | unrelated | src/locales/pt-BR/translation.json:311 | Win-rate label breaks mid-word at 320px | observed | - | 1 | Pre-existing |
| U11 | minor | required | src/features/community/community-surface.styles.ts:122 | Create match wraps at 390px, uneven heights | fixed | orchestrator | 2 | Padding 12px, stretched row |
| U12 | nit | required | src/features/community/community-surface.styles.ts | Time column width varies in 12h locales | fixed | orchestrator | 2 | 72px minimum width |
| O1 | minor | required | src/features/leagues/LeagueForm.tsx:192 | Locked-period end-mode cards not disabled | dismissed | orchestrator | 3 | RadioGroup disabled propagates to cards; test added in ui.option-card |
| O2 | nit | optional | src/components/ui/SegmentedControl/SegmentedControl.tsx:53 | Error description repeated on group and radios | dismissed | orchestrator | 3 | main set it on fieldset and each radio; radio copy is read on error focus |
| O3 | minor | related | src/components/ui/Notice/notice.styles.ts:20 | Amber warning contrast | dismissed | orchestrator | 3 | 5.20:1 light, 7.43:1 dark; matches frame msRTg |
| O4 | nit | optional | .serena/project.yml:209 | Commits an unset Serena key | dismissed | orchestrator | 3 | Committed on the user's explicit request |
