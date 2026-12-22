import * as stylex from '@stylexjs/stylex';

// Frame ideKA: lg 52 / md 48 with radius 14 and a 16px bold label; sm is 44 with radius 12, a 14px
// label and hugs its content. Heights are minimums so translated labels can wrap. Secondary and
// destructive keep the 1.5px outline; foreground on green uses on-green, never the page text token.
// A disabled primary button takes the muted surface look of the Sticky actions instances.
export const styles = stylex.create({
  base: {
    boxSizing: 'border-box',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 'var(--space-8)',
    borderWidth: 0,
    borderStyle: 'solid',
    paddingBlock: 'var(--space-8)',
    fontFamily: 'var(--font-family-body)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)',
    textAlign: 'center',
    textDecoration: 'none',
    overflowWrap: 'anywhere',
    cursor: 'pointer',
    ':disabled': { cursor: 'not-allowed', opacity: 0.6 },
    // Busy buttons that stay focusable carry aria-disabled instead of the disabled attribute.
    '[aria-disabled="true"]': { opacity: 0.6 },
    '[aria-busy="true"]': { cursor: 'progress' }
  },
  primary: {
    backgroundColor: {
      default: 'var(--color-green)',
      ':disabled': 'var(--color-surface-2)',
      '[aria-disabled="true"]': 'var(--color-surface-2)'
    },
    color: {
      default: 'var(--color-on-green)',
      ':disabled': 'var(--color-muted)',
      '[aria-disabled="true"]': 'var(--color-muted)'
    },
    opacity: { default: null, ':disabled': 1, '[aria-disabled="true"]': 1 }
  },
  secondary: {
    backgroundColor: 'var(--color-surface)',
    borderWidth: 'var(--border-width-md)',
    borderColor: 'var(--color-line)',
    color: 'var(--color-text)'
  },
  ghost: {
    backgroundColor: 'transparent',
    color: 'var(--color-green)'
  },
  destructive: {
    backgroundColor: 'var(--color-surface)',
    borderWidth: 'var(--border-width-md)',
    borderColor: 'var(--color-red)',
    color: 'var(--color-red)'
  },
  // The confirming action of a destructive dialog (frames H6VcqC, d6ANDN, Ht2Oq).
  destructiveSolid: {
    backgroundColor: 'var(--color-red)',
    color: 'var(--color-surface)'
  },
  lg: {
    width: '100%',
    minHeight: 'calc(var(--space-40) + var(--space-12))',
    borderRadius: 'var(--radius-14)',
    paddingInline: 'var(--space-16)',
    fontSize: 'var(--font-size-16)'
  },
  md: {
    width: '100%',
    minHeight: 'calc(var(--space-40) + var(--space-8))',
    borderRadius: 'var(--radius-14)',
    paddingInline: 'var(--space-16)',
    fontSize: 'var(--font-size-16)'
  },
  sm: {
    // A definite width keeps flex and grid parents from stretching it.
    width: 'fit-content',
    maxWidth: '100%',
    minWidth: 'calc(var(--space-40) + var(--space-4))',
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    borderRadius: 'var(--radius-12)',
    paddingInline: 'var(--space-14)',
    fontSize: 'var(--font-size-14)'
  },
  icon: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: 'var(--space-16)',
    height: 'var(--space-16)'
  },
  iconSm: {
    width: 'var(--space-14)',
    height: 'var(--space-14)'
  }
});
