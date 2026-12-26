import * as stylex from '@stylexjs/stylex';

// Frame J0aEXm: 18px extrabold title, optional link or muted tag at the end, 12px gap.
export const styles = stylex.create({
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-12)'
  },
  title: {
    flex: 1,
    minWidth: 0,
    margin: 0,
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'anywhere'
  },
  // The link keeps its 44px touch height; the negative margin keeps the row as low as the frame's.
  link: { display: 'flex', flexShrink: 0, marginBlock: 'calc(-1 * var(--space-12))' },
  tag: {
    flexShrink: 0,
    color: 'var(--color-muted)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
