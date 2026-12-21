---
title: Task PAF-253 Hide Turnstile captcha unless challenge needed
type: note
permalink: development-logs/task-paf-253-hide-turnstile-captcha
---

# PAF-253 — Hide Turnstile captcha unless a challenge is needed

## Metadata

- Task ID: PAF-253
- Date: 2026-12-21
- Project: PadelFriend
- Branch: `feature/PAF-253-hide-turnstile-unless-challenge`
- Commits: `22c3f8e2`, `eadc4a6b`, `f3d947d6`

## Objective

Keep Turnstile on login, signup and password reset, but show nothing unless Cloudflare needs interaction.

## Implementation summary

- Widget renders with `appearance: 'interaction-only'` and `execution: 'execute'`; the check starts on first email focus.
- Challenge shows in a Base UI Dialog (bottom sheet; centred modal from 36rem) with Cancel.
- `useCaptcha` owns the flow; forms await `getAuthOptions()`.
- Inline translated error under the submit button, then widget reset. en, pt-BR, es.
- `INITIAL_SETUP.md` §11 describes Managed mode and test keys.

## Files changed

- `src/lib/captcha.ts`, `src/components/ui/TurnstileWidget.tsx`, `turnstile-widget.styles.ts`, `button.styles.ts`
- `src/features/auth/{LoginWelcome,AccountSignup,ForgotPassword}.tsx`
- `src/locales/{en,pt-BR,es}/translation.json`
- `test/{captcha,turnstile-widget,auth.login-welcome,auth.password-policy}` tests

## Key decisions

- Dialog opens only when a submit is waiting (user decision, departs from the issue wording): opening on email focus interrupted typing.
- Centred modal on wider viewports (user decision): the design is mobile only.
- Design source is `padel-friend-clubhouse.pen`, node `jOtpT`.
- Popup stays mounted and hidden so the widget can run before the dialog opens.
- No automatic retry or refresh; the next submit starts a new run.

## Validation performed

- Code and UX reviews plus re-review of the fixes; see `docs/plan/PAF-253-findings.md`.
- Chrome with Cloudflare test keys on mobile and desktop widths, including dark theme and pt-BR/es.
- Unit tests and auth E2E during implementation; final `pnpm complete-check` result is recorded in the PR.

## Risks and follow-ups

- Safari/WebKit and real phones not verified.
- Escape is ignored while focus is inside the Cloudflare iframe; Cancel stays reachable.
- Operator: production widget must be in Managed mode with the production hostname listed.
- Observed: no `execute` watchdog, no scrim or 28px radius token.
