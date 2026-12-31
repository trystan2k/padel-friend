# Plan PAF-422: Log the real cause when an action answers unavailable

One branch (`feature/PAF-422-log-unavailable-cause`), one PR, five commits. Checked against `9c9201bc` and the installed TanStack Start (1.169.2) and Supabase (2.117.3) sources. Nothing was run against a database.

## Task analysis

- Objective: every server function that falls back to `unavailable` writes one log line with the operation, the real failure code, the duration and the request ID.
- Dependencies: none. No migration, no new package, no UI or copy change.
- System impact:
  - A new global middleware runs around all server functions. It needs `src/start.ts`, which does not exist today.
  - The Supabase clients used by server functions get a `fetch` wrapper that reads the code of failed responses.
  - Responses, error codes and user-visible text stay the same.

## Approach

### Solution

Two shared places replace a log call at each of the ~80 fallback sites.

1. **Record the code where it arrives.** A `fetch` wrapper on the Supabase clients sees every failed database, Storage and Auth response, before any `*-model.ts` mapper drops the code.
2. **Log where the answer leaves.** A global server-function middleware sees every result and every thrown error. If the answer is a fallback, it writes the line.

A request-scoped record in the existing `AsyncLocalStorage` joins the two.

### Why this is the simplest fit

- The mappers (`matchResultActionError`, `managementActionError`, ...) are shared with browser code, so they must not import `diagnostics.server.ts`. With this design they do not change.
- `serverFnMeta.name` gives the operation name for free (the exported constant, for example `reviewMatchEventResult`).
- A new server function is covered without extra code.
- The request ID is already in the store: `src/server.ts` calls `runWithDiagnostics` for each request, SSR included.
- Rejected: passing `error` to a log helper at each site. It is ~80 edits, and the next site can forget it.

### The log line

```json
{"event":"function.fallback","outcome":"failure","at":"…","requestId":"…","operation":"reviewMatchEventResult","code":"UNAVAILABLE","failure":"57014","source":"review_match_event_result","attempt":1,"durationMs":8012}
```

| Field | Meaning |
| --- | --- |
| `operation` | Server function name |
| `code` | What the caller received, in upper case. `PARTIAL` when the answer was not a fallback but a read behind it failed |
| `failure` | The real cause, see below |
| `source` | RPC or table name of the failed call; only for `/rest/v1/` paths |
| `attempt` | How many times that same call failed inside this request |

| Failure | `failure` value |
| --- | --- |
| Statement timeout | `57014` |
| Lock timeout | `55P03` |
| PostgREST pool or gateway | `PGRST003`, or `HTTP_504` when the body has no valid code |
| No response (network error) | `NETWORK_ERROR` |
| 2xx answer that cannot be read, or a receipt for another command | `UNREADABLE_RESPONSE` |
| Push not configured | `PUSH_CONFIG_UNAVAILABLE` |
| None of these | `UNKNOWN` |

Do not name the field or any variable `cause`: `check-server-function-errors.mjs` reports that identifier in `*.server.ts` files.

### Rules

**Recording (fetch wrapper).** Outside an operation it only passes through. Inside one:

- On a non-2xx response, read `response.clone()` and take `code` only. Accept `/^[A-Z0-9]{5}$/` or `/^PGRST[A-Z0-9]{1,3}$/`; otherwise use `HTTP_<status>`. Never keep `message`, `details`, `hint` or the body.
- On a rejected `fetch`, record `NETWORK_ERROR` and rethrow the same error.
- Key each record by method, URL and request body. The key stays in request memory and is never logged. A later success of the same call removes the record, so a read that recovered on retry is not blamed. supabase-js retries GET on 503, 520 and network errors.
- Mark the record `severe` for status 500 or higher and for network errors. Domain rejections (`P0001`, `22023`, `42501`) are not severe.

**Deciding (middleware).** Write the line when one of these is true and no line was written yet:

| Case | Test |
| --- | --- |
| Returned fallback | `code` is `unavailable`, `STATISTICS_UNAVAILABLE` or `INVALID_STATISTICS_RESPONSE`; or top-level `status` or `result` is `unavailable`; or `status: 'error'` with no `code` |
| Thrown fallback | `Error` whose `safeErrorCode` is `INTERNAL`, ends in `_UNAVAILABLE` or `_FAILED`, or matches `INVALID_*_RESPONSE` |
| Hidden failure | The answer is something else, but a `severe` or noted failure remains (`code: "PARTIAL"`) |

Exceptions, kept in one small documented set:

- `getMatchEvent` returning `status: 'unavailable'` with no recorded failure: the match does not exist or is hidden.
- `LEVEL_REVIEW_RATING_UNAVAILABLE`: a database rule, not a failure. `league_unavailable` does not match the test, for the same reason.
- Thrown redirects, `notFound()` and `Response` objects.

With no recorded failure, use `UNREADABLE_RESPONSE` for returned fallbacks, `INVALID_*_RESPONSE` and `*_UNAVAILABLE`. Use `UNKNOWN` for other thrown errors, `SERVICE_ROLE_UNAVAILABLE` and `MATCH_PHOTO_UNAVAILABLE`.

**No double logging.** Some paths already log: `traceOperation`, `toClientError`, `match.create`, `league.close`, `replay.fail`, `push.failure`. Inside an operation, `emitDiagnostic` adds `operation`, `failure`, `source`, `attempt` and `durationMs` to lines with outcome `failure` or a fallback code, and marks the operation as reported. The middleware then stays silent. Event names do not change, so `result.review` keeps its name and `decision` and gains the real code.

### Components

| File | Change |
| --- | --- |
| `src/lib/diagnostics.server.ts` | Operation record, `observeOperation`, `recordFailure`, `clearFailure`, `noteFailure`, `outsideOperation`; event `function.fallback`; allowlist keys `operation` and `failure` |
| `src/lib/supabase/observed-fetch.server.ts` | New: the wrapper |
| `src/lib/supabase/server.ts`, `admin.server.ts`, `src/features/auth/invite-confirmation.server.ts` | `global: { fetch: observedFetch }` |
| `src/lib/observe-server-functions.ts` | New: function middleware whose `.server()` calls `observeOperation` |
| `src/start.ts` | New: CSRF request middleware and the function middleware |

**CSRF is the one trap.** Without `src/start.ts`, Start adds its CSRF check to server functions by itself. Once the file exists, that default is gone. `src/start.ts` must list it:

```ts
const csrf = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === 'serverFn' });
export const startInstance = createStart(() => ({
  requestMiddleware: [csrf],
  functionMiddleware: [observeServerFunctions]
}));
```

The compiler removes `.server()` bodies from the browser bundle. `src/router.tsx` already relies on the same mechanism for `security-headers.server`.

## Inventory of fallback sites

"How" is how the site is covered: **R** returned fallback, **T** thrown fallback, **E** existing line gains the fields, **P** hidden failure, **N** needs an explicit `noteFailure` (step 3).

### Matches (`src/features/matches/`)

| File | Functions | Today | How |
| --- | --- | --- | --- |
| `match-result.functions.ts` | `getMatchEventResultProposals`, `getMatchEventOfficialResults`, `previewMatchResultLevel`, `correctMatchEventResult` | `matchResultActionError` / `matchResultCommandError` drops the code; parser null; receipt mismatch | R |
| `match-result.functions.ts` | `submitMatchEventResult`, `reviewMatchEventResult` | Same, inside `traceOperation`, which logs only `UNAVAILABLE` | E |
| `match-result.functions.ts` | `playedInstant`, timezone read in `correctMatchEventResult` | Any error becomes `not_found` | P |
| `result-amendment.functions.ts` | `getResultAmendments`, `requestResultAmendment`, `submitResultAmendmentCandidate`, `reviewResultAmendment`, `resolveResultDispute`, `getResultDisputeResolutions`, `getResultRepairJobs`, `cancelResultAmendment` | `resultAmendmentError`; `receiptFor` or parser null. Timezone read becomes `not_found` | R, P |
| `match-registration.functions.ts` | `submitMatchRegistration` | `matchRegistrationActionError(...) ?? unavailable`, traced | E |
| `match-registration.functions.ts` | `decideMatchRegistration`, `getMyMatchRegistration`, `listMatchEventRegistrationRequests`, `listMatchEventRegistrations` | Mapper or parser null; the reads drop the error completely | R |
| `match-management.functions.ts` | `editMatchEvent`, `listMatchEventManagementParticipants`, `getMatchEventManagement`, `transferMatchEventOwnership`, `cancelMatchEvent`, `withdrawMatchRegistration`, `removeMatchRegistration`, `setMatchEventPlannedPairs`, `listMatchEventAudit` | `managementActionError` or parser null | R |
| `match-reconfirmation.functions.ts` | `reconfirmMatchRegistration` | `managementActionError` or parser null | R |
| `match-invitation.functions.ts` | `getMyMatchInvitation`, `respondMatchEventInvitation` | Error dropped; `invitationActionError` or parser null | R |
| `match-add-player.functions.ts` | `addMatchPlayer` | `addMatchPlayerError`; unknown status; missing service key or origin throws | R, T, E |
| `matches.functions.ts` | `getMatchCreationOptions`, `getMatchLeagueOptions`, `searchMatchInvitees`, `listMatchEvents` | Throws `MATCH_*_UNAVAILABLE` | T |
| `matches.functions.ts` | `getMatchEvent` | Error or decode failure returns `{ status: 'error' }` | R |
| `matches.functions.ts` | `publishMatchEvent` | `MATCH_PHOTO_UNAVAILABLE`; `MATCH_PUBLISH_FAILED` already logs `match.create` without the code | T, E |
| `match-photo.server.ts` | `finalizeMatchPhotoUpload`, `removeUnpublishedMatchPhoto`, `copySavedVenueMatchPhoto`, `signUnattachedMatchPhoto` | `toClientError` or `MATCH_PHOTO_UNAVAILABLE`; one download error becomes `INVALID_MATCH_PHOTO` | E, T, P |
| `match-photo.server.ts` | `signMatchPhoto`, `signMatchPhotoBatch` | Failure becomes a null photo | P |
| `my-matches.server.ts` | `readMyMatches` | First page throws `MATCH_LIST_UNAVAILABLE`; a later page is dropped | T, P |
| `result-review-queue.server.ts` | `readResultsToReview`, `readResultReviewQueue` | `unavailable`; a failed proposal read only sets `partial` | R, P, N |
| `matches-chrome.server.ts` | `readMatchesChrome` (`orElse`, `readLevel`) | Failure becomes null or an absent level | P, N |

### Other features

| File | Functions | Today | How |
| --- | --- | --- | --- |
| `player/rating.server.ts` | `read`, used by the five rating readers | `ratingErrorCode` or parser null | R |
| `player/player.functions.ts`, `player.server.ts` | Onboarding, profile, avatar and password-state functions | `toClientError`; `PASSWORD_SETUP_UNAVAILABLE`; `PLAYER_CLAIM_FAILED` | E, T |
| `player/player.server.ts` | `signedAvatarUrl` | Failure becomes null | P |
| `statistics/statistics-{player,history,relationships,community}.server.ts` | All nine readers | `STATISTICS_UNAVAILABLE` or `INVALID_STATISTICS_RESPONSE` | R |
| `leagues/league.functions.ts` | `listLeagues`, `listMoreLeagues`, `getLeague`, `getLeagueCounters`, `getLeagueStandings`, `listLeagueStandingsVersions`, `getLeagueStandingsAudit`, `createLeague`, `updateLeague`, `activateLeague`, `listMyLeagueCommunities` | Throws `LEAGUE_UNAVAILABLE` or `INVALID_LEAGUE_RESPONSE` | T |
| `leagues/league.functions.ts` | `closeLeague` | `league.close` line without the code | E |
| `level-reviews/level-review.server.ts` | `run`, used by all ten functions | Throws `LEVEL_REVIEW_UNAVAILABLE` or `INVALID_LEVEL_REVIEW_RESPONSE` | T |
| `result-repairs/repair.functions.ts` | `getResultRepairDiagnostics`, `getResultRepairAttempts`, `retryResultRepair` | `resultRepairError` or parser null; `replay.fail` covers only execution | R, E |
| `result-repairs/repair.functions.ts` | `getResultAdminCapability` | Error becomes `false` | P |
| `privacy-requests/privacy-request.functions.ts` | `requestDeletion`, `getMyDeletionRequest`, `withdrawMyDeletionRequest` | `privacyRequestError`, `receiptFor` or parser undefined | R |
| `home/home.server.ts` | `readHome` | `guard` turns any failure into a section `error`; `readLineUp` answers `unavailable`; member count and time zone become null | P, N |
| `home/home.server.ts` | `readSelectedTimezone` (called by `getMyInboxTimezone`) | Failure becomes null | P, N |
| `community/memberships.server.ts` | `readMemberships`, `readUnread` | `MEMBERSHIPS_UNAVAILABLE` caught by callers; count becomes null | P, N |
| `community/community*.functions.ts`, `community-venue-photo.server.ts` | All functions | `toClientError`, or `*_FAILED` | E, T |
| `community/community-request.functions.ts` | `sendCommunityRequestMessage`, `listMyCommunityNotifications` | `REQUEST_MESSAGE_FAILED`; `NOTIFICATION_TIMEZONE_UNAVAILABLE` | T, E |
| `community/community-venue-photo.server.ts` | `signVenuePhoto` | Failure becomes null | P |
| `notifications/notifications.functions.ts` | All functions | `toClientError` | E |
| `notifications/push.functions.ts` | `registerMyPushSubscription`, `sendMyTestPush` | `unavailable` when push is off or misconfigured | R, N |
| `notifications/push.functions.ts` | Database errors in register, retire, reconcile and test | `failed` or `ok: false` | P |
| `notifications/push-test.server.ts` | `deliverTestPush` | `unavailable` for a missing key or a refused key; some paths log `push.failure` | E, N |
| `auth/auth.server.ts` | `requireAuthenticatedClient`, `resolveLiveSubject` | Auth outage reads as `UNAUTHENTICATED`; `toClientError` | P, E |
| `auth/invite-confirmation.functions.ts` | `getInviteConfirmation` | Auth failure becomes `verification_failed` | P |
| `public-homepage/public-homepage.functions.ts` | `getPublicHomepageAuthenticated` | Already logs; reads as guest | E, P |

### Out of scope

| Site | Why |
| --- | --- |
| Scheduled jobs (`push-dispatch`, `operational-alerts`, `privacy-processor`, `sweepJobDiagnostics`, player-add sweep) | Not server functions; no browser response. They log with a `jobId` |
| `deliverMatchPlayerAdd` and `reconcileMatchPlayerAdds` after a response | Background work; its failures live in the retry ledger |
| `src/routes/auth.callback.ts` and `confirmInvite` | Server route, answers with a redirect, never `unavailable` |
| Route loaders and hooks that catch an error (`match-result.routes.ts`, `load-matches.ts`, `use-*.ts`) | They receive the answer of a function that is already covered |
| Browser-side fallbacks (`leagueErrorCode`, `levelReviewErrorCode`, captcha, PWA) | Run in the browser |
| `theme.functions.ts`, `locale.functions.ts` | No remote call |

## Steps

### 1. `feat: record failure causes per server operation`

`src/lib/diagnostics.server.ts`:

- Extend the stored context with an optional mutable operation record: name, start time, failures map, `reported`. Keep `runWithDiagnostics` and its validation as they are.
- `observeOperation(name, task)`: opens the record inside the current context, awaits the task, applies the rules, returns the same result object or rethrows the same error. The logging code must never throw into the caller.
- `noteFailure(error)`: adds `safeErrorCode(error)` as a severe failure, only when no severe failure is recorded yet.
- `outsideOperation(task)`: same request ID, no operation record.
- Extend `emitDiagnostic` as described in "No double logging".
- The rethrow in this file needs a `// guard-allow: raw-throw <reason>` comment: `toClientError` would change today's response.

Tests, `test/diagnostics.fallback.test.ts`:

- One case per failure kind, checking all fields: `57014`, `55P03`, `PGRST003`, unreadable result, network error without a code, thrown `*_UNAVAILABLE`, `INTERNAL`.
- Exactly one line for `traceOperation` + `unavailable`, and for a thrown `toClientError`.
- No line for success, `full`, `forbidden`, `league_unavailable`, `LEVEL_REVIEW_RATING_UNAVAILABLE`, a redirect, or `getMatchEvent` on a missing match.
- Two concurrent operations in one request keep their own failures and share the request ID.
- The result and the error are the same object that went in.

### 2. `feat: read the failure code from Supabase responses`

- Add `observed-fetch.server.ts` and pass it to the three clients.

Tests, `test/observed-fetch.test.ts`, with a real `createClient` and a stubbed global `fetch`:

- Database error, gateway HTML 504, rejected `fetch`, 2xx non-JSON body.
- The caller gets the same `error` and `data` as without the wrapper.
- A GET that fails twice and then succeeds leaves nothing. One that keeps failing gives one line with the attempt count. Use fake timers: retries wait 1, 2 and 4 seconds.
- **Sensitive text:** an error whose `message`, `details`, `hint` and `code` hold SQL, an e-mail address and a JWT. No part of them appears in any `console` call.
- Guard: scan `src/**/*.ts` for `createClient<` and `createServerClient<`. Each file must use `observedFetch`, except `src/lib/supabase/client.ts` and `src/routes/auth.callback.ts`.

### 3. `feat: keep swallowed failures visible to diagnostics`

These sites hide a failure that the wrapper cannot see (a 2xx body that does not decode, or missing configuration):

- `noteFailure(error)` in the `catch` of: `guard`, `readTimezone`, `readSelectedTimezone` and the open-list read in `home.server.ts`; `orElse` in `matches-chrome.server.ts`; `readResultsToReview`. Do not note a session loss.
- `noteFailure(new Error('UNREADABLE_RESPONSE'))` where a parser returns null: `readLineUp` (when a payload does not parse), `readResultReviewQueue`, `readUnread`.
- `noteFailure(new Error('PUSH_CONFIG_UNAVAILABLE'))` before the three `unavailable` answers in `push.functions.ts` and `push-test.server.ts` that log nothing.
- `outsideOperation` around the task in `afterResponse` and around the call in `recordManualRatingFailure`. Otherwise background or evidence calls could replace the real code.

Tests: extend `home.server.test.ts`, `matches.chrome.server.test.ts`, `matches.review-queue.test.ts`, `push.functions.test.ts` and `job-diagnostics.server.test.ts`. Each checks that the returned value is unchanged and the failure is noted.

### 4. `feat: log one line for every unavailable answer`

- Add `observe-server-functions.ts` and `src/start.ts`. Read the handler result from the value `next()` resolves to; return that value untouched.
- Add `src/start.ts` to `entry` in `knip.json` if knip reports it.

Tests, `test/start.test.ts`:

- `startInstance.getOptions()` contains the observing middleware and the CSRF middleware.
- The CSRF middleware answers 403 to a server-function request with `Sec-Fetch-Site: cross-site` and lets `same-origin` through.
- The middleware uses `serverFnMeta.name` as `operation`.

Extend `test/matches.results.functions.test.ts`: `reviewMatchEventResult` inside `observeOperation`, for `57014`, `55P03` and a malformed receipt. The response equals today's; the log differs in each case.

After this step run `pnpm build`. It includes the client-secret check and proves that no server module reaches the browser bundle.

### 5. `docs: explain where to find fallback log lines`

- `docs/security/release-integrity.md`, "Structured diagnostics": the event, the fields, the `failure` values, and how to search.
- One-line links from `docs/preview-runbook.md` (Troubleshooting) and `docs/production-release-runbook.md` (section 8).

Content of the note:

| | Preview | Production |
| --- | --- | --- |
| Worker | `padel-friend-preview` | `padel-friend` |
| Stored logs | Cloudflare dashboard → the Worker → **Observability** | Same |
| Live | `pnpm exec cf observability tail --worker padel-friend-preview` | `pnpm exec cf observability tail --worker padel-friend` |

Search by `requestId`: it equals the `X-Request-Id` response header in the browser network panel. To list all fallbacks, search for the `failure` field, because some lines keep their own event name. Check the log retention period in the Cloudflare docs before writing it down.

### Final gate

Run `pnpm complete-check` once on the final state, then the manual test:

1. `pnpm dev` on the dev stack. Open a match with a result to approve.
2. In a database session: `begin; lock table public.match_event_result_proposals in access exclusive mode;`. Approve the result. After about 8 seconds the page shows today's message.
3. Copy `X-Request-Id` and find the line in the terminal: `operation: reviewMatchEventResult`, `failure: 57014`. Then `rollback;`.
4. For `55P03`, give the `authenticated` role a 1 s `lock_timeout`, run `notify pgrst, 'reload config';`, repeat, then reset the role setting.
5. Stop the API container and reload the page: `NETWORK_ERROR` or `HTTP_5xx`.
6. Send one server-function request with `Sec-Fetch-Site: cross-site`: it must still answer 403.

## Acceptance criteria → evidence

| AC | Implemented in step | Proven by |
| --- | --- | --- |
| Every fallback writes one line with operation, code, duration and request ID | 1, 2, 3, 4 | `diagnostics.fallback.test.ts`, `start.test.ts`, client guard test, inventory above, manual test |
| Statement timeout, lock timeout and unreadable receipt can be told apart | 1, 2 | Per-kind cases and the `reviewMatchEventResult` cases; manual steps 2–4 |
| No message, detail, hint, SQL, e-mail or token is logged | 1, 2 | Sensitive-text test; existing allowlist tests in `diagnostics.server.test.ts` |
| Browser response and text do not change | 1–4 | Same-object assertions; existing function, UI and E2E tests pass without edits to their expected values |
| Note for preview and production | 5 | Docs diff; `test/preview-runbook.test.ts` still passes |
| Edge: no database code | 1, 2 | Rejected-`fetch` and HTML 504 cases |
| Edge: same failure retried | 2 | Retry cases. A retry by the user is a new request with its own line and ID |

## Risks

- **CSRF protection lost with `src/start.ts`.** Mitigation: explicit middleware, a 403 test and manual step 6.
- **Middleware breaks every server function.** Mitigation: it returns the same value, catches its own errors, and the full E2E suite passes through it. Rollback: remove it from `functionMiddleware`.
- **Personal data in logs.** Mitigation: the wrapper keeps only a pattern-checked code; the allowlist stays; `source` is a fixed RPC or table name and never a Storage path, which holds user IDs.
- **Wrong code blamed when several reads fail together.** The line shows the latest severe failure. This affects only pages with parallel reads, such as Home. Commands run one call at a time.
- **More error lines than today.** Intended: failures that were hidden now show as `PARTIAL`. Ordinary rejections add none.

## Observations (not in scope)

- `playedInstant` and two other timezone reads answer `not_found` when the database fails. The log now shows it; the user text stays wrong.
- An Auth outage looks like a sign-out to the user (`UNAUTHENTICATED`).
- Database errors on the push functions answer `failed`, so the browser cannot tell a rule from an outage.
