import * as stylex from '@stylexjs/stylex';

// Frames sq1zf and tXXtl: a Card without padding or gap, clipped to its corners, with a hairline
// between rows.
export const styles = stylex.create({
  card: { gap: 0, padding: 0, margin: 0, overflow: 'clip', listStyle: 'none' },
  row: { minWidth: 0 },
  divider: {
    display: 'block',
    height: 'var(--border-width-sm)',
    backgroundColor: 'var(--color-hairline)'
  }
});
