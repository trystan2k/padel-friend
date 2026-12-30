import * as stylex from '@stylexjs/stylex';

// Frame u0j1tz: surface card, radius 20, 12px padding; a 40px set label, then two steppers of
// 44px buttons around a 28/800 number. The gap is 10px so the number field keeps 44px at 390px.
const target = 'calc(var(--space-40) + var(--space-4))';
// Under the width of the label and two steppers (324px) the label takes its own line; under two
// steppers alone they stack.
const NARROW = '@container (max-width: 20.2em)';

export const styles = stylex.create({
  root: {
    boxSizing: 'border-box',
    minWidth: 0,
    margin: 0,
    padding: 'var(--space-12)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    containerType: 'inline-size',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-16)'
  },
  // The padding gives back what the thicker border takes: 2px less and the label wraps at 390px.
  invalid: {
    borderWidth: 'var(--border-width-md)',
    borderColor: 'var(--color-red)',
    padding: 'calc(var(--space-12) - (var(--border-width-md) - var(--border-width-sm)))'
  },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-10)' },
  label: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: { default: 'var(--space-40)', [NARROW]: '100%' },
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  },
  stepper: {
    flexGrow: 1,
    flexShrink: 1,
    // Two buttons and the number, each a full target.
    flexBasis: 'calc((var(--space-40) + var(--space-4)) * 3)',
    minWidth: 0
  },
  group: { display: 'flex', alignItems: 'center' },
  // Stacked steppers lose the column headings above the sets, so each says its pair.
  pairName: {
    display: { default: 'none', '@container (max-width: 17.1em)': 'block' },
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    textAlign: 'center',
    overflowWrap: 'anywhere'
  },
  button: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: target,
    height: target,
    padding: 0,
    borderWidth: 0,
    borderRadius: 'var(--radius-12)',
    backgroundColor: 'var(--color-surface-2)',
    color: 'var(--color-text)',
    cursor: 'pointer',
    ':is([data-disabled], :disabled)': { color: 'var(--color-muted)', cursor: 'default' }
  },
  icon: { width: 'var(--space-20)', height: 'var(--space-20)' },
  games: {
    flex: 1,
    width: '100%',
    minWidth: 0,
    minHeight: target,
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    fontVariantNumeric: 'tabular-nums',
    lineHeight: 'var(--font-line-height-snug)',
    textAlign: 'center'
  },
  behind: { color: 'var(--color-muted)' },
  error: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-6)',
    margin: 0,
    marginBlockStart: 'var(--space-8)',
    color: 'var(--color-red)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  errorIcon: { flexShrink: 0, width: 'var(--space-16)', height: 'var(--space-16)' },
  errorText: { minWidth: 0, overflowWrap: 'anywhere' },
  action: { marginBlockStart: 'var(--space-8)' }
});
