# Harness audit — 2026-12-13

Reference: Anthropic, "Unhobbling agent harnesses" (Lance Martin, 2026-12-08), <https://claude.dev/blog/unhobbling-agent-harnesses/>.

Scope reviewed:

- `AGENTS.md` (staged working-tree version, which already removed several boosters)
- Primary agents: `.opencode/agents/delivery-orchestrator.md` (457 lines), `.opencode/agents/prd-planning-orchestrator.md` (160)
- 11 subagents in `.opencode/agents/subagents/` (~2,300 lines total)
- Command: `.opencode/commands/release-preflight.md`
- 42 skills in `.agents/skills/` (11 authored in `trystan2k/skills`, 31 third-party per `skills-lock.json`)

## 0. Implementation status

Changes applied on 2026-12-13. The current design is summarized in `docs/harness/README.md`.

| Item                                                                  | Status                                                                                                                                                                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1–C8 contradictions                                                  | Resolved. Git, PM and QA specialists retired; the rules now live once, in the `delivery-workflow` skill. Bundle and diff artifacts are gitignored.                                                               |
| File Access Summary, reject-and-relaunch, "native edits denied" claim | Removed. Serena is a stated preference with a reason, bootstrapped lazily (`AGENTS.md`).                                                                                                                         |
| Mandatory delegation (3.1)                                            | The orchestrator does git, Linear, `complete-check` and the dev log itself. 11 subagents → 4: implementer (merged with bug-fixer and tester), code reviewer (architecture lens merged in), UX reviewer, planner. |
| Redundant review (3.3)                                                | One final-diff review. Delta re-review only for design, contract, a11y or layout fixes. Reviewer prompt rewritten around concrete failure scenarios.                                                             |
| Rituals (3.4)                                                         | Per-phase timers, the blocking model audit, "verify plan exists", status re-verification and fixed report sections dropped. The final report keeps a light start → end table.                                    |
| Reasoning scaffolds (3.5)                                             | "Deepthink pass" and "compare 2–3 options" removed. The planner states the goal plus an AC → evidence table.                                                                                                     |
| Boosters (3.6)                                                        | Removed from agent files. `git`, `brainstorming` and `modern-web-guidance` descriptions overridden in `.opencode/skills/`.                                                                                       |
| Duplication (3.7)                                                     | Permissions moved to `opencode.jsonc`. The completion-first policy lives in `docs/agents/completion-first.md`. Pencil, timeout and stack-detection copies removed from agents.                                   |
| Always-on context (3.8)                                               | CI and gate internals moved to `docs/ci.md`.                                                                                                                                                                     |
| Resource signals (3.9)                                                | Rate-limit procedure shortened. Harness-issues report file added.                                                                                                                                                |
| Stale references (3.10)                                               | Fixed: Task Master, `AGENT.md`/`CONTEXT.md`, pencil tool names, hardcoded token ranges, CSS Modules/`cn()`, Exa.                                                                                                 |
| Skills (§5)                                                           | Off-stack skills hidden via `skill` deny. `git` and `gh-cli` overridden with short versions that point to the full imported file. `delivery-workflow` skill created.                                             |
| Real boundaries added                                                 | Reviewers deny edit and Serena mutation tools. The planner can edit only `docs/plan/*`. The UX reviewer can't `pencil_save`.                                                                                     |

Not done, and needing your decision or an upstream change:

- `trystan2k/skills` sources for `git`, `gh-cli`, `react-development` and `typescript-development` still carry the boosters and the CSS Modules references. Local overrides cover `git` and `gh-cli`; fix the rest upstream.
- `docs/templates/pull-request.md` is from another project (bun, `ORI-N`). `delivery-workflow` no longer uses it. Replace it or delete it.
- Before/after measurement (§8) is still to do over the next deliveries.

## 1. Verdict

The harness is tuned for weaker models. It adds a lot of structure, and the article lists most of that structure as an anti-pattern for Opus 5.x and Fable 5.x: forced delegation to fixed org-chart roles, mandatory per-step rituals, a narrow-tool mandate with a compliance report, scripted reasoning, boosters, and the same rule written in several places. Each subagent spawn also pays a fixed setup cost: Serena bootstrap, re-reading `AGENTS.md`, the skill-discovery protocol and the orchestrator's policy file. T0 roles such as "move a Linear card" or "run `pnpm complete-check`" pay that cost for work that takes one command.

Several rules also contradict each other across files (§4). Those are real defects, and fixing them should come before any trimming.

The harness also has strong points that match the article (§2). Keep them.

Expected effect of the suggested changes: fewer subagent spawns per delivery (roughly 15–25 down to about 4–8), shorter prompts, and no repeated self-verification. Gates stay the same: `complete-check`, one final review, Copilot, and human approval for push, PR and merge.

## 2. What already matches the guidance (keep)

| Practice                                                                                                            | Where                                            | Article principle                                                             |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------- |
| Single-run policy: no confirmation reruns of green suites                                                           | `AGENTS.md` Toolchain notes, orchestrator step 5 | "Avoid redundant verification"                                                |
| Timeouts described as ceilings, not waits, with real numbers (30 / 60 min)                                          | `AGENTS.md`, specialists                         | "Show Claude the real time limits"; keep hard limits as backstops             |
| One objective completion gate (`pnpm complete-check`) on the final state                                            | `AGENTS.md` QA, orchestrator step 9              | "Run checks on finished work against clear completion criteria"               |
| Rules explain their reason (Pencil/Chromium raster, `paths-ignore` breaking required checks, `test:e2e --` pitfall) | `AGENTS.md`                                      | "For the rules you keep, say when they apply and why"                         |
| Completion-first policy: failed attempts and size do not justify deferral                                           | orchestrator                                     | "Name the kinds of stops to avoid" (premature stop / hand-off)                |
| Human approval for push, PR and merge; `ask` on `rm -r`, `sudo` and force-push                                      | orchestrator, frontmatter                        | "Keep required approvals"; narrow boundaries that enforce safety              |
| Fix loop diagnoses after two failed rounds and does not repeat a failing approach                                   | orchestrator §Completion-First                   | "Send specific failures back, limit retries"                                  |
| Staged `AGENTS.md` already de-boosted (MANDATORY/REQUIRED/NEVER → plain rules)                                      | `AGENTS.md`                                      | "Avoid boosters"                                                              |
| Time tracking and per-session model audit                                                                           | orchestrator                                     | Gives the before/after cost evidence the article asks you to measure (see §7) |

## 3. Findings by anti-pattern

Severity: **H** = clear cost or quality loss, **M** = likely cost, **L** = hygiene.

### 3.1 Mis-calibrated subagents and mandatory delegation — H

Evidence:

- `delivery-orchestrator.md:47-49`, `:370`, `:439-457`: the orchestrator "must NOT execute git, Linear, QA, testing, review, logging, commit…" and "must delegate all executable actions". It cannot even run `pnpm` or `git commit` itself.
- There are 11 fixed roles that mirror an org chart (PM, git, QA, dev-log, tester, bug-fixer, implementer, planner, three reviewers), each with its own model tier.
- Step 1 alone uses two sequential spawns (PM, then git) to fetch an issue and create a branch. Steps 3, 10, 11 and 15 each spawn the PM again. Step 8 spawns a subagent to write one Markdown file. Step 9 spawns a subagent to run one command.

The article's benchmark measured +55% cost for a "must delegate" mandate, with duplicated lookups. Here every spawn also repeats the Serena bootstrap (`AGENTS.md:19`), the "read AGENTS.md / AGENT.md / CONTEXT.md / ARCHITECTURE.md" protocol (in every specialist, while `AGENT.md` and `CONTEXT.md` do not exist and `AGENTS.md` is already injected), and skill discovery.

Suggested change:

- Let the orchestrator run mechanical work itself: git branch, commit and push; the `linear` CLI; `pnpm complete-check`; the dev-log write (as a skill: `memory-notes` already exists). Turn `git-specialist`, `project-manager-specialist`, `qa-gate-specialist` and `development-log-specialist` into skills (procedures plus conventions), or delete them where an existing skill already covers the procedure (`git`, `gh-cli`, `linear-cli`).
- Replace "must delegate" with guidance on when delegation helps. For example: "Delegate when work needs a fresh, large context (multi-file implementation, independent review) or can run in parallel. Do small and mechanical work yourself."
- Merge `implementation-specialist`, `bug-fixer-specialist` and `testing-automation-specialist` into one implementer role. They are about 90% the same text, and the T1/T2 split exists only for model routing. If cheaper-model routing must stay, keep a single prompt and pass the model at spawn time.
- Keep an independent reviewer. A fresh-context reviewer is a legitimate use of a subagent (see 3.3), but use one reviewer with domain lenses rather than three fixed reviewers by default.

### 3.2 Narrow-tool mandate, distorted signal and a compliance report — H

Evidence:

- `delivery-orchestrator.md:191-198`: every implementer, fixer and tester prompt must contain the "File Access Protocol". That block says "Native `edit`/`write`/`patch` are denied", which is **false**: permissions are allow-all and the same file says so at `:191` and `:363`. This is a distorted resource signal.
- Specialists must end with a `File Access Summary` that counts Serena versus native operations. A missing summary or a nonzero native count means the round is rejected and relaunched. That is a verification ritual about tool choice, not about outcomes, and a relaunch is the most expensive response there is.
- `AGENTS.md:9`: "No code read, grep … before this check passes". Every session and subagent pays for a Serena manual read before any work.

The article: "Avoid overlapping single-purpose tools; keep narrow tools only when they enforce a boundary or testing shows they help." Serena is useful for symbol navigation, but forcing it for every edit and then auditing compliance is structure without an outcome check.

Suggested change:

- State it as a preference with the reason: "Prefer Serena symbol tools for navigating and editing TS/TSX code (precise, token-cheap). Use native read/edit when simpler. Don't mutate files via `sed -i` or heredocs: edits must be reviewable diffs."
- Delete the File Access Summary and the reject-and-relaunch rule. Delete the false "denied" claim.
- Make the Serena bootstrap lazy: "Activate Serena (`padel-friend`) before your first Serena call." Not a gate on all work.

### 3.3 Redundant review steps — M/H

Evidence (`delivery-orchestrator.md`):

- Implementer fast gate (`:252`), then a "Scoped Quality Verification" phase (`:257-263`), then up to three parallel T3 reviewers (`:265-287`), then a fix loop with **delta re-reviews** by the same reviewers after every fix round (`:296-297`), then `complete-check` (`:312`), then a Copilot review and its fix loop with another delta review (`:341-345`).
- `code-review-specialist.md:33-37`: "Assume bugs exist until proven otherwise… hostile reviewer". `:140`: "Work through every section for every changed file… write 'none'". That is a 9-section checklist ritual, and it contradicts the reviewer's own "Be certain / don't invent problems" section (`:100-106`). The combination produces many low-value findings, and the completion-first policy then requires fixing every one of them in-scope, regardless of severity.

The article measured +89% cost for per-step review with no accuracy gain, and recommends a single completion check on the final work.

Suggested change:

- One review pass on the final diff by one fresh-context reviewer. Add lenses (architecture, UX/Pencil) only when the diff touches those areas. Keep Copilot as the external second opinion.
- Drop delta re-reviews by T3 reviewers for fixes. The implementer's tests plus the final `complete-check` verify the fixes. Re-review only when a fix changed design or a contract.
- Rewrite the reviewer's core principle: "Find real defects in the changed code. Report only what you can justify with a concrete failing scenario." Delete "assume bugs exist" and "write 'none' for every section". Turn the checklist into a "common defect classes in this stack" reference that the reviewer may use. It is not a form to fill in.
- Remove the stale items: CSS Modules `styles.` prefix and `cn()` (`code-review-specialist.md:228-229`). The project uses StyleX. Also remove the "Exa Code Context / Exa Web Search / Explore agent" tools (`:120-122`), which are not part of this harness, and the reviewer is told not to delegate anyway.

### 3.4 Verification and process rituals — M

| Ritual                                                                                                               | Where                                                          | Suggested change                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start/stop timer per phase, manual `date` bookkeeping, a full time table                                             | orchestrator `:112-122`, `:145-185`                            | Keep a lightweight wall-clock record if you use it for evals (§7). Make it start/end timestamps per phase. Drop the per-iteration accumulation rules. |
| Session and model audit with "incomplete report" blocking completion                                                 | orchestrator `:179-185`, `:413-421`                            | Keep it as evidence, but stop it from blocking completion. Better: get it from OpenCode session metadata in a plugin instead of the prompt.           |
| "Verify the plan file exists", "Mark each completed subtask as done"                                                 | `implementation-specialist.md:104`, `:109` (same in bug-fixer) | Delete. A missing plan surfaces naturally.                                                                                                            |
| Dev-log specialist: "run a post-action verification command", 6-section command report for writing one Markdown file | `development-log-specialist.md:103`, output sections           | Make it a skill step run by the orchestrator.                                                                                                         |
| PM agent: verify the status map after every move, and the orchestrator verifies it again                             | orchestrator `:242-243`, `:338-339`, PM agent                  | One CLI call that returns the resulting state is enough.                                                                                              |
| Fixed output section names and "exact order" in every specialist                                                     | all specialists                                                | Keep a minimal contract only where the orchestrator parses the output (findings line format, `Result: success                                         | partial | failed`). Drop the rest. |
| CRITICAL "SEQUENTIAL EXECUTION REQUIRED" with three sub-steps that each wait for the previous                        | orchestrator `:205-231`                                        | One sentence: "Branch name depends on the issue title, so fetch the issue first." The model handles the dependency on its own.                        |

### 3.5 Reasoning scaffolds — M

- `execution-planner-specialist.md:121-125`: "Run a deepthink pass: decompose, identify 2-3 approaches, reject overengineered, select…". `prd-planning-orchestrator.md:43`, `:125`: "Compare 2-3 viable options".
- The article: scripted reasoning is unnecessary now that thinking is native, and on Opus 5.5 an instruction to write out reasoning can cause the request to be declined.

Suggested change: state the goal ("choose the simplest approach that meets every acceptance criterion and fits existing patterns. Briefly record rejected alternatives only when the choice isn't obvious") and delete the scripted steps. Raise effort if plans come out shallow. Rename "deepthink plan" to "plan" everywhere (32 references).

### 3.6 Boosters — L/M

Occurrences of MUST, NEVER, ALWAYS, CRITICAL, IMPORTANT, MANDATORY and REQUIRED:

| File                                                                              | Count                                        |
| --------------------------------------------------------------------------------- | -------------------------------------------- |
| `delivery-orchestrator.md`                                                        | 18                                           |
| `git-specialist.md`                                                               | 16                                           |
| `implementation-specialist`, `bug-fixer`, `testing-automation`, `development-log` | 3 each                                       |
| skill `git` (own)                                                                 | 18                                           |
| skill `react-development` (own)                                                   | 2                                            |
| skill `modern-web-guidance` (3rd-party) description                               | "MANDATORY: Execute FIRST… Do NOT skip"      |
| skill `brainstorming` (3rd-party) description                                     | "You MUST use this before any creative work" |

`AGENTS.md` is already cleaned in the staged diff. Apply the same rewrite to the agent files and to your own skills.

The two third-party descriptions matter more than their counts suggest. A MUST in a skill description pulls the skill into almost every UI or feature task, which costs tokens and can conflict with the orchestrator flow (brainstorming asks the user for approval before work starts). Either disable these skills or override the descriptions locally.

### 3.7 Duplicated rules — M

The same paragraph appears in several places, and each copy costs tokens and can drift:

| Rule                                                                                | Copies                                                                                     |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Pencil visual-truth paragraph                                                       | 6: `AGENTS.md`, PRD orchestrator, implementer, code review, architecture review, UX review |
| Test timeout / ceiling paragraph                                                    | 5: `AGENTS.md`, implementer, bug-fixer, tester, QA                                         |
| MCP Priority / File Access block                                                    | 5                                                                                          |
| "Stack detection & skill loading protocol"                                          | 6 specialists, near-identical                                                              |
| "Tool Usage Rules (OpenCode permission model)" explaining permissions are allow-all | all 13 agents                                                                              |
| 23-line permissions frontmatter                                                     | identical in all 13 agents                                                                 |
| Completion-First Policy                                                             | reviewers and planner are told to **read the 457-line orchestrator file** to get it        |

Suggested change: keep each rule in exactly one place. `AGENTS.md` is already injected into every session, including subagents, so specialists should not restate it. Move the Completion-First Policy to `docs/agents/completion-first.md` (about 25 lines) and link to it. Set the permissions once in global or project `opencode.json` instead of in every frontmatter. Delete the "Tool Usage Rules" sections that only say "permissions are permissive".

### 3.8 Always-on context that is rarely needed — M

- `AGENTS.md` is 14.4 KB. The CI topology bullet alone is about 2 KB and only matters when editing `.github/workflows` or `scripts/ci-*`. Move it, plus the integration-phase and `complete-check` internals, to `docs/ci.md` or a `ci-topology` skill. Leave a one-line pointer: "Editing CI or test scripts? Read `docs/ci.md` first."
- Keep the commands every task needs, the single-run policy and the DB/test-stack safety facts in `AGENTS.md`.

### 3.9 Resource signals — L (mostly fine)

- Timeouts are explicit and correctly framed.
- Rate-limit fallback (`delivery-orchestrator.md:423-437`) is 15 lines of procedure for something the failover plugin mostly handles. Shrink it to: "On a rate limit, resume the same session after the reset time. If you relaunch, pass a handoff brief (git status, diff stat, last report). Never silently drop work."
- There is no budget signal for long deliveries. If you want Claude to pace epic-sized work, give the orchestrator the real constraint, for example "aim to finish within one working session; report progress if the epic exceeds N units". Do not use a hidden or undersized cap.
- Add a problem-reporting channel for unattended runs, as the article suggests: "If the environment or harness gets in your way (missing file, broken credential, silent tool failure), append a line to `docs/plan/<ID>-harness-issues.md`." Review these files periodically to find harness problems.

### 3.10 Stale or incorrect references — L

- `execution-planner-specialist.md:113`, `:138`: "Task Master". The project uses Linear.
- Specialists read `AGENT.md` and `CONTEXT.md`, which do not exist. Only `ARCHITECTURE.md` does.
- `ux-ui-reviewer-specialist.md:55`, `:79`: tool names `pencil_get_app_state` / `pencil_execute`. In this harness they are Code Mode tools (`tools.pencil.*`). Point to "the pencil MCP tools" without hardcoding names.
- `ux-ui-reviewer-specialist.md:108+`: hardcoded token ranges (`--space-*` 1–14, 16…). These go stale as soon as tokens change. Tell the reviewer to read `design-tokens/dist/*.css` and delete the list.
- `prd-planning-orchestrator.md:151`: "Keep outputs deterministic". This is not meaningful for an LLM. Delete it.

## 4. Contradictions (fix first — these are bugs)

| #   | Conflict                                                                                                                                                          | Files                                                            | Resolution                                                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| C1  | `AGENTS.md:78`: the PR description **may/should** link the Linear issue. git-specialist: **never** reference the task ID in the PR title or description.          | `AGENTS.md:78` vs `git-specialist.md:241`, `:421`                | Align to `AGENTS.md`: no ID in the title or commits, link allowed in the body.                                                                   |
| C2  | git-specialist: "NEVER push more than once… return failure". The orchestrator pushes Copilot fixes after the first push.                                          | `git-specialist.md:230` vs orchestrator `:344`                   | Rewrite as "batch commits and push once per fix round; never push per commit".                                                                   |
| C3  | git-specialist default mode does `git add -A` **including the context bundle**. The orchestrator says the bundle and diff are never committed.                    | `git-specialist.md:220` vs orchestrator `:331`                   | Drop the bundle from the git list. Better: put `docs/plan/*-bundle.md` and `*.diff` in `.gitignore`. That is a real boundary, not a prompt rule. |
| C4  | git-specialist requires `approved=true` **from the user** for every commit. The orchestrator commits each unit without approval.                                  | `git-specialist.md:96` vs orchestrator `:253`                    | Approval only for push, PR and merge.                                                                                                            |
| C5  | git-specialist "must NOT ask the user questions", yet it tells itself to ask the user at 5 places (conflicts, push errors, unrelated files, unsupported command). | `git-specialist.md:49` vs `:153`, `:206`, `:223`, `:228`, `:416` | Return to the caller with the question. This conflict disappears if git work moves to the orchestrator (3.1).                                    |
| C6  | File Access block says native edits are denied. Permissions allow them.                                                                                           | orchestrator `:196` vs `:191`, `:363`                            | Delete the claim (3.2).                                                                                                                          |
| C7  | Code reviewer: "assume bugs exist / hostile". Same file: "be certain, don't invent problems".                                                                     | `code-review-specialist.md:33-37` vs `:100-106`                  | Keep the second (3.3).                                                                                                                           |
| C8  | Code reviewer told to use the Explore agent, but it is told not to delegate.                                                                                      | `code-review-specialist.md:120` vs `:266`                        | Remove the Explore/Exa tools section.                                                                                                            |

## 5. Skills

Inventory: 42 skills. 11 are your own (`trystan2k/skills`): git, gh-cli, husky, lint-staged, memory-notes, oxfmt, oxlint, pen-design, react-development, tanstack-start-architecture, typescript-development. The other 31 are third-party.

Skills are the article's recommended mechanism: a single agent uses skills to manage its context. The direction is right. The problems are catalog size, overlap and a few heavy files.

1. **Prune what is not relevant to this stack** (every description is in every session's catalog): `cro-methodology`, `top-design` (Awwwards/parallax), `api-design` (REST, while the app uses TanStack server functions), `teach`, and likely `improve-codebase-architecture` (overlaps `codebase-design`; it is not in the active catalog anyway). Check whether `mermaid-diagrams`, `web-typography` and `ux-heuristics` are ever loaded.
2. **Resolve overlaps.** Keep one per family, or make the descriptions mutually exclusive:
   - `git` + `gh-cli` + git-specialist's embedded procedures
   - `linear-cli` + project-manager's embedded procedures ("do not depend on a separate skill")
   - `playwright-cli` + `playwright-best-practices`
   - `tanstack` + `tanstack-start-best-practices` + `tanstack-start-architecture`
   - `frontend-design` + `refactoring-ui` + `top-design` + `web-typography` + `ux-heuristics`
   - `codebase-design` + `improve-codebase-architecture` + `domain-modeling`
     Once the specialists become skills or orchestrator work (3.1), the embedded procedures in the agents should be deleted in favour of the skill.
3. **Your own heavy skills:**
   - `gh-cli/SKILL.md` is 2,307 lines and `git/SKILL.md` is 813 lines. Both load in full when invoked. Split them into a short `SKILL.md` (when to use, repo conventions, the 10 commands you actually use) plus `references/*.md` for progressive disclosure.
   - `git` has 18 boosters. Rewrite as plain rules with reasons.
   - The description of `git` says "MUST USE for ANY git operations… STRONGLY RECOMMENDED: Use with task(category='quick'…)". That is a booster plus a mandatory-delegation hint referring to a tool that does not exist in OpenCode. Rewrite it.
4. **Third-party skills with forcing descriptions** (`modern-web-guidance`, `brainstorming`): override or disable them. See 3.6.
5. **Missing project skills** that would replace prompt text:
   - `delivery-workflow`: commit, branch, PR and Linear conventions plus the completion-first policy. This replaces most of git-specialist, PM and the orchestrator boilerplate.
   - `ci-topology`: see 3.8.
   - `pencil-fidelity`: the visual-truth rules plus how to query the `.pen` file. This replaces the 6 copies.

## 6. Proposed target shape

```text
delivery-orchestrator (primary; Opus/Fable-class model)
  does itself: Linear CLI, git, branch/commit/push/PR, complete-check, dev log
  skills: delivery-workflow, git/gh-cli, linear-cli, memory-notes, ci-topology
  delegates when worthwhile:
    implementer        (one role; model chosen per unit size; writes code + tests, runs fast gate)
    reviewer           (fresh context, final diff only; lenses: code / architecture / pencil-UX by diff)
    planner (optional) (only for epics or non-obvious design; small issues plan inline)
  human gates: push+PR approval, merge command, scope changes/deferrals
  completion check: complete-check green + one review + Copilot comments resolved
```

Delegation guidance to put in the orchestrator, in place of "must delegate":

> Spawn a subagent when the work needs a large fresh context (multi-file implementation), an independent view (final review), or can run in parallel with other units. Do mechanical steps yourself. Don't spawn a subagent to run one command or write one file.

## 7. Prioritised change list

| P   | Change                                                                                                                 | Effort | Files                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------- |
| P0  | Fix contradictions C1–C8                                                                                               | S      | git-specialist, orchestrator, code-review, `.gitignore`  |
| P0  | Remove the File Access Summary, reject-and-relaunch and the "denied" claim; make Serena a preference                   | S      | orchestrator, 3 specialists, `AGENTS.md` bootstrap       |
| P1  | Orchestrator does mechanical work itself; retire git, PM, QA and dev-log specialists into skills                       | M      | orchestrator, 4 subagents, new `delivery-workflow` skill |
| P1  | One final review pass; drop T3 delta re-reviews; rewrite the reviewer core principle and checklist                     | M      | orchestrator, code / arch / ux reviewers                 |
| P1  | Merge implementer, bug-fixer and tester into one prompt                                                                | M      | 3 subagents                                              |
| P2  | Remove reasoning scaffolds; "deepthink" → "plan"; fix "Task Master"                                                    | S      | planner, PRD orchestrator                                |
| P2  | De-boost the agent files and the `git` skill; override the `modern-web-guidance` and `brainstorming` descriptions      | S      | agents, skills                                           |
| P2  | Deduplicate the Pencil, timeout, permissions and stack-detection text; move the completion-first policy to its own doc | S      | all agents                                               |
| P2  | Move the CI topology out of `AGENTS.md`                                                                                | S      | `AGENTS.md`, `docs/ci.md`                                |
| P3  | Prune or merge overlapping skills; split `gh-cli` and `git` into references                                            | M      | `.agents/skills`, `skills-lock.json`                     |
| P3  | Add the harness-issues report file; simplify time tracking and the model audit                                         | S      | orchestrator                                             |

## 8. How to measure (do not skip)

The article says to run evals before and after, comparing score and cost. You already have most of the instrumentation:

1. Baseline: take the time tables, model audits and findings ledgers from the last 5–10 deliveries (`docs/development-logs/`, `docs/plan/*-findings.md`, 125 plan files). Record wall time, number of spawns, fix-loop rounds, and findings dismissed versus fixed.
2. Apply P0 and P1. Deliver the next 3–5 comparable issues.
3. Compare wall time, spawns and token cost (from provider dashboards), and quality: CI first-pass rate, Copilot findings per PR, post-merge regressions.
4. If quality drops in a specific area, add back one targeted rule with its reason, not a general ritual.

Optional cross-check: Claude Code ships `/doctor prompt-audit` and `/claude-api prompt-audit`. They can be run against `AGENTS.md` and the agent files as a second opinion. They are a Claude Code feature and would run outside OpenCode.
