import * as stylex from '@stylexjs/stylex';

export const styles = stylex.create({
  // Also the label of `TextField`.
  label: {
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  // Frame HbnBU: label and note on one line; the note moves below when both do not fit.
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 'var(--space-12)',
    boxSizing: 'border-box',
    width: '100%',
    minWidth: 0,
    padding: 0,
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  },
  text: { flexGrow: 1, minWidth: 0 },
  note: {
    minWidth: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-regular)'
  }
});
