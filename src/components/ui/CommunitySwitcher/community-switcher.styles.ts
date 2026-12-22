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
    paddingBlock: 0,
    // Under 360px the header row is ~176px wide (chip reserve + bell), so the pill drops its
    // initial tile and tightens padding to leave the community name room before it ellipsizes.
    paddingInlineStart: {
      default: 'var(--space-8)',
      '@media (max-width: 359px)': 'var(--space-10)'
    },
    paddingInlineEnd: {
      default: 'var(--space-14)',
      '@media (max-width: 359px)': 'var(--space-10)'
    },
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
  initial: {
    display: { default: 'grid', '@media (max-width: 359px)': 'none' },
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
  name: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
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
