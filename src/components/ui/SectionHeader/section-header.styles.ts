import * as stylex from '@stylexjs/stylex';

// Frame J0aEXm: 18px extrabold title, optional link or muted tag at the end, 12px gap.
export const styles = stylex.create({
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-12)'
  },
  // No `minWidth`: the title keeps its longest word whole, so the link wraps under it first.
  // Only a word wider than the row breaks.
  title: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 2)',
    maxWidth: '100%',
    margin: 0,
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'break-word'
  },
  // The link keeps its 44px touch height; the negative margin keeps the row as low as the frame's.
  // Wraps under a title it cannot sit beside, and wraps its own text before leaving the row.
  link: {
    display: 'flex',
    minWidth: 0,
    maxWidth: '100%',
    marginBlockStart: 'calc(-1 * var(--space-12))',
    marginBlockEnd: 'calc(-1 * var(--space-12))',
    overflowWrap: 'anywhere'
  },
  // On its own line it must not reach into what follows the header.
  linkWrapped: { marginBlockEnd: 0 },
  tag: {
    flexShrink: 0,
    color: 'var(--color-muted)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
