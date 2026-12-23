# PAF-263 findings ledger

C = code review, U = UX/UI review.

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C1/U2 | minor | required | src/root.styles.ts:27 | Header controls use calc instead of --space-24 | fixed | orchestrator | 1 | AC2 |
| U1 | minor | required | public-homepage.styles.ts | Footer hairline not rendered (border shorthand dropped) | fixed | orchestrator | 1 | 1px solid in browser; unit test |
| C2 | nit | related | test/privacy.test.tsx | Route head title only tested in fallback locale | fixed | orchestrator | 1 | es case added |
| C3/U3 | minor | related | public-homepage.styles.ts | Footer floats on tall viewports | fixed | orchestrator | 1 | footer bottom = 1300 at 1280x1300 |
| U4 | minor | related | privacy-policy.styles.ts | Page shell duplicated across both pages | fixed | orchestrator | 1 | src/components/public-page.styles.ts |
| C4 | nit | optional | src/features/auth/InviteConfirmation.tsx:111 | Raw mailto anchor could use TextAnchor | observed | - | 1 | out of page scope |
| U5 | nit | optional | privacy-policy.styles.ts | list-style none may drop list semantics in Safari | observed | - | 1 | pre-existing, untested |
| U6 | nit | unrelated | src/components/accessibility.styles.ts:20 | Skip link outline skips focus tokens | observed | - | 1 | pre-existing |
| U7 | nit | unrelated | src/routes/__root.tsx | "Padel Friend" vs "Padel Friends" | observed | - | 1 | awaiting user |
| U8 | nit | unrelated | community-invitation.styles.ts:46 | Border shorthand may be dropped | observed | - | 1 | unverified; also record-match-result.styles.ts:123, notification-center.styles.ts:55 |
| O1 | nit | related | test/public-homepage.ui.test.tsx:155 | Hairline test asserts on source text | fixed | orchestrator | 2 | asserts compiled StyleX classes; fails with shorthand |
| O2 | nit | related | src/features/privacy/PrivacyPolicy.tsx:28 | Title effect duplicates route head | dismissed | - | 2 | locale switch does not invalidate the router, so head is not re-run; both use privacyDocumentTitle |
| O3 | minor | required | src/locales/*/translation.json:183 | `auth.welcomeBrand` still "PADEL FRIENDS" | fixed | orchestrator | 3 | renamed in en, es, pt-BR; case-insensitive grep clean |
| O4 | nit | related | docs/privacy-request-runbook.md:54 | Email templates use the old brand name | fixed | orchestrator | 3 | renamed |
| G1 | minor | unrelated | test/matches.results.page.test.tsx:479 | Focus assertion failed once in complete-check | observed | - | 3 | unit rerun 5832/5832; file untouched |
