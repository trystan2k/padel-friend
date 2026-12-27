import * as stylex from '@stylexjs/stylex';

// Frame e05Nm: surface card, 32/24 inset, 12px gap, everything centred.
export const styles = stylex.create({
  card: {
    alignItems: 'center',
    paddingBlock: 'var(--space-32)',
    paddingInline: 'var(--space-24)',
    textAlign: 'center',
    overflowWrap: 'anywhere'
  },
  title: {
    alignSelf: 'stretch',
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    // Focused from code only, like the `TopBar` heading.
    outline: 'none'
  },
  body: {
    alignSelf: 'stretch',
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)'
  },
  actions: {
    alignSelf: 'stretch',
    display: 'flex',
    flexWrap: 'wrap',
    gap: 'var(--space-8)',
    paddingBlockStart: 'var(--space-8)'
  },
  // Equal halves while both labels fit on one line, one per line when they don't.
  action: {
    display: 'grid',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 'fit-content',
    maxWidth: '100%'
  }
});
