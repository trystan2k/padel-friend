import * as stylex from '@stylexjs/stylex';

// Frames I2ZDyV (track) and DmhGg (segment): a radius-14 surface-2 track holding equal 48px
// segments. The selected one (checked radio or current page) is a raised surface pill.
export const styles = stylex.create({
  track: {
    boxSizing: 'border-box',
    display: 'flex',
    // Segments that don't fit side by side, as with large text, take another line.
    flexWrap: 'wrap',
    alignItems: 'stretch',
    gap: 'var(--space-4)',
    width: '100%',
    minWidth: 0,
    padding: 'var(--space-4)',
    borderRadius: 'var(--radius-14)',
    backgroundColor: 'var(--color-surface-2)'
  },
  segment: {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
    flexBasis: 0,
    // Equal shares, but never narrower than the longest word, so labels wrap between words.
    minWidth: 'min-content',
    minHeight: 'calc(var(--space-40) + var(--space-8))',
    paddingInline: 'var(--space-4)',
    paddingBlock: 'var(--space-4)',
    borderRadius: 'var(--radius-11)',
    backgroundColor: {
      default: 'transparent',
      '[data-checked]': 'var(--color-surface)',
      '[aria-current="page"]': 'var(--color-surface)'
    },
    boxShadow: {
      default: 'none',
      '[data-checked]': 'var(--shadow-card)',
      '[aria-current="page"]': 'var(--shadow-card)'
    },
    color: {
      default: 'var(--color-muted)',
      '[data-checked]': 'var(--color-text)',
      '[aria-current="page"]': 'var(--color-text)'
    },
    opacity: { default: 1, '[data-disabled]': 0.5 },
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)',
    textAlign: 'center',
    textDecoration: 'none',
    overflowWrap: 'break-word',
    cursor: { default: 'pointer', '[data-disabled]': 'default' }
  }
});
