import * as stylex from '@stylexjs/stylex';

// Clubhouse match detail (frames JLqMT, eYIgj, nNzWb, fo8Zn, SYMLa, tYXlh, vZO5e): shared top bar,
// 20-unit gutter, 24-unit rhythm, and the action in a sticky bar. The status banner and card styles
// are shared with the invitation, result and management surfaces that mount on this page.
const target = 'calc(var(--space-40) + var(--space-4))';

export const matchDetailShellStyles = stylex.create({
  // The result-entry state keeps its PAF-8 gutter until the results units (U15/U16) adapt it.
  resultEntryPage: {
    paddingInlineStart: 'var(--space-18)',
    paddingInlineEnd: 'var(--space-18)'
  },
  // The top bar owns the chrome (data-route-chrome="navigation"), so the page carries no chip inset.
  page: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 16)',
    minHeight: '100dvh',
    marginInline: 'auto',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-body)',
    overflowWrap: 'anywhere'
  },
  // Frame content column: 8/20/32/20 inset, 24 rhythm. It is the sticky action bar's containing block.
  icon: { width: 'var(--space-20)', height: 'var(--space-20)', flexShrink: 0 },
  groups: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    gap: 'var(--space-24)',
    minWidth: 0,
    paddingInlineStart: 'max(var(--space-20), env(safe-area-inset-left))',
    paddingInlineEnd: 'max(var(--space-20), env(safe-area-inset-right))',
    paddingBlockStart: 'var(--space-8)',
    paddingBlockEnd: 'var(--space-32)'
  },
  // StickyActions bleeds past the content gutter.
  actionBar: {
    marginBlockStart: 'auto',
    marginBlockEnd: 'calc(var(--space-32) * -1)',
    marginInlineStart: 'calc(max(var(--space-20), env(safe-area-inset-left)) * -1)',
    marginInlineEnd: 'calc(max(var(--space-20), env(safe-area-inset-right)) * -1)'
  },
  // Mount point for the invitation's Accept / Decline bar: contents, so the bar is a direct item of the column.
  barSlot: { display: 'contents' },
  shareStatus: { margin: 0, paddingInline: 'max(var(--space-20), env(safe-area-inset-left))' },
  shareText: { margin: 0 },
  // Selected whole with one tap, for a reader who has to copy it by hand.
  shareLink: { margin: 0, userSelect: 'all', overflowWrap: 'anywhere' },
  // The player list below, linked from the group rows: clear of the sticky top bar.
  anchor: { scrollMarginBlockStart: 'calc(var(--space-40) + var(--space-16))' },
  card: {
    boxSizing: 'border-box',
    display: 'grid',
    gap: 'var(--space-8)',
    padding: 'var(--space-16)',
    borderRadius: 'var(--radius-18)',
    backgroundColor: 'var(--color-surface)',
    minWidth: 0
  },
  title: {
    margin: 0,
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  copy: { margin: 0, color: 'var(--color-muted)' },
  // The result page's header and venue row.
  hero: { display: 'grid', gap: 'var(--space-14)', minWidth: 0 },
  image: {
    display: 'block',
    width: '100%',
    height: 'calc(var(--space-40) * 3 + var(--space-12))',
    aspectRatio: 'auto',
    objectFit: 'cover',
    borderRadius: 'var(--radius-20)',
    minHeight: 0
  },
  chips: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-6)',
    margin: 0
  },
  heroBody: { display: 'grid', gap: 'var(--space-4)', minWidth: 0 },
  venue: {
    fontFamily: 'var(--font-family-body)',
    fontWeight: 'var(--font-weight-extrabold)',
    fontSize: 'var(--font-size-28)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  schedule: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  venueCard: {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-12)',
    minWidth: 0,
    paddingBlock: 'var(--space-8)',
    paddingInline: 'var(--space-16)',
    borderRadius: 'var(--radius-18)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)'
  },
  venueText: { display: 'grid', gap: 'var(--space-2)', minWidth: 0 },
  venueName: { fontSize: 'var(--font-size-15)', fontWeight: 'var(--font-weight-bold)' },
  note: { margin: 0, color: 'var(--color-muted)', fontSize: 'var(--font-size-13)' },
  maps: {
    display: 'inline-flex',
    alignItems: 'center',
    justifySelf: 'start',
    minHeight: target,
    minWidth: target,
    paddingInline: 0,
    color: 'var(--color-green)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)',
    textDecoration: 'none',
    ':focus-visible': {
      outline: 'var(--focus-width) solid var(--color-focus)',
      outlineOffset: 'var(--focus-offset)'
    }
  },
  banner: {
    display: 'grid',
    gap: 'var(--space-8)',
    padding: 'var(--space-16)',
    borderRadius: 'var(--radius-18)',
    backgroundColor: 'var(--color-surface-2)',
    color: 'var(--color-muted)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-body)'
  },
  positive: { backgroundColor: 'var(--color-green-soft)', color: 'var(--color-green-ink)' },
  positiveAccent: { color: 'var(--color-green-ink)' },
  bannerHeading: { display: 'flex', alignItems: 'center', gap: 'var(--space-8)' }
});
