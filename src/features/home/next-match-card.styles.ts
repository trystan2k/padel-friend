import * as stylex from '@stylexjs/stylex';

// Frame Ki9BG: the dark green card, hero tokens in both themes.
export const nextMatchStyles = stylex.create({
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-16)',
    padding: 'var(--space-20)',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-green-deep)',
    color: 'var(--color-on-hero)',
    overflowWrap: 'anywhere'
  },
  summary: { display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' },
  top: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-8)'
  },
  when: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  time: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: 'var(--space-8)',
    margin: 0,
    fontSize: 'var(--font-size-52)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-tight)'
  },
  zone: { fontSize: 'var(--font-size-15)', fontWeight: 'var(--font-weight-bold)' },
  venue: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  heading: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  copy: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)',
    color: 'var(--color-hero-copy)'
  },
  details: {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: 'var(--space-4)',
    margin: 0,
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)',
    color: 'var(--color-hero-copy)'
  },
  // One shortened line; the group and player count move below when both do not fit.
  courtNotes: {
    maxWidth: '100%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  reserve: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  players: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: 'var(--space-8)',
    margin: 0,
    padding: 0,
    listStyle: 'none'
  },
  player: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 'var(--space-6)',
    minWidth: 0,
    textAlign: 'center'
  },
  playerName: {
    maxWidth: '100%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  playerLevel: {
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    color: 'var(--color-hero-copy)'
  },
  balance: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-8)',
    margin: 0,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  balanceIcon: {
    flexShrink: 0,
    width: 'var(--space-18)',
    height: 'var(--space-18)',
    color: 'var(--color-lime)'
  },
  actions: { display: 'flex', gap: 'var(--space-8)' },
  // The default focus ring is dark green, invisible on this card.
  action: { outlineColor: { default: null, ':focus-visible': 'var(--color-on-hero)' } },
  openAction: { flex: 1, width: 'auto', minWidth: 0 }
});
