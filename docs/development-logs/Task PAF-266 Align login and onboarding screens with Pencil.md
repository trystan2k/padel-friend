---
title: Task PAF-266 Align login and onboarding screens with Pencil
type: development-log
permalink: development-logs/task-paf-266-align-login-onboarding-pencil
---

# PAF-266 Align login and onboarding screens with Pencil

## Metadata

- Task: PAF-266 (sub-issues PAF-267, PAF-268, PAF-269, PAF-270)
- Date: 2026-12-23
- Project: PadelFriend
- Branch: `feature/PAF-266-align-login-onboarding-pencil`
- Commits: `c7e5cb67`, `fcb3f96b`, `3af80640`, `05c15922`, `e922b877`, `8b5ff5da`

## Objective

Fix the unpinned create account bottom bar and the privacy link on auth pages, and remove the other differences between the login/onboarding screens and the Pencil group "Login & Onboarding".

## Implementation summary

- **Auth screens (PAF-267):** privacy link removed from login, create account and forgot password; sticky bars always reserve scroll padding; language/theme controls on login; password show/hide; resend row and mail icon on check inbox; intro and back button on new password; Google sign-up on create account.
- **Confirm email (PAF-268):** new screen with resend and countdown; `/auth/callback` accepts `token_hash` with `type=signup`, so links work on another device and keep the return path; signup email template; hosted setup steps in `INITIAL_SETUP.md`.
- **Player setup (PAF-269):** rebuilt to the frame (sections, level stepper, avatar picker, bordered fields, day and time chips). Claim layout kept separate.
- **Communities (PAF-270):** shorter option descriptions and join policy label, search icon and button sizes.

## Files changed

See `git diff origin/main..HEAD`. Main areas: `src/features/{auth,player,community}`, `src/components/ui`, `src/routes`, `src/locales`, `supabase/`, `test/stack/supabase/`, `docs/design`, `test/`, `e2e/`.

## Key decisions

- User: all four units in one delivery; add Google button and password eye button; remove the sign-in row on create account; dashboard as new password back target.
- User: email link stays valid 1 hour; the link opens a "Confirm email" button page; only the level names already in code (Beginner, Expert); copy follows what the code does.
- "Open email app" not built: browsers cannot reliably open an inbox.

## Validation performed

- Unit, typecheck, lint green per unit; signup/invite/provisional integration tests green.
- E2E subsets green. Full E2E after PAF-267: 75 passed, 1 failed (`matches-results`, one extra notification), passed alone on rerun.
- Code review and UX review of the whole diff; findings in `docs/plan/PAF-266-findings.md`.
- Final `pnpm complete-check`: see the PR.

## Risks and follow-ups

- **Hosted Supabase, before release:** confirm email on, link lifetime 3600 s, Site URL, SMTP with link tracking off, 60 s email interval. **After deploy only:** paste the signup template, then test with two devices (`INITIAL_SETUP.md` 2.5).
- Two sticky bars on one page share one scroll padding value.
- Fixed at the user's request: join failure copy no longer mentions fields; focus moves to "Go to dashboard" after creating a community.
- Harness: a reviewer printed two production secrets into its session transcript; they should be rotated.
