---
description: Verify a delivered feature with recorded mobile scenarios, locally and on the PR preview, ending in a report the owner validates
---

Verify the feature of Linear issue `$ARGUMENTS` (ID like `PAF-123`; ask if empty). The owner only
validates your report, so a false pass is the worst outcome: every claim in it rests on an assertion
or a screen you compared. Design: `docs/verify-feature-design.md`.

Scope is **mobile only**: scenarios, videos and the Pencil comparison are at 390×844; 360×800 and
414×896 check overflow and layout. Desktop is not supported, so no desktop viewport is run,
captured or reviewed.

## Files

Everything lives in `verify/<ID>/`, one folder per issue. The inputs are tracked, so the feature can
be verified again later; what a run produces is git-ignored.

| Path                                       | Content                                                               |
| ------------------------------------------ | --------------------------------------------------------------------- |
| `scenarios.md`                             | approved proposal, `not covered` list, fix-round and repeat-error log |
| `actors.json`                              | optional extra accounts: `["verify.owner@example.com"]`               |
| `helpers.ts`                               | optional code shared by this issue's specs                            |
| `seed/NN-slug.sql`                         | scenario data, applied in name order                                  |
| `scenarios/NN-slug.spec.ts`                | scenarios for both targets; every run executes all of them            |
| `preview-only/NN-slug.{spec.ts,sql}`       | scenarios and data for the preview run only (step 2)                  |
| `runs/<local or preview>-<n>/`             | git-ignored, written by the script: `run.json`, `results.json`, `artifacts/` |
| `frames/`                                  | git-ignored: Pencil frames exported for the comparison                |
| `report.html`                              | git-ignored: your report                                              |

Commit every other file with the delivery. It stays in the repository, so it holds no credential,
real address or personal data: accounts are `verify.*@example.com` and names are invented.

`scripts/verify-feature.mjs`, `e2e/verify-fixture.ts` and `playwright.verify.config.ts` do the
running. Read the fixture before writing scenarios.

## 1. Read and propose

Read the issue, its sub-issues and acceptance criteria, the branch diff and the mapped Pencil frames
(`docs/design/clubhouse-approval-matrix.md` gives frame IDs).

Write `scenarios.md`: per scenario the criterion it proves, actors, seed data, steps, expected result
and the screens to compare with their frame IDs; then `not covered`, each criterion with its reason.
The preview cannot exercise Web Push, Worker cron, Turnstile, sign-up confirmation or real email
delivery.

**Stop for the owner's approval.** A later change to what a scenario proves (steps, assertion,
allowed browser error, data) needs approval again.

Done when every acceptance criterion is in a scenario or in `not covered`, and the owner approved.

## 2. Write the scenarios

```ts
import { expect, test } from '../../../e2e/verify-fixture';

test('AC1: a player joins an open match', async ({ actor, shot }) => {
  const player = await actor('preview.player3@example.com');
  await player.goto('/matches');
  // …act, then assert every expected result…
  await shot(player, 'match-detail-open');
});
```

Fixture:

- `actor(email, { locale: 'en' | 'es' | 'pt-BR' })`: signs in with its own recorded context. Call it
  once per account per scenario (a second call overwrites that account's video).
- `shot(page, name)`: light and dark screenshots `<name>-<width>-<theme>.png` (2× pixels) and a
  horizontal overflow check; 390 wide, plus 360 and 414 on local. `name` is letters, digits, `-`,
  `_`, unique in the scenario. It captures the whole page, but **only the phone-height screen when a
  dialog is open**: assert anything off that screen, or take another shot with it scrolled into view.
- `allowBrowserError(/pattern/)`: any console error, page error or HTTP status ≥ 400 fails the
  scenario unless it matches. Use it only for a failure the scenario expects.

Rules:

- Every expected result has an `expect`.
- Anything not found within 60 s fails: the config sets `actionTimeout` and `navigationTimeout` to
  60 s. Give no click, lookup, navigation or assertion a longer timeout, and keep a scenario's test
  timeout close to its normal duration. The one exception is waiting for a background job to apply a
  change (`preview-only/`): name the job in a comment next to that timeout.
- Specs never branch on the target: relative URLs, data found by the names your seed wrote.
- Accounts: `preview.player1@example.com` … `player4` are onboarded on both targets with the data of
  `supabase/preview-seed.sql` (read it; player1 administers its community). Extra accounts must be
  lowercase `verify.*@example.com` in `actors.json`; they have no profile, so they land on
  `/onboarding` unless a seed file onboards them.
- Seed like `supabase/preview-seed.sql`: one `do $$ … $$` per file, calling the app's RPCs as a user
  through `request.jwt.claims`. Write tables directly only for what an RPC cannot do, such as moving
  a match into the past. A file applies completely or not at all.
- Each scenario owns its data, under unique names, and depends on no other scenario.
- Scheduled `pg_cron` jobs stay as each environment has them. Keep cutoffs, deadlines and league
  dates well outside the run, so no job changes a scenario's state mid-run.
- A criterion that **depends** on a job is preview only: put its spec and SQL in `preview-only/`
  (same import path; mark it in `scenarios.md`). `local` never collects or seeds them, and lists the
  specs as `Not run locally` in its output and in `run.json` `notRunLocally`. `preview` applies their
  SQL after `seed/` and runs them with the rest.

## 3. Local round

When every scenario is in `preview-only/`, there is no local round (`local` refuses with exit 2):
commit, then go to step 6.

A local run touches the database: get clearance first. It resets test stack A, kills whatever
listens on port 4173, builds the app and opens headed browser windows. Start the stack with
`pnpm test:stack:up` if it is down. A busy stack lock means waiting for its holder.

```sh
pnpm verify:feature local <ID>          # --slow-mo=<ms>, default 500
```

The **final** local run is on a clean tree: commit everything first. A run with uncommitted changes
prints so and records `dirty: true` in `run.json`; it serves fix rounds, never the report.

Use a shell timeout of 3600000 ms. Exit codes, for both targets:

| Exit | Meaning                                                                         | Next                                           |
| ---- | ------------------------------------------------------------------------------- | ---------------------------------------------- |
| 0    | every scenario passed                                                           | analyse; a pass is not yet a design check      |
| 1    | a scenario failed, was skipped or uses `test.fail`, a spec file has no result, none ran, or Playwright reported an error | triage |
| 2    | refused or setup error; the `[verify-feature]` line or output above says why    | fix the cause                                  |
| 3    | preview only: the preview was replaced during the run, so the result is invalid | redeploy and rerun                             |

## 4. Analyse

Judge from `results.json` (errors and attachment paths), the screenshots and, for a failure, the
trace: `pnpm exec playwright trace open <trace.zip>`, then `actions`, `errors`, `console`,
`requests`, and always `close` when done. Videos are for the owner.

Traces hold the typed password and live sessions. Quote none of their content anywhere; only the
owner views them, from this machine or through `/verify-report`.

Design: follow `.opencode/skills/design-system/visual-check.md`. Compare `<name>-390-light.png` and
`<name>-390-dark.png` with each frame, and use 360 and 414 for layout. Note a frame of another width.
In dark screenshots the header's theme toggle still reads `LIGHT`, because `shot` switches the theme
in place: that is an artifact, not a design difference.

Pencil unreachable is `blocked`. A frame state no scenario reaches is `not covered`.

Done when every scenario this target ran has a result and each of its planned screens has a light
and a dark verdict, `blocked` or `not covered`.

## 5. Triage and fix

Classify each failure: **app defect**, **design difference**, **scenario or seed error**, or
**environment**. Only the first two become Linear sub-issues of the feature's parent issue
(`linear-cli`, `docs/templates/task.md`); fix the others in place.

Fix on the same branch, following the `delivery-workflow` skill: one commit per sub-issue, a
regression test at the lowest level that covers a behavior change, and a row in the findings ledger
(`docs/agents/completion-first.md`). Weakening a scenario or assertion is not a fix. Then run the
local round again.

Limits, logged in `scenarios.md`: **3 fix rounds** (a round is spent only when an app defect or design
difference is fixed, on either target), and the same scenario, seed or environment error **failing 3
times**. At a limit, stop and report what still fails.

## 6. Preview sign-off

Start when the local round passes on a clean tree (or there is none, step 3) and a PR exists (if none, ask; see
`delivery-workflow`).

1. The owner needs `.env.operator.verify.local` (`docs/preview-runbook.md` → Feature verification).
   Never open, print or source it: the script reads it. Without it, preview sign-off is `blocked`.
2. Ask once for approval to push and to comment `/deploy-preview`; it covers the later rounds of
   this run.
3. Push, then `gh pr comment <number> --body "/deploy-preview"` (exactly that body).
4. Wait for the Preview workflow run to **end** (`gh run list --workflow preview.yml`, then
   `gh run watch <id>`; ignore `skipped` runs) and for the bot comment naming local `HEAD`.
5. `pnpm verify:feature preview <ID>`. It refuses (exit 2) while a deploy is running, after a failed
   one, when the deployed commit differs from `HEAD`, or for a deployment this issue already seeded.
   It also signs in as a sample account first: `sample account sign-in failed` means the owner's file
   holds another test password (or a wrong publishable key). Ask them to fix it; nothing was
   written, so the same deploy can be used.

**Each preview run needs a fresh deploy.** Once the output shows `Run: …/preview-<n>`, the preview
database holds that run's data, even if seeding failed part-way: comment `/deploy-preview` again
before the next attempt, whatever its outcome was. That includes exit 3: all PRs share the preview.

An app defect or design difference goes back to step 5 (local fix, local round, push, redeploy).
Repeat the 390 light and dark comparison on the preview screenshots.

## 7. Report

Write `report.html`: plain HTML, `<video controls>` and `<img>` with paths relative to
`verify/<ID>/`, from the latest run of each target (their `run.json` `sha` is the code verified,
and the local one has no `dirty`).

Overall result, first on the page, followed by the gaps:

- **Not OK**: something failed or is `blocked`, including a missing preview sign-off.
- **OK with gaps**: nothing failed or is blocked, but something is `not covered`.
- **All OK**: everything was checked and passed.

Then per scenario: criterion, local result (`preview only` for those in `preview-only/`, which is
not a gap once the preview run passed them), preview result, design table (frame, light, dark,
differences), one video per actor (`video-<email local part>.webm`), screenshots. Then: sub-issues
and their fixes, `not covered`, `blocked`, deployed SHA.

The report holds no credential or trace content, and nothing is uploaded.

**Do not open the report or start its server on your own.** Give the owner the overall result and the
path, then ask (question tool) whether to open it, and wait for the answer:

- **Locally:** `open -a "Google Chrome" verify/<ID>/report.html`.
- **Remotely:** follow `.opencode/commands/verify-report.md`, which starts the web server (videos,
  screenshots and traces, also from another device). Put every URL it prints in your chat reply.
- **Not now:** do neither; `/verify-report <ID>` serves it later.

Then ask the owner to validate. Commit any later change to the tracked files (the `scenarios.md`
log) with the delivery.

## Rerun an old issue

`pnpm verify:feature local <ID>` runs the tracked inputs against the current code, with the
clearance and setup of step 3. `runs/`, `frames/` and `report.html` exist only where they were
produced.

Where the UI, copy or data model changed on purpose since that delivery, its scenarios or seed are
expected to fail. Report those as outdated, with the change that caused it, not as app defects. Edit
an old scenario only when the owner asks.
