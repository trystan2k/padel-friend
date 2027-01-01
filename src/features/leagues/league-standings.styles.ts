import * as stylex from '@stylexjs/stylex';

const focusRing = {
  outline: 'var(--border-width-lg) solid var(--color-green)',
  outlineOffset: 'var(--space-2)'
} as const;
const touchTarget = 'calc(var(--space-40) + var(--space-4))';
const rowBorder = {
  borderBottomWidth: 'var(--border-width-sm)',
  borderBottomStyle: 'solid',
  borderBottomColor: 'var(--color-hairline)'
} as const;

export const styles = stylex.create({
  scroll: {
    overflowX: 'auto',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderRadius: 'var(--radius-18)',
    backgroundColor: 'var(--color-surface)',
    ':focus-visible': focusRing
  },
  table: {
    width: '100%',
    minWidth: 'calc(var(--space-40) * 11)',
    borderCollapse: 'collapse',
    fontSize: 'var(--font-size-15)',
    fontVariantNumeric: 'tabular-nums'
  },
  headCell: {
    ...rowBorder,
    padding: 'var(--space-8) var(--space-6)',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    textAlign: 'center',
    verticalAlign: 'bottom'
  },
  cell: {
    ...rowBorder,
    padding: 'var(--space-8) var(--space-6)',
    textAlign: 'center',
    minHeight: touchTarget
  },
  playerCell: {
    textAlign: 'start',
    minWidth: 'calc(var(--space-40) * 3)',
    overflowWrap: 'anywhere'
  },
  ownRow: { backgroundColor: 'var(--color-green-soft)', color: 'var(--color-text)' },
  position: { fontWeight: 'var(--font-weight-extrabold)' },
  playerName: { fontWeight: 'var(--font-weight-regular)' },
  tag: {
    marginInlineStart: 'var(--space-6)',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  hidden: {
    position: 'absolute',
    width: 'var(--space-1)',
    height: 'var(--space-1)',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap'
  }
});
