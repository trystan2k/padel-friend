import * as stylex from '@stylexjs/stylex';

const focusRing = {
  outline: 'var(--focus-width) solid var(--color-focus)',
  outlineOffset: 'var(--focus-offset)'
};

// Frames UGKiQ (default) and d1Otbz (next): radius-20 card, 16px padding, 12px gap. Summary text on
// the left, the 88px court and its label on the right, then pills, note and actions.
export const styles = stylex.create({
  card: {
    boxSizing: 'border-box',
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    minWidth: 0,
    padding: 'var(--space-16)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    overflowWrap: 'anywhere'
  },
  // The dark card does not follow the theme, so neither does its focus ring.
  next: {
    '--color-focus': 'var(--color-on-hero)',
    borderColor: 'var(--color-green-deep)',
    backgroundColor: 'var(--color-green-deep)',
    color: 'var(--color-on-hero)'
  },
  // The court moves under the text once the text would get less than its basis.
  summary: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-12)' },
  text: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-4)',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 4)',
    minWidth: 0
  },
  countdown: {
    margin: 0,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  time: {
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  // The clock never splits from its day period.
  clock: { whiteSpace: 'nowrap' },
  nextTime: { fontSize: 'var(--font-size-28)' },
  zone: {
    marginInlineStart: 'var(--space-6)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  venue: {
    margin: 0,
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  // The venue is the link and its hit area covers the card; only actions sit above it.
  venueLink: {
    color: 'inherit',
    textDecoration: 'none',
    '::after': { content: '""', position: 'absolute', inset: 0 },
    ':focus-visible': focusRing
  },
  details: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  // The court note is free text: it takes one line and gives way to the group.
  where: { display: 'flex', minWidth: 0 },
  courtNote: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  group: { flexShrink: 0, whiteSpace: 'pre' },
  heroCopy: { color: 'var(--color-hero-copy)' },
  places: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 'var(--space-6)',
    width: 'calc(var(--space-40) + var(--space-40) + var(--space-8))'
  },
  placesLabel: {
    color: 'var(--color-green-ink)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    textAlign: 'center'
  },
  nextPlacesLabel: { color: 'var(--color-on-hero)' },
  pills: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 'var(--space-6)',
    margin: 0,
    padding: 0,
    listStyle: 'none'
  },
  note: {
    margin: 0,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  actions: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexWrap: 'wrap',
    gap: 'var(--space-8)'
  },
  // Equal halves while both labels fit on one line, one per line when they don't.
  action: {
    display: 'grid',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 'fit-content',
    maxWidth: '100%'
  },
  stretch: { width: '100%' }
});
