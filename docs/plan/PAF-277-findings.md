# PAF-277 findings ledger

| ID | Sev | Location | Finding | Scope | Status |
| --- | --- | --- | --- | --- | --- |
| F1 | major | `_protected.notifications.preferences.tsx` | Preloaded settings bypass `gcTime`, seed stale `push_enabled` | required | fixed |
| F2 | minor | `PushSetupPage.tsx` | Setup saves entry-time values, can undo in-flight change | required | fixed |
| F3 | minor | `test/notifications.center.test.tsx` | No page test for failed mark-read alert and stale notice with rows | required | fixed |
| U1 | major | NotificationRow, SwitchRow, TopBar, detail pill | Collapse at 200% | required | fixed |
| U2 | major | `scoreboard.styles.ts` | Third set leaves the card at 200% | required | fixed |
| U3 | major | `scoreboard.styles.ts` | Set columns lose the 8px gap | required | fixed |
| U4 | major | `notification-center.styles.ts`, SectionHeader | "Mark all read" overflows in es at 200% | required | fixed |
| U5 | minor | pt-BR translation | "Configurações" breaks mid-word at 320px | related | fixed |
| U6 | minor | `notification-center.styles.ts` | "Mark all read" looks active offline | required | fixed |
| U7 | minor | detail pages | Match times lack zone | related | fixed |
| U8 | minor | `PushSetupPage.tsx` | Repeated "Check again" gives no feedback | required | fixed |
| U9 | minor | `push-device-row.ts` | Device switch shows off when offline | required | fixed |
| U10 | minor | `NotificationDetailPage.tsx` | Offline message unstyled | related | fixed |
| U11 | minor | `NotificationResultOutcome.tsx` | "Team A won" has no matching label | required | fixed |
| U12 | nit | es/pt-BR translation | "Needs you" translated two ways | required | fixed |
| U13 | minor | top bar, scoreboard, pill | Narrow layout started too late | required | fixed |
| U14 | nit | pt-BR | Settings named two ways | required | fixed |
| U15 | nit | SectionHeader | Wrapped link touched card | required | fixed |
| U16 | nit | PwaInstallPanel | Failed install repeated the browser menu advice | required | fixed |
| U17 | nit | pwa.styles.ts, nFLou | Card title line height not snug | required | fixed |
| U18 | nit | notification-detail.styles.ts | "Read" pill indented at 281-287px | required | fixed |
| G1 | major | attention migration | Needs-you read grew quadratically with a recipient's notices (57014) | required | fixed |
| R1 | minor | notifications.functions.ts | Save returned `push_test_sent_at` to the browser (a direct RPC call still returns the caller's own times) | required | fixed |
| R2 | minor | push-test.server.ts | Unknown key id used up a daily test try | required | fixed |
| R3 | minor | PushSetupPage.tsx | Rejecting `enable()` would be labelled save failed: it cannot reject, errors are caught in push-controller | n/a | dismissed |
| R4 | nit | use-notification-attention.ts | "Needs you" read twice on entry | required | fixed |
| V1 | major | `NotificationRow.tsx`, `NotificationInboxRow.tsx`, `NotificationsPage.tsx` | Unread match and result rows lost the hidden "Unread" label (PAF-409); an outdated answer showed its message twice, above the groups and on the row | required | fixed |
| R5 | minor | test/notifications.center.test.tsx | No Unread assertion for rows linking to the notification detail | required | fixed |
