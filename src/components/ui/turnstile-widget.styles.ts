import * as stylex from '@stylexjs/stylex';

// Pencil "Login — security check" (jOtpT): a scrim and a bottom sheet with a 28px top radius,
// 24/16/28/16 inset and 16px stack. Wider viewports centre the same content as a modal.
const wide = '@media (min-width: 36rem)';
// Turnstile's flexible size needs at least 300px, which a 320px viewport only has with less inset.
const narrow = '@media (max-width: 340px)';
const sheetRadius = 'calc(var(--radius-14) * 2)';

export const styles = stylex.create({
  // Once rendered, the widget draws its own state inside the dialog; in the form the status is
  // announced to screen readers only and takes no layout space.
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
  },
  error: {
    margin: 0,
    color: 'var(--color-red)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    textAlign: 'center'
  },
  backdrop: {
    position: 'fixed',
    inset: 0,
    // The light text ink in both themes: a scrim darkens the page whatever the theme.
    backgroundColor: 'color-mix(in srgb, var(--palette-text) 60%, transparent)',
    zIndex: 20
  },
  popup: {
    boxSizing: 'border-box',
    position: 'fixed',
    insetInline: 0,
    insetBlockEnd: 0,
    insetBlockStart: { default: 'auto', [wide]: 0 },
    marginBlock: { default: 0, [wide]: 'auto' },
    marginInline: 'auto',
    height: 'fit-content',
    maxWidth: { default: null, [wide]: 'calc(var(--space-40) * 11)' },
    maxHeight: 'calc(100dvh - max(var(--space-20), env(safe-area-inset-top)))',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-16)',
    paddingBlockStart: 'calc(var(--space-20) + var(--space-4))',
    paddingBlockEnd: 'max(calc(var(--space-20) + var(--space-8)), env(safe-area-inset-bottom))',
    paddingInline: { default: 'var(--space-16)', [narrow]: 'var(--space-9)' },
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderStartStartRadius: sheetRadius,
    borderStartEndRadius: sheetRadius,
    borderEndStartRadius: { default: 0, [wide]: sheetRadius },
    borderEndEndRadius: { default: 0, [wide]: sheetRadius },
    zIndex: 21
  },
  // The widget must exist and run before any challenge is shown, so the popup stays mounted:
  // invisible but laid out, never `display: none`.
  popupClosed: { visibility: 'hidden', pointerEvents: 'none', zIndex: -1 },
  head: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    paddingInline: 'var(--space-4)',
    overflowWrap: 'anywhere'
  },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-heading)',
    fontSize: 'var(--font-size-20)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  description: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  // Out of flow, so it adds no gap to the stack.
  focusSentinel: { position: 'absolute' },
  // Turnstile's normal and flexible widgets are 65px tall.
  challenge: {
    minBlockSize: 'calc(var(--space-40) + var(--space-20) + var(--space-5))',
    outline: 'none'
  }
});
