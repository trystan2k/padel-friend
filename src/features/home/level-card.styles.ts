import * as stylex from '@stylexjs/stylex';

const chartHeight = 'calc(var(--space-40) + var(--space-32))';

export const levelCardStyles = stylex.create({
  card: { gap: 'var(--space-16)' },
  top: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 'var(--space-12)'
  },
  value: { display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' },
  number: {
    fontSize: 'var(--font-size-52)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-tight)'
  },
  change: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-4)',
    margin: 0,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    color: 'var(--color-muted)'
  },
  up: { color: 'var(--color-green)' },
  down: { color: 'var(--color-red)' },
  changeIcon: { flexShrink: 0, width: 'var(--space-16)', height: 'var(--space-16)' },
  // Ten 10px bars and their gaps; they narrow on small phones rather than drop below the level.
  chart: {
    display: 'flex',
    flex: '1 1 0',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    gap: 'var(--space-4)',
    minWidth: 'calc(var(--space-40) * 2)',
    maxWidth: 'calc(var(--space-10) * 10 + var(--space-4) * 9)',
    height: chartHeight
  },
  bar: {
    flex: '1 1 0',
    maxWidth: 'var(--space-10)',
    borderRadius: 'var(--radius-4)',
    backgroundColor: 'var(--color-surface-2)'
  },
  barHeight: (percent: number) => ({ height: `${percent}%` }),
  newest: { backgroundColor: 'var(--color-green)' },
  srOnly: {
    position: 'absolute',
    width: 'var(--space-1)',
    height: 'var(--space-1)',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap'
  },
  // The 44px target reaches into the gap above and the card padding, so the row sits as drawn.
  // The block padding gives that reach back to a row that wraps.
  hidden: { visibility: 'hidden' },
  rank: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-8)',
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    marginBlock: 'calc(-1 * var(--space-10))',
    paddingBlock: 'var(--space-10)',
    borderRadius: 'var(--radius-8)',
    color: 'var(--color-text)',
    textDecoration: 'none',
    overflowWrap: 'anywhere'
  },
  rankLabel: {
    minWidth: 0,
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)',
    color: 'var(--color-muted)'
  },
  rankValue: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-6)',
    marginInlineStart: 'auto'
  },
  rankPosition: {
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  rankTotal: { fontSize: 'var(--font-size-14)', color: 'var(--color-muted)' },
  chevron: {
    flexShrink: 0,
    width: 'var(--space-20)',
    height: 'var(--space-20)',
    color: 'var(--color-muted)'
  }
});
