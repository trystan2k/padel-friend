# PAF-300 findings ledger

Source: code review (C) and UX/UI review (U) of `origin/main...c52d7af6`.

| ID | Sev | Scope | Finding | Status |
| --- | --- | --- | --- | --- |
| C-F1 / U-F2 | major | required | Applied void of a correction still shown as Confirmed; report link 404s | fixed |
| U-F1 | major | required | Render loop after settling a dispute | fixed |
| U-F3 | major | required | Disclosures look like text fields, no gap when open | fixed |
| U-F4 | major | required | False "not available yet" copy (3 locales) | fixed |
| U-F5 | major | related | "Match report" button touches scoreboard | fixed |
| U-F6 | major | related | Hand-drawn blocked notice on record page | fixed |
| C-F2 | minor | required | Dispute sheet mentions levels for friendly with several groups | fixed |
| C-F3 | minor | required | No update guard for admin's typed reason | fixed |
| C-F4 | minor | required | Record page result lacks viewer and decisions | fixed |
| C-F5 | minor | required | Card offers an answer after the deadline | fixed |
| C-F6 | minor | required | "Done" hides check screen for a later version | fixed |
| C-F7 | minor | related | Command key omits dispute note | fixed |
| C-U1 | minor | required | Approving in a multi-group match shows no outcome screen (parent AC) | fixed |
| U-F7 | minor | required | Losing names muted against BcpYH/DsXAh | fixed |
| U-F8 | minor | required | Invalid set mutes one game | fixed |
| U-F9 | minor | related | Sheet content gap 12 instead of 20 | fixed |
| U-F10 | minor | required | 3px gap above "Settle dispute" | fixed |
| U-F11 | minor | required | Correction card names muted and badly wrapped | fixed |
| U-F12 | minor | required | Admin's main correction action not sticky primary | fixed |
| U-F13 | minor | related | Skipped heading level | fixed |
| U-F14 | minor | related | Technical correction copy | fixed |
| U-F15 | minor | related | Native disabled drops focus while pending | fixed |
| U-F16 | minor | related | Hyphen instead of minus sign | fixed |
| U-F17 | minor | related | Hand-styled badge instead of StatusBadge | fixed |
| U-F18 | minor | required | Default focus ring on picked group | fixed |
| U-F19 | minor | required | Two additions outside frames (GMcbD helper, u6KFJb report link) | kept (owner approved) |
| U-F20 | nit | related | "0.00" versus "No change" | fixed |
| U-F21 | nit | related | Missing final period | fixed |
| O-1 | minor | observed | Correction request withdrawn during score entry ends on unavailable page after reload (PAF-307) | observed |
| R1 | minor | required | Failed match reads showed a voided report as not found | fixed |
| R2 | minor | related | "Dispute sent" stayed after an admin confirmed | fixed |
| D1-D10 | major/minor | required/related | Second UX round: correction card, More details, voided report for non-players, spacing, third set column, badges, copy | fixed (D5, D8 as owner decided) |
| E1-E3 | minor/nit | required/optional | Tall reason field, "You" heading, component map | fixed |
| O1 | minor | related | PR 135: Disclosure hand-rolled details/summary with mirrored state; now Base UI Collapsible | fixed |
| O2 | minor | related | PR 135: raw button in SetScore; now the shared TextButton | fixed |
| O3 | minor | related | PR 135: record page read corrections after the event; only the admin capability waits now | fixed |
| O4 | minor | required | PR 135: applying poll restarted on every render | fixed |
| V1 | minor | required | PAF-415: "voided" message missing on a single-result match (v3nSP) | fixed |
| V2 | minor | required | PAF-416: unfinished set read to screen readers as "In progress" | fixed |
| V3 | minor | related | PAF-417: avatar initials overflow their circle at 200% text | fixed |
| V4 | minor | related | PAF-418: picked group's focus ring tight against the sender line (lUTwf) | fixed |
| V5 | minor | required | PAF-419: report names the court twice, "Court Court 2" (Dqhpx) | fixed |
| V6 | minor | required | PAF-420: invalid set wraps its label above the steppers at 390 on phone pixel ratios (wsXWA, u0j1tz) | fixed |
| V7 | minor | related | PAF-421: old "Result disputed" card shows under "Result kept" until the match is re-read | fixed |
| O5 | minor | related | PR 135: PAF-420 E2E was a geometry probe in a second browser, against the E2E policy; now a style test in the SetScore unit tests | fixed |
| O6 | nit | related | PR 135: repair-job timeout comments in verify scenario 10 did not name the result repair job | fixed |
| O7 | nit | related | PR 135: Avatar `aspectRatio` called dead; it is not: at 200% text removing it makes ovals (md "MW" 53.8×40.6 instead of 53.8×53.8, Chromium). Kept, with a comment | rejected |
| O8 | major | related | preview-4 scenario 09: a dispute was stored but the correction page kept both answer buttons. `router.invalidate()` resolves while loaders still run, so the next read cancelled them and reads slower than the cadence never landed. Refresh loops, applying poll and the result commands now wait (`sync`) | fixed |
| R1 | major | related | b7a6c7ee review: a waited re-read that never settles stopped its loop and left commands busy. `refreshRoute` gives every one a 15 s deadline; a failed loader counts as failed too | fixed |
| R2 | major | related | b7a6c7ee review: League refresh, reload and retry and the repair queue still re-read without waiting; the queue poll could overlap. They use `refreshRoute`; both polls run on the shared loop | fixed |
| R3 | major | related | b7a6c7ee review: the waited read remounted the record page (keyed by `as_of`) before the match opened. The page keeps what it sent from until then | fixed |
| R4 | major | related | b7a6c7ee review: the loop waited a full interval after a slow read, so two clients could take over 5 s to converge. Read time now counts towards the wait, and at least 1 s passes between a finished read and the next, a queued one too | fixed |
| R5 | minor | related | b7a6c7ee review: no real-router test for a read that never settles or a loader that throws; both added | fixed |
| O9 | major | related | preview-5 scenario 10: a command whose re-read passed the 15 s deadline closed with "Decision recorded" and left the old actions enabled. Result actions are now held (busy or disabled, "Loading…") until data newer than what the command was sent from arrives; covers approve, dispute, admin decision, correction and send | fixed |
| O10 | minor | related | preview-5 scenario 09: the wait after "Send corrected score", `/sent\|Correction/`, passed before the send ended. Scenarios 09 and 10 now wait for "Corrected result in review" on the match | fixed |
| O11 | minor | related | PR 135: several "Loading…" live regions could render at once. Only the first note mounted shows and announces it | fixed |
| O12 | minor | related | PR 135: the hold was taken from the data clicked on, so a pre-command read landing before the answer released it with old facts. It is taken from the data on screen when the answer arrives. The router drops loads still in flight when the re-read starts (pinned in `test/router.slow-refresh.test.tsx`) | fixed |
| O13 | minor | related | Found checking O12: a preload of the match finished before the answer could be shown after the send, newer than the hold. A re-read that fails or times out now drops preloaded matches | fixed |
