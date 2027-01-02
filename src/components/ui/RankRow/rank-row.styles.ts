import * as stylex from '@stylexjs/stylex';

// Frame texFj: 28px place column, 36px avatar, name over note, value at the end; 10px block and
// 12/16px inline padding, 12px gap.
export const styles = stylex.create({
  row: {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-12)',
    width: '100%',
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    margin: 0,
    paddingBlock: 'var(--space-10)',
    paddingInlineStart: 'var(--space-12)',
    paddingInlineEnd: 'var(--space-16)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    textAlign: 'start',
    textDecoration: 'none',
    // Drawn inside the row: the list around it clips overflow to its rounded corners.
    ':focus-visible': {
      outline: 'var(--focus-width) solid var(--color-focus)',
      outlineOffset: 'calc(-1 * var(--space-4))'
    }
  },
  self: { backgroundColor: 'var(--color-green-soft)' },
  // Grows for places of three digits and more.
  place: {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    alignItems: 'center',
    minWidth: 'calc(var(--space-20) + var(--space-8))'
  },
  placeNumber: {
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  movement: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-1)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  up: { color: 'var(--color-green)' },
  upSelf: { color: 'var(--color-green-ink)' },
  down: { color: 'var(--color-muted)' },
  movementIcon: { width: 'var(--space-12)', height: 'var(--space-12)' },
  text: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minWidth: 0,
    overflowWrap: 'anywhere',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  name: { fontSize: 'var(--font-size-16)', fontWeight: 'var(--font-weight-semibold)' },
  nameSelf: { fontWeight: 'var(--font-weight-bold)' },
  note: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-regular)'
  },
  noteSelf: { color: 'var(--color-text)' },
  value: {
    flexShrink: 0,
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    whiteSpace: 'nowrap'
  }
});
