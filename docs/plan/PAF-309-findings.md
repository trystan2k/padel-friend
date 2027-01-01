# PAF-309 findings ledger

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| -- | -- | -- | -- | -- | -- | -- | -- | -- |
| C1 | minor | required | MatchInvitationPanel.tsx | Invitation implies accepting secures a place when approval is needed | fixed | implementer | 1 | Panel test; UX re-review passed |
| C2 | minor | required | use-match-registration.ts | Fast device clock closes requests early | fixed | implementer | 1 | Skewed-clock controller test |
| C3 | minor | required | PlaceRequestsPage.tsx | False "was not declined" and "is in" messages | fixed | implementer | 1 | Page tests |
| C4 | nit | required | use-match-registration.ts | Unused queue retry and lastAction | fixed | implementer | 1 | Removed |
| C5 | nit | required | e2e/matches-registration.spec.ts | Stale comment | fixed | implementer | 1 | Removed |
| C6 | minor | related | MatchRegistrationPanel.tsx, MatchDetailPage.tsx | Player panel closing time used device clock | fixed | implementer | 1 | Skewed-clock panel test |
| U1 | major | required | PlaceRequestsPage.tsx | "Add to reserve" name lacks visible label (WCAG 2.5.3) | fixed | implementer | 1 | Page test per language; re-review |
| U2 | minor | related | StatStrip | Wrapped closing date hides invitation line behind bar | fixed | implementer | 1 | Panel test; re-review accepted remaining overlap |
| U3 | minor | related | MatchInvitationPanel.tsx | Accepting announces two messages | fixed | implementer | 1 | Panel test; re-review |
| U4 | minor | required | MatchInvitationPanel.tsx | Focused status titles lack token focus ring | fixed | implementer | 1 | Tests; re-review |
| U5 | minor | required | PlaceRequestsPage.tsx | Wrong icon for "No level yet" | fixed | implementer | 1 | Page test; re-review |
| U6 | minor | required | MatchOverview.tsx | Accepted hero says "4/4 playing", frame says "Full" | fixed | implementer | 1 | Panel test; re-review |
| U7 | minor | related | MatchManagementUnavailable.tsx | Unavailable screen can take focus back | fixed | implementer | 1 | Unit test |
| U8 | minor | required | RequestCard.tsx | Card error notice has no frame | fixed | user | 1 | User approved; frame oq6t1; re-review |
| U9 | nit | required | locales | Unused invitations.pill.reserve key | fixed | implementer | 1 | Removed |
| U10 | minor | optional | status-badge.styles.ts | Dark hero pills lose shape | observed | designer | 1 | Text 9.16:1 passes AA; tokens match frame |
| U11 | nit | unrelated | provisional-badge.styles.ts | Badge icon 10px, Pencil 14px | observed | - | 1 | Pre-existing |
| D1 | minor | required | stat-strip.styles.ts | Price splits mid-number at 360px | fixed | implementer | 2 | Panel test pt-BR EUR/BRL; screenshots |
| D2 | nit | required | e2e/matches.spec.ts | Comment overstates viewport check | fixed | implementer | 2 | Comment corrected |
| D3 | minor | optional | MatchInvitationPanel.tsx | Long approval text or long names put the invitation line under the bar at 390px | observed | designer | 2 | Page scrolls; bar states the condition |
| A1 | minor | required | MatchDetailPage.tsx | Differences from Pencil: organizer bar/tools kept (PAF-358 unbuilt); approval-required invitation variant; "Also playing"/reserve kept on invitation; invitation line under bar at 390px with long text | observed | user | 2 | Approved by user with PR approval, frames fRHJZ, YpxUC, Fyhbv, c27ucrt |
| R1 | minor | required | _protected.matches.$eventId.requests.tsx | Non-organizer with unreadable management read saw a looping load error | fixed | implementer | 3 | Route test fails before, passes after (oc-review) |
| R2 | minor | optional | PlaceRequestsPage.tsx:557 | Reported dead Retry after forbidden | dismissed | - | 3 | MatchUnavailable draws Retry only with loadError true; assertion added |
| R3 | nit | optional | PlaceRequestsPage.tsx:279 | Summary fallback after unusual approval outcome | dismissed | - | 3 | not_playing only after cutoff (page shows closed); position and participation come from one roster row |
| V1 | minor | required | PlaceRequestsPage.tsx | Focus lost to the page heading after a refused approval (feature verification) | fixed | implementer | 4 | Page test fails before, passes after |
| V2 | nit | required | MatchDetailPage.tsx | Leave text after accepting into a playing group differs from frame c27ucrt; filling group keeps frame CUYgo | fixed | implementer | 4 | Invitation panel test for both states |
| V3 | minor | required | RequestCard.tsx | Disabled Decline faded, frames MNJjn and a3fWM draw it unfaded | fixed | implementer | 4 | Request card test; visual check |
| V4 | minor | required | MatchOverview.tsx | Organizer with a place: facts strip, average line and "Full" differ from frames fRHJZ and YpxUC | fixed | implementer | 4 | Match detail tests, other players unchanged; visual check |
| A2 | nit | optional | RequestCard.tsx | Changed card keeps "Decline" (feature verification; frame lscRN updated) | observed | user | 4 | Owner accepted |
| A3 | nit | optional | MatchOverview.tsx | Organizer with a short group keeps the "Needs N more" pill (frame fRHJZ updated) | observed | user | 4 | Owner accepted |
| A4 | minor | optional | MatchDetailPage.tsx | Organizer keeps the "You're in Group 1" card and the "All players" row, not drawn in fRHJZ and YpxUC | observed | user | 4 | Owner accepted |
| A5 | minor | required | MatchDetailPage.tsx | Organizer detail keeps the Details card, not drawn in fRHJZ/YpxUC | observed | user | 4 | Accepted by user after verification |
