import * as stylex from '@stylexjs/stylex';

// Frames r31op3 (40px), Ryxgx and the Home feature card (44px): radius-12 tinted tile.
export const styles = stylex.create({
  tile: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    borderRadius: 'var(--radius-12)',
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 1
  },
  md: { width: 'var(--space-40)', height: 'var(--space-40)' },
  lg: {
    width: 'calc(var(--space-40) + var(--space-4))',
    height: 'calc(var(--space-40) + var(--space-4))'
  },
  xl: {
    width: 'calc(var(--space-40) + var(--space-16))',
    height: 'calc(var(--space-40) + var(--space-16))',
    borderRadius: 'var(--radius-16)',
    fontSize: 'var(--font-size-22)'
  },
  red: { backgroundColor: 'var(--color-red-soft)', color: 'var(--color-red)' },
  green: { backgroundColor: 'var(--color-green-soft)', color: 'var(--color-green-ink)' },
  greenSolid: { backgroundColor: 'var(--color-green)', color: 'var(--color-on-green)' },
  amber: { backgroundColor: 'var(--color-amber-soft)', color: 'var(--color-amber)' },
  neutral: { backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' },
  iconMd: { width: 'var(--space-20)', height: 'var(--space-20)' },
  iconLg: {
    width: 'calc(var(--space-20) + var(--space-2))',
    height: 'calc(var(--space-20) + var(--space-2))'
  },
  iconXl: {
    width: 'calc(var(--space-24) + var(--space-2))',
    height: 'calc(var(--space-24) + var(--space-2))'
  }
});
