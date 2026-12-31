import * as stylex from '@stylexjs/stylex';

const spin = stylex.keyframes({ to: { transform: 'rotate(360deg)' } });

// Frames F7wWn/QOknr/l5c96: a 44px pill, 16px sides, 8px gap, a 16px green glyph beside a 14/700
// label, centred in a row 8px under the header.
export const styles = stylex.create({
  space: {
    display: 'flex',
    alignSelf: 'stretch',
    justifyContent: 'center',
    paddingBlockStart: 'var(--space-8)'
  },
  pill: {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 'var(--space-8)',
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    paddingInline: 'var(--space-16)',
    borderRadius: 'var(--radius-full)',
    borderWidth: 'var(--border-width-md)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    backgroundColor: 'var(--color-surface)',
    boxShadow: 'var(--shadow-popover)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)'
  },
  glyph: {
    display: 'flex',
    flexShrink: 0,
    width: 'var(--space-16)',
    height: 'var(--space-16)',
    color: 'var(--color-green)'
  },
  spin: {
    animationName: { default: spin, '@media (prefers-reduced-motion: reduce)': 'none' },
    animationDuration: '1s',
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite'
  }
});
