import * as stylex from '@stylexjs/stylex';

const spin = stylex.keyframes({ to: { transform: 'rotate(360deg)' } });

// Frame iYTtw: what differs from the ListRow it builds on. 65px row, 12px block padding; the current
// community is tinted and ends in a 24px check.
export const styles = stylex.create({
  row: {
    minHeight: 'calc(var(--space-40) + var(--space-24))',
    paddingBlock: 'var(--space-12)'
  },
  current: { backgroundColor: 'var(--color-green-soft)' },
  // The pill drops under the text when the row is too narrow for both.
  body: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 'var(--space-12)',
    rowGap: 'var(--space-4)',
    flex: 1,
    minWidth: 0
  },
  text: { flex: '1 1 calc(var(--space-40) * 3)' },
  name: {
    display: '-webkit-box',
    overflow: 'hidden',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: 2
  },
  currentNote: { color: 'var(--color-green-ink)' },
  status: { display: 'flex', minWidth: 0 },
  check: {
    flexShrink: 0,
    width: 'var(--space-24)',
    height: 'var(--space-24)',
    color: 'var(--color-green)'
  },
  spinner: {
    animationName: { default: spin, '@media (prefers-reduced-motion: reduce)': 'none' },
    animationDuration: '1s',
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite'
  }
});
