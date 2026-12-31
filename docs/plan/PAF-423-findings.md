# PAF-423 findings

| ID | Severity | Scope | Location | Finding | Status |
| -- | -- | -- | -- | -- | -- |
| R1 | major | required | src/lib/keep-page-on-lost-read.ts:56 | Old entity's data under a new URL after navigating during a lost re-read | fixed |
| R2 | major | required | src/lib/keep-page-on-lost-read.ts:63 | Lost request hides refusals, auth errors and redirects | fixed |
| R3 | major | required | src/lib/refresh-route.ts:47 | Page protection ends at the deadline while the read continues | fixed |
| R4 | major | required | src/lib/refresh-route.ts:32 | Server read failures returned as data count as fresh | fixed |
| R5 | major | required | src/features/notifications/NotificationDetailPage.tsx:287 | No re-read on return or pull | fixed |
| R6 | minor | required | src/features/app-shell/PullToRefresh.tsx:41 | "Page updated." announced for skipped or timed-out reads; retry inert on held pages | fixed |
| R7 | minor | required | src/features/matches/use-match-management.ts:64 | Unknown command outcome neither re-reads nor flags stale | fixed (record wizard excluded: a re-read remounts it and drops the typed result) |
| R8 | minor | related | src/features/community/CommunityAdminViews.tsx:434 | Admin post-command reads bypass refreshRoute | fixed |
| U1 | major | required | src/components/RefreshStatusProvider.tsx:124 | Fallback notice covered by language/theme chips, no safe-area inset, repeats a screen's own retry | fixed |
| U2 | major | required | src/components/RefreshStatusProvider.tsx | "Try again" gives no busy state or announcement; repeated failure silent | fixed |
| U3 | major | required | src/features/notifications/NotificationsPage.tsx:250 | Two warnings with two retries | fixed |
| U4 | minor | required | src/locales/{es,pt-BR} | Stale wording | fixed |
| U5 | minor | required | src/components/ui/AppHeader/AppHeader.tsx | Notice gutter differs from the header on Home/Matches | fixed |
| U6 | - | required | docs/design/padel-friend-clubhouse.pen | Design file update | fixed |
| U7 | minor | required | src/features/app-shell/pull-gesture.ts:59 | iOS bounce on the first downward move | fixed |
| N1 | major | required | src/lib/keep-page-on-lost-read.ts:55, awaiting-result-read | New `event.as_of` with old proposals releases held Approve/Reject | fixed (event, proposals and corrections are kept together; same change as N5, N6) |
| N2 | major | required | src/lib/keep-page-on-lost-read.ts:93 | Thrown `OPERATION_FAILED` on re-read replaces the page and drops typed settings | fixed |
| N3 | major | required | src/lib/use-page-reread.ts:13 | Stale notice follows to a freshly loaded page | fixed (the late-failure test also passed on the old code; kept as a guard) |
| N4 | major | required | src/lib/refresh-route.ts:33 | A replaced re-read resolves success | fixed (also stops its own deadline) |
| N5 | major | required | src/routes/_protected.matches.$eventId.tsx | Failed event read pairs old organizer facts with a new version | fixed |
| N6 | major | required | matches record and group report routes | Kept values win over a refusal; report shows not-found on the parent's failed read | fixed |
| N7 | major | required | src/lib/read-failures.ts:15 | Refusals recognised by a pattern | fixed (explicit list, tested against the features' lists) |
| U9 | minor | required | src/components/RefreshStatusProvider.tsx | Held pull text masks later failure announcements | fixed |
| U10 | minor | required | src/locales | Held copy | fixed |
| U11 | minor | required | src/components/RefreshStatusProvider.tsx | Own-retry screens hide the pull indicator; headerless pill has no top offset | fixed |
| U12 | minor | required | src/components/RefreshStatusProvider.tsx, frame `e6fnr` | No visible notice after a pull on a held page | fixed (with a stale warning already up, it keeps its retry and shows the held text) |
| U13 | minor | required | src/root.styles.ts, headerless error screens | Language/theme chips cover error text (pre-existing) | fixed (space reserved above the content on every headerless error screen) |
| D1 | minor | required | src/lib/use-route-refresh.ts:11 | Readers that stay mounted across a filter change keep the stale notice | fixed (address is part of the scope; League and match result readers too; a scope that was left starts clean) |
| D2 | minor | required | src/components/RefreshStatusProvider.tsx:80 | Held notice survives a later successful route read | fixed |
| U14 | minor | required | statistics error screens | Chips cover error screens; shared notice repeats their retry | fixed |
| U15 | minor | required | src/components/RefreshStatusProvider.tsx | A failed retry still says the page was kept | fixed |
| O1 | minor | related | src/lib/read-failures.ts:98 | OpenCode: a code `TypeError` on a re-read is swallowed without a trace | fixed (logged) |
| O2 | nit | - | src/features/app-shell/PullToRefresh.tsx:20 | OpenCode: imperative `overscroll-behavior` | dismissed: a global CSS rule would also remove the native gesture on signed-out pages, which have no replacement |
| O3 | minor | related | src/lib/keep-page-on-lost-read.ts:127 | OpenCode: warning also logged when offline | fixed |
| O4 | minor | related | test/router.lost-reread.test.tsx:78 | OpenCode: spy not restored on a failed assertion | fixed |
