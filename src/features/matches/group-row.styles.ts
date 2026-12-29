import * as stylex from '@stylexjs/stylex';

// Frame D94nY: court seats, title over one line of names, chevron; padding 14/16, gap 12.
export const groupRowStyles = stylex.create({
  row: {
    boxSizing: 'border-box',
    position: 'relative',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-12)',
    width: '100%',
    paddingBlock: 'var(--space-14)',
    paddingInline: 'var(--space-16)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    textDecoration: 'none',
    // Drawn inside the row: the surrounding card clips overflow to its rounded corners.
    ':focus-visible': {
      outline: 'var(--focus-width) solid var(--color-focus)',
      outlineOffset: 'calc(-1 * var(--space-4))'
    }
  },
  // Narrower than this, the text drops below the court, as on the place card.
  text: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    flex: '1 1 8em',
    minWidth: 0
  },
  title: {
    overflowWrap: 'anywhere',
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  names: {
    overflowWrap: 'anywhere',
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
