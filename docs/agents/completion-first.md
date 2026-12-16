# Completion-first policy

Applies to planning, implementation, every review (including Copilot), finding disposition and follow-up creation. Severity describes impact and priority; it doesn't decide whether promised work is complete.

## Scope classes

Classify each finding with evidence (acceptance criterion, plan step, or a concrete failing scenario) and say whether it was introduced by this delivery or pre-existing.

| Scope       | Meaning                                                                                                                                              | Disposition                                                                                                                                                            |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `required`  | Acceptance criteria, planned deliverables, defects introduced by this delivery, regression tests proving the change                                  | Finish in this delivery, whatever the severity or size                                                                                                                 |
| `related`   | Actionable defects in the behavior being delivered, including bounded supporting refactors, contract corrections and test-reliability fixes it needs | Finish in this delivery; "pre-existing" or "more than a few lines" isn't a reason to defer                                                                             |
| `unrelated` | Pre-existing problems independent of this delivery                                                                                                   | Report separately; don't expand scope or create issues. A critical/major one that makes delivery unsafe still blocks release until resolved or addressed with the user |
| `optional`  | Subjective preferences or enhancements beyond agreed requirements                                                                                    | Record as an observation; never blocks, never becomes a task automatically                                                                                             |

Unsupported findings are dismissed with evidence, not deferred.

## Stops to avoid

Failed attempts, elapsed time, PR size, severity labels and review-round counts are not reasons to stop or defer required/related work. After two unsuccessful fix rounds on the same finding, diagnose the root cause and change the approach (or the implementer) instead of repeating it. Escalate to the user only for genuine ambiguity, an unavailable prerequisite, or a needed scope change.

## Exceptions need the user

A follow-up issue for required/related work needs explicit user approval. Present: the finding and its scope class, why it can't finish here, blocker evidence, the dependency or unblocking condition, remaining acceptance criteria, current delivery impact, and the proposed issue link. Reuse existing issues where they fit.

Until approved, blocked required/related work stays `blocked` and the delivery is incomplete. A follow-up issue alone never satisfies the original acceptance criteria. Push/PR approval is not approval to defer. An approved partial delivery is reported as partial, with the outstanding original criteria listed.

## Findings ledger

`docs/plan/<ID>-findings.md` is the durable record (committed). Keep stable IDs and append transitions; don't delete history.

```markdown
| id  | severity | scope    | location      | title                      | status | owner       | iteration | disposition evidence              |
| --- | -------- | -------- | ------------- | -------------------------- | ------ | ----------- | --------- | --------------------------------- |
| F1  | major    | required | src/foo.ts:42 | Null deref on empty result | open   | implementer | 1         | Introduced by current change; AC1 |
```

`status`: `open`, `fixed`, `blocked`, `deferred` (only with recorded user approval), `observed` (optional/unrelated), `dismissed` (with evidence).

Reviewer output ends with one line per finding so it can be merged into the ledger:

```text
[critical|major|minor|nit] file:line | short title | suggested fix owner | scope: required|related|unrelated|optional
```
