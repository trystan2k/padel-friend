# Plan PAF-266 Align login and onboarding screens with Pencil

Scope, user decisions and audit findings (numbers such as 13 or K1) come from `docs/plan/PAF-266-bundle.md`.

## Decisions (confirmed by the user)

1. Link lifetime stays 1 hour (3600 s). Write "1 hour" in the app and update the frame.
2. The email link opens a "Confirm email" button page before signing in.
3. Level names: use only what the code has, "Beginner" (0.0) and "Expert" (7.0) as scale ends. No bands, no name under the current value, no `level-name.ts`. Remove "Intermediate · plays with intent" from the frame.
4. Copy follows what the code does: everything except the starting level can be edited later; no "suggest matches" line. Update the frame.

## Task analysis

- Objective: login, account, password, confirm email, player setup and community onboarding match their frames; the sign-up confirmation link keeps the return path and works on any device.
- Dependencies: the prerequisites below, only for PAF-268 in hosted environments.
- System impact: `/auth/callback` and the invite confirmation module accept a second link type. Two Auth config files and one email template change. No migration, RLS or server function contract change.

### Prerequisites only the user can do (PAF-268)

They don't block implementation or merge. They are needed before the flow works in production.

| When | Where in Supabase (production project) | What |
| -- | -- | -- |
| Any time before the release | Auth → Providers → Email | "Confirm email" is on. Email OTP expiration is 3600 s. |
| Any time before the release | Auth → URL Configuration | Site URL is exactly `https://app.padelfriend.es`. `/auth/callback` is in Redirect URLs. |
| Any time before the release | Auth → Emails → SMTP | Custom SMTP is on, and link tracking is off at the mail provider (tracking rewrites links and breaks them). |
| Any time before the release | Auth → Rate Limits / SMTP | Minimum interval per user is 60 s, to match the countdown. |
| **After the release is deployed** | Auth → Emails → Templates → Confirm sign up | Paste the subject and body from `supabase/templates/confirmation.html`. |
| After pasting | A real inbox | Sign up on one device and open the link on another. |

The template must come last. The currently deployed callback rejects `type=signup`, so pasting it early breaks every sign-up.

## Approach

- Solution: four units, one commit each, on the existing branch.
- Order: PAF-267 first, because all others touch files it changes. Then PAF-268, PAF-269 and PAF-270.

### What can run in parallel

| Unit | Depends on | Files shared with other units |
| -- | -- | -- |
| PAF-267 | none | base for all |
| PAF-268 | 267 committed | `Icon.tsx`, locale files, `.pen` |
| PAF-269 | 267 committed | `Icon.tsx`, locale files, `.pen` |
| PAF-270 | 267 committed | locale files, `.pen` |

268, 269 and 270 share no feature code. They can run in parallel **only in separate worktrees** created from the 267 commit, then cherry-picked in issue order. In one working tree they would overwrite each other's locale edits and the commits could not be split cleanly.

- Locale files: 268 edits only `auth.*` and removes `checkEmail`; 269 edits `onboarding.*` plus one `auth.claim.*` key; 270 edits only `communityOnboarding.*`.
- `Icon.tsx`: 268 adds `mail-check`, `at-sign`, `info`; 269 adds `minus`, `camera`, `user-round`. Expect one trivial merge.
- `.pen`: edit it only in the main tree through the Pencil MCP, one unit at a time, just before that unit's commit.
- Tests: units run unit tests only. The final `pnpm complete-check` runs once, after all four commits.

## Steps

### 1. PAF-267 Login, create account and password screens

**State: uncommitted work is already in the tree** (seen while writing this plan). Do not restart it.

Present in the diff:

- Privacy link removed from the three screens; `StickyActions` always reserves scroll padding; 16px content top, with invitation and claim screens kept at 4px as their frames draw.
- Login language and theme controls; password show/hide button; mail icon and resend row; new password intro and back button.
- Google block on create account through `use-google-sign-in.ts`; `{ exact: true }` on E2E password locators, needed because "Show password" also matches `getByLabel('Password')`.

Left to do or check:

1. Open one screen per bar type at 390x560 and tab through it: create match, profile edit, match detail (invitation and registration bars), record result, platform level review. Focused controls stay visible. After leaving the page, `scroll-padding-bottom` on `<html>` is cleared, so the tab bar value applies again.
2. Refresh `e2e/auth-visual.spec.ts-snapshots/login-welcome.png`; the header controls and spacing change it.
3. Add a line at the top of `docs/plan/PAF-20-account-design-deviation.md`: its Google omission is superseded by PAF-266.
4. Frames: forgot helper and password policy copy are updated already. Replace the `✉` glyph in FZlHy with the `mail` icon.

Tests: `auth.login-welcome`, `auth.account-signup`, `auth.password-reset`, `ui.password-field`, `ui.sticky-actions`, `root.locale`.

### 2. PAF-268 Confirm email screen and confirmation link

#### How it works today (verified)

Checked in `@supabase/auth-js` 2.117.3, `@supabase/ssr` 0.12.7 and the Supabase Auth source (`master`; the local image is v2.197.0, so the integration test is the final proof).

- `signUp` sends no `emailRedirectTo`. Auth then falls back to the `Referer` if it is allowed, otherwise to the Site URL. The return path is lost.
- `@supabase/ssr` always uses PKCE. The default email link returns a `?code=`, which only the browser that signed up can exchange. That is why another device fails.
- A `token_hash` link has no such limit: `verifyOtp({ token_hash, type })` returns a session without a code verifier, also when the sign-up used PKCE.
- `/auth/callback` accepts `token_hash` only with `type=invite`.
- `signup` and `invite` tokens are the same kind of token in Auth. Verifying `type=signup` directly on GET would let anyone relabel an invite link and skip the account-switch warning.
- Auth accepts a redirect on the Site URL's own origin with any query string, so `?next=` needs no new allowlist entry.
- `/resend` requires the captcha token; `/verify` does not. `/resend` returns success for unknown and already confirmed addresses.

#### Chosen design

`type=signup` goes through the existing staged flow: GET stores the token in the HttpOnly cookie, `/auth/confirm-invite` shows one button, and the POST verifies it. It gives same-origin checks, the account-switch warning and protection from mail scanners that open links. Supabase documents this button page as a fix for scanners.

Rejected: verifying on GET. It saves one tap but needs separate session handling, allows login CSRF and lets a scanner confirm an address nobody approved.

Google PKCE (`?code=`) is untouched and still wins when both parameters are present.

#### Callback and invitation module

1. `src/routes/auth.callback.ts`: accept `token_hash` when `type` is `invite` or `signup`, and pass the type to `stageInvite`. All other types still fail.
2. `src/features/auth/invite-confirmation.server.ts`:
   - Add `type: 'invite' | 'signup'` to the pending cookie and to the signed message. A cookie without `type` means `invite` (links staged during the deploy).
   - `verifyOtp` uses the pending type.
   - Signup redirects to `/auth/confirm-invite?kind=signup`. Invite keeps its exact current URL.
   - A failed signup verification goes to `/login?linkError=1` plus `next`. Invite failures keep `authError=1`.
3. `src/routes/auth.confirm-invite.tsx`: `validateSearch` accepts only `kind=signup`, and passes `kind` to the component.
4. `src/features/auth/InviteConfirmation.tsx`: choose a copy set by `kind`. For signup: bar title "Create account", no organizer help card, and the expired state offers log in and create account. Layout is unchanged.
5. `src/routes/login.tsx` and `LoginWelcome.tsx`: add `linkError`, shown as `auth.linkFailed`. Today's fallback text talks about Google.

#### Screen

6. New `src/features/auth/signup-email.ts`: `signupRedirectTo(origin, next)`, which **always** includes `next` because the template appends `&token_hash=`; `EMAIL_LINK_LIFETIME_HOURS = 1`; `RESEND_COOLDOWN_SECONDS = 60`.
7. New `src/features/auth/auth-errors.ts`: move `isRetryableFailure` and `isCaptchaRejection` out of `ForgotPassword.tsx`.
8. New `src/features/auth/ConfirmEmail.tsx` and `confirm-email.styles.ts`, with props `email`, `next`, `onChangeEmail`. Content order follows g0ssH:
   - Stepper, 72px badge with a 34px `mail-check`, h1, body.
   - Email card with `at-sign` and a "Change" button (44px target; long addresses wrap).
   - Steps as an `<ol>`, spam tip with `info`, "Already confirmed? Sign in" keeping `next`.
   - `StickyActions`: expiry note as `helper`, then the resend button (`ghost`, `md`). No "Open email app" button.
   - The h1 takes focus on mount, so screen readers announce the change.
9. Resend behavior:
   - The countdown starts when the screen opens. It is computed from a deadline timestamp, so background tabs stay correct. The button stays focusable while disabled and the ticking is not announced.
   - It calls `auth.resend({ type: 'signup', email, options: { emailRedirectTo, captchaToken } })` with its own `useCaptcha` and `TurnstileWidget purpose="signup"`.
   - Success and non-retryable errors show the same neutral message and restart the countdown. Captcha rejection shows `auth.captchaRetry`. Network, 429 and 5xx show `auth.confirmResendFailed`. This is the forgot password policy, so it reveals nothing about the account.
10. `AccountSignup.tsx`:
    - Send `emailRedirectTo` on every `signUp`, and keep the submitted email in state.
    - Render `ConfirmEmail` when there is no session. "Change" returns to the form with the email filled in and focused, and the password empty.
    - Replace the sign-up error `auth.unauthorized` ("Sign-in failed") with a generic `auth.signupFailed` that also says to wait a minute. "Change" followed by the same address within 60 s returns 429. Every error keeps the same text.
    - Remove `checkEmail`, `auth.returnPrompt`, the `Card` import and `account-signup.styles.ts` if nothing uses them, including the key type in `e2e/onboarding.spec.ts`.

#### Email template and configuration

11. New `supabase/templates/confirmation.html` and an identical copy in `test/stack/supabase/templates/`:
    - One static email with English, Spanish and Portuguese sections, each with its own `lang` attribute and button.
    - Link: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=signup`.
    - Subject: `Confirm your email | Confirma tu correo | Confirme seu e-mail`.
    - **Never print `.Data` here.** Unlike invites, sign-up metadata comes from the public API, so anyone could put their own text in our emails.
12. `supabase/config.toml` and `test/stack/supabase/config.toml`: add `otp_expiry = 3600` under `[auth.email]` and an `[auth.email.template.confirmation]` block. Keep `enable_confirmations = false`; the suites rely on it. Stack B is generated from A.
13. Restart the stacks once so Auth loads the template: `pnpm test:stack:down`, then `pnpm test:stack:up` (B too if used). For dev: `pnpm db:stop && pnpm db:start`.
14. Docs:
    - `INITIAL_SETUP.md` sections 2 and 11: the hosted steps above, including the order. Section 8.6: a sign-up link also proves mailbox ownership.
    - `docs/preview-runbook.md`: the preview has sign-ups off, so this flow cannot be tested there.
15. Frame g0ssH: remove "Open email app", change the note to 1 hour.

#### New copy (`auth.*`)

| Key | en | es | pt-BR |
| -- | -- | -- | -- |
| `confirmTitle` | Confirm your email | Confirma tu correo | Confirme seu e-mail |
| `confirmBody` | We sent a confirmation link to the address below. Open it to activate your account and continue setup. | Enviamos un enlace de confirmación a esta dirección. Ábrelo para activar tu cuenta y continuar. | Enviamos um link de confirmação para o endereço abaixo. Abra-o para ativar sua conta e continuar. |
| `confirmChange` | Change | Cambiar | Alterar |
| `confirmChangeLabel` | Change email address | Cambiar la dirección de correo | Alterar o endereço de e-mail |
| `confirmStepOpen` | Open the email from Padel Friend | Abre el correo de Padel Friend | Abra o e-mail do Padel Friend |
| `confirmStepTap` | Tap “Confirm email” | Pulsa «Confirmar correo» | Toque em “Confirmar e-mail” |
| `confirmStepReturn` | We’ll bring you back to set your name and level | Volverás aquí para definir tu nombre y tu nivel | Você voltará para definir seu nome e nível |
| `confirmSpamTip` | Not there after a minute? Check Spam or Promotions. | ¿No llega en un minuto? Revisa Spam o Promociones. | Não chegou em um minuto? Veja o Spam ou Promoções. |
| `confirmPrompt` | Already confirmed? | ¿Ya lo confirmaste? | Já confirmou? |
| `confirmExpiry_one` / `_other` | The link expires in {{count}} hour(s). | El enlace caduca en {{count}} hora(s). | O link expira em {{count}} hora(s). |
| `confirmResend` | Resend email | Reenviar correo | Reenviar e-mail |
| `confirmResendIn` | Resend email in {{time}} | Reenviar correo en {{time}} | Reenviar e-mail em {{time}} |
| `confirmResent` | If this address still needs confirming, a new email is on its way. | Si esta dirección aún debe confirmarse, va en camino un nuevo correo. | Se este endereço ainda precisa ser confirmado, um novo e-mail está a caminho. |
| `confirmResendFailed` | We couldn't send the email. Try again later. | No se pudo enviar el correo. Inténtalo más tarde. | Não foi possível enviar o e-mail. Tente mais tarde. |
| `confirmAction` | Confirm email | Confirmar correo | Confirmar e-mail |
| `signupFailed` | We couldn't create your account. Check your details, wait a minute and try again. | No se pudo crear tu cuenta. Revisa tus datos, espera un minuto e inténtalo de nuevo. | Não foi possível criar sua conta. Confira seus dados, espere um minuto e tente novamente. |
| `linkFailed` | This link has expired or was already used. Try logging in, or create your account again to get a new link. | Este enlace caducó o ya se usó. Intenta iniciar sesión o crea tu cuenta de nuevo para recibir otro. | Este link expirou ou já foi usado. Tente entrar ou crie sua conta novamente para receber outro. |

Write `_one` and `_other` as full sentences. The signup version of `/auth/confirm-invite` also needs a description, busy title and label, account-switch warning and action, and expired title and text.

#### Tests

- New `test/auth.confirm-email.test.tsx`: content and order, no email app button, Change, countdown with fake timers, resend arguments with and without captcha, each error type, 320px-safe long address.
- `auth.account-signup`: `emailRedirectTo` carries `next`; Change refills the email; every sign-up error shows the same text.
- `auth.callback`: signup staged on GET without contacting Auth; POST verifies with `type: 'signup'`; `next` kept; hostile `next` rejected; signup failure uses `linkError`; altered type fails the signature; cookie without type is an invite. `signup` leaves the rejected types list. Existing invite and PKCE cases stay unchanged.
- `auth.invite-confirmation`, `auth.login-welcome`, `auth.routes`: signup copy, `linkError`, `kind` validation.
- New `test/auth.signup-template.test.ts`: link shape, three languages, no `.Data`, and `otp_expiry / 3600 === EMAIL_LINK_LIFETIME_HOURS` in both configs. Extend `test/test-stack.test.ts` for the second template and the new config keys.
- New `test/auth.signup-confirmation.integration.test.ts`:
  1. Create an unconfirmed user with `admin.createUser({ email_confirm: false })`. A PKCE client calls `resend` with `emailRedirectTo`, which sends the real template even though confirmations are off.
  2. Read the email from Mailpit. Run the route's GET, confirmation read and POST with a fresh cookie jar and no verifier. This is the other-device case.
  3. Assert the session cookies, the exact `next`, a confirmed user and that a replay fails.
  4. Repeat for an invited address: the claim context is `ready`.
- E2E: none new. The E2E stack has confirmations off, and the integration test covers the real link.

### 3. PAF-269 Player setup

Files: `PlayerOnboarding.tsx`, `player-onboarding.styles.ts`, `OnboardingAvatar.tsx`, `AvailabilityFields.tsx`, new `LevelStepper.tsx` in `src/features/player`.

1. **Protect the claim first.** Move the field groups into constants and render two layouts, `claim ? claimLayout : setupLayout`. Submit, validation, photo and password logic is not touched.
   - Claim keeps its order, level controls, 12px gaps and 4px top padding (frames `cs78ezj`, `ct4tab0`).
   - The editable claim uses `onboarding.title` as its heading. Add `auth.claim.levelTitle` with today's "Set your starting level" text in three languages, so the claim heading does not change.
   - Claim does get the shared field improvements: bordered bio and exact level, new avatar picker, day chips.
2. **Setup layout (13, 14, 22):** intro, then sections You on court, Starting level, Play style, When you play, About you. 24px between sections, 12px inside, 17px extrabold h2 with no default margins.
3. **Level (15, 16, 20):**
   - `LevelStepper`: 48px round `minus` and `plus` buttons using `levelDecrease` and `levelIncrease`; centered 52px value with the tight line-height token.
   - Steps are computed in tenths to avoid float errors and are clamped to 0.0–7.0. At a limit the button is disabled but stays focusable.
   - Slider: 24px surface thumb with a green ring. Keep the track outline and the focus ring. `aria-valuetext` is the value.
   - Keep the `<output>` `for` value (`player-level-slider player-level`); E2E uses it.
   - Reliability goes inside the card under a hairline, as a "10% reliable" pill with 13px text.
   - Below the card: the level helper, then the exact-level field as a `TextField` (52px, bordered, 16px). The frame does not draw this field but the acceptance criteria require it; add it to the frame.
4. **Avatar (17):**
   - The whole 76px circle is the file input target, with a 28px camera badge, beside the name field.
   - Show `user-round` without a name, initials with one, and the photo once chosen. The helper and error sit below the row.
   - Show the remove button only after a photo is chosen. Relabel `avatarSkip` to "Remove photo".
5. **Play style (22):** side stays required. "Rather not say" replaces "Prefer not to say".
6. **Availability (19):**
   - Use the existing `pills` mode, with props for the two legends and the help text. Delete the unused non-pills branch and its `onboarding` prop.
   - Keep the three-letter day names. Two letters are ambiguous in Portuguese (Se/Se, Qu/Qu). Update the frame's chips.
   - Below 390px the row may wrap, because 44px targets win.
7. **Bio (18):** `TextField` with `render={<textarea />}`, label kept for screen readers, placeholder, and an "n / 280" counter.
8. **Bottom bar (21):** `helper` "Next, find or start a community." in setup only.
9. Update `docs/design/onboarding-fields.md` section 3 and frame PdRtP: intro and availability copy, 280 limit, chips, exact-level field, "7.0 expert".

Other copy that changes (`onboarding.*`):

| Key | en | es | pt-BR |
| -- | -- | -- | -- |
| `title` | Set up your player profile | Configura tu perfil de jugador | Configure seu perfil de jogador |
| `subtitle` | Help others find fair matches with you. You can edit everything except your starting level later. | Ayuda a otros a encontrar partidos equilibrados contigo. Después podrás editar todo menos tu nivel inicial. | Ajude outras pessoas a encontrar partidas equilibradas com você. Depois você pode editar tudo, menos o nível inicial. |
| `scaleDescription` | Drag for a rough guess, use − / + for 0.1 steps. 0.0 beginner to 7.0 expert. | Desliza para una estimación y usa − / + para pasos de 0,1. De 0,0 principiante a 7,0 experto. | Arraste para uma estimativa e use − / + para passos de 0,1. De 0,0 iniciante a 7,0 especialista. |
| `reliabilityLabel` | {{value}}% reliable | {{value}}% fiable | {{value}}% confiável |
| `reliabilityHelp` | No experience needed. Your level firms up with each confirmed competitive game. | No necesitas experiencia. Tu nivel se afianza con cada juego competitivo confirmado. | Não é preciso ter experiência. Seu nível se firma a cada jogo competitivo confirmado. |
| `handPreferNot` | Rather not say | Prefiero no decir | Prefiro não dizer |
| `avatarHelp` | Tap the photo to add one (optional). JPEG, PNG or WebP, up to 2 MB. | Toca la foto para añadir una (opcional). JPEG, PNG o WebP, hasta 2 MB. | Toque na foto para adicionar uma (opcional). JPEG, PNG ou WebP, até 2 MB. |
| `availabilityHelp` (new) | Pick any days and times that usually work. | Elige los días y horarios que suelen venirte bien. | Escolha os dias e horários que costumam funcionar. |
| `bioPlaceholder` (new) | Club, favourite shot, what you're looking for… | Club, golpe favorito, qué buscas… | Clube, golpe favorito, o que você procura… |
| `communityFollows` (new) | Next, find or start a community. | Después, busca o crea una comunidad. | Depois, encontre ou crie uma comunidade. |

Section titles, "Optional", "Days" and "Times" are also new keys.

Tests:

- New `test/player.level-name.test.ts`: every boundary, and the same keys in each language.
- New `test/player.onboarding-setup.test.tsx`: section order, h2s, ± steps and limits, ± after invalid text, slider name and value text, counter, bar note, no claim that side is optional.
- `player.provisional-claim`: both variants keep order, controls and heading; no setup note or stepper. Use the new title key.
- `player.onboarding-avatar`, `player.availability`: new picker, remove button only with a file, pills.
- E2E updates only: `onboarding.spec.ts` (drop the avatar geometry checks and the skip check before a photo is chosen; component tests cover them) and `matches-provisional.spec.ts` (claim title key, day group legend). Keep the exact-level label, which many specs use.

### 4. PAF-270 Community onboarding

1. `CommunityOnboarding.tsx`: `size="md"` on "+ Create a community".
2. Copy in `communityOnboarding.*`:

   | Key | en | es | pt-BR |
   | -- | -- | -- | -- |
   | `openJoin` | Open | Abierta | Aberta |
   | `publicHelp` | Anyone can find and join | Cualquiera puede encontrarla y unirse | Qualquer pessoa pode encontrar e entrar |
   | `privateHelp` | Invite or approval only | Solo con invitación o aprobación | Só com convite ou aprovação |

   These are accurate for this form: public communities are created with `instant` join and private ones with `admin_approval`.
3. Search icon 20px with a 10px gap. In Pencil only dSEX3 overrides the size; the shared text input stays 16px and 8px. Add `leadingIconSize?: 'md' | 'lg'` to `TextField` and use `lg` here only, so invitee and member search don't change.
4. No frame change needed.

Tests: `community.onboarding` (short policy, descriptions, button) and the `TextField` test (icon size option). `e2e/community-onboarding.spec.ts` reads `openJoin` from the locale file, so it needs no change.

### 5. Close the delivery

1. Visual review of all ten frames at 390px in light and dark, at 390x560, and at 320px in es and pt-BR.
2. To see the confirm screen locally, temporarily set `enable_confirmations = true` in the dev `supabase/config.toml` and restart dev. Do not commit it.
3. Independent code review, findings ledger, then `pnpm complete-check` once on the final state.

## Acceptance criteria → evidence

| AC | Step | Proven by |
| -- | -- | -- |
| **267** Bar at viewport bottom on create account and forgot password | 1 | No content after `main` (component tests); review at 390x560 |
| 267 No privacy link on the three screens | 1 | `auth.login-welcome`, `auth.account-signup`, `auth.password-reset`; `public-homepage.ui` proves the homepage keeps it |
| 267 Focus never hidden behind a sticky bar | 1.1 | `ui.sticky-actions`; keyboard check on each bar type |
| 267 Login shows language and theme controls | 1 | `root.locale`; login visual smoke |
| 267 Localized, accessible show/hide button | 1 | `ui.password-field`; `auth.locale-copy` |
| 267 Check inbox and new password elements | 1 | `auth.login-welcome`, `auth.password-reset` |
| 267 Google sign-up with error handling | 1 | `auth.account-signup` (success, `next`, error, rejection) |
| 267 Copy in three languages | 1 | `auth.locale-copy` key parity |
| **268** Screen matches g0ssH without the email app button | 2.8 | `auth.confirm-email`; design review |
| 268 Change returns with the email filled in | 2.10 | `auth.account-signup` |
| 268 Resend works, passes the captcha, has a countdown | 2.9 | `auth.confirm-email`; real resend in the integration test |
| 268 Link signs in, keeps the path, works on another device | 2.1–2.6 | `auth.signup-confirmation.integration`; `auth.callback`; user's check on two devices |
| 268 Template exists and hosted steps are documented | 2.11–2.14 | `auth.signup-template`, `test-stack`; `INITIAL_SETUP.md` |
| 268 Expiry note matches the lifetime | 2.6, 2.12 | Constant compared with both configs; user confirms the hosted value |
| **269** Matches PdRtP in light and dark | 3 | `player.onboarding-setup`; design review |
| 269 Level by buttons and slider, with name and value | 3.3 | `player.onboarding-setup`, `player.level-name`; slider keys in `onboarding.spec.ts` |
| 269 Bio and exact level bordered, at least 16px | 3.3, 3.7 | Both use `TextField`; design review |
| 269 Claim behavior unchanged | 3.1 | `player.provisional-claim`; `matches-provisional.spec.ts` |
| 269 Copy in three languages | 3 | `player.level-name`; onboarding key parity |
| **270** Both screens match their frames | 4 | `community.onboarding`; design review |
| 270 Descriptions accurate and localized | 4.2 | `community.onboarding` in three languages, with the submitted join policy |

## Risks

- **Hosted template pasted before the release:** all sign-up links fail. Mitigation: the documented order. Rollback: restore the default template; with `emailRedirectTo` it works in the same browser.
- **Hosted link lifetime differs from 1 hour:** the note is wrong. No test can see the hosted value, so the user checks it.
- **Changing the invite module breaks invitations:** existing invite tests must pass unmodified, apart from `signup` leaving the rejected types list.
- **A tab with the old app open during the release** sends no `emailRedirectTo`, so its email link is malformed. It affects only that short window; signing up again fixes it.
- **Player setup is shared with the claim flow:** separate layouts, and the claim tests run before the setup layout is changed.

## Observations (not in scope)

- Password reset emails still use Supabase's default link, so they also work only in the browser that asked for them. The same `token_hash` method would fix it.
- `ProfileEditForm` still has the 4px top spacing.
- Coming back from Google with the browser's back button can restore the page with its controls still disabled. Login already behaves this way.
