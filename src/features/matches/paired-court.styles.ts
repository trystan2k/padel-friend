import * as stylex from '@stylexjs/stylex';

// The court and insight line of frames Ki9BG and o6etVb, on the dark green surface.
export const pairedCourtStyles = stylex.create({
  group: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)' },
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
  }
});
