import * as stylex from '@stylexjs/stylex';

// Frame L40TsO: a card with the group's name and average over its player rows, without dividers.
export const groupCardStyles = stylex.create({
  card: {
    gap: 0,
    // A linked group stops clear of the sticky top bar.
    scrollMarginBlockStart: 'calc(var(--space-40) + var(--space-24))',
    paddingBlockStart: 'var(--space-14)',
    paddingBlockEnd: 'var(--space-8)',
    paddingInline: 0,
    fontFamily: 'var(--font-family-body)'
  },
  head: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 'var(--space-8)',
    paddingInline: 'var(--space-16)',
    paddingBlockEnd: 'var(--space-4)'
  },
  title: {
    minWidth: 0,
    margin: 0,
    overflowWrap: 'anywhere',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    ':focus-visible': {
      outline: 'var(--focus-width) solid var(--color-focus)',
      outlineOffset: 'var(--focus-offset)'
    }
  },
  average: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  list: { margin: 0, padding: 0, listStyle: 'none' }
});
