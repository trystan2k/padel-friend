import * as stylex from '@stylexjs/stylex';

// Frame tsb3z: surface bar with a hairline top edge, 12/20/24 inset and 8px gaps. It owns the
// safe-area padding; callers only add margins to bleed past their own page gutter.
export const styles = stylex.create({
  bar: {
    position: 'sticky',
    insetBlockEnd: 0,
    zIndex: 1,
    boxSizing: 'border-box',
    display: 'flex',
    flexShrink: 0,
    gap: 'var(--space-8)',
    marginBlockStart: 'auto',
    paddingBlockStart: 'var(--space-12)',
    paddingBlockEnd: 'max(var(--space-24), env(safe-area-inset-bottom, 0px))',
    paddingInlineStart: 'max(var(--space-20), env(safe-area-inset-left))',
    paddingInlineEnd: 'max(var(--space-20), env(safe-area-inset-right))',
    backgroundColor: 'var(--color-surface)',
    borderBlockStartWidth: 'var(--border-width-sm)',
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'var(--color-hairline)'
  },
  stack: { flexDirection: 'column' },
  // Wraps at 200% zoom instead of shrinking an action under 44px.
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  helper: {
    width: '100%',
    margin: 0,
    color: 'var(--color-muted)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    textAlign: 'center'
  }
});
