import * as stylex from '@stylexjs/stylex';

const size = 'calc(var(--space-40) + var(--space-8))';

// Frame dPSXe: 48px square surface button, hairline border, radius 14, 22px icon, red count badge
// hanging over the top end corner.
export const styles = stylex.create({
  button: {
    position: 'relative',
    boxSizing: 'border-box',
    display: 'inline-flex',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    width: size,
    height: size,
    padding: 0,
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderRadius: 'var(--radius-14)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    textDecoration: 'none',
    cursor: 'pointer'
  },
  icon: {
    display: 'block',
    width: 'calc(var(--space-20) + var(--space-2))',
    height: 'calc(var(--space-20) + var(--space-2))'
  },
  badge: {
    position: 'absolute',
    insetBlockStart: 'calc(-1 * var(--space-4))',
    insetInlineEnd: 'calc(-1 * var(--space-4))',
    boxSizing: 'border-box',
    display: 'grid',
    placeItems: 'center',
    minWidth: 'var(--space-20)',
    height: 'var(--space-20)',
    paddingInline: 'var(--space-4)',
    borderRadius: 'var(--radius-10)',
    backgroundColor: 'var(--color-red)',
    color: 'var(--color-surface)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-12)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 1
  }
});
