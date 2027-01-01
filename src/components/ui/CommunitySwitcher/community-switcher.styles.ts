import * as stylex from '@stylexjs/stylex';

const target = 'calc(var(--space-40) + var(--space-4))';

// Frame Q5yEwz: 44px surface pill with a hairline border, 28px initial tile, name and caret.
export const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  label: {
    position: 'absolute',
    width: 'var(--space-1)',
    height: 'var(--space-1)',
    overflow: 'hidden',
    clipPath: 'inset(50%)'
  },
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
    cursor: 'pointer'
  },
  // Narrow header rows (chip reserve + bell) leave the name little room: below 400px the pill
  // tightens, and under 360px it also drops its initial tile.
  compactTrigger: {
    gap: {
      default: 'var(--space-8)',
      '@media (max-width: 399px)': 'var(--space-6)'
    },
    paddingInlineStart: {
      default: 'var(--space-8)',
      '@media (min-width: 360px) and (max-width: 399px)': 'var(--space-6)',
      '@media (max-width: 359px)': 'var(--space-10)'
    },
    paddingInlineEnd: {
      default: 'var(--space-14)',
      '@media (max-width: 399px)': 'var(--space-10)'
    }
  },
  compactInitial: { display: { default: 'grid', '@media (max-width: 359px)': 'none' } },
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
  },
  positioner: { zIndex: 10 },
  popup: {
    boxSizing: 'border-box',
    minWidth: 'var(--anchor-width)',
    padding: 'var(--space-4)',
    borderRadius: 'var(--radius-12)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-line)',
    backgroundColor: 'var(--color-surface)',
    boxShadow: 'var(--shadow-popover)'
  },
  item: {
    display: 'flex',
    alignItems: 'center',
    minHeight: target,
    paddingInline: 'var(--space-12)',
    borderRadius: 'var(--radius-8)',
    color: 'var(--color-text)',
    cursor: 'pointer',
    ':hover': { backgroundColor: 'var(--color-surface-2)' },
    ':is([data-highlighted])': { backgroundColor: 'var(--color-surface-2)' },
    ':is([data-selected])': { fontWeight: 'var(--font-weight-semibold)' }
  }
});
