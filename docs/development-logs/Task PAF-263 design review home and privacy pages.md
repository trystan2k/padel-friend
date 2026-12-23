---
title: Task PAF-263 design review home and privacy pages
type: development-log
permalink: development-logs/task-paf-263-design-review-home-and-privacy-pages
---

## Metadata

- **Task ID**: PAF-263
- **Date**: 2026-12-22
- **Project**: PadelFriend
- **Branch**: feature/PAF-263-home-privacy-design-review
- **Commits**: 5393f4dd, 6fa336ca, 7b69bb2b, 69fb6e72, plus review fixes

## Objective

Review `/` and `/privacy` against Pencil (fidelity, tokens, shared components) and fix the gaps.

## Implementation Summary

- Shared: new `GlyphTile` (used by `ListRow`, `CommunityCard`, Home), `TextAnchor`, new `Icon` names, `public-page.styles.ts` shell.
- Home: type scale, line heights, 48px CTAs, tokens instead of `calc`, full-width footer anchored to the bottom, footer hairline now renders.
- Privacy: same header/main structure as Home, 24px rhythm, Text link styles, closing paragraphs after their lists, localized page title.
- Pencil: `Glyph tile` component, homepage frames use it, privacy frame copy synced with shipped English text.

- Brand copy renamed from "Padel Friends" to "Padel Friend" in the three locales, tests and Pencil (owner decision, 2026-12-23).

## Files Changed

- `src/components/ui/{Icon,GlyphTile,TextLink,ListRow,CommunityCard,PrivacyLink}`
- `src/components/public-page.styles.ts`
- `src/features/public-homepage/`, `src/features/privacy/`
- `src/routes/{__root,privacy}.tsx`, `src/root.styles.ts`
- `test/`, `docs/design/padel-friend-clubhouse.pen`, `docs/plan/`

## Key Decisions

- Frame buttons (47px) map to the existing `md` size (48px).
- Legal list order differs from the old frame so each lead-in sits next to its list.
- Pencil `List row` and `Community card` keep inline glyph frames: swapping them would drop instance overrides.

## Validation Performed

- Unit suite and `e2e/home.spec.ts` green during implementation; final `pnpm complete-check` result is reported in the PR.
- Independent code and UX reviews; ledger in `docs/plan/PAF-263-findings.md`.

## Risks and Follow-ups

- The Google OAuth consent screen app name should match the on-screen name, "Padel Friend".
- Border shorthands elsewhere may not render under StyleX (see ledger U8).
