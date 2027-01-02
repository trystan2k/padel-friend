import * as stylex from '@stylexjs/stylex';

const target = 'calc(var(--space-40) + var(--space-4))';

// Frame Q5yEwz: 44px surface pill with a hairline border, 28px initial tile, name and caret.
export const styles = stylex.create({
  trigger: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-8)',
    boxSizing: 'border-box',
    maxWidth: '100%',
    minHeight: target,
    paddingBlock: 'var(--space-4)',
    paddingInlineStart: 'var(--space-8)',
    paddingInlineEnd: 'var(--space-14)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)',
    textAlign: 'start',
    cursor: 'pointer'
  },
  initial: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: 'calc(var(--space-20) + var(--space-8))',
    height: 'calc(var(--space-20) + var(--space-8))',
    borderRadius: 'var(--radius-8)',
    backgroundColor: 'var(--color-green)',
    color: 'var(--color-on-green)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  allIcon: { display: 'grid', width: 'var(--space-16)', height: 'var(--space-16)' },
  // The pill lays name and caret out as items of the trigger itself.
  nameSlot: { display: 'contents' },
  // Frame X6LfW5, `title: community`: 44px tile, 28px name and a 20px caret, no pill.
  headingTrigger: {
    gap: 'var(--space-12)',
    // Longhands, so they beat the pill's.
    paddingBlock: 0,
    paddingInlineStart: 0,
    paddingInlineEnd: 0,
    borderWidth: 0,
    borderRadius: 'var(--radius-12)',
    backgroundColor: 'transparent',
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  headingContent: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-12)',
    minWidth: 0,
    minHeight: target
  },
  headingName: { display: 'flex', alignItems: 'center', gap: 'var(--space-8)', minWidth: 0 },
  headingInitial: {
    width: target,
    height: target,
    borderRadius: 'var(--radius-12)',
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  headingCaret: {
    width: 'var(--space-20)',
    height: 'var(--space-20)'
  },
  // Wraps to two lines before clipping.
  name: {
    minWidth: 0,
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: 2,
    overflow: 'hidden',
    overflowWrap: 'anywhere',
    lineHeight: 'var(--font-line-height-snug)',
    textAlign: 'start'
  },
  caret: {
    flexShrink: 0,
    width: 'var(--space-16)',
    height: 'var(--space-16)',
    color: 'var(--color-muted)'
  }
});
