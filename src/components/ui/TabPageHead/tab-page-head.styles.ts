import * as stylex from '@stylexjs/stylex';

// Frames l1IGuG and LjBym: 8px top, 24px sides, 16px between the title row and the page views.
export const styles = stylex.create({
  head: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-16)',
    paddingBlockStart: 'var(--space-8)',
    paddingInlineStart: 'max(var(--space-24), env(safe-area-inset-left, 0px))',
    paddingInlineEnd: 'max(var(--space-24), env(safe-area-inset-right, 0px))'
  },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-12)'
  },
  // As tall as the switcher's trigger. A title alone keeps its own height (frame aEFil).
  withSwitcher: { minHeight: 'calc(var(--space-40) + var(--space-4))' },
  title: {
    minWidth: 0,
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'anywhere'
  },
  communityTitle: { display: 'flex', flex: 1 },
  switcher: { display: 'flex', minWidth: 0, maxWidth: '100%' }
});
