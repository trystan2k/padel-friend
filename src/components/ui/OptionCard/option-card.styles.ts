import * as stylex from '@stylexjs/stylex';

// Frame EEFcX: radius-14 surface card with a 22px radio. Unselected is a hairline border and a
// hollow line ring; selected is a green border and a green ring thick enough to leave a dot.
export const styles = stylex.create({
  card: {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-12)',
    minWidth: 0,
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    padding: 'var(--space-14)',
    borderWidth: { default: 'var(--border-width-sm)', '[data-checked]': 'var(--border-width-md)' },
    borderStyle: 'solid',
    borderColor: { default: 'var(--color-hairline)', '[data-checked]': 'var(--color-green)' },
    borderRadius: 'var(--radius-14)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    textAlign: 'start',
    opacity: { default: 1, '[data-disabled]': 0.6 },
    cursor: { default: 'pointer', '[data-disabled]': 'not-allowed' }
  },
  radio: {
    boxSizing: 'border-box',
    flexShrink: 0,
    width: 'calc(var(--space-20) + var(--space-2))',
    height: 'calc(var(--space-20) + var(--space-2))',
    borderWidth: { default: 'var(--border-width-lg)', '[data-checked]': 'var(--space-6)' },
    borderStyle: 'solid',
    borderColor: { default: 'var(--color-line)', '[data-checked]': 'var(--color-green)' },
    borderRadius: 'var(--radius-full)'
  },
  text: { display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', minWidth: 0 },
  title: {
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    overflowWrap: 'anywhere'
  },
  meta: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-regular)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  }
});
