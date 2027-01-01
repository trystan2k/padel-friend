import * as stylex from '@stylexjs/stylex';

// Frame DqWxH: three columns, each a 44px avatar, name and wins over a block of 112, 84 or 64px.
export const styles = stylex.create({
  steps: {
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 'var(--space-8)',
    margin: 0,
    padding: 0,
    listStyle: 'none'
  },
  step: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 'var(--space-8)',
    // A third each, also when only one or two players are drawn.
    width: 'calc((100% - 2 * var(--space-8)) / 3)',
    minWidth: 0
  },
  // Drawn 2-1-3 while read 1-2-3.
  left: { order: 1 },
  middle: { order: 2 },
  right: { order: 3 },
  text: {
    display: 'flex',
    flexDirection: 'column',
    alignSelf: 'stretch',
    textAlign: 'center',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  name: { fontSize: 'var(--font-size-16)', fontWeight: 'var(--font-weight-bold)' },
  wins: { color: 'var(--color-hero-copy)', fontSize: 'var(--font-size-14)' },
  block: {
    boxSizing: 'border-box',
    alignSelf: 'stretch',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingBlock: 'var(--space-8)',
    borderStartStartRadius: 'var(--radius-12)',
    borderStartEndRadius: 'var(--radius-12)',
    borderEndStartRadius: 'var(--radius-4)',
    borderEndEndRadius: 'var(--radius-4)',
    backgroundColor: 'var(--color-hero-muted)',
    color: 'var(--color-green-deep)',
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  first: { minHeight: '112px', backgroundColor: 'var(--color-lime)' },
  second: { minHeight: '84px' },
  third: { minHeight: '64px' }
});
