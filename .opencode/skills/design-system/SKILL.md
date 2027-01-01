---
name: design-system
description: PadelFriend design-system rules — token-only values, component reuse, single-theme frames, Foundations sync, Pencil↔code token mapping. Use when editing `docs/design/padel-friend-clubhouse.pen`, or when planning, writing or reviewing any UI: screens, StyleX styles, `design-tokens/`, components.
---

# Design system

One system, two homes: the Pencil file `docs/design/padel-friend-clubhouse.pen` (frames `Foundations` and `Reusable Components`) and the code (`design-tokens/`, `src/components/`). Every rule below applies to both. The work is **token-first** and **component-first**: a value comes from a token, a repeated piece of UI comes from a component, and a frame is drawn once for both themes.

Sources of truth, in order:

1. `Foundations` frame: every Pencil variable, its value, its CSS name, and `NEW` when code lacks it. Read live values with `GetVariables()`.
2. `design-tokens/*.tokens.json` → `design-tokens/dist/tokens.css` (`pnpm tokens:build`).
3. `Reusable Components` frame: every component and its variants (`Get(n => n.reusable && Print(n.id, n.name))`).

For code: which component to use is in [components.md](components.md); comparing the running screen with its frame is in [visual-check.md](visual-check.md).

Pencil mechanics, audit snippet and `execute` gotchas: [pencil-reference.md](pencil-reference.md). Read it before changing the `.pen` file.

## Tokens

Every gap, padding, radius, font size, weight, line height, letter spacing, border width, shadow and colour is a variable (`$space-16` in Pencil, `var(--space-16)` in StyleX). A raw value that equals a token is a defect, even when it renders the same.

### Pencil ↔ CSS names

Pencil variable = CSS name without `--`, except:

| Pencil | CSS |
| --- | --- |
| colours, camelCase: `$greenSoft`, `$surface2` | `--color-green-soft`, `--color-surface-2` |
| `$line-height-tight·snug·comfortable·body` | `--font-line-height-*` |
| `$letter-spacing-1-5` | `--font-letter-spacing-1-5` |
| `$shadow-card-color`, `$shadow-popover-color` + offset/blur from `$space-*` | `--shadow-card`, `--shadow-popover` |

### Scales

Semantic type styles (size · weight · line height); pick by role, not by look:

| Style | Spec | Style | Spec |
| --- | --- | --- | --- |
| Display | 52 · 800 · 1.1 | Body large | 16 · 400 · 1.5 |
| Page title | 28 · 800 · 1.15 | Body | 15 · 400 · 1.5 |
| Section / sheet title | 22 · 800 · 1.15 | Label / button | 14 · 700 · 1.45 |
| Card title | 18 · 700 · 1.15 | Caption | 13 · 600 · 1.45 |
| Meta (uppercase, `$letter-spacing-1-5`) | 12 · 700 · 1.45 | | |

Component-only sizes: 24 (app header wordmark), 17 (top bar title), 10 (Turnstile). Spacing, radius, border and shadow steps: read `Foundations` or `tokens.css`.

### Off-scale values

An accidental value snaps to the nearest token, without asking, keeping the role and the better UX:

- Font size → the semantic style for that role (a screen title is Page title 28; a sheet title is Section title 22; a hero number is Display 52).
- Line height → `1.15` for headings, `1.45` for 12–15px copy, `1.5` for 16px body.
- Spacing → the nearest step (22 → 24, 28 → 24).
- Radius equal to half the element's short side (circles, pills, round buttons, track bars) → `$radius-full`.
- Shadows → `shadow-card` (raised controls) or `shadow-popover` (floating layers). Shadow ink stays `#0F1B15` in both themes.

Add a token only for an intentional value that recurs, and only with the user's approval. Then: create the Pencil variable, add its row to `Foundations` with a `NEW` tag, and list it for `design-tokens/`.

### Colour

- Bind to the semantic variable; check the result in both themes.
- Text on a background that does not flip with the theme (`$lime`, `$greenDeep`, hero) uses a non-flipping token (`$greenDeep`, `$onHero`), never `$text`.
- Text on a themed accent uses its `on` token (`$onGreen`) or `$surface` when none exists (badge on `$red`).
- A colour with alpha (scrim, shadow ink) gets its own variable: Pencil cannot add alpha to a variable.

### Allowed literals

`0`; element sizes (control heights 44/48/52, icon sizes, fixed screen widths 390/320); canvas scaffolding (board background `#c9ced6`, board gap 56 / padding 128); device chrome (status bar); third-party mimics (Turnstile: Inter, its check green); the documentation labels inside `Foundations` and `Reusable Components`; in code also `lineHeight: 1` on a single-glyph box, percentages for layout, and `env()` insets. Anything else literal is a finding.

## Components

- Before drawing any control, row, card or bar, find the component in `Reusable Components` and insert an instance. Buttons are the `Button` variants node (`style` primary/secondary/ghost × `size` lg/md/sm × `leading` none/icon).
- The two red buttons have different names in Pencil and in code:

  | Pencil `style` | Code `variant` | Use |
  | --- | --- | --- |
  | `destructive` (solid red) | `destructiveSolid` | Confirms something that can't be undone, in a sheet or dialog |
  | `destructiveOutline` | `destructive` | Starts or refuses something, on the page or beside a primary action |

- A hand-drawn copy of an existing component is a defect: replace it with an instance. Never recolour a button by hand; pick its `style`.
- UI that appears twice, or is clearly reusable (navigation, list rows, chips, icon buttons), becomes a component first. Add it to `Reusable Components` as a `<Name> Section`: heading, note, one card. States are a variant axis (`Chip` `state: off|on`).
- Name layers by role (`Row title`, `Glyph label`, `Badge count`) so instances override by name. Use lucide icons, not text glyphs (`›`, `▾`).
- Instances override content, `enabled`, and semantic-part fills (a glyph tile's tint). Style properties stay on the component; an instance carrying literal style overrides is a defect.
- Code mirrors this: one shared component in `src/components/` per Pencil component, built on Base UI where a primitive exists.

## Themes

- Draw each screen and component once. A light/dark duplicate is a defect.
- Screens, cards and components carry no `theme`; they follow their wrapper. Preview dark by setting `theme: {mode: "dark"}` on the wrapper frame (`Home Page & Privacy`, `Login & Onboarding`, `Reusable Components`).
- A change is done when both themes have been screenshotted and read.

## Repo references

Frame IDs appear in `docs/design/clubhouse-approval-matrix.md`, code comments and tests. Before deleting, replacing or renaming a frame, grep the repo for its ID and update the living references (matrix, `src/`, `test/`). Plans, findings, development logs and audits are history; leave them.

## Design → code drift

A design change that alters a value the code implements (size, spacing, component swap) is drift. List each one in your report (screen, property, old → new) so the code follows; the Pencil file is the visual truth.

## Done in code

- Every part of the screen maps to a component in [components.md](components.md); new shared components have their row.
- `pnpm lint` is green with no raised `design-system/*` baseline and no unexplained disable comment.
- The [visual check](visual-check.md) table is complete in light and dark, with no `blocked` cell and no unapproved difference.

## Done in Pencil

- The audit in [pencil-reference.md](pencil-reference.md) finds no literal outside **Allowed literals** in the frames you touched.
- No hand-drawn copy of an existing component remains in them.
- Every variable you added is in `Foundations`; every component you added has its section.
- Both themes screenshotted; drift and new `NEW` tokens listed in the report.
