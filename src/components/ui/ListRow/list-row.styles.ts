import * as stylex from '@stylexjs/stylex';

// Frame r31op3: 68px row, 16px inline padding, 12px gap, 40px tinted glyph tile, bold title over
// muted meta, chevron. The list around it (surface, dividers) belongs to the caller.
export const styles = stylex.create({
  row: {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-12)',
    width: '100%',
    minHeight: 'calc(var(--space-40) + var(--space-20) + var(--space-8))',
    margin: 0,
    paddingBlock: 'var(--space-8)',
    paddingInline: 'var(--space-16)',
    borderWidth: 0,
    borderStyle: 'none',
    backgroundColor: 'transparent',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    textAlign: 'start',
    textDecoration: 'none',
    cursor: { default: 'pointer', '[aria-disabled="true"]': 'default' },
    opacity: { default: 1, '[aria-disabled="true"]': 0.6 },
    // Drawn inside the row: the caller's list usually clips overflow to its rounded corners.
    ':focus-visible': {
      outline: 'var(--focus-width) solid var(--color-focus)',
      outlineOffset: 'calc(-1 * var(--space-4))'
    }
  },
  glyph: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: 'var(--space-40)',
    height: 'var(--space-40)',
    borderRadius: 'var(--radius-12)',
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 1
  },
  green: { backgroundColor: 'var(--color-green-soft)', color: 'var(--color-green-ink)' },
  amber: { backgroundColor: 'var(--color-amber-soft)', color: 'var(--color-amber)' },
  neutral: { backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' },
  text: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    flex: 1,
    minWidth: 0,
    overflowWrap: 'anywhere'
  },
  title: {
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  meta: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-regular)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  chevron: {
    flexShrink: 0,
    width: 'var(--space-20)',
    height: 'var(--space-20)',
    color: 'var(--color-muted)'
  }
});
