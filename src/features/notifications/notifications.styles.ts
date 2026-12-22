import * as stylex from '@stylexjs/stylex';
export const styles = stylex.create({
  page: {
    minHeight: '100%',
    padding: 'var(--space-6)',
    color: 'var(--color-text)',
    backgroundColor: 'var(--color-bg)',
    fontFamily: 'var(--font-family-body)'
  },
  panel: {
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    padding: 'var(--space-6)',
    borderRadius: 'var(--radius-12)',
    backgroundColor: 'var(--color-surface)'
  },
  visuallyHidden: {
    position: 'absolute',
    width: 'var(--space-1)',
    height: 'var(--space-1)',
    padding: 0,
    margin: 'calc(-1 * var(--space-1))',
    overflow: 'hidden',
    clip: 'rect(0, 0, 0, 0)',
    whiteSpace: 'nowrap',
    borderWidth: 0,
    borderStyle: 'none'
  }
});
