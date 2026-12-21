# Plan PAF-253 — Hide Turnstile captcha unless a challenge is needed

## Design

Screen `Login — security check` (node `jOtpT`) in `docs/design/padel-friend-clubhouse.pen`: scrim, bottom
sheet (top radius 28), title, description, Turnstile widget, secondary Cancel button.
Wider viewports (user decision): centred modal with the same content and limited width.

## Approach

- `TurnstileWidget` renders with `appearance: 'interaction-only'`, `execution: 'execute'`,
  `before-interactive-callback` / `after-interactive-callback`. Container lives in a Base UI Dialog that
  stays mounted while closed (the iframe cannot be moved or rendered late). It must stay able to run while
  closed: verify in a real browser, not only with mocks. Nothing takes layout space in the form.
- `useCaptcha` owns the flow: `prepare()` (first email focus, runs `execute` once) and `getToken()`
  (returns the token, or runs `execute` and waits; resolves `null` on error, expiry, cancel, load
  timeout). Forms call these and nothing else; they show their existing busy state while waiting.
- Single use: reset after every submit attempt (next submit or focus executes again).
- Error/expired: translated inline error under the submit button (existing error style), then
  `turnstile.reset()`. Polite `aria-live` status and unavailable/timeout fallback stay.
- Cancel / Escape: close, abandon the waiting submit without error, reset widget.
- Focus: into the dialog on open, back to the form's submit button on close.
- Copy: title, per-form description (login / signup / password reset), Cancel; en, pt-BR, es.

## Acceptance criteria → implementation → evidence

| Criterion | Implementation | Evidence |
| --- | --- | --- |
| No visible box for normal users (login, signup, reset) | interaction-only; container only in dialog | unit: render options, dialog closed; browser check with `1x00000000000000000000AA` |
| Interactive challenge shows in dialog, form works after | before/after callbacks; `getToken` resolves | unit; browser check with `3x00000000000000000000FF` |
| Token ready on first focus; early submit waits | `prepare`, `getToken` | unit (hook + forms) |
| Error/expired: inline error, reset, retry | callbacks + `turnstile.reset` | unit |
| No site key: nothing renders or changes | existing gating; `getToken` passthrough | unit; existing E2E login journey |
| Keyboard, focus trap, focus return | Base UI Dialog, `finalFocus` | unit; browser check |
| en/pt-BR/es; CSP unchanged | locale files | locale parity, unit; `security-headers` test |
| Matches Pencil, mobile sheet + centred modal | StyleX with tokens, ≥44px targets | UX review |
| Docs | `INITIAL_SETUP.md` §11: Managed + interaction-only | review |

## Out of code (operator)

Confirm the production widget is in Managed mode and its hostname allowlist includes production.
