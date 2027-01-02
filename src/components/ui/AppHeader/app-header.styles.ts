import * as stylex from '@stylexjs/stylex';

// Frame KVzjt: 40px logo + 24/700 green wordmark, 16/24 insets. The locale and theme controls float
// over the end of the row (PreferenceControls), so the brand stops short of them.
export const styles = stylex.create({
  header: {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-12)',
    // 44px control row between two 16px insets, plus the top safe area.
    minHeight:
      'calc(var(--space-40) + var(--space-4) + var(--space-16) * 2 + env(safe-area-inset-top, 0px))',
    paddingBlockStart: 'calc(var(--space-16) + env(safe-area-inset-top, 0px))',
    paddingBlockEnd: 'var(--space-16)',
    paddingInlineStart: 'max(var(--space-24), env(safe-area-inset-left, 0px))',
    paddingInlineEnd: 'max(var(--space-24), env(safe-area-inset-right, 0px))'
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-10)',
    minWidth: 0,
    color: 'var(--color-green)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-24)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'anywhere'
  },
  // Two 44px controls, their 8px gap and the 12px header gap. The smallest phones step the wordmark
  // down so it stays on one line, level with the controls.
  beforeControls: {
    maxWidth: 'calc(100% - var(--space-40) * 2 - var(--space-14) * 2)',
    fontSize: { default: 'var(--font-size-24)', '@media (max-width: 359px)': 'var(--font-size-18)' }
  },
  compact: {
    fontSize: { default: 'var(--font-size-24)', '@media (max-width: 359px)': 'var(--font-size-18)' }
  },
  // Frames OJdwY and K6zzqp: the signed-in controls end the row.
  actions: { display: 'flex', flexShrink: 0, gap: 'var(--space-8)', marginInlineStart: 'auto' },
  logo: { width: 'var(--space-40)', height: 'var(--space-40)', flexShrink: 0 }
});
