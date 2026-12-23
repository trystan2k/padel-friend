# Plan PAF-264: sticky page headers with shadow on scroll

One unit, one commit (includes the designer's `.pen` change).

## Approach

- Shared hook + shared StyleX styles used by `AppHeader` and `TopBar`.
- Hook: `IntersectionObserver` on a zero-height, absolutely positioned sentinel appended to `document.body` (no markup in page layouts, unaffected by positioned ancestors or flex/grid gaps). SSR and first render: "at top". Observer's initial callback covers already-scrolled loads. iOS bounce keeps the sentinel visible.
- Same hook keeps the root `scroll-padding-top` equal to the header height (`ResizeObserver`), so focus and anchors clear the header, including safe area and wrapped titles.
- Styles: `position: sticky; top: 0`, `--color-bg`, constant `--border-width-sm` bottom border (transparent → `--color-hairline`), `--shadow-popover` when scrolled, 150ms transition, none under reduced motion.
- z-index: above page content, below `TabBar` (5), menus (10), scrims/sheets (20+). Overlays currently at 1–2 (community admin) or without z-index must still cover the header.
- Public chrome (`/`, `/privacy`): language/theme controls pinned (`position: fixed`) over the header row, above the header. Other routes unchanged.
- Wide viewports: header paints the content column width (like `StickyActions`); content never renders outside the column. Pages with side gutters bleed the bar to the column edges.

## Criteria → evidence

| Criterion | Implementation | Evidence |
| --- | --- | --- |
| Stays at top on homepage, privacy, login, reset, onboarding | sticky styles, call-site fixes | browser |
| Shadow/hairline toggle; none on short pages | hook | component test, browser |
| No layout shift | constant border | browser measure |
| Controls aligned and clickable | `root.styles.ts` | browser |
| Overlays above header | z-index audit | browser |
| Focus not hidden | scroll padding | component test, browser |
| Themes, locales, widths, 200% zoom | tokens | browser |
| No regressions on other TopBar screens | call-site audit (safe area, margins, scroll containers) | browser spot-checks, visual smoke, `complete-check` |
