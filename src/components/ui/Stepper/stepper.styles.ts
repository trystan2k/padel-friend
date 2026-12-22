import * as stylex from '@stylexjs/stylex';

// Frames dfLnF (stepper) and FIMXX (step): equal 6px pill bars, green up to the current step, over a
// 14px semibold muted label.
export const styles = stylex.create({
  stepper: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  progress: { display: 'flex', alignItems: 'center', gap: 'var(--space-6)' },
  step: {
    flexGrow: 1,
    flexBasis: 0,
    height: 'var(--space-6)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-surface-2)'
  },
  reached: { backgroundColor: 'var(--color-green)' },
  label: {
    margin: 0,
    color: 'var(--color-muted)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'anywhere'
  }
});
