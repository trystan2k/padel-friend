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
| U6 | - | required | docs/design/padel-friend-clubhouse.pen | Design file update | open (caller) |
| U7 | minor | required | src/features/app-shell/pull-gesture.ts:59 | iOS bounce on the first downward move | fixed |
