# PAF-266 findings ledger

| ID | Sev | Scope | Location | Finding | Status |
| -- | -- | -- | -- | -- | -- |
| CR1 | minor | related | invite-confirmation.server.ts:220 | Stale confirmation submit returns blank 403 | fixed |
| CR2 | minor | required | auth.confirm-invite.tsx:15 | Unknown `kind` crashes the page | fixed |
| CR3 | nit | related | invite-confirmation.server.ts:239 | Failed session check reported as expired link, `next` dropped | fixed |
| CR4 | nit | required | PAF-20-account-design-deviation.md | Superseded note missing | fixed |
| UX1 | major | required | confirm-email.styles.ts:119 | Resend countdown dimmed below contrast | fixed |
| UX2 | minor | required | ConfirmEmail.tsx:186 | Security check copy wrong on resend | fixed |
| UX3 | minor | required | InviteConfirmation.tsx:213 | "Keep current account" shown when signed out | fixed |
| UX4 | minor | required | confirm-email.styles.ts:25 | Email card taller than frame | fixed |
| UX5 | nit | required | confirm-email.styles.ts:47 | Short email breaks mid-word at 320px | fixed |
| UX6 | nit | related | text-field.styles.ts:41 | Password placeholders clipped at 320px | fixed |
| UX7 | minor | unrelated (user asked to fix) | en/translation.json:86 | Join failure copy mentions fields and refresh | fixed |
| UX8 | minor | unrelated (user asked to fix) | CommunityOnboarding.tsx:440 | Focus lost after community created | fixed |
| UX9 | nit | optional | .pen dSEX3 | Card meta in frame is stale | fixed |
| OC1 | minor | related | InviteConfirmation.tsx | Sign-up expired/failed state drops return path | fixed |
| OC2 | minor | related | config.toml, INITIAL_SETUP.md | Link lifetime is global, docs said sign-up only | fixed |
| OC3 | nit | optional | auth.invite-confirmation.test.tsx:318 | Possible assertion gap for failed state | dismissed: that state renders no form |
