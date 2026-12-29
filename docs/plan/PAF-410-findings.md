# PAF-410 findings

Unit 7: accessibility and text-scaling pass on Available, My matches and Past, 2026-12-29. Browser only (Chromium, mobile emulation, test stack A): no real device or screen reader (D4). 200% text is `-webkit-text-size-adjust: 200%` (a card heading measured 18px → 36px).

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | major | required | src/features/matches/match-card.styles.ts `places` | At 200% text the seat label broke inside words ("Reserv/e", "jogand/o") | fixed | implementer | 1 | Column width was in `em`, which text scaling leaves unchanged. Now sized by the longest word; still 88px at 100%. `matches.large-text.styles`, browser at 320/360/390 |
| F2 | major | required | src/features/matches/match-card.styles.ts `text` | At 200% text the clock ran into the court drawing ("7:00 PM" 219px in a 178px column) | fixed | implementer | 1 | Text column could shrink below the unwrappable clock. It now keeps that width and the court moves under. `matches.large-text.styles`, browser |
| F3 | minor | related | src/features/matches/use-match-listing.ts | "You are offline." never appeared when the connection dropped before the page listened | fixed | implementer | 1 | Reproduced by holding scripts back until offline. The listener missed an already-offline state; it is now read on mount. Test in `matches.list` failed first |
| F4 | minor | optional | src/routes/_protected.matches.past.tsx | Past keeps "Showing saved results…" after reconnect until Retry | observed | – | 1 | The list is still the saved one, the text says to refresh and Retry works. Available and My matches re-read by themselves; Past has no refresh loop, and adding one would not update the history it holds in state |
| F5 | minor | unrelated | /me header theme switch | /me is 7px wider than the screen at 200% text (320 and 390px) | observed | – | 1 | The "Light" label of the header switch ends at width + 7px. Outside the Matches tabs and not shared with them |
| F6 | nit | optional | src/features/matches/match-card.styles.ts `inviter` | A long inviter name is cut at 320px with 200% text ("Bruno Tel…"), and at 195px | observed | – | 1 | Intended ellipsis (PAF-284). The full name stays in the accessibility tree |
| F7 | nit | required | TabBar | At 200% text the tab bar scrolls sideways; "Me" or "Home" starts out of view | fixed | implementer | 4 | Owner asked for it after verification. See F25 |
| F8 | nit | optional | Past history rows | A long word wraps mid-word at 320px with 200% text (es "confirmació/n") | observed | – | 1 | The word is wider than its column; all text stays readable and on screen |
| F9 | minor | required | src/features/matches/use-match-listing.ts `stale` | Offline line hidden when the first read is lost and no stale notice shows | fixed | implementer | 2 | Code review |
| F10 | nit | required | src/features/notifications/use-answer-place-request.ts | Unexplained non-null assertion after a saved decision | fixed | implementer | 2 | Code review |
| F11 | minor | required | src/features/matches/match-registration.styles.ts `playerRow` | Roster rows lose vertical padding when the filling label wraps | fixed | implementer | 2 | UX review |
| F12 | minor | required | src/features/matches/MatchCard.tsx, src/features/home/NextMatchCard.tsx | "Group 1" splits across lines after the court note | fixed | implementer | 2 | UX review |
| F13 | nit | related | Pencil `xC04T` `r55Xm` | Copied layer names do not match the players shown | fixed | implementer | 2 | UX review |
| F14 | nit | optional | src/features/home/HomeSections.tsx | Filling group uses `calendar` on Home, `hourglass` elsewhere | observed | – | 2 | Same icon as the reserve row on Home; amber `hourglass` already means reconfirm |
| F15 | nit | optional | supabase/migrations/20261229090000_notification_group_filling.sql | A delayed reserve push ignores the recipient's current place | observed | – | 2 | Stale reserve pushes were possible before; skipping or rewording them is a product choice |
| F16 | nit | required | notification texts | A notice stored as "reserve" keeps its old title after the player is promoted | fixed | implementer | 4 | Owner asked for it after verification. See F23 |
| F17 | nit | optional | `matchRegistration` approval texts | Some texts still speak of a "queue position" set at approval time | observed | – | 2 | About join order, not the reserve wording |
| F18 | nit | unrelated | integration suite | `player.rating.races`, `matches.add-player` and `release-integrity` failed once in a full run and passed on rerun | observed | – | 2 | Cause not identified |
| F19 | nit | optional | Home next match clock | At doubled font size on 360px the time breaks ("22:0 / 0") | observed | – | 2 | Home, not the Matches tabs; this change does not touch the clock |
| F20 | nit | unrelated | match detail roster, pt-BR | Level shows "3.2" while Home shows "3,20" | observed | – | 2 | Existing number formatting, not changed here |
| F21 | minor | required | src/features/matches/match-model.ts `waitingFor` | "Group filling" could show after the cutoff, before the cutoff job runs | dismissed | – | 3 | OpenCode review. Unreachable: `match_registration_roster` (20261021204000) reads `reserve_not_playing` once `registration_cutoff_at <= now()`, job or no job, so no reader gets `reserve` past the cutoff. Gating on `registration_open` would also hide it in full matches |
| F22 | nit | optional | src/components/ui/TabBar/tab-bar.styles.ts `documentInset` | Root scroll padding gains 12px at normal text size too | dismissed | – | 3 | OpenCode review. Intended (plan, Unit 2): only changes where focused fields and anchors stop, and covers the taller bar at large text, which tokens cannot measure |
| F23 | minor | required | src/features/notifications/notification-target.ts `notificationDisplayKind` | A promoted player's old notice still said "You joined the reserve list" | fixed | implementer | 4 | Verification; owner decision. Reads "You joined the match", with check icon and group line, in inbox and detail. Tests in `notifications.inbox-loader`, `notifications.detail` |
| F24 | minor | required | src/features/matches/MatchDetailPage.tsx | Count line said "3 more needed" in a queue where no group can fill | fixed | implementer | 4 | Verification. Shown only when the reserve row also says a group can fill. Tests in `matches.detail.clubhouse` |
| F25 | minor | required | src/components/ui/TabBar | At 200% text the fifth tab started off screen | fixed | implementer | 4 | The bar wraps to two rows when labels do not fit; clearance, root scroll padding and the PWA banner follow its measured height. `ui.tab-bar`, scenario 08 (all five in view) |
| F26 | minor | required | src/locales/es `matches.detail.hero.anyLevel` | Level box read "Cualquiera / nivel" | fixed | implementer | 4 | Verification. Now "Cualquier / nivel"; pt-BR and en were right |
| F27 | minor | required | src/features/matches/PastMatches.tsx | "You are offline." sat below the Past list | fixed | implementer | 4 | Verification. Now above it, as on the other tabs. Test in `matches.past.ui` |

| F28 | minor | required | src/components/ui/TabBar/TabBar.tsx | Wrapped bar height stale after a safe-area-only change | fixed | orchestrator | 5 | Code and UX review. Observes the border box; `ui.tab-bar` |
| F29 | nit | related | plan, Large text | Plan still described the scrolling bar | fixed | orchestrator | 5 | Note added |
| F30 | nit | optional | src/features/notifications/notification-row-text.ts | Participation check duplicated `placeLabel` | fixed | orchestrator | 5 | Removed |
| F31 | nit | optional | tab-bar.styles.ts | Create sits off-centre when two tabs wrap | observed | – | 5 | Occurs at 200% in pt-BR 320/360 and en 360 (3+2); otherwise 4+1. All five visible, meets the owner rule |

## Checked with nothing to fix

- Accessibility tree: one `h1`; `h2` sections, `h3` cards; `main`, skip link, two named navigations; current tab and view marked; chips are a named group of checkboxes; cards are named by venue; actions name their venue; pills are lists; loading, result count, answers and stale or error notices are live regions.
- Keyboard: order follows the page, focus ring on every stop, nothing focused under the tab bar at 100% or at 200% text. Focus after accept or decline goes to the next card to answer, then to the `h1`. "Clear filters" focuses the first day.
- 200% text at 320, 360 and 390px in en, es and pt-BR, and 200% zoom (195 and 640px wide): no horizontal overflow on the three tabs; badge stays on screen.
- Offline: one message at a time on each tab; reconnecting clears it except F4.
