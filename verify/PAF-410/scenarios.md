# PAF-410 verification scenarios (proposed)

Code on `main` (`5a4d9ae4`, PR #131). Mobile only, 390×844 (360 and 414 for layout), light and dark.
Accounts are `verify.*@example.com` with invented names. Each scenario owns its data, in its own
private community.

| # | Proves (criterion) | Actors | Seed | Steps and expected result | Screens (frame) |
| --- | --- | --- | --- | --- | --- |
| 01 | Group filling against true queue on Matches; group 2 open (wording) | waiting player, queued player, newcomer | 4 playing + 1 waiting with maximum 8; 4 + 1 with maximum 7; 4 players with maximum 8; 4 with no maximum; 4 with maximum 7 | Waiting: "Group filling" and "We'll notify you when your group is complete.". Queued: "Reserve #1" and "…if a place opens.". Newcomer: "4 places left", "4 more to play" and "Reserve open" | `uePpj`, `P2kjhv`, `ENn8Q` |
| 02 | Invitation reply wording | invitee | invitation to a match with 4 of maximum 8; invitation to a match with 4 of maximum 7 | Accept each: "Your group is filling" for the first, the reserve place for the second. The card shows the matching pill | `uePpj` |
| 03 | Home follows the same rule | waiting player, queued player, newcomer | as 01 | Next match and attention row say filling or reserve. The newcomer's places rows show "4 places left" for the group 2 match, listed before the queue-only one | `AHhf2`, `N7mMw`, `hKncV` |
| 04 | Match detail follows the same rule | waiting player, queued player, organizer | as 01 | Filling: badge "Group filling", "Group 2 · filling", no "Reserve #". Queue: "Reserve #1", "Reserve queue". Organizer's roster agrees | `t1ywa`, `Za6r4`, `xC04T` |
| 05 | Notifications, and the promise "we'll notify you" | waiting players, queued player, organizer, requester, fourth player | a group with 3 waiting and maximum 8; a queue; one pending request into a filling group | Inbox and detail: "Your group is filling" or reserve. Organizer approves: "…'s group is filling.". The fourth player joins in the browser: each waiting player gets "You moved up to playing" and the quartet notice. Push setup preview shows the new title | `qNVpA`, `nRn4M` |
| 06 | Court note readable at 360 and 390px | player | next match with a very long court note | My matches and Home show the whole note: no ellipsis, no clipping, group number not split | `uePpj` |
| 07 | Only one offline message | player | 2 upcoming and 1 past match | On each tab: offline with a current list shows only "You are offline."; after a failed read only the saved-results notice; opening a tab while offline still says one thing. Back online it clears (Past after "Retry", recorded F4) | Layout only |
| 08 | Tab bar, badge and Matches tabs at 200% text | es player, pt-BR player, en player | invitations (unread badge), one match per card state, long names | At 320, 360 and 390px: tab labels do not overlap, the badge is readable, the three tabs have no sideways overflow. The scenario first asserts that the text really doubled | No frame |
| 09 | Wording in es and pt-BR | es player, pt-BR player | a filling group and a queue for each | List, detail and inbox show the translated wording, no raw key, no overflow | Layout only |

## Not covered

| Criterion | Reason | Covered elsewhere |
| --- | --- | --- |
| Both flaky tests independent of leftover data and timing | Not observable in the browser | Unit tests, `complete-check` and CI on PR #131 |
| Screen reader pass | No screen reader in the run | Accessibility tree and keyboard check in the browser; owner accepted browser checks |
| Real device text scaling | No real device; 08 emulates it | Same |
| Web Push titles as delivered | Neither target sends Web Push | `push.dispatch` unit and `push.outbox` integration tests |
| Texts after the cutoff ("did not play") | Unchanged; depends on a cutoff passing | Existing unit tests |

No scenario is preview only.

## Log

- Fix rounds: 0 of 3.
- 2026-12-29, sha `5a4d9ae4`, local, dirty (`verify/PAF-410/` untracked). Failures in runs 1–5 were spec errors, not app defects.

  | Run | Result | Cause of failures, fixed in the specs |
  | --- | --- | --- |
  | local-1 | no test ran | Missing `chooseCommunity` export |
  | local-2 | 5 passed, 7 failed | Spec selectors and expected texts (notice filter, Past row, overlap check, inbox title, badge name) |
  | local-3 | 8 passed, 4 failed | Same group of errors |
  | local-4 | 9 passed, 3 failed | Badge check read line-height overflow as clipping |
  | local-5 | 9 passed, 3 failed | Same badge check |
  | local-6 | 12 passed | – |

- Design comparison (local-6, light and dark): `uePpj`, `P2kjhv`, `ENn8Q`, `AHhf2`, `N7mMw`, `hKncV`, `t1ywa`, `Za6r4`, `xC04T`, `qNVpA` and `nRn4M` match, apart from the known differences in the bundle and findings F14. No new difference.
- 2026-12-29, sha `8b9fadae`, preview sign-off (preview-1): 12 passed; local-7 (clean tree) 12 passed. Design comparison at 390, light and dark, on preview-1: same verdicts, no new difference. Result: OK with gaps.
- Fix round 1 of 3: owner asked to fix the five observed items in PR #133 (tab bar wraps, promoted notice title, "more needed" on a true queue, es level box, Past offline line). Scenario 08 now also requires all five tabs in view.
- 2026-12-29, sha `f4de2387`, preview sign-off (preview-2): 12 passed; local-8 (clean tree) 12 passed. Design comparison at 390, light and dark, on preview-2, with `g76UL` for the normal-size tab bar (the two-row bar has no frame): no new difference. Result: OK with gaps.
- 2026-12-29: owner validated the report (preview-2, local-8). Then asked to fix the Past month heading that breaks inside the word at 200% text.
- Fix round 2 of 3: month heading fixed (commit `1daaf78e`, F32).
- 2026-12-29, sha `1daaf78e`, preview attempts before sign-off. preview-3: stopped at setup (`user creation failed: verify.s05-p1`), no scenario ran. preview-4: 10 passed, 04 and 05 failed at sign-in of the "queued" account (auth token 200, then no response from `/dashboard` within 15s). Cause not proven; taken as environment error, likely a slow preview.
- 2026-12-29, sha `1daaf78e`, preview sign-off (preview-5, fresh deploy): 12 passed; local-9 (clean tree) 12 passed. Design comparison at 390, light and dark, on preview-5: no new difference. Result: OK with gaps.
