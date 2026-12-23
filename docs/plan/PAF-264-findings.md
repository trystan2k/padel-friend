# PAF-264 findings

| id  | severity | scope    | location | title | status | owner | iteration | disposition evidence |
| --- | -------- | -------- | -------- | ----- | ------ | ----- | --------- | -------------------- |
| F1 | major | required | src/features/community/CommunityAdminViews.tsx:261 | Member sheet navigation resets roster scroll | fixed | implementer | 1 | Introduced: document scrolling; "no scroll regressions" AC |
| F2 | minor | related | src/components/ui/StickyHeader/page-runway.styles.ts | Page runway has no effect; remove | fixed | implementer | 1 | Introduced by this change |
| F3 | minor | required | src/components/ui/TabBar/tab-bar.styles.ts:108 | Onboarding scroll padding shorter than action bar | fixed | implementer | 1 | Introduced; focus never hidden AC |
| F4 | nit | related | statistics/level-review/league/account-deletion/admin page styles | Bar slides 4px before sticking | fixed | implementer | 1 | Visible only with sticky bar |
| F5 | nit | related | src/root.styles.ts:28 | Public controls off-centre when wordmark wraps at 320px | fixed | implementer | 1 | Pre-existing; controls-aligned AC |
| F6 | minor | optional | src/components/ui/StickyHeader/sticky-header.styles.ts:8 | Header stays pinned on very short viewports | observed | - | 1 | Spec requires header always sticky |
| F7 | minor | required | src/features/leagues/league.styles.ts:32, community-admin.styles.ts | Loading/error states without TopBar lost top inset | fixed | orchestrator | 2 | Introduced by F4 fix; source test failed before, passes after |
| F8 | nit | optional | src/components/ui/StickyActions/StickyActions.tsx:30 | Unexplained non-null assertion | fixed | orchestrator | 2 | Comment added |
