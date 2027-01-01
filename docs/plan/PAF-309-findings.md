# PAF-309 findings ledger

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| -- | -- | -- | -- | -- | -- | -- | -- | -- |
| C1 | minor | required | MatchInvitationPanel.tsx:208 | Invitation implies accepting secures a place when approval is needed | open | implementer | 1 | Epic AC: never promise a place |
| C2 | minor | required | use-match-registration.ts:283 | Fast device clock closes requests early | open | implementer | 1 | PAF-314: server time decides |
| C3 | minor | required | PlaceRequestsPage.tsx:193 | False "was not declined" and "is in" messages | open | implementer | 1 | Introduced |
| C4 | nit | required | use-match-registration.ts:352 | Unused queue retry and lastAction | open | implementer | 1 | Introduced |
| C5 | nit | required | e2e/matches-registration.spec.ts:364 | Stale comment | open | implementer | 1 | Introduced |
| U1 | major | required | PlaceRequestsPage.tsx:524 | "Add to reserve" name lacks visible label (WCAG 2.5.3) | open | implementer | 1 | Introduced |
| U2 | minor | related | MatchOverview.tsx:376 | Wrapped closing date hides invitation line behind bar | open | implementer | 1 | Introduced |
| U3 | minor | related | MatchInvitationPanel.tsx:182 | Accepting announces two messages | open | implementer | 1 | Introduced |
| U4 | minor | required | MatchInvitationPanel.tsx:147 | Focused status titles lack token focus ring | open | implementer | 1 | Introduced |
| U5 | minor | required | PlaceRequestsPage.tsx:508 | Wrong icon for "No level yet" | open | implementer | 1 | Frame kjW3V |
| U6 | minor | required | MatchOverview.tsx:190 | Accepted hero says "4/4 playing", frame says "Full" | open | implementer | 1 | Frame c27ucrt, user decision 4 |
| U7 | minor | related | PlaceRequestsStates.tsx:74 | Unavailable screen can take focus back | open | implementer | 1 | Page newly depends on it |
| U8 | minor | required | RequestCard.tsx:164 | Card error notice has no frame | open | user | 1 | Approval asked |
| U9 | nit | required | locales translation.json | Unused invitations.pill.reserve key | open | implementer | 1 | Same as C4 second half |
| U10 | minor | optional | status-badge.styles.ts:22 | Dark hero pills lose shape | observed | designer | 1 | Text 9.16:1 passes AA; tokens match frame |
| U11 | nit | unrelated | provisional-badge.styles.ts:4 | Badge icon 10px, Pencil 14px | observed | - | 1 | Pre-existing |
