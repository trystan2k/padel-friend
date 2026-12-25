---
title: PAF-299 Handle expired and already-used signup confirmation links
type: development-log
permalink: docs/development-logs/task-paf-299-handle-expired-and-already-used-signup-confirmation-links
---

# Development Log: PAF-299

## Metadata

- Task ID: PAF-299
- Date (UTC): 2026-12-25
- Project: padel-friend
- Branch: `feature/PAF-299-signup-confirmation-expiry`
- Commits: `60a55b77` implementation, plus review-round commit (see `git log`)

## Objective

- Show an explicit expired/used sign-up confirmation page with a resend form instead of the generic login link error, while keeping GET as a non-consuming staging step.
- Let a repeat click of the same sign-up link in the confirming browser within the one-hour lifetime go straight to the normalized `next` path without re-verifying the token.
- Keep retryable verification failures on the pending confirmation and keep invitations and account-switch confirmation unchanged.

## Implementation Summary

- **Marker cookie and replay** (`src/features/auth/invite-confirmation.server.ts`): successful sign-up verification writes a short-lived (one-hour), `HttpOnly`, `SameSite=Lax` marker bound to the SHA-256 digest of the token hash and the verified account id. On HTTPS it uses `__Host-pf-signup-confirmed` with `Secure`; on HTTP it uses `pf-signup-confirmed`. A GET for `type=signup` with a matching, unexpired marker and current `getClaims()` account matching the marker redirects 303 to the normalized `next` without staging or calling `verifyOtp`.
- **Verification failure routing**: non-retryable sign-up verification errors clear the pending cookie and redirect to `/auth/confirm-invite?kind=signup&next=…` with no retry flag; retryable network/429/5xx failures keep the pending confirmation and redirect with `retry=1`. Invitation failures still route to `/login?authError=1` with normalized `next`.
- **Expired sign-up recovery UI** (`src/features/auth/SignupLinkExpired.tsx`): email input, Turnstile token, enumeration-safe resend result, cooldown through the existing check-inbox screen, and a sign-in link preserving `next`. Shared resend logic was extracted to `src/features/auth/signup-resend.ts` and reused by `ConfirmEmail`.
- **Retry notice** (`src/features/auth/InviteConfirmation.tsx`, `src/routes/auth.confirm-invite.tsx`): the pending confirmation shows a localized retry warning when redirected with `retry=1`.
- **Retired generic link error**: removed `linkError` handling from `/login`/`LoginWelcome` and removed the `linkFailed` copy.
- **Copy and icons**: updated expired/used copy in en, pt-BR and es, added `confirmRetryFailed`, and added the shared `triangle-alert` icon. Invite and sign-up status tiles now use shared icons.

## Files Changed

- Server: `src/features/auth/invite-confirmation.server.ts`
- UI: `src/features/auth/SignupLinkExpired.tsx`, `src/features/auth/signup-resend.ts`, `src/features/auth/InviteConfirmation.tsx`, `src/features/auth/ConfirmEmail.tsx`, `src/features/auth/LoginWelcome.tsx`, `src/features/auth/invite-confirmation.styles.ts`, `src/components/ui/Icon/Icon.tsx`
- Routes: `src/routes/auth.confirm-invite.tsx`, `src/routes/login.tsx`
- Locales: `src/locales/en/translation.json`, `src/locales/pt-BR/translation.json`, `src/locales/es/translation.json`
- Tests: `test/auth.callback.test.ts`, `test/auth.signup-confirmation.integration.test.ts`, `test/auth.invite-confirmation.test.tsx`, `test/auth.signup-link-expired.test.tsx`, `test/auth.confirm-email.test.tsx`, `test/auth.login-welcome.test.ts`, `test/auth.routes.test.ts`

## Key Decisions

- GET stays a staging step; no OTP verification happens on GET, avoiding mail-scanner consumption and login CSRF.
- The marker is not a session: replay still requires current `getClaims()` to match the marker account, so a link for another signed-in account keeps the account-switch warning and never bypasses it.
- Expired and already-used tokens are indistinguishable from Supabase, so one recovery page handles both and asks for the email address instead of trusting or exposing it in the link.
- Resend outcomes are neutral except captcha and retryable transport failures; account-specific errors are shown as the same accepted state.
- OpenCode review rounds: isolated the replay-marker hash on both the staging and confirmation paths so a hash failure cannot turn a confirmed sign-up into an expired-page redirect or fail staging, documented that the unsigned marker is only a redirect hint, and added forged-marker, rotated-cookie, and digest-failure tests. The TabBar finding belongs to pre-existing unrelated commit `8d438866` and was left untouched.

## Validation Performed

- `pnpm complete-check`: all stages passed in one run on the final review-fix state (build, knip, typecheck, lint, format, server errors, unit 5944 tests, DB reset/types, integration 1342 passed / 1 skipped, E2E 76 passed).
- Unit tests cover marker hit, token-digest mismatch, account mismatch, expired marker, missing claims fallback, forged marker, rotated-cookie flush, digest failure on staging and confirmation, HTTPS `__Host-` marker, retryable and non-retryable verification failures, and the expired-page resend form.
- Integration tests against local Auth cover fresh confirmation, same-browser repeat click without `verifyOtp`, cross-device replay into the recovery page, invitation claim flow, and hostile `next` normalization.

## Risks and Follow-ups

- The first click on an already-expired link still reaches the confirmation button page before the POST reveals expiry; removing that step would require GET verification, which was explicitly rejected.
- The marker stores one token digest per browser cookie; a second confirmed sign-up in the same browser overwrites the first marker.
