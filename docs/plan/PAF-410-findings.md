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
| F7 | nit | optional | TabBar | At 200% text the tab bar scrolls sideways; "Me" or "Home" starts out of view | observed | – | 1 | Accepted in the plan's risks. Active tab in view, no overlap, focus scrolls the others in |
| F8 | nit | optional | Past history rows | A long word wraps mid-word at 320px with 200% text (es "confirmació/n") | observed | – | 1 | The word is wider than its column; all text stays readable and on screen |

## Checked with nothing to fix

- Accessibility tree: one `h1`; `h2` sections, `h3` cards; `main`, skip link, two named navigations; current tab and view marked; chips are a named group of checkboxes; cards are named by venue; actions name their venue; pills are lists; loading, result count, answers and stale or error notices are live regions.
- Keyboard: order follows the page, focus ring on every stop, nothing focused under the tab bar at 100% or at 200% text. Focus after accept or decline goes to the next card to answer, then to the `h1`. "Clear filters" focuses the first day.
- 200% text at 320, 360 and 390px in en, es and pt-BR, and 200% zoom (195 and 640px wide): no horizontal overflow on the three tabs; badge stays on screen.
- Offline: one message at a time on each tab; reconnecting clears it except F4.
