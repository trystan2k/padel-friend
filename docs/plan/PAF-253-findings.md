# PAF-253 findings

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | major | required | TurnstileWidget.tsx, captcha.ts `prepare` | Dialog opens and steals focus while user types email (code + UX) | fixed | implementer | 1 | Dialog derived from interactive && waiting; unit test + Chrome 3x (incl. 330 s idle) |
| F2 | minor | related | TurnstileWidget.tsx | Error/expiry with no waiting submit shows unprompted inline error | fixed | implementer | 1 | onFailure reports waiting; silent reset otherwise; unit tests |
| F3 | minor | related | TurnstileWidget.tsx | Widget keeps old theme after theme toggle | fixed | implementer | 1 | MutationObserver on data-theme re-renders widget; unit test + Chrome 3x |
| F4 | minor | related | TurnstileWidget.tsx | Shift+Tab stops on invisible focus guard | fixed | implementer | 1 | Focus sentinel before challenge; unit test + Chrome 3x |
| F5 | minor | related | TurnstileWidget.tsx | "Loading security check" announced on each email focus | fixed | implementer | 1 | Loading text only while waiting; unit test |
| O1 | nit | optional | captcha.ts | No watchdog if `execute` never calls back | observed | - | 1 | Unconfirmed; `retry: never` reports errors |
| O2 | nit | optional | turnstile-widget.test.tsx | Late load after timeout and re-execute on language change untested | observed | - | 1 | Behaviour correct by review |
| O3 | nit | optional | turnstile-widget.styles.ts | No scrim colour token | observed | - | 1 | No token exists |
| O4 | nit | optional | turnstile-widget.styles.ts | No 28px radius token | observed | - | 1 | No token exists |
| O5 | minor | related | captcha.ts `attach` | Widget re-render (theme/language) keeps a token whose expiry is no longer tracked | fixed | orchestrator | 2 | Re-review; test "drops the stored token when its widget is removed" |
