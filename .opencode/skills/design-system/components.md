# Pencil ↔ code components

Where to look before writing any UI. The live list is the `Reusable Components` frame (`FHg7L`): `Get(n => n.reusable && Print(n.id, n.name))`. If this file disagrees with Pencil or `src/`, they win; fix the row in the same change.

## In code

Folders are in `src/components/ui/` unless a path is given.

| Pencil | ID | Code |
| --- | --- | --- |
| App header | `v2Zqhp` | `AppHeader` (`actions` for the signed-in version; `compact` for two actions) |
| App header, guest controls | `v2Zqhp` | `PreferenceControls` (language and theme; the root layout draws it over `AppHeader` with `publicChrome`) |
| Top bar | `G7mZoE` | `TopBar` |
| Tab bar | `hLFcm` | `TabBar` |
| Button | `ideKA` | `Button` (`ButtonLink` for navigation). Red names differ, see [SKILL.md](SKILL.md#components) |
| Icon button | `dPSXe` | `IconButton` (`IconButtonLink` for navigation; `size="sm"` is 44px) |
| Text link | `QFH5u` | `TextLink` (`TextButton` for an action with the same look) |
| Text input field | `fCuqO` | `TextField` (`PasswordField` for passwords) |
| Date field (`fCuqO` with a `calendar` or `lock` trailing glyph, in `ik5JC`, `IOR5D`) | `fCuqO` | `DateField` (native date input; `locked` for a value that can't change) |
| Text area (frame only, field in `H6VcqC`, `CWJkF`) | none | `TextAreaField` (`TextField` over a textarea; `tall`, `counter`) |
| Native select (no frame) | none | `SelectField` |
| Segmented | `I2ZDyV` | `SegmentedControl` |
| Chip | `wtM71` | `Chip`, `CheckboxChip`, `RadioChip` |
| Option card | `EEFcX` | `OptionCard` |
| Stepper, Step | `dfLnF`, `FIMXX` | `Stepper` |
| Sticky actions | `tsb3z` | `StickyActions` |
| Notice | `pScvz` | `Notice` (`actionAtEnd` puts the action beside the message, as in `msRTg`) |
| Pull indicator | `EgvaJ` | `PullIndicator` (`pull`, `release`, `refreshing`; `RefreshStatusSlot` places it under a header) |
| Status pill | `a1dSRh` | `StatusBadge` (success = `positive`, error = `danger`) |
| Disclosure | `Tt4U5` | `Disclosure` (closed block with a turning chevron; use it instead of a bare `details`) |
| Section header | `J0aEXm` | `SectionHeader` |
| Avatar | `h5f0ON` | `Avatar` (`md`, `lg`; `claim` is the place the player would take; `xl` not built) |
| Progress meter | `DsnQe` | `ProgressMeter` |
| Court lineup | `uYBtd` | `CourtLineup` |
| Home greeting | `EzerL` | `src/features/home/HomeGreeting.tsx` |
| Next match card | `Ki9BG` | `src/features/home/NextMatchCard.tsx` (`planned`, `none`) |
| Level card | `zIw09` | `src/features/home/LevelCard.tsx` |
| Card | `RMese` | `Card` |
| Place card | `EzZsJ` | `src/features/matches/PlaceCard.tsx` |
| Request card | `F77Yo` | `RequestCard` (`open`, `approved`, `declined`, `unavailable`, `expired`; a list item) |
| Bottom sheet | `DTXlk` | `BottomSheet` |
| Switch row | `Ib8eu` | `SwitchRow` |
| Notification row | `nRDvo` | `NotificationRow` (`image` fills the tile, e.g. the app icon) |
| Scoreboard | `Gq9hw` | `Scoreboard` |
| Level change | `kRqAz` | `LevelChange` |
| List card, Row divider | `sq1zf`, `tXXtl` | `ListCard` (draws `RowDivider` itself) |
| Empty state | `e05Nm` | `EmptyState` |
| Load error | `koEMK` | `LoadError` |
| Page intro | `kiJQa` | `PageHeading` |
| Status intro | `HrGs7` | `StatusIntro` |
| Match hero | `o6etVb` | `src/features/matches/MatchHero.tsx` (`PairedCourt.tsx` draws the court and balance line of set pairs) |
| Stat strip | `OJlhR` | `StatStrip` |
| Player row | `uP7tg` | `PlayerRow` (lists on match detail) |
| Group row | `D94nY` | `src/features/matches/GroupRow.tsx` (inside a `ListCard`) |
| Group card | `L40TsO` | `src/features/matches/GroupCard.tsx` |
| Venue card | `h4lZoj` | `src/features/matches/VenueCard.tsx` |
| Details block (frame only, in `fo8Zn`) | none | `src/features/matches/MatchDetailsCard.tsx` (`SectionHeader` above a `ListCard` of label and value rows) |
| List row | `r31op3` | `ListRow` (68px; `compact` for the 65px rows of `iyZrO`, `MrHkt`) |
| Glyph tile | `F2EBnx` | `GlyphTile` (`greenSolid` is the tile of the current community) |
| Set score | `u0j1tz` | `SetScore` |
| Fact rows (frame only, `List card` of `List row`) | none | `FactList` |
| Value rows (frame only, `List card` of label and value rows, in `Dqhpx`) | none | `FactRows` |
| Divider | `f7cOJy` | `Divider` |
| Community card | `Ryxgx` | `CommunityCard` (`status` pill replaces the action; `headingLevel` 3 under a section heading; `ref` makes the card focusable for when its action goes) |
| Community row | `iYTtw` | `CommunityRow` (`other`, `current`, `waiting`; `note` optional, `icon` instead of the initial; inside a `ListCard`; shares the row styles of `ListRow`) |
| Duel court | `hylRj` | `DuelCourt` (on `HeroCard`, court of `CourtLineup`; wins and draws optional; a side with `tile` shows a community instead of a player; hidden unless `spokenText`) |
| Community switcher | `Q5yEwz` | `CommunitySwitcher` (the trigger only; screens use `src/features/community/CommunitySwitcherSheet.tsx`, which adds the `BottomSheet` of frames `OdU52`, `A8FSXv`, `KjqMC`) |
| Captcha · Turnstile | `SYKJn` | `TurnstileWidget` |
| Page head | `X6LfW5` | `TabPageHead` (`variant="community"` or `page`; both take a `switcher`) |
| Field label | `HbnBU` | `FieldLabel` (only over a control without its own label) |
| Dark card shell (frames `LF907`, `cvn5j`, `DqWxH`) | none | `HeroCard` (figure, label, detail on `green-deep`) |
| Rank row | `texFj` | `RankRow` (inside `ListCard render={<ol />}`) |
| Rank hero | `LF907` | `RankHero` |
| Season hero | `cvn5j` | `src/features/leagues/SeasonHero.tsx` (`season-progress.ts` gives the bar) |
| Podium | `DqWxH` | `src/features/leagues/Podium.tsx` |
| Standings row | `iIFHk` | `src/features/leagues/StandingsTable.tsx` |
| Match card | `vkFDr` | `src/features/matches/MatchCard.tsx` |
| Court seats | `vz3pj` | `CourtSeats` (the label comes from `seatSummary`) |
| Result row | `NFoIh` | `ResultRow` (inside a `ListCard`; `reviewed` not built) |
| Chip row (frame only, in `ENn8Q`) | none | `ChipRow` |
| Password strength | `L729l` | `src/features/auth/PasswordStrength.tsx` |
| Notification heading | `BjCo2` | `src/features/notifications/NotificationHeading.tsx` |

## Planned

Designed, with the code name already agreed in Linear. Check `src/` first: the row moves up when the component lands.

| Pencil | ID | Code name |
| --- | --- | --- |
| Numbered step | `iEeN1` | `StepList` |
| Avatar picker | `wI4mQ` | `OnboardingAvatar` |

## Not listed

Pencil has many more components than these tables. A missing row means the pair isn't recorded, not that code lacks it:

1. Search `src/components/` and the feature folders by role (`Player row`, `Bottom sheet`, `Switch row`, `Text area`, …).
2. Found: use it and add the row.
3. Not found: build it as a shared component with the Pencil name and variants, on Base UI where a primitive exists, and add the row. Several features use it → `src/components/ui/`; one feature → that feature's folder.
