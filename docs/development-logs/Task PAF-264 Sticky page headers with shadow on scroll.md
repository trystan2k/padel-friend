---
title: PAF-264 Sticky page headers with shadow on scroll
type: development-log
permalink: docs/development-logs/task-paf-264-sticky-page-headers
---

# Development Log: PAF-264

## Metadata

- Task ID: PAF-264
- Date (UTC): 2026-12-23T10:09:16Z
- Project: padel-friend
- Branch: feature/PAF-264-sticky-page-headers
- Commit: 79c64619, e1e1d0dd and the following review-fix commit

## Objective

- Keep AppHeader and TopBar at the top of the viewport; flat at scroll top, hairline and shadow once scrolled.

## Implementation Summary

- Shared hook (IntersectionObserver on a body sentinel) and shared sticky styles for both headers.
- Root scroll padding follows the measured header height; onboarding does the same for its bottom action bar.
- Onboarding and community admin scroll the document instead of an inner container.
- Language/theme controls are fixed above the header on / and /privacy.
- Designer's .pen update committed with the code.

## Files Changed

- src/components/ui/StickyHeader/, AppHeader/, TopBar/, StickyActions/, TabBar/ (shared behavior)
- src/root.styles.ts (public controls)
- src/features/{auth,community,leagues,level-reviews,matches,player,privacy-requests,statistics}/ (layout, layering, scroll)
- test/ui.sticky-header*.test.ts(x) and updated UI tests
- docs/design/padel-friend-clubhouse.pen, docs/plan/

## Key Decisions

- Header spans the content column, not the viewport: content never renders outside the column.
- Page top padding above the bar removed; content starts 4px under it, as drawn in Pencil.
- Member sheet navigation uses resetScroll: false, because document scrolling made the router reset the roster.
- Header stays sticky on very short viewports (spec); left as an observation.

## Validation Performed

- typecheck, lint, format, knip; unit suite (5845 passed after the first fix round).
- pnpm test:e2e: 76 passed before review; after fixes 75 passed and one match-results spec failed on a scheduled notification, then passed alone. No visual baseline changes.
- Chromium browser checks across public, auth, onboarding, match, community admin, notification and statistics screens; WebKit on privacy, login, signup.
- Independent code and UX reviews, plus delta re-reviews.
- complete-check green on 42224f23; PR #112; OpenCode review: one nit fixed, one minor dismissed.

## Risks and Follow-ups

- Not verified on a real iOS device (notch, overscroll), real browser zoom, Firefox or reduced motion.
- Some screens and dialogs were checked in code only.
