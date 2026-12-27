# `/verify-feature` design

Status: approved by the owner.

## Intent

After a feature is implemented, the owner should only have to **validate** it, not test it by hand. One command prepares data, runs the feature's scenarios in a slow headed browser while recording, checks behavior and design, fixes what fails, repeats, and ends with a run on the PR preview plus videos and a report.

## Goals

- One command: `/verify-feature <Linear ID>`.
- Find and fix on the local test stack; sign off on the deployed preview.
- Checks: acceptance criteria, console and network errors, visual match with Pencil.
- Output a human can validate in a few minutes: videos, screenshots, one report.

## Non-goals

- Not a CI gate, and not a replacement for `pnpm complete-check`.
- Does not grow the committed E2E suite. Scenarios are disposable. A defect found here gets its regression test at the lowest level that covers it (AGENTS.md E2E policy).
- Does not cover what the preview cannot do: Web Push, Worker cron, Turnstile, sign-up confirmation, real email delivery.

## Database scheduled jobs

`pg_cron` jobs (registration cutoff, result auto-confirm, result repair, league lifecycle and others) run on the preview, every minute in places. The local seed removes some of them.

- Leave each environment as it is; the command enables and disables nothing.
- Preview-safe seed data: a job must not be able to change a scenario's state mid-run.
- A criterion that depends on a job is verified on preview only, and the report says so.

## Anti-goals

- A green report when something was skipped, blocked or never asserted.
- Weakening a scenario or assertion to make it pass.
- Any write to production or to the developer's dev database.

## Approaches

| Approach                              | Trade-off                                                                 | Result              |
| ------------------------------------- | ------------------------------------------------------------------------- | ------------------- |
| A. Loop locally, sign off on preview  | Fast fix rounds; seeding must work on both targets                        | **Chosen by owner** |
| B. Loop on preview only               | Always the real environment; every fix costs push, redeploy, wipe, reseed | Rejected            |
| C. Loop on preview with batched fixes | Fewer redeploys than B; a blocking bug hides later ones                   | Rejected            |

## Flow

1. **Read** the issue, its sub-issues, acceptance criteria, the branch diff and the mapped Pencil frames.
2. **Propose scenarios**: for each, the criterion it proves, the actors, the seed data, the steps, the expected result and the screens to compare. Criteria that cannot be exercised here are listed as `not covered`, with the reason. **Wait for the owner's approval.** A wrong scenario gives a false pass.
3. **Local round**: fresh test stack A, base data, scenario data, production-like build (`pnpm build && pnpm preview`, as E2E does), run all scenarios headed, slowed and recorded.
4. **Analyse** screenshots, assertions, console, network and trace. Videos are for the owner; the agent does not judge from them.
5. **Triage** each failure: app defect, design difference, scenario or seed error, or environment. Only the first two become Linear sub-issues of the feature's parent issue. Fix the others in place.
6. **Fix** on the same branch, one commit per sub-issue, with a regression test where behavior changed. Record in the findings ledger. Run the round again.
7. **Preview sign-off**: with approval, push and comment `/deploy-preview`; wait for the bot comment and check its SHA equals local `HEAD`. Seed the scenario data and run the same scenarios, recorded.
8. A preview failure goes back to step 3.
9. **Report** and open it. The owner validates.

Limit: 3 fix rounds. A round is used only when an app defect or design difference is fixed, wherever it was found. Scenario, seed and environment errors use none, but the same one failing 3 times stops the run. At a limit, stop and report what still fails.

Every preview rerun redeploys first, so it starts from a wiped database. The approval asked before the first push covers the later pushes and `/deploy-preview` comments of the same run.

## Design check

Scenarios run at a **390 px wide** viewport, on both targets; videos and screenshots are taken at that width. Follows `.opencode/skills/design-system/visual-check.md`: each screen and state next to its frame, light and dark. A frame of another width is noted in the report. The local round also takes 360×800 and 414×896 screenshots to check overflow and layout. Preview sign-off repeats the 390 px light and dark comparison. **Mobile only:** desktop is not supported, so no desktop viewport is run or captured. Allowed differences are those in AGENTS.md. Pencil unreachable means the check is `blocked`. A frame state that no scenario reaches is `not covered`.

## Data

- **Same data on both targets.** Base is the four `preview.playerN@example.com` accounts plus `supabase/preview-seed.sql`. The preview deploy already applies it; the command applies it only locally. Each scenario adds its own SQL file in the same style: call the app's RPCs as a given user. Direct writes only for what RPCs cannot do, such as moving a match into the past.
- Extra actors are created through the Auth admin API.
- Scenarios own their data and do not depend on each other's.
- Preview data is added after the deploy, which has just wiped the database.

## Target safety

- Targets are exactly two: local test stack A, or the preview project.
- Before any write on preview, apply the existing guard (`validatePreviewTarget` in `scripts/preview-deploy-guard.mjs`), which refuses the production project.
- Preview credentials come from their own git-ignored file, `.env.operator.verify.local`, using the `PREVIEW_*` names the guard expects: app origin, project ref, URL, publishable key, service key, database password, test user password. The owner creates it once. The existing `.env.operator.preview.local` is left alone. Values never reach the report, logs, Linear or GitHub.
- The guard rejects production but accepts any other hosted project. So the command also requires the project ref, URL and origin to equal the GitHub `preview` environment variables (`gh variable list --env preview`).
- Traces and saved sessions can hold tokens: they are never uploaded or sent to an external host. The owner can view them with `pnpm verify:feature report`, which serves the local network by default (`--local`: this machine only) under a random path (owner decision).
- Local runs take the test stack lock like every other DB-touching command.

## Parts

| Part                                   | Role                                                                                                                 |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `.opencode/commands/verify-feature.md` | The workflow above, run by the agent                                                                                 |
| `scripts/verify-feature.mjs`           | Deterministic work: target guard, credentials, base and scenario data, app startup, Playwright run                   |
| Verify Playwright config               | Headed, 390 px viewport width, slow motion (default about 500 ms, adjustable), video, trace, screenshots, one worker |
| `.verify/<ID>/` (git-ignored)          | Scenarios, seed SQL, videos, screenshots, traces, report                                                             |
| `scripts/verify-report.mjs`            | Read-only server over `.verify/<ID>/` with a local trace viewer (`/verify-report <ID>`)                              |

Scripts get unit tests; the target guard and credential handling in particular. Static gates must ignore `.verify/`.

## Report

Per scenario: criterion, local result, preview result, design table (frame, light, dark, differences), video paths (one per actor), screenshots. Then: sub-issues created and their fixes, `not covered` criteria, anything `blocked`, deployed SHA. Overall result is one of: **All OK** (everything checked and passed), **OK with gaps** (nothing failed, but something is `not covered`; the gaps are listed first), **Not OK** (something failed or is `blocked`). Videos are not uploaded anywhere.

## Constraints

- One shared preview: another `/deploy-preview` during sign-off invalidates the run. Detect it and rerun.
- Push and PR rules stay as in the `delivery-workflow` skill. A PR must exist before sign-off.
- Headed run needs the owner's machine; Pencil check needs the Pen app open.

## Left to the builder

File layout inside `.verify/`, report format, script options, how SQL reaches each database.
