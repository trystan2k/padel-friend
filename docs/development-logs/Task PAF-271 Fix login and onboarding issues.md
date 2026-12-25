---
title: PAF-271 Fix login and onboarding issues
type: development-log
permalink: docs/development-logs/task-paf-271-fix-login-and-onboarding-issues
---

# Development Log: PAF-271

## Metadata

- Task ID: PAF-271
- Date (UTC): 2026-12-25
- Project: padel-friend
- Branch: feature/PAF-271-login-onboarding-fixes
- Commits: f3302a25, 773e6f12, 869c0cb6, 4fd6f052, dfb7fc4c

## Objective

- Fix four problems found in login/onboarding: 2 MB photo limit, no camera option, duplicated level field, three-language sign-up email.

## Implementation Summary

- Profile photos over 2 MB are downscaled in the browser; server and storage limits unchanged.
- "Take photo" opens the device's native camera on touch devices with a camera (onboarding and profile edit).
- Exact level field removed from player setup and claim screens.
- Sign-up confirmation email (subject and body) uses the sign-up language, else the invitation language, else English.

## Files Changed

- Photos: `src/features/player/{avatar-resize.ts,TakePhotoButton.tsx,PhotoHelp.tsx,OnboardingAvatar.tsx,AvatarUpload.tsx}` and styles
- Level: `src/features/player/PlayerOnboarding.tsx`
- Email: `src/features/auth/AccountSignup.tsx`, `supabase/{config.toml,templates/confirmation.html}` (and test stack copies), `INITIAL_SETUP.md`
- Privacy text: `privacy-content.ts`, locales, `docs/account-deletion-design.md`
- Design doc: `docs/design/onboarding-fields.md`; tests under `test/` and `e2e/`

## Key Decisions

- Native camera picker instead of in-app camera (user choice), so `Permissions-Policy` stays `camera=()`.
- Resize only profile photos (user choice); match and venue photos unchanged.
- Claim screen keeps slider only (user choice).
- Template only compares sign-up metadata, never prints it: the metadata is user-controlled.
- Linear sub-issues not created (free issue limit); all criteria live in PAF-271.

## Validation Performed

- typecheck, lint, format; unit 5915/5915; sign-up language integration 15/15; onboarding E2E 4/4.
- Independent code and UX reviews; ledger `docs/plan/PAF-271-findings.md`.
- Final `pnpm complete-check`: result recorded in the PR.

## Risks and Follow-ups

- Hosted Supabase: paste new subject and template after deploy (`INITIAL_SETUP.md` 2.5).
- Not tried on a physical phone: camera button, front camera, very large photos.
- Pencil helper text still says "up to 2 MB".
