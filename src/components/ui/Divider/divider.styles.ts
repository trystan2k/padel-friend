import * as stylex from '@stylexjs/stylex';

// Frame f7cOJy: 1px hairline rule; with a label, 12px gap and 14px regular muted text.
export const styles = stylex.create({
  root: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-12)',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-regular)'
  },
  rule: { flexShrink: 0, height: 'var(--space-1)', backgroundColor: 'var(--color-hairline)' },
  side: { flex: 1 }
});
