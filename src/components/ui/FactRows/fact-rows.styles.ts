import * as stylex from '@stylexjs/stylex';

export const styles = stylex.create({
  card: { gap: 0, padding: 0, margin: 0, overflow: 'clip' },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    columnGap: 'var(--space-12)',
    paddingBlock: 'var(--space-12)',
    paddingInline: 'var(--space-16)',
    minWidth: 0
  },
  divided: {
    borderBlockStartWidth: 'var(--border-width-sm)',
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'var(--color-hairline)'
  },
  label: {
    margin: 0,
    minWidth: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-15)'
  },
  // Stays at the end of the row, also when it wraps under a long label.
  value: {
    margin: 0,
    marginInlineStart: 'auto',
    minWidth: 0,
    textAlign: 'end',
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    overflowWrap: 'anywhere'
  }
});
