import * as stylex from '@stylexjs/stylex';

// Frame DqWxH: three columns, each a 44px avatar, name and wins over a block of 112, 84 or 64px.
// Narrower than the frame's 390px, the insets, gaps and names tighten, so fewer names are cut.
const narrow = '@media (max-width: 389px)';
const gap = { default: 'var(--space-8)', [narrow]: 'var(--space-4)' };

export const styles = stylex.create({
  card: { paddingInline: { default: 'var(--space-20)', [narrow]: 'var(--space-12)' } },
  steps: {
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    columnGap: gap,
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
    width: {
      default: 'calc((100% - 2 * var(--space-8)) / 3)',
      [narrow]: 'calc((100% - 2 * var(--space-4)) / 3)'
    },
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
  // Words may take two lines; one too long for the column ends in an ellipsis, never splits. The
  // whole name stays in the text, and in the table below.
  name: {
    overflow: 'hidden',
    overflowWrap: 'normal',
    textOverflow: 'ellipsis',
    fontSize: { default: 'var(--font-size-16)', [narrow]: 'var(--font-size-14)' },
    fontWeight: 'var(--font-weight-bold)'
  },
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
