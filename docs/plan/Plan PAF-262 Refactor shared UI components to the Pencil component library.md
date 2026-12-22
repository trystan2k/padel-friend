# Plan PAF-262 Refactor shared UI components to the Pencil component library

## Open questions

1. **Password reveal.** Pencil's login, signup and reset frames enable the text field's trailing eye button. The app has no reveal toggle, so adding one is new behavior plus new copy in three locales, while the issue says "existing behavior is preserved". **Default if unanswered:** `TextField` supports `trailingAction` and it is tested, but `PasswordField` does not use it. If the answer is yes, it is a small addition to unit 3: toggle inside `PasswordField`, `aria-pressed`, `auth.showPassword` in en, pt-BR and es.

Nothing else blocks the start.

## Task analysis

- Objective: one shared component per Pencil reusable component, each in its own folder, with feature-local copies removed.
- Dependencies: none. Design tokens were aligned with Foundations in commit `c5d7614c`; no new token is expected.
- System impact: most pages change visually. No server, database, route or cache change. Copy changes only where noted.

## Approach

- Solution: move files first with no behavior change, then deliver one component family per commit. Each commit adds or changes the shared component, migrates every usage and deletes the local styles it replaces.
- Why this is the simplest fit: no compatibility layer and no period with two versions of a component. Building the whole library first and migrating later was rejected because it leaves unused duplicates between commits.
- Components to modify: `Button`, `TextField`, `TextLink`, `TopBar`, plus the folder move for all.
- Components to create: `AppHeader`, `StickyActions`, `Notice`, `SegmentedControl` (with `SegmentedNav`), `Stepper`, `OptionCard`, `CommunityCard`, `Divider`, `IconButton`, `CommunitySwitcher`, `ListRow`, `TabBar`, `Chip`, `Card`, and an internal `Icon`.
- Components to remove: `SurfaceCard`, `HeroCard`, `OrDivider`, `StepBadge`; feature-local `MatchChoiceGroup`, `AuthTopBar`, `AuthActionBar`, `features/home/CommunitySwitcher`.

### Rules for every component

- Folder: `src/components/ui/<Name>/<Name>.tsx` + `<kebab-name>.styles.ts`. No barrels; import `ui/Button/Button`. `control.styles.ts` stays at the `ui` root.
- Shared components receive translated strings as props. They don't call `useTranslation`.
- Keep the existing `xstyle` escape hatch, for layout only (margin, grid placement), not to restyle.
- Focus ring comes from `controlStyles.focusRing`; touch targets are at least 44px.
- Pencil heights become `minHeight`, so translated labels can wrap.
- Navigation renders a router `Link`; in-place actions render a `button`. Never `role="button"` on a link.

## Component mapping

Paths are relative to `src/features` unless they start with `ui/` (`src/components/ui`).

| Pencil component | Shared code today | Feature-local implementations | Action and API |
| -- | -- | -- | -- |
| App header `KVzjt` | none | `public-homepage/PublicHomepage.tsx`, `privacy/PrivacyPolicy.tsx`; logo block in the auth welcome screens | **New `AppHeader`**: `brand`, `to?`. Logo 40 + wordmark 24. Reserves the end slot; the locale and theme controls stay in `src/routes/__root.tsx`, restyled in `src/root.styles.ts` to the 44px surface look |
| Top bar `J5C8ke` | `ui/TopBar` | `auth/AuthChrome.tsx` `AuthTopBar` (7 screens), `notifications/NotificationDetailChrome.tsx`, `player/ProfileEditForm.tsx`, `leagues/LeagueListPage.tsx` + `LeagueBackIcon`, `community/CommunityOnboarding.tsx` ×2, `matches/RecordMatchResultPage.tsx` | **Keep API**, already matches. Migrate the local bars. Auth screens use `titleAs="p"` because the page owns the h1 |
| Text input `Ilxwe` | `ui/TextField`, `ui/PasswordField` | Search in `community/CommunityOnboarding.tsx`, `InviteeSearch.tsx` and the member search in `CommunityAdminViews.tsx`; court input in `matches/RecordMatchResultPage.tsx`; text inputs in `matches/MatchDetailsForm.tsx` | **Extend**: `leadingIcon?: ReactNode`, `trailingAction?: { label, icon, onClick, pressed? }`. Border and focus ring move to a wrapper; helper becomes 14px. `PasswordField` keeps composing it |
| Button `ideKA` | `ui/Button` | `publicHomepage` `ctaProps`, Google button in `auth/LoginWelcome.tsx`, `matches/MatchesPage.tsx` new action, `leagues/LeagueListPage.tsx` create, `leagues` primary link, `level-reviews` `action`/`textButton`, `home/HomeSections.tsx` `openButton`, `notifications/NotificationDetailPage.tsx` action link, `privacy-requests/AccountDeletionPage.tsx` text button, `matches/match-management.styles.ts` `editTrigger`, other raw styled buttons in matches, player and statistics | **Extend**: `variant` adds `ghost`; `size` is `lg` (52, default), `md` (48), `sm` (44, hugs content); `leadingIcon?`. Keep `destructive` and `busy`. Replace `standard` and `large` with `lg` (56px is not in Pencil). Add **`ButtonLink`** in the same folder: a router `Link` with the same styles |
| Text link `QFH5u` | `ui/TextLink` | Inline links in `home.styles.ts`, `leagues`, `community` | **Align** only. `AccountPrompt` and `PrivacyLink` keep composing it |
| Captcha `SYKJn` | `ui/TurnstileWidget` | none | **Folder move only**; the widget is drawn by Cloudflare |
| Sticky actions `tsb3z` | none | `AuthActionBar`; `create-match.styles.ts`, `record-match-result.styles.ts`, `match-detail-shell.styles.ts` `actionBar` (`MatchInvitationPanel`, `MatchRegistrationPanel`, `MatchResultReview`), `level-review-clubhouse.styles.ts` `actionBar`, `CommunityOnboarding.tsx`, `ProfileEditForm.tsx` | **New `StickyActions`**: `helper?`, `layout?: 'stack' \| 'row'`, `children`, and pass-through `data-*`/`ref`. `row` is needed: Pencil draws create match, record result, profile edit and platform review as a horizontal pair |
| Notice `pScvz` (4 tones) | none | Boxed messages in `LoginWelcome`, `PlayerOnboarding` claim notice, `RatingJourney`, `level-reviews` (`notice`, `alert`, `statusNotice`), `AccountDeletionPage`, `LeagueStandingsHistory` correction, `LeagueStandings` callout, `MatchResultCorrections`, `MatchResultAmendmentCard`, `sheetNotice` in both result dialogs, `barNotice` in `MatchRegistrationPanel`, `InviteConfirmation` warning, `CommunityStatistics`, `HomeDashboard`, `MatchesPage` alert, `StatisticsStates`, `result-repairs` | **New `Notice`**: `tone`, `children`, `action?`, `role?`. The glyph is `aria-hidden`. The caller sets `role`, so static text is not announced |
| Segmented `I2ZDyV`, Segment `DmhGg` | none | Radio: `matches/MatchChoiceGroup.tsx`, `CreateMatchPage` team mode, `MatchEditCompetitionField.tsx`, `PlayerOnboarding` side and hand, `ProfileEditForm` theme and side. Links: `MatchesPage`, `CommunitySurface`, `CommunityRanking` | **New `SegmentedControl`** on Base UI `RadioGroup`: `value`, `options: { value, label, disabled? }[]`, `onValueChange`, `aria-labelledby`, `aria-describedby?`, `disabled?`, `firstOptionRef?`. **`SegmentedNav`** in the same folder: `nav` + `Link` items with `aria-current="page"`, same styles. `Segment` is internal |
| Stepper `dfLnF`, Step `FIMXX` | `ui/StepBadge` | `AccountSignup`, `CommunityOnboarding`, `PlayerOnboarding`, `CreateMatchPage`, `RecordMatchResultPage` | **New `Stepper`**: `current`, `total`, `label`. Bars are `aria-hidden`; the visible label carries the meaning. **Remove `StepBadge`**: `ProvisionalClaimVerify` becomes plain step text, and the reliability label in `PlayerOnboarding` becomes `StatusBadge` |
| Option card `EEFcX` | none | `CommunityOnboarding` visibility, `leagues/LeagueForm.tsx` end mode, mode radios in `PlayerLevelReviewRequest` and `PlatformLevelReviewDetail`, invitee choice in `InviteeSearch` | **New `OptionCard`** on Base UI `Radio`: `value`, `title`, `meta?`, `disabled?`. The caller renders the `RadioGroup` |
| Community card `Ryxgx` | none | `CommunityOnboarding` results | **New `CommunityCard`**: `name`, `meta`, `glyph`, `action` |
| Divider `f7cOJy` | `ui/OrDivider` | `<hr>` styles in level review, notification detail and rating journey | **New `Divider`** with `label?`; **remove `OrDivider`** |
| Icon button `dPSXe` | none | `notifications/NotificationBadge.tsx` (link), `PlayerProfile` edit, `CommunitySurface` gear (link) | **New `IconButton`** and `IconButtonLink`: `label`, `icon`, `badge?`. The caller's `label` includes the unread count |
| Community switcher `Q5yEwz` | none | `home/CommunitySwitcher.tsx`, both variants | **Move to `ui/CommunitySwitcher`**: `label`, `communities: { id, name }[]`, `value`, `onSelect`. Keep the Base UI `Select`. Drop the `community` variant, so the Community page uses the pill |
| List row `r31op3` | none | `HomeSections` attention rows, `PlayerProfile` links, `level-reviews/PlatformAdminEntry.tsx`, `leagues/LeagueEntries.tsx`, `CommunityAdmin.tsx` entries, `CommunityAdminViews.tsx` `MemberSheetRow` | **New `ListRow`**: `title`, `meta?`, `glyph?`, `tone?: 'green' \| 'amber' \| 'neutral'`, `chevron?` (default true), `render` (Base UI `useRender`) to choose `Link` or `button` |
| Tab bar `g76UL` | none | `app-shell/AppShell.tsx` | **New `TabBar`**: `label`, `items: { key, label, icon, active, primary?, render }[]`. `AppShell` keeps route logic and scoped community links. Icons 20 → 24 |
| Chip `wtM71` | none | `MatchChoiceGroup` chips, `StatisticsFilters` type, `AvailabilityFields` checkboxes, `NotificationsPage` filters, `CommunityAdminViews` filter tabs | **New `Chip`** (button, `selected`, caller passes `aria-pressed` or `aria-current`), **`RadioChip`** and **`CheckboxChip`** on Base UI, all in one folder with one style file. No check mark |
| Card `RMese` | `ui/SurfaceCard`, `ui/HeroCard` | Card-shaped styles in `home`, `match-result`, `account-deletion`, `community` | **Rename to `Card`**, same API (`div` props + `xstyle`). **Delete `HeroCard`**: only its test uses it |

No Pencil component lacks an implementation somewhere in the app, so none is "new and unwired". The only unwired part is `TextField.trailingAction`, pending question 1.

### Kept without a Pencil counterpart

- `AccountPrompt`, `PrivacyLink`: compositions of `TextLink`.
- `StatusBadge`, `ProvisionalBadge`: status pills, not chips. A chip is a control.
- `RosterRow`: a name plus arbitrary controls on a match roster. `ListRow` is a single navigable target, so nesting controls inside it would be invalid.

### Look-alikes not replaced

| Code | Reason |
| -- | -- |
| Community admin bottom nav | Text-only floating pill with section links, not the app's destinations |
| `MatchStatusBanner` | Heading plus live match details, not a one-line message |
| Field and form errors drawn as bare red text | Field errors belong to their input. `Notice` replaces boxed messages only |
| Reject and correction reason radios in dialogs | Pencil's option card is boxed; these are plain sheet rows using native `required` and focus handling |
| Switch rows, dialogs, sheets, native selects, date inputs, tables, score steppers | No Pencil reusable component |
| Level review history and queue entries, notification rows | Multi-line cards with several facts or actions, not a 68px row |

## Steps

One commit per unit. Each ends with affected tests (`pnpm exec vitest related --run <files>`), type check, lint and format green. Implementers don't commit.

1. **Folder move** (pure refactor). Move all 15 components and their styles, and update every import in `src` and `test`. `PasswordField` has no styles file, and `HeroCard` imports `SurfaceCard/surface-card.styles` until unit 4 deletes it. Update flat paths in `test/ui.clubhouse-primitives.styles.test.ts`, `test/fixtures/match-contracts.types.ts` and other `ui/*` test imports. No class or markup change.
2. **Button, ButtonLink, TextLink, Icon.** Add sizes, `ghost` and `leadingIcon`; replace `standard`/`large`; migrate the button look-alikes, including `InviteConfirmation`'s `nativeButton={false}` links. `Icon` holds only the glyphs used by shared components. Tests: extend `test/ui.button.test.ts` (variants, sizes, busy, link role).
3. **TextField.** Add the leading icon and trailing action; migrate search and raw text inputs. Tests: extend `test/ui.text-field.test.ts` (description ids, invalid state, trailing button name).
4. **Card and Divider.** Rename `SurfaceCard`, delete `HeroCard` and `OrDivider`, and migrate local cards and `<hr>`. Tests: `test/ui.cards.test.ts`, `test/ui.or-divider.test.ts` → `ui.divider.test.ts`.
5. **Notice.** Create and migrate the boxed messages, keeping each current `role`. Tests: new `test/ui.notice.test.tsx` (tones, hidden glyph, role pass-through).
6. **TopBar and AppHeader.** Migrate local bars and delete `AuthTopBar` and `LeagueBackIcon`. Tests: `test/top-bar.test.tsx`; new `test/ui.app-header.test.tsx`.
7. **StickyActions.** Migrate all bars and delete `AuthActionBar`. Keep `data-match-action-bar`, `data-community-actions` and the `MatchInvitationPanel` portal target. Tests: new `test/ui.sticky-actions.test.tsx`.
8. **SegmentedControl, SegmentedNav, Chip.** Migrate usages and delete `MatchChoiceGroup`. Onboarding, availability and competition keep their `fieldset`/`legend`. Tests: new `test/ui.segmented-control.test.tsx` and `test/ui.chip.test.tsx` (arrow keys, null value, disabled option, `aria-current`).
9. **OptionCard and CommunityCard.** Migrate usages. Tests: new `test/ui.option-card.test.tsx` and `test/ui.community-card.test.tsx`.
10. **Stepper.** Migrate five flows and delete `StepBadge`. Keep `data-testid="onboarding-progress"` and `data-step-state`. `RecordMatchResultPage` needs a visible "Step x of y · name" label in en, pt-BR and es; reuse existing keys where they fit. Tests: `test/ui.step-badge.test.ts` → `ui.stepper.test.tsx`.
11. **IconButton, ListRow, CommunitySwitcher.** Migrate usages and delete the local switcher. Tests: new `ui.icon-button`, `ui.list-row` and `ui.community-switcher` tests.
12. **TabBar.** Extract from `AppShell`. `documentInset` and the bar height move with it, and `__root.tsx` imports them from the new path. Tests: `test/app-shell.ui.test.tsx`; new `test/ui.tab-bar.test.tsx`.
13. **Final pass.** Remove dead styles and unused locale keys, run Knip, review changed screens against Pencil (light and dark, 320px and wide), update the affected visual snapshots and run `pnpm complete-check` once.

**Order and parallel work.** 1 → 2 → 3 → 4 run in sequence because almost every later file imports them. 5, 6 and 7 touch the same pages and also run in sequence. After 7, unit 12 is independent and can run beside any of 8–11. Units 8, 9 and 10 share `PlayerOnboarding`, `CommunityOnboarding` and `CreateMatchPage`, so run them in sequence. Unit 11 can run beside 8, but not beside 9 because both edit community files.

## Test impact

- **Glyph assertions:** `test/home.ui.test.tsx:215` (`▾`) and `:392` (`›`), and `test/player.profile.rating.test.tsx:105-114` (`›`) become role or name assertions, since icons are now SVG.
- **Source-text assertions to repoint or drop** when the rule moves to a shared style: `ui.clubhouse-primitives.styles`, `matches.styles`, `matches.results.styles`, `level-reviews.styles`, `player-ui.styles`, `auth.reset-password.styles`, `leagues.clubhouse`, `notifications.clubhouse`, `app-shell.ui`, `home.ui` (about 520–563). `matches.status-banner`, `notifications.d1` and `group-c.d1` may also need changes.
- **Roles that must survive:** `group` for onboarding side and hand, availability, match competition and `communityAdmin.memberFilters`; `radiogroup` for match type, suggested days, registration, statistics type and community visibility; `checkbox` for availability; `combobox` named `home.switcherLabel`; navigation names with `aria-current="page"`.
- **Native radio to Base UI:** tests that read `.checked` or `input[name]` change to `aria-checked` or role queries.
- **E2E:** no new spec, because there is no new user journey. Fix selectors only where a role legitimately changed.
- **Visual snapshots likely to change:** `login-welcome`, `overview-light`, `home-mobile-light`, `wHaAb-light`, `ENn8Q-light`, `notifications-center-populated`, `player-error-state`. Update them once, in unit 13, after the Pencil review. Add no geometry probes.

## Acceptance criteria → evidence

| AC | Implemented in step | Proven by |
| -- | -- | -- |
| Each `ui` component has its own folder with its styles; only shared styles stay outside | 1, then every new component | Type check; directory listing shows only folders and `control.styles.ts` |
| Every Pencil component maps to one shared component or has a recorded reason | 2–12 | Mapping table above, checked in code review |
| Superseded components are removed or rebuilt, usages updated | 4, 6, 7, 8, 10, 11 | Knip; no search results for `SurfaceCard`, `HeroCard`, `OrDivider`, `StepBadge`, `MatchChoiceGroup`, `AuthTopBar`, `AuthActionBar` |
| Components with no implementation are built, tested and not wired | 3 | `ui.text-field` trailing action test; no other case exists |
| Feature-local implementations are replaced | 2–12 | Mapping paths migrated; related feature tests green |
| Visual match, tokens, i18n, accessibility, 44px targets | 2–13 | Component tests, locale parity test, UX review against Pencil in both themes at 320px and wide |
| Existing behavior is preserved | All | Existing unit, integration and E2E suites |
| `pnpm complete-check` passes | 13 | Its output on the final code state |

## Risks

- **Radio changes break form validation or focus.** Onboarding focuses the first side option on error, and hand can be null. Mitigation: `firstOptionRef` and null-value tests in unit 8 before migrating the pages.
- **Sticky bars overlap content or the tab bar.** Mitigation: `StickyActions` owns the safe-area padding; pages keep their `data-app-chrome="hidden"` and `data-route-chrome` markers; check create match, match detail and profile edit at 320px.
- **Tab bar visibility relies on StyleX `when.ancestor` and `data-app-nav`.** Mitigation: move those rules unchanged and keep `app-shell.ui` coverage.
- **SSR and hydration mismatch.** Mitigation: use `useId` for ids and receive translated text as props; no browser-only reads during render.
- **Live regions announce too much or too little.** Mitigation: `Notice` has no default role; unit 5 keeps the role each call site has today.
- **Long pt-BR and es labels overflow segments, chips and buttons.** Mitigation: `minHeight` plus wrapping, checked at 320px.
- **Rollback:** units are separate commits. Revert from the latest backward, because later units build on earlier ones.

## Observations (not in scope)

- Pencil draws the community switcher opening a bottom sheet with "Find communities" and "Create a community". The current select has neither.
- Pencil draws match management as an action menu sheet; the page uses inline buttons.
- Pencil's "Resend email in 0:42" countdown and "Open email app" action were not checked against the app.
