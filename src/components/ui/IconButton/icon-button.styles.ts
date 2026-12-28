import * as stylex from '@stylexjs/stylex';

const md = 'calc(var(--space-40) + var(--space-8))';
const sm = 'calc(var(--space-40) + var(--space-4))';

// Frame dPSXe: 48px (44px in the signed-in header) square surface button, hairline border, radius 14, 22px icon, red count badge
// hanging over the top end corner.
export const styles = stylex.create({
  button: {
    position: 'relative',
    boxSizing: 'border-box',
    display: 'inline-flex',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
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
  md: { width: md, height: md },
  sm: { width: sm, height: sm },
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
    // A minimum, so large text makes the badge taller; anchored at the end, it grows over the button.
    minHeight: 'var(--space-20)',
    paddingInline: 'var(--space-4)',
    borderRadius: 'var(--radius-full)',
    whiteSpace: 'nowrap',
    backgroundColor: 'var(--color-red)',
    color: 'var(--color-surface)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-12)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 1
  }
});
