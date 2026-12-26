import * as stylex from '@stylexjs/stylex';

// Frame DsnQe: label and value on one line over an 8px pill track.
export const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)' },
  labels: { display: 'flex', justifyContent: 'space-between', gap: 'var(--space-8)' },
  text: {
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    minWidth: 0,
    overflowWrap: 'anywhere'
  },
  track: {
    height: 'var(--space-8)',
    overflow: 'hidden',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-surface-2)'
  },
  indicator: { borderRadius: 'var(--radius-full)', backgroundColor: 'var(--color-green)' }
});
